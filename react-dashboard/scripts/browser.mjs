import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as sleep } from "node:timers/promises";

export { sleep };

const root = fileURLToPath(new URL("..", import.meta.url));
const port = 4173;
const chromePort = 9345;
const candidates = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
].filter(Boolean);

async function poll(probe, label, timeout, interval) {
  const deadline = Date.now() + timeout;
  let lastError;
  do {
    try {
      const result = await probe();
      if (result) return result;
    } catch (error) {
      lastError = error;
    }
    await sleep(interval);
  } while (Date.now() < deadline);
  throw new Error(`Timed out waiting for ${label}`, { cause: lastError });
}

export async function startBrowser() {
  const chromePath = candidates.find((path) => existsSync(path));
  if (!chromePath) throw new Error("Chrome not found. Set CHROME_PATH to run verification.");

  const base = (process.env.VERIFY_BASE || `http://127.0.0.1:${port}`).replace(/\/$/, "");
  const profile = mkdtempSync(join(tmpdir(), "hl-verify-"));
  let preview, chrome, socket;
  const stop = () => {
    preview?.kill();
    chrome?.kill();
  };
  process.once("exit", stop);

  async function close() {
    const exited = chrome?.pid && chrome.exitCode === null && chrome.signalCode === null
      ? once(chrome, "exit")
      : null;
    if (exited && socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ id: 0, method: "Browser.close" }));
      await Promise.race([exited, sleep(1000, undefined, { ref: false })]);
    }
    socket?.close();
    stop();
    await exited;
    try {
      rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
    } catch (error) {
      // Chrome helpers can finish writing after the browser process exits.
      console.warn(`Could not remove temporary Chrome profile: ${error.message}`);
    }
    process.removeListener("exit", stop);
  }

  try {
    if (!process.env.VERIFY_BASE) {
      preview = spawn(process.execPath, [join(root, "node_modules/vite/bin/vite.js"), "preview",
        "--port", String(port), "--strictPort"], { cwd: root, stdio: "ignore" });
    }
    await poll(async () => {
      if (preview?.exitCode != null) throw new Error("Vite preview exited");
      const response = await fetch(base + "/", { signal: AbortSignal.timeout(2500) });
      return response.ok;
    }, base, 10_000, 100);

    chrome = spawn(chromePath, ["--headless", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
      `--remote-debugging-port=${chromePort}`, `--user-data-dir=${profile}`, "about:blank"],
      { stdio: ["ignore", "ignore", "pipe"] });
    let chromeLog = "";
    chrome.stderr.setEncoding("utf8");
    chrome.stderr.on("data", chunk => { chromeLog = (chromeLog + chunk).slice(-2000); });
    chrome.on("error", error => { chromeLog = error.message; });
    const endpoint = await poll(async () => {
      const response = await fetch(`http://127.0.0.1:${chromePort}/json/version`, { signal: AbortSignal.timeout(1000) });
      return response.ok && (await response.json()).webSocketDebuggerUrl;
    }, "Chrome DevTools", 15_000, 50).catch(error => {
      if (chromeLog) throw new Error(`${error.message}\n${chromeLog}`, { cause: error });
      throw error;
    });
    socket = new WebSocket(endpoint);
    await Promise.race([
      once(socket, "open"),
      once(socket, "error").then(() => { throw new Error("Could not connect to Chrome DevTools"); }),
    ]);

    let nextId = 0;
    const pending = new Map();
    const pageErrors = [];
    socket.addEventListener("message", ({ data }) => {
      const msg = JSON.parse(data);
      const request = pending.get(msg.id);
      if (request) {
        pending.delete(msg.id);
        request.resolve(msg);
      }
      if (msg.method === "Runtime.exceptionThrown") {
        const { exception, text } = msg.params.exceptionDetails;
        pageErrors.push(exception?.description || text);
      }
    });
    socket.addEventListener("close", () => {
      for (const request of pending.values()) request.reject(new Error("Chrome DevTools connection closed"));
      pending.clear();
    });

    const send = (method, params, sessionId) => new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
    const target = await send("Target.createTarget", { url: "about:blank" });
    const attached = await send("Target.attachToTarget", { targetId: target.result.targetId, flatten: true });
    const sess = (method, params = {}) => send(method, params, attached.result.sessionId);

    await sess("Runtime.enable");
    await sess("Page.enable");
    await sess("Page.addScriptToEvaluateOnNewDocument", { source: "window.__hillenTest = true" });
    // Dark is the starting theme for the toggle tests on both Linux and macOS.
    await sess("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "dark" }] });
    const evaluate = async (expression) => {
      const { result, error } = await sess("Runtime.evaluate", { expression, returnByValue: true });
      if (error || result.exceptionDetails) throw new Error(JSON.stringify(error || result.exceptionDetails));
      return result.result.value;
    };
    const waitFor = (expression, label, timeout = 6000) => poll(() => evaluate(expression), label, timeout, 35);
    const setViewport = async (width, height, mobile) => {
      await sess("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile });
      // Resizing the browser and applying the app's media query happen separately.
      const compact = width <= 767;
      await waitFor(`(() => {
        const header = document.querySelector(".topbar");
        return !header || header.classList.contains("compact") === ${compact};
      })()`, `header at ${width}px`);
    };
    const open = async (route) => {
      const hash = "#" + route;
      const { result } = await sess("Page.navigate", { url: base + "/" + hash });
      if (result.errorText) throw new Error(`Could not navigate to ${hash}: ${result.errorText}`);
      await waitFor(`document.documentElement.dataset.renderedHash === ${JSON.stringify(hash)}`, hash);
    };
    return { base, send, sess, evaluate, waitFor, setViewport, open, pageErrors, close };
  } catch (error) {
    await close();
    throw error;
  }
}

export function reporter() {
  const results = [];
  const check = (name, ok, detail = "") => {
    results.push({ name, ok, detail });
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` [${detail}]` : ""}`);
  };
  const finish = () => {
    const failed = results.filter(({ ok }) => !ok).length;
    console.log(`\n${results.length} checks, ${results.length - failed} passed, ${failed} failed`);
    process.exitCode = failed ? 1 : 0;
  };
  return { results, check, finish };
}
