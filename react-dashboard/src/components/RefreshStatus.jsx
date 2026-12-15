import { useCallback, useEffect, useRef, useState } from "react";
import { meta } from "../data.js";
import { useT } from "../locale.jsx";

const interval = 300000;
const version = window.LEAGUE_DATA?.__version;

export default function RefreshStatus({ overview }) {
  const tr = useT();
  const [status, setStatus] = useState({});
  const active = useRef(null);
  const last = useRef(0);
  const check = useCallback(async () => {
    if (!version || active.current || document.hidden) return;
    const request = new AbortController();
    active.current = request;
    last.current = Date.now();
    setStatus({ loading: true });
    const timeout = setTimeout(() => request.abort(), 10000);
    try {
      const res = await fetch("./data/version.json", { cache: "no-store", signal: request.signal });
      if (!res.ok) throw new Error();
      const marker = await res.json();
      if (!/^[a-f0-9]{16}$/.test(marker.version)) throw new Error();
      setStatus({ next: marker.version !== version && marker.version, time: new Date() });
    } catch {
      if (active.current === request) setStatus({ failed: true });
    } finally {
      clearTimeout(timeout);
      if (active.current === request) active.current = null;
    }
  }, []);

  useEffect(() => {
    const resume = () => { if (Date.now() - last.current >= 60000) check(); };
    const timer = setInterval(check, interval);
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", check);
    resume();
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", check);
      active.current?.abort();
      active.current = null;
      last.current = 0;
    };
  }, [check]);

  if (!version || (!overview && !status.next)) return null;
  const url = new URL(location.href);
  if (status.next) url.searchParams.set("snapshot", status.next + "-" + status.time.getTime());
  return <div className="refresh-status" role="status">
    <span>{tr("Updated {time}", { time: meta.refreshed_at?.slice(0, 16) || "—" })} HKT
      {status.time && !status.next && <> · {tr("Checked {time}", { time: status.time.toLocaleTimeString("en-GB", { timeZone: "Asia/Hong_Kong", hour: "2-digit", minute: "2-digit" }) })}</>}
      {status.failed && <> · {tr("Check failed")}</>}
    </span>
    {status.next ? <a className="csv-btn" href={url.href}>{tr("New data available")} · {tr("Reload")}</a>
      : <button className="csv-btn" disabled={status.loading} onClick={check}>{tr(status.loading ? "Checking…" : "Check now")}</button>}
  </div>;
}
