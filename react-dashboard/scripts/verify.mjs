/** Full dashboard regression suite. VERIFY_BASE selects an existing site. */
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { reporter, sleep, startBrowser } from "./browser.mjs";

const { base: BASE, send, sess, evaluate, waitFor, setViewport, open, pageErrors, close } = await startBrowser();
const { check, finish } = reporter();

await setViewport(1440, 1000, false);
await open("/season/33");
const startup = await evaluate(`(() => ({
  manifest: !!window.LEAGUE_DATA.__detail_files,
  details: Object.keys(window.LEAGUE_DATA).filter((k) => /^\\d+\\/\\d+\\/(teams|players|games)\\/\\d+$/.test(k)).length,
  fullBundle: performance.getEntriesByType("resource").some((r) => /\\/league-data\\.js/.test(r.name)),
  routeCode: performance.getEntriesByType("resource").filter((r) => /\\/assets\\/(CompareView|PlayerStory|GameDetail|PlayerDetail)-/.test(r.name)).length,
}))()`);
check("overview boots without downloading full detail data", startup.manifest && startup.details === 0 && !startup.fullBundle, `${startup.details} detail payloads at startup`);
check("overview defers comparison, career and detail code", startup.routeCode === 0);

await waitFor('document.querySelector(".refresh-status").textContent.includes("Checked")', "version marker");
check("automatic check matches the snapshot without manual controls", await evaluate('!!window.LEAGUE_DATA.__version && !document.querySelector(".refresh-status :is(a, button)")'));
check("overview links to the story directory in the selected division", await evaluate(`document.querySelector(".story-browse").hash.startsWith("#/player-story?season=33&group=")`));
const spotlight = await evaluate(`(() => {
  const link = document.querySelector(".story-promo");
  return {
    route: link.hash.slice(2), name: link.querySelector("strong").textContent,
    stats: link.querySelector(".story-promo-stats").textContent,
    action: link.querySelector(".story-promo-go").textContent.trim(),
    underHeader: link.closest(".story-discovery").previousElementSibling.matches("header.topbar"),
    directoryLoaded: !!window.LEAGUE_DATA["player-story"],
  };
})()`);
check("Story spotlight sits under the header and needs no directory download", spotlight.underHeader && !spotlight.directoryLoaded && spotlight.action.startsWith("View story"));
await evaluate(`document.querySelector(".story-promo-go").click()`);
await waitFor(`document.documentElement.dataset.route === ${JSON.stringify(spotlight.route)}`, "featured player story");
const entryRequests = await evaluate(`performance.getEntriesByType("resource").filter((r) => /\\/assets\\/index\\.js(\\?|$)/.test(r.name)).length`);
check("opening a deferred route uses the original app entry", entryRequests === 1, `${entryRequests} entry requests`);
const featuredStory = await evaluate(`(() => {
  const metrics = [...document.querySelectorAll(".story-career-metrics dd")];
  return { name: document.querySelector("#story-player-name").textContent,
    stats: "· " + metrics[3].textContent + " PTS (" + metrics[2].textContent + " GP)",
    next: document.querySelector(".story-promo").hash.slice(2) };
})()`);
check("View story opens the featured career with matching points and games", featuredStory.name === spotlight.name && featuredStory.stats === spotlight.stats);
check("the featured career offers another player's story", featuredStory.next !== spotlight.route);

// Story summaries load separately from the group files used by the box scores.
await open("/season/33");
await evaluate('document.querySelector(".story-browse").click()');
await waitFor(`!!document.querySelector("#story-search")`, "story directory");
await evaluate(`(() => {
  const search = document.querySelector("#story-search");
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(search, "楊沁柔");
  search.dispatchEvent(new Event("input", { bubbles: true }));
})()`);
await waitFor(`document.querySelectorAll(".story-directory-link").length === 1`, "story search results");
await evaluate(`document.querySelector(".story-directory-link").click()`);
await waitFor(`document.querySelector("#story-player-name")?.textContent === "楊沁柔"`, "story player");
const storySummary = await evaluate(`(() => {
  const totals = [...document.querySelectorAll(".story-career-metrics dd")].map((el) => Number(el.textContent));
  const details = performance.getEntriesByType("resource").some((item) => /^[0-9]+-[0-9]+[.]json/.test(item.name.split("/").at(-1)));
  return { totals, details, aliases: document.querySelector(".story-identity-note")?.textContent.includes("Dual-ID"),
    trajectory: !!document.querySelector(".story-trajectory") };
})()`);
check("player story joins archived IDs and shows season progression", storySummary.aliases && storySummary.trajectory, storySummary.totals.join(" / "));
check("story summary renders without loading game box scores", !storySummary.details);
check("EFF is the first personal best and shows the recorded efficiency game", await evaluate(`(() => {
  const first = document.querySelector(".story-records button");
  const cards = document.querySelectorAll(".story-masterclass");
  return first.textContent.trim().startsWith("EFF high") && first.getAttribute("aria-pressed") === "true" &&
    cards.length === 1 && cards[0].querySelector(".story-match .story-tag").textContent === "EFF " + first.querySelector("b").textContent;
})()`));
await evaluate(`[...document.querySelectorAll(".story-records button")].find((button) => button.textContent.trim().startsWith("REB high")).click()`);
check("record filter switches the featured performance", await evaluate(`document.querySelector('.story-records button[aria-pressed="true"]').textContent.trim().startsWith("REB high") && document.querySelector(".story-moments").textContent.includes("Rebound high")`));
await evaluate(`document.querySelector(".story-log > summary").click()`);
await waitFor(`!!document.querySelector(".story-game-row")`, "season log");
check("season log lists games without rendering boxes", await evaluate(`!document.querySelector(".story-box")`));
await evaluate(`document.querySelector(".story-game-row > summary").click()`);
await waitFor(`!!document.querySelector(".story-box .story-metrics")`, "lazy box score");
check("an expanded game row loads EFF and links to the full box score", await evaluate(`document.querySelector(".story-box .story-metrics").textContent.includes("EFF") && document.querySelector('.story-box a').hash.startsWith("#/games/")`));

// Record the canvas text and its transformed position. Glyph pixels vary with
// the fonts and antialiasing available on the machine running Chrome.
await evaluate(`(() => {
  const original = CanvasRenderingContext2D.prototype.fillText;
  window.posterText = [];
  CanvasRenderingContext2D.prototype.fillText = function (value, x, y, ...args) {
    if (this.canvas.closest(".story-poster-dialog")) {
      const position = this.getTransform().transformPoint({ x, y });
      window.posterText.push({ value: String(value), x: position.x, y: position.y });
    }
    return original.call(this, value, x, y, ...args);
  };
  window.restorePosterProbe = () => { CanvasRenderingContext2D.prototype.fillText = original; };
})()`);
await open("/player-story/15432");
const alternate = await evaluate(`[...document.querySelectorAll(".story-career-metrics dd")].map((el) => Number(el.textContent))`);
check("alternate player ID opens the same story", JSON.stringify(alternate) === JSON.stringify(storySummary.totals));
await evaluate(`Object.defineProperty(navigator.clipboard, "writeText", { configurable: true, value: async (value) => { window.copiedStoryUrl = value; } }); document.querySelector(".story-actions > div button").click()`);
await waitFor(`!!window.copiedStoryUrl`, "copied story link");
check("copy uses the canonical story share page", await evaluate(`window.copiedStoryUrl === ${JSON.stringify(BASE + "/player-story/15165/")}`));
await evaluate(`delete navigator.clipboard.writeText`);
const posterDir = mkdtempSync(join(tmpdir(), "hl-story-poster-"));
try {
  await send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: posterDir });
  await evaluate(`document.querySelector(".story-toolbar button").click()`);
  check("share opens a painted poster", await evaluate(`(() => {
    const canvas = document.querySelector(".story-poster-dialog[open] canvas");
    return canvas?.width === 720 && canvas.getContext("2d").getImageData(12, 12, 1, 1).data[3] === 255;
  })()`));
  check("poster canvas includes the jersey and lettering on the left", await evaluate(`(() => {
    const canvas = document.querySelector(".story-poster-dialog canvas");
    const { data } = canvas.getContext("2d").getImageData(56, 106, 152, 169);
    const hasJersey = data.some((red, i) => i % 4 === 0 && red > 230 &&
      data[i + 1] >= 115 && data[i + 1] <= 175 && data[i + 2] >= 60 && data[i + 2] <= 105);
    const labels = [...document.querySelectorAll(".story-jersey svg text")].map((node) => node.textContent);
    const hasLettering = labels.length === 2 && labels.every((label) => window.posterText.some(({ value, x, y }) =>
      value === label && x > 56 && x < 208 && y > 106 && y < 275));
    return hasJersey && hasLettering;
  })()`));
  await evaluate(`document.querySelector(".story-poster-dialog > button").click()`);
  const png = join(posterDir, "hillen-player-story-15165.png");
  for (let i = 0; i < 50 && !existsSync(png); i++) await sleep(100);
  check("story poster downloads as a PNG", existsSync(png) && readFileSync(png).subarray(0, 8).toString("hex") === "89504e470d0a1a0a");
  await evaluate(`document.querySelector(".story-poster-dialog form button").click()`);
} finally {
  await evaluate(`window.restorePosterProbe(); delete window.restorePosterProbe; delete window.posterText`);
  rmSync(posterDir, { recursive: true, force: true });
}
await evaluate(`document.querySelector(".story-actions a").click()`);
await waitFor(`!!document.querySelector(".player-detail-actions a[href^='#/player-story/']")`, "story league stats link");
check("league stats opens a scoped player profile with a Story shortcut", await evaluate(`location.hash.startsWith("#/players/") && location.hash.includes("?season=")`));

await open("/teams/1515?season=32&group=26");
check("historical deep link loads its detail file", await evaluate(`!!window.LEAGUE_DATA["32/26/teams/1515"] && document.querySelector("#t-roster") !== null`));

// Failed downloads must be recoverable without changing the route or reloading.
await sess("Network.enable");
await sess("Network.setBlockedURLs", { urls: ["*data/31-25.json*"] });
const retryTeam = await evaluate(`window.LEAGUE_DATA["31/25/teams"][0].team_id`);
await open(`/teams/${retryTeam}?season=31&group=25`);
check("failed detail download offers a retry", await evaluate(`!!document.querySelector('#view [role="alert"] button')`));
await sess("Network.setBlockedURLs", { urls: [] });
await evaluate(`document.querySelector('#view [role="alert"] button').click()`);
await waitFor(`!!window.LEAGUE_DATA["31/25/teams/${retryTeam}"] && !document.querySelector('#view [role="alert"]')`, "detail retry");
check("retry recovers the detail page", await evaluate(`!!document.querySelector("#t-roster")`));
await open("/season/33?season=33&group=16");
await evaluate(`[...document.querySelectorAll("#tabs button")].find((b) => b.dataset.view === "standings").click()`);
await waitFor(`location.hash.startsWith("#/standings")`, "standings hash");
await waitFor(`document.querySelector(".view-head h2")?.textContent === "Standings"`, "standings heading");
check("rail navigation updates route and heading", true);
check("per-view document title", (await evaluate("document.title")).includes("YOUTH GIRLS U13 - Standings - Season 33"), await evaluate("document.title"));

// Regression guard: changing the season must re-render the overview. The URL
// update goes through history.replaceState(), which fires no hashchange event,
// so the router has to refresh its own state (App.jsx syncUrl → setRoute).
await open("/season/33");
const startSeason = await evaluate(`document.querySelector("#season-select").value`);
// The season-wide overview renders no group picker; remember the group only if
// one exists (it does on the group-scoped pages used later).
const startGroup = await evaluate(`(() => { const sel = document.querySelector("#group-select"); return sel ? sel.value : null; })()`);
const overviewBefore = await evaluate(`document.querySelector("#view .results")?.innerText.replace(/\\s+/g, " ")`);
const switchedTo = await evaluate(`(() => {
  const sel = document.querySelector("#season-select");
  const other = [...sel.options].map((o) => o.value).find((v) => v !== sel.value);
  sel.value = other;
  sel.dispatchEvent(new Event("change", { bubbles: true }));
  return other;
})()`);
await waitFor(`document.documentElement.dataset.route === "season/${switchedTo}"`, "season switch route");
await sleep(150);
const overviewAfter = await evaluate(`document.querySelector("#view .results")?.innerText.replace(/\\s+/g, " ")`);
check("season selector re-renders the overview", !!overviewAfter && overviewAfter !== overviewBefore, `${overviewBefore} -> ${overviewAfter}`);
await evaluate(`(() => { const sel = document.querySelector("#season-select"); sel.value = ${JSON.stringify(startSeason)}; sel.dispatchEvent(new Event("change", { bubbles: true })); })()`);
await waitFor(`document.documentElement.dataset.route === "season/${startSeason}"`, "season restored");
await evaluate(`(() => { const sel = document.querySelector("#group-select"); if (!sel) return; if ([...sel.options].some((o) => o.value === ${JSON.stringify(startGroup)})) { sel.value = ${JSON.stringify(startGroup)}; sel.dispatchEvent(new Event("change", { bubbles: true })); } })()`);

await open("/standings");
await evaluate(`document.querySelector('th[data-key="team_name"]').click()`);
await sleep(120);
const sortedOnce = await evaluate(`[...document.querySelectorAll("#t-standings tbody tr")].map((tr) => tr.children[1].innerText).join(",")`);
await evaluate(`document.querySelector('th[data-key="team_name"]').click()`);
await sleep(120);
const sortedTwice = await evaluate(`[...document.querySelectorAll("#t-standings tbody tr")].map((tr) => tr.children[1].innerText).join(",")`);
check("sortable table headers toggle order", sortedOnce !== sortedTwice);
check("sort marker is rendered", /[▲▼]/.test(await evaluate(`document.querySelector('th[data-key="team_name"]').textContent`)));

await open("/players");
await evaluate(`(() => {
  const input = document.querySelector("#global-search");
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  setter.call(input, "石文嫣");
  input.dispatchEvent(new Event("input", { bubbles: true }));
})()`);
await waitFor(`document.querySelectorAll("#global-results a, #global-results [data-kind]").length > 0`, "search results");
check("global search returns matches", true, (await evaluate(`document.querySelectorAll("#global-results a, #global-results [data-kind]").length`)) + " hits");
await evaluate(`document.querySelector("#global-results a, #global-results [data-kind]").click()`);
await waitFor(`location.hash.startsWith("#/players/")`, "search result navigation");
check("search result opens the player page", true, await evaluate("location.hash"));

const lightThemeIcon = await evaluate(`(() => {
  const toggle = document.querySelector("#theme-toggle");
  return toggle.getAttribute("aria-label") === "Switch to light mode" &&
    toggle.querySelector('svg[aria-hidden="true"] circle') !== null && !toggle.textContent.trim();
})()`);
await evaluate(`document.querySelector("#theme-toggle").click()`);
await sleep(250);
check("theme toggle switches to light", (await evaluate("document.documentElement.dataset.theme")) === "light", await evaluate("getComputedStyle(document.body).backgroundColor"));
check("theme toggle uses an accessible sun and moon", lightThemeIcon && await evaluate(`(() => {
  const toggle = document.querySelector("#theme-toggle");
  return toggle.getAttribute("aria-label") === "Switch to dark mode" &&
    toggle.querySelector('svg[aria-hidden="true"] path') !== null &&
    toggle.querySelector("svg circle") === null && !toggle.textContent.trim() &&
    toggle.offsetWidth >= 44 && toggle.offsetHeight >= 44;
})()`));
check("theme is persisted", (await evaluate(`localStorage.getItem("courtside-theme")`)) === "light");
check("theme-color meta follows the theme", (await evaluate(`document.querySelector("meta[name=theme-color]").content`)) !== "#101112", await evaluate(`document.querySelector("meta[name=theme-color]").content`));
await evaluate(`document.querySelector("#theme-toggle").click()`);

await open("/games/20863");
check("game detail renders box scores", (await evaluate(`document.querySelectorAll("table.data").length`)) >= 2);
const boxBefore = await evaluate(`[...document.querySelector('table[id^="t-box-"]').querySelectorAll("tbody tr")].map((tr) => tr.children[0].innerText).join(",")`);
await evaluate(`document.querySelector('table[id^="t-box-"] th[data-key="pts"]').click()`);
await sleep(120);
const boxAfter = await evaluate(`[...document.querySelector('table[id^="t-box-"]').querySelectorAll("tbody tr")].map((tr) => tr.children[0].innerText).join(",")`);
check("box-score columns sort independently", boxBefore !== boxAfter);

await setViewport(320, 700, true);
await open("/games/20708");
const swing = 'document.querySelector(".game-swing")';
const swingChart = 'document.querySelector(".game-swing-chart")';
check("score margin is visible directly beneath the quarter table without a toggle", await evaluate(`(() => {
  const section = ${swing};
  return section.previousElementSibling.matches(".quarter-table") &&
    !section.querySelector("summary") && ${swingChart}.getBoundingClientRect().height > 0;
})()`));
check("score margin charts a real comeback across the tie line", await evaluate(`(() => {
  const chart = ${swingChart};
  const tieY = Number(chart.querySelector("line").getAttribute("y1"));
  const positions = [...chart.querySelectorAll("circle")].map(point => Number(point.getAttribute("cy")));
  return chart.getAttribute("aria-label").endsWith("Q1: −15, Halftime: −4, Q3: +3, Final: +6") &&
    positions[0] > tieY && positions[3] < tieY;
})()`));

const swingLayouts = [];
for (const language of ["en", "zh-Hant"]) {
  if (language === "zh-Hant") {
    await evaluate('document.querySelector("#language-toggle").click()');
    await waitFor('document.documentElement.lang === "zh-Hant"', "Traditional Chinese");
  }
  for (const theme of ["dark", "light"]) {
    await evaluate(`if (document.documentElement.dataset.theme !== "${theme}") document.querySelector("#theme-toggle").click()`);
    await waitFor(`document.documentElement.dataset.theme === "${theme}"`, theme);
    const fit = await evaluate(`(() => {
      const card = ${swing}.parentElement;
      const chart = ${swingChart};
      return chart.getAttribute("aria-label").includes(${JSON.stringify(language === "en" ? "Halftime" : "半場")}) &&
        chart.clientWidth > 0 && card.scrollWidth <= card.clientWidth + 1 &&
        document.documentElement.scrollWidth <= 321;
    })()`);
    if (!fit) swingLayouts.push(`${language}/${theme}`);
  }
}
check("score margin fits at 320 px in both themes and languages", !swingLayouts.length, swingLayouts.join(", "));
await evaluate('document.querySelector("#language-toggle").click(); document.querySelector("#theme-toggle").click()');
await waitFor('document.documentElement.lang === "en"', "English restored");
await setViewport(1440, 1000, false);
await open("/games/20910");
check("score margin includes overtime after a tied Q4", await evaluate(
  `${swingChart}.getAttribute("aria-label").endsWith("Q4: 0, OT: −1")`
));
await open("/games/17965");
check("forfeit omits the score margin chart", await evaluate(`!${swing}`));

await open("/games/20708");
const invalidSwing = await evaluate(`(() => {
  const raw = window.LEAGUE_DATA;
  const [key, game] = Object.entries(raw).find(([key]) => key.endsWith("/games/20708"));
  const withQuarter = (event_id, q1) => ({
    ...game, event_id, quarters: [{ ...game.quarters[0], q1 }, game.quarters[1]],
  });
  raw[key.replace(/20708$/, "920708")] = withQuarter(920708, null);
  raw[key.replace(/20708$/, "920709")] = withQuarter(920709, game.quarters[0].q1 + 1);
  raw[key.replace(/20708$/, "920710")] = {
    ...game, event_id: 920710, status: "scheduled", game_date: "2027-01-02",
    start_time: "07:00 PM", end_time: "08:00 PM", home_score: null, away_score: null,
  };
  return [920708, 920709];
})()`);
await open("/games/920710");
check("scheduled game exports a timed calendar file instead of a scorecard", await evaluate(`(() => {
  const link = document.querySelector(".card-actions a[download]");
  return link?.download === "hillen-920710.ics" && decodeURIComponent(link.href).includes("DTSTART:20270102T110000Z") &&
    !document.querySelector(".preview-card");
})()`));
for (const id of invalidSwing) {
  await open(`/games/${id}`);
  check(`score margin omits ${id === 920708 ? "missing" : "inconsistent"} quarter scores`,
    await evaluate(`!!document.querySelector(".quarter-table") && !${swing}`));
}

await open("/games/20863");
await open("/players/17864");
await waitFor(`!!document.querySelector("#view svg.radar")`, "player comparison radar");
check("player profile leads with season highs and shows only the comparison chart", await evaluate(`(() => {
  const highs = document.querySelector(".view-head + .player-season-highs");
  return !!highs && !document.querySelector("#view .chart-fit") &&
    !!document.querySelector("#view svg.radar");
})()`));
check("player season highs link to their box scores and mark the game log", await evaluate(`(() => {
  const highs = [...document.querySelectorAll(".player-season-high-grid a")];
  const rows = [...document.querySelectorAll("#t-gamelog tbody tr[data-href]")];
  return highs.length === 3 && [4, 8, 9].every((column, index) => {
    const link = highs[index];
    const max = Math.max(...rows.map(row => parseInt(row.cells[column].textContent, 10)).filter(Number.isFinite));
    const best = rows.find(row => row.dataset.href === link.getAttribute("href"));
    return Number(link.querySelector("b").textContent) === max &&
      parseInt(best?.cells[column].textContent, 10) === max &&
      rows.every(row => {
        const cell = row.cells[column];
        return cell.classList.contains("season-high-cell") === (max > 0 && parseInt(cell.textContent, 10) === max);
      });
  });
})()`));

await open("/compare/p/17864/15202");
await waitFor(`document.querySelectorAll("#view table").length > 0`, "compare tables");
const compareText = await evaluate(`document.querySelector("#view").innerText`);
check("compare page renders both players", compareText.includes("何希言") && compareText.includes("石文嫣"));
check("compare page title names the pair", (await evaluate("document.title")).includes("何希言 vs 石文嫣"));

await setViewport(390, 844, true);
await open("/season/33");
check("mobile shell shows bottom nav and hides the tab rail",
  (await evaluate(`getComputedStyle(document.querySelector("#mobile-nav")).display`)) !== "none" &&
  (await evaluate(`getComputedStyle(document.querySelector("#tabs")).display`)) === "none");
const bottomBar = await evaluate(
  `[...document.querySelectorAll("#mobile-nav > button, #mobile-nav > details")].map((el) => el.querySelector("span").innerText.trim())`
);
const expectedBottomBar = ["Overview", "Standings", "Story", "Leaders", "Games", "More"];
check("six bottom-bar destinations, in Vic's order",
  JSON.stringify(bottomBar) === JSON.stringify(expectedBottomBar),
  bottomBar.join(" · "));
await evaluate(`[...document.querySelectorAll("#mobile-nav [data-go]")].find((b) => b.dataset.go === "standings").click()`);
await waitFor(`location.hash.startsWith("#/standings")`, "mobile nav navigation");
check("mobile bottom nav navigates", true, await evaluate("location.hash"));
await evaluate(`[...document.querySelectorAll("#mobile-nav [data-go]")].find((b) => b.dataset.go === "leaders").click()`);
await waitFor(`location.hash.startsWith("#/leaders")`, "mobile Leaders navigation");
check("mobile Leaders tab navigates", true, await evaluate("location.hash"));
await evaluate(`document.querySelector('#mobile-nav > [data-go="games"]').click()`);
await waitFor('document.documentElement.dataset.route === "games"', "mobile Games navigation");
check("Games tab marks itself current", await evaluate(`document.querySelector('#mobile-nav > [data-go="games"]').ariaCurrent === "page"`));
await evaluate(`document.querySelector("#more-nav").open = true`);
await sleep(100);
const moreItems = await evaluate(`[...document.querySelectorAll("#more-nav [data-go]")].map((b) => b.dataset.go)`);
await sess("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape" });
await waitFor('!document.querySelector("#more-nav").open', "dismiss More");
check("Escape restores focus to More", await evaluate('document.activeElement.matches("#more-nav summary")'));
await evaluate('document.querySelector("#more-nav summary").click()');
check("More menu holds Teams, Players and Compare", JSON.stringify(moreItems) === JSON.stringify(["teams", "players", "compare"]), moreItems.join(", "));
await evaluate(`[...document.querySelectorAll("#more-nav [data-go]")].find((b) => b.dataset.go === "players").click()`);
await waitFor(`location.hash.startsWith("#/players")`, "mobile more-menu navigation");
check("mobile “More” menu reaches Players", true, await evaluate("location.hash"));
await evaluate(`document.querySelector("#more-nav").open = true`);
await sleep(100);
await evaluate(`document.querySelector('#more-nav [data-go="compare"]').click()`);
await waitFor(`document.documentElement.dataset.route === "compare"`, "mobile Compare navigation");
check("mobile More menu reaches Compare and marks itself current", await evaluate(`document.querySelector("#more-nav > summary").getAttribute("aria-current") === "page"`));
await evaluate(`document.querySelector('#mobile-nav > [data-go="player-story"]').click()`);
await waitFor(`!!document.querySelector("#story-search")`, "mobile Story directory");
check("mobile Story tab opens the directory and marks itself current", await evaluate(`document.querySelector('#mobile-nav > [data-go="player-story"]').getAttribute("aria-current") === "page"`));

await setViewport(527, 725, true);
await open("/player-story?season=33&group=14&gender=boys");
const boysStories = await evaluate(`(() => {
  const search = document.querySelector(".story-directory-search");
  const entries = window.LEAGUE_DATA["player-story"].boys;
  const links = [...document.querySelectorAll(".story-directory-link")];
  return {
    heading: search.querySelector("h2").textContent,
    height: Math.round(search.getBoundingClientRect().height),
    matches: links.length > 0 && links.every((link, index) => {
      const entry = entries[index];
      return link.hash === "#/player-story/" + entry.id && link.querySelector("small").textContent === entry.team;
    }),
  };
})()`);
check("Story directory shows the Boys archive with a compact search", boysStories.heading === "Boys Player Stories" && boysStories.height <= 85 && boysStories.matches, `${boysStories.height}px`);
await evaluate(`Object.defineProperty(navigator.clipboard, "writeText", { configurable: true, value: async (value) => { window.copiedStoryDirectory = value; } }); document.querySelector(".story-directory-controls button").click()`);
await waitFor(`!!window.copiedStoryDirectory`, "copied Story directory link");
check("Story directory copies a share page with the selected division", await evaluate(`window.copiedStoryDirectory === ${JSON.stringify(BASE + "/player-story/?gender=boys")}`));
await evaluate(`delete navigator.clipboard.writeText`);
await evaluate(`(() => {
  const search = document.querySelector("#story-search");
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(search, "楊沁柔");
  search.dispatchEvent(new Event("input", { bubbles: true }));
})()`);
check("Boys directory search excludes a Girls-only player", await evaluate(`!document.querySelector(".story-directory-link")`));
await evaluate(`document.querySelector("#gender-girls").click()`);
await waitFor(`document.querySelector(".story-directory-link strong")?.textContent === "楊沁柔"`, "Girls story search");
check("switching to Girls updates the directory while keeping the search", await evaluate(`document.querySelector(".story-directory-search h2").textContent === "Girls Player Stories" && document.querySelector("#story-search").value === "楊沁柔"`));

// The design's own acceptance test: the layout must not scroll sideways.
const ROUTES = ["/season/33", "/standings", "/teams", "/players", "/games", "/leaders", "/compare/p/17864/15202", "/players/17864", "/teams/1595", "/games/20863", "/player-story", "/player-story/15165"];
const overflows = [];
const missingSpotlights = [];
for (const viewport of [{ w: 1440, h: 1000, m: false, name: "desktop" }, { w: 390, h: 844, m: true, name: "mobile" }]) {
  await setViewport(viewport.w, viewport.h, viewport.m);
  for (const route of ROUTES) {
    await open(route);
    const overflow = await evaluate(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
    if (overflow > 1) overflows.push(`${viewport.name} ${route} +${overflow}px`);
    if (!(await evaluate(`document.querySelector(".story-promo")?.getBoundingClientRect().height >= 44`))) missingSpotlights.push(`${viewport.name} ${route}`);
  }
}
check("no horizontal overflow on any route", overflows.length === 0, overflows.join(", ") || "all " + ROUTES.length + " routes clean");
check("Story spotlight is visible on every checked route", missingSpotlights.length === 0, missingSpotlights.join(", "));

await setViewport(503, 725, true);
const headerGeometry = `(() => {
  const header = document.querySelector(".league-header > header");
  return [header.className, header.querySelector("h1").textContent,
    ...[".brand", ".header-tools", ".gsearch", "#season-select", "#group-select"].map((selector) => {
      const { x, y, width, height } = header.querySelector(selector).getBoundingClientRect();
      return [x, y, width, height];
    })];
})()`;
await open("/standings?season=33&group=16");
const standingsHeader = await evaluate(headerGeometry);
await open("/player-story/15165?season=33&group=16");
check("Story uses the same mobile header as Standings", JSON.stringify(await evaluate(headerGeometry)) === JSON.stringify(standingsHeader));
await evaluate(`document.querySelector(".story-log > summary").click(); document.querySelector("#gender-boys").click()`);
await waitFor(`location.hash.startsWith("#/player-story/15165?") && location.hash.includes("gender=boys")`, "story league scope change");
check("league scope changes keep the same career and open game log", await evaluate(`document.querySelector("#story-player-name").textContent === "楊沁柔" && document.querySelector(".story-log").open`));
await open("/standings?season=33&group=16");

// Sticky header: the players table fits its card on a desktop, so the card must
// stop being a scroll box and the header must follow the window while scrolling.
await setViewport(1440, 1000, false);
await open("/players");
await evaluate("window.scrollTo(0, 0)");
await evaluate("window.scrollTo(0, 800)");
await sleep(250);
const stickyTop = await evaluate(
  `(() => { const th = document.querySelector("#t-players thead th"); return th ? Math.round(th.getBoundingClientRect().top) : null; })()`
);
check("players header sticks to the window while scrolling", stickyTop === 0, `header top ${stickyTop}`);

// Long names must not stretch the name column past the card (a group with long
// English names used to overflow the page once the scroll box was removed).
await setViewport(1440, 1000, false);
await open("/players?season=33&group=11");
await waitFor(`document.querySelector("#group-select")?.value === "11"`, "group 11 picked");
const longNameDesktop = await evaluate(
  `(() => { const t = document.querySelector("#t-players"); return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, wide: [...t.querySelectorAll("a.nm")].filter(a => a.scrollWidth > a.clientWidth + 1).length }; })()`
);
check("long-name group keeps the page width", longNameDesktop.overflow <= 1, `${longNameDesktop.overflow}px overflow`);

await setViewport(390, 844, true);
await open("/players?season=33&group=11");
await waitFor(`document.querySelector("#group-select")?.value === "11"`, "group 11 picked on mobile");
await waitFor(`!!document.querySelector(".table-cols-toggle")`, "group 11 players loaded");
const longNameMobile = await evaluate(
  `(() => { const t = document.querySelector("#t-players"); return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, clamped: [...t.querySelectorAll("a.nm")].filter(a => a.scrollWidth > a.clientWidth + 1).length }; })()`
);
check(
  "long player names are ellipsized on a phone",
  longNameMobile.clamped >= 1 && longNameMobile.overflow <= 1,
  `${longNameMobile.clamped} clamped, ${longNameMobile.overflow}px overflow`
);

// Widening tables keep their card scroll box on a phone (which traps
// `position: sticky`), so SortTable mirrors the header into a fixed strip.
// The strip must sit at the top, line up with the real header, and add no
// horizontal page overflow.
const pinStrip = (tableSel) => `(() => {
  const pin = document.querySelector(".thead-pin.on");
  const table = document.querySelector(${JSON.stringify(tableSel)});
  if (!pin || !table) return { on: false };
  const lefts = (els) => els.map((el) => Math.round(el.getBoundingClientRect().left));
  const pinLefts = lefts([...pin.querySelectorAll("thead th")]);
  const thLefts = lefts([...table.tHead.rows[0].cells]);
  // Border-collapse distributes the column widths with sub-pixel rounding, so
  // "aligned" allows one pixel of drift at the far end of wide tables.
  const aligned =
    pinLefts.length === thLefts.length && Math.max(0, ...pinLefts.map((left, i) => Math.abs(left - thLefts[i]))) <= 1;
  return {
    on: true,
    top: Math.round(pin.getBoundingClientRect().top),
    aligned,
    pinCount: pinLefts.length,
    thCount: thLefts.length,
    delta: Math.round(Math.max(0, ...pinLefts.map((left, i) => Math.abs(left - thLefts[i]))) * 100) / 100,
    pinLefts: pinLefts.slice(0, 3), thLefts: thLefts.slice(0, 3),
    cardScrollLeft: Math.round(table.closest(".card").scrollLeft), pinScrollLeft: Math.round(pin.querySelector(".thead-pin-scroll").scrollLeft),
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
})()`;
await setViewport(390, 844, true);
await open("/players?season=33&group=11");
await waitFor(`document.querySelector("#group-select")?.value === "11"`, "group 11 picked on mobile");
// The phone table defaults to five columns, which fit — the pinned header only
// exists once "Advanced stats" makes the table wider than its card.
await evaluate(`document.querySelector(".table-cols-toggle").click()`);
await waitFor(`document.querySelector(".table-cols-toggle").getAttribute("aria-expanded") === "true"`, "advanced stats open");
await sleep(250);
await evaluate("window.scrollTo(0, 700)");
await sleep(300);
const phonePin = await evaluate(pinStrip("#t-players"));
check("players header pins to the top on a phone", phonePin.on && phonePin.top === 0 && phonePin.aligned && phonePin.overflow <= 1, `top ${phonePin.top}, aligned ${phonePin.aligned} (${phonePin.pinCount}/${phonePin.thCount} cols, ${phonePin.delta}px drift, card ${phonePin.cardScrollLeft}, pin ${phonePin.pinScrollLeft}, ${JSON.stringify(phonePin.pinLefts)} vs ${JSON.stringify(phonePin.thLefts)}), ${phonePin.overflow}px overflow`);

await open("/games/20863");
await waitFor(`!!document.querySelector("#t-box-1595")`, "game box score rendered");
check("mobile game shows a text winner and quarters before the story", await evaluate(`
  document.querySelectorAll(".scoreboard .tcolor strong").length === 1 &&
  document.querySelector(".quarter-table").getBoundingClientRect().bottom < document.querySelector(".story-promo").getBoundingClientRect().top
`));
await evaluate(`document.querySelector('[aria-controls="t-box-1595"]').click()`);
await waitFor(`document.querySelector('[aria-controls="t-box-1595"]').getAttribute("aria-expanded") === "true"`, "full box score open");
await sleep(250);
await evaluate(`window.scrollBy(0, document.querySelector("#t-box-1595 thead").getBoundingClientRect().bottom + 16)`);
await sleep(300);
const gamePin = await evaluate(pinStrip("#t-box-1595"));
check("game box-score header pins to the top on a phone", gamePin.on && gamePin.top === 0 && gamePin.aligned && gamePin.overflow <= 1, `top ${gamePin.top}, aligned ${gamePin.aligned}, ${gamePin.overflow}px overflow`);

// Season picker: on a desktop the label is shortened ("33 · 第33屆驍籃") and the
// box is narrower than the Group box, which keeps the long group names readable.
await setViewport(1440, 1000, false);
await open("/standings");
const pickers = await evaluate(`(() => {
  const s = document.querySelector("#season-select");
  const g = document.querySelector("#group-select");
  return {
    text: s.options[s.selectedIndex].text,
    full: s.title,
    seasonW: Math.round(s.getBoundingClientRect().width),
    groupW: Math.round(g.getBoundingClientRect().width),
  };
})()`);
check("season picker shows the short label", pickers.text === "33 · 第33屆驍籃" && !pickers.text.includes("青少年"), `${pickers.text} (title: ${pickers.full})`);
check("group picker keeps the wider box on desktop", pickers.groupW > pickers.seasonW + 20, `season ${pickers.seasonW}px / group ${pickers.groupW}px`);

// Phone header (owner decision, 2026-10-19): the season and group pickers stay
// visible side by side — no popup — so one selection changes the scope.
await setViewport(390, 844, true);
await open("/standings");
const phoneHeader = await evaluate(`(() => {
  const h = document.querySelector(".topbar");
  const selects = [...document.querySelectorAll(".controls select")];
  const searchBottom = document.querySelector("#global-search").getBoundingClientRect().bottom;
  return {
    height: Math.round(h.getBoundingClientRect().height),
    compact: h.classList.contains("compact"),
    popup: !!document.querySelector("#filter-toggle") || !!document.querySelector("#filter-panel"),
    selects: selects.map((s) => ({
      id: s.id,
      h: Math.round(s.getBoundingClientRect().height),
      w: Math.round(s.getBoundingClientRect().width),
      label: (s.selectedOptions[0] ? s.selectedOptions[0].innerText : "").trim(),
      accessibleName: s.getAttribute("aria-label"),
      gap: s.getBoundingClientRect().top - searchBottom,
    })),
  };
})()`);
check("phone header is compact and under 200 px", phoneHeader.compact && phoneHeader.height <= 200, `${phoneHeader.height}px header`);
check("phone header shows both pickers without a popup",
  !phoneHeader.popup && phoneHeader.selects.length === 2 && phoneHeader.selects.every((s) => s.h >= 44),
  phoneHeader.selects.map((s) => `${s.id} ${s.w}px "${s.label}"`).join(", "));
check("phone group label keeps ‘GIRLS’", /GIRLS/i.test(phoneHeader.selects[1]?.label || ""), phoneHeader.selects[1]?.label || "missing");
check("phone season and group pickers share a caption-free row below search",
  phoneHeader.selects.map((s) => s.accessibleName).join(",") === "Season,Group" &&
  phoneHeader.selects.every((s) => s.gap > 0 && s.gap <= 12) &&
  phoneHeader.selects[0].gap === phoneHeader.selects[1].gap);

// One change applies immediately: no panel, no Apply button.
await evaluate(`(() => {
  const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set;
  const sel = document.querySelector("#group-select");
  set.call(sel, "11");
  sel.dispatchEvent(new Event("change", { bubbles: true }));
})()`);
await waitFor(`/U11/.test(document.querySelector(".eyebrow").innerText)`, "group applies");
check("phone group picker applies on a single change", true, await evaluate(`document.querySelector(".eyebrow").innerText.trim()`));

// ------------------------------------------------ UX audit pass (2026-10-19)
// UX-01 (owner decision, 2026-10-19): the season overview covers EVERY group in
// the season. It is not bound to the header's group picker; group pages are.
await setViewport(390, 844, true);
await open("/season/33");
const overviewPicker = await evaluate(`(() => {
  const season = document.querySelector("#season-select");
  const search = document.querySelector("#global-search").getBoundingClientRect();
  const allGroups = document.querySelector(".all-groups-pill").getBoundingClientRect();
  const rect = season.getBoundingClientRect();
  return { accessible: season.getAttribute("aria-label") === "Season" && !season.labels.length,
    gap: rect.top - search.bottom, aligned: Math.abs(rect.top - allGroups.top) <= 1 };
})()`);
check("overview season picker saves a line and keeps its accessible name", overviewPicker.accessible && overviewPicker.gap <= 12 && overviewPicker.aligned, `${overviewPicker.gap}px below search`);
const scope = await evaluate(`(() => ({
  latest: (document.querySelector(".results")?.innerText || "").replace(/\\s+/g, " "),
  latestGroups: [...new Set([...document.querySelectorAll(".results .gr-group")].map((n) => n.innerText.trim()).filter(Boolean))],
  current: document.querySelectorAll(".season-card[aria-current='true']").length,
  cards: document.querySelectorAll(".season-card").length,
  hero: !!document.querySelector(".scope-head") || !!document.querySelector(".season-stats"),
  pill: (document.querySelector(".all-groups-pill")?.innerText || "").replace(/\\s+/g, " ").trim(),
  groupSelect: !!document.querySelector("#group-select"),
  h2: document.querySelector("#view h2.sr-only")?.innerText.trim() || "",
}))()`);
check("season overview drops the duplicate hero and totals strip", scope.hero === false, `hero ${scope.hero}, ${scope.cards} cards`);
check("season overview keeps an accessible heading", /第33屆驍籃青少年籃球聯賽 overview/.test(scope.h2), scope.h2);
// Which teams happen to sit in the latest eight changes with every result, so
// the check counts the division labels in that list instead of naming teams.
check("season overview mixes results from every group", scope.latestGroups.length >= 2, scope.latestGroups.join(" / ") || scope.latest.slice(0, 90));
check("season overview lists every group without marking one current", scope.cards === 7 && scope.current === 0, `${scope.cards} cards, ${scope.current} current`);
check("phone header names the all-groups scope and hides the group picker", /all groups/i.test(scope.pill) && !scope.groupSelect, scope.pill);

// A result in the list has to say when it started and where it was played, or a
// parent still has to open every game to find out.
const latestMeta = await evaluate(`(() => {
  const rows = [...document.querySelectorAll(".results .game-row")];
  return {
    rows: rows.length,
    lines: rows.map((r) => r.querySelector(".gr-venue")?.innerText.trim() || ""),
  };
})()`);
check("latest results name the tip-off time and court", latestMeta.rows > 0 && latestMeta.lines.every((l) => /\d{1,2}:\d{2}\s(AM|PM)/i.test(l)) && latestMeta.lines.some((l) => /體育館/.test(l)), `${latestMeta.rows} rows · ${latestMeta.lines.slice(0, 3).join(" / ")}`);

// Newest first means by the clock, not by the 12-hour text: as a string
// "02:00 PM" sorts before "09:00 AM", which buried the afternoon game.
const latestKickoffs = await evaluate(`(((window.LEAGUE_DATA || {})["season/33"] || {}).latest_games || []).map((g) => [g.game_date, g.start_time || ""])`);
const clock = (t) => {
  const m = /^(\d{1,2}):(\d{2})\s*(am|pm)$/i.exec(String(t).trim());
  if (!m) return -1;
  return (Number(m[1]) % 12 + (/pm/i.test(m[3]) ? 12 : 0)) * 60 + Number(m[2]);
};
const kickoffOrder = (latestKickoffs || []).every((cur, i, all) => {
  if (i === 0) return true;
  const [prevDate, prevTime] = all[i - 1];
  const [date, time] = cur;
  return date < prevDate || (date === prevDate && clock(time) <= clock(prevTime));
});
check("latest results run newest first by the clock", (latestKickoffs || []).length > 1 && kickoffOrder, (latestKickoffs || []).map(([d, t]) => `${d} ${t}`).join(" / "));

check("overview omits the duplicate upcoming fixtures list", await evaluate('!document.querySelector(".results-column .upcoming")'));

// Desktop: the group picker is replaced by a static marker, so the control can
// never suggest that the overview is filtered.
await setViewport(1440, 1000, false);
await open("/season/33");
const scopeDesk = await evaluate(`({
  groupSelect: !!document.querySelector("#group-select"),
  pill: (document.querySelector(".all-groups-pill")?.innerText || "").trim(),
  meta: (document.querySelector("#meta-line")?.innerText || "").trim(),
})`);
check("desktop overview swaps the group picker for an All groups marker", !scopeDesk.groupSelect && /all groups/i.test(scopeDesk.pill) && /All groups/.test(scopeDesk.meta), `${scopeDesk.pill} / ${scopeDesk.meta}`);
await setViewport(390, 844, true);
await open("/season/33");

// UX-03: groups with no played games must not show a fabricated leader.
// Which groups are still empty moves as fixtures are played, so derive the
// expected counts from the bundle instead of hardcoding them.
const emptyCards = await evaluate(`(() => {
  const data = window.LEAGUE_DATA || {};
  const groups = ((data.meta || {}).groups || []).filter((g) => g.season_id === 33 && /GIRL/i.test(g.name));
  let noGames = 0;
  let noTeams = 0;
  for (const g of groups) {
    const games = data[\`33/\${g.group_id}/games\`] || [];
    const teams = data[\`33/\${g.group_id}/teams\`] || [];
    if (!teams.length) noTeams += 1;
    else if (!games.some((g) => ["completed", "forfeit"].includes(g.status))) noGames += 1;
  }
  return { noGames, noTeams };
})()`);
const cards = await evaluate(`(() => {
  const all = [...document.querySelectorAll(".season-card")];
  const withFakeLeader = all.filter((c) => c.innerText.includes("LEADING TEAM") && /0W · 0L/.test(c.innerText));
  return {
    cards: all.length,
    fakeLeaders: withFakeLeader.length,
    noGames: all.filter((c) => c.innerText.includes("No games played yet")).length,
    noTeams: all.filter((c) => c.innerText.includes("No teams entered yet")).length,
  };
})()`);
check("group cards hide leaders for groups that have not played", cards.fakeLeaders === 0 && cards.noGames === emptyCards.noGames && cards.noTeams === emptyCards.noTeams, `${cards.fakeLeaders} fake leaders, ${cards.noGames}/${emptyCards.noGames} no-games, ${cards.noTeams}/${emptyCards.noTeams} no-teams`);

// UX-02: fixtures without a score are labelled, never rendered as 0 – 0.
// Which division holds a past, unplayed fixture moves as the league reschedules,
// so ask the bundle for one instead of hardcoding a group.
const skippedScope = await evaluate(`(() => {
  const data = window.LEAGUE_DATA || {};
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Hong_Kong" });
  const past = Object.entries(data)
    .filter(([k]) => /^\\d+\\/\\d+\\/games$/.test(k))
    .map(([k, games]) => ({
      season: +k.split("/")[0],
      group: +k.split("/")[1],
      count: (games || []).filter((g) => g.game_date < today && !["completed", "forfeit"].includes(g.status)).length,
    }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.season - a.season || b.count - a.count);
  return past[0] || null;
})()`);
await open(`/games?season=${skippedScope?.season ?? 33}&group=${skippedScope?.group ?? 16}`);
const statuses = await evaluate(`(() => ({
  final: document.querySelectorAll('[data-status="final"]').length,
  skipped: document.querySelectorAll('[data-status="skipped"]').length,
  skippedText: document.querySelector('[data-status="skipped"]')?.innerText.trim(),
  skippedScore: document.querySelector('[data-status="skipped"]')?.closest("tr")?.children[2]?.innerText.trim(),
  pageText: document.querySelector("#view").innerText.replace(/\\s+/g, " "),
  rows: [...document.querySelectorAll("#t-games tbody tr")].map((r) => r.innerText.replace(/\\s+/g, " ")),
}))()`);
check("past fixtures without a score are marked Skipped", skippedScope ? statuses.skipped >= 1 && /^skipped$/i.test(statuses.skippedText || "") : statuses.skipped === 0, `${statuses.skipped} skipped · ${statuses.skippedText}`);
check("no Results pending wording survives anywhere", !/result pending/i.test(statuses.pageText) && !/\\bpending\\b/i.test(statuses.pageText), statuses.pageText.includes("pending") ? "found 'pending'" : "no pending wording");
check("a skipped fixture never shows a 0 score", (skippedScope ? /^—$/.test(statuses.skippedScore || "") : statuses.skipped === 0), `score cell "${statuses.skippedScore}"`);

// UX-03: empty groups explain themselves instead of showing all-zero tables.
// Run these assertions only while the snapshot has a division in this state.
const emptyGroup = await evaluate(`(() => {
  const groups = (window.LEAGUE_DATA || {})["season/33"]?.groups || [];
  return groups.find((g) => /GIRL/i.test(g.name) && g.played === 0 && g.teams > 0)?.group_id ?? null;
})()`);
if (emptyGroup === null) {
  console.log("SKIP  standings and leaders empty states · every registered Girls group has a result");
} else {
  await open(`/standings?season=33&group=${emptyGroup}`);
  const zeroTable = await evaluate(`({ text: document.querySelector("#view").innerText.replace(/\\s+/g, " "), bars: document.querySelectorAll(".bar-row").length })`);
  check("standings explain an empty group instead of a zero chart", zeroTable.text.includes("No games played yet") && zeroTable.bars === 0, `group ${emptyGroup} · ${zeroTable.bars} bar rows`);
  await open(`/leaders?season=33&group=${emptyGroup}`);
  const zeroLeaders = await evaluate(`({ text: document.querySelector("#view").innerText.replace(/\\s+/g, " "), tables: document.querySelectorAll("#view table.data").length })`);
  check("leaders explain an empty group instead of zero tables", zeroLeaders.text.includes("No games played yet") && zeroLeaders.text.includes("View fixtures") && zeroLeaders.tables === 0, `group ${emptyGroup} · ${zeroLeaders.tables} tables`);
}

// UX-04: search ranks the current group first and labels the scope.
await open("/season/33?season=33&group=16");
await evaluate(`(() => {
  const input = document.querySelector("#global-search");
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  set.call(input, "Arouse");
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.focus();
})()`);
await sleep(400);
const search = await evaluate(`(() => ({
  first: document.querySelector("#global-results a")?.getAttribute("href") || "",
  text: (document.querySelector("#global-results")?.innerText || "").replace(/\\s+/g, " "),
  count: document.querySelectorAll("#global-results a").length,
}))()`);
check("search ranks the current group first", search.first.includes("teams/1595"), search.first);
check("search labels result scope and caps the list", /THIS GROUP/i.test(search.text) && /OTHER SEASONS/i.test(search.text) && search.count <= 30, `${search.count} hits`);
await evaluate(`document.querySelector("#global-search").blur()`);

// UX-21 / UX-05: phone tables default to a compact readable column set and can
// be expanded on demand; the disclosure is a full-height tap target.
await open("/players?season=33&group=11");
const phoneCols = await evaluate(`(() => {
  const ths = [...document.querySelectorAll("#t-players thead th")];
  const toggle = document.querySelector(".table-cols-toggle");
  return {
    visible: ths.filter((th) => th.getClientRects().length > 0).length,
    total: ths.length,
    toggleH: toggle ? Math.round(toggle.getBoundingClientRect().height) : 0,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
})()`);
check("phone players table hides optional columns by default", phoneCols.visible >= 4 && phoneCols.visible <= 8 && phoneCols.overflow <= 1, phoneCols.visible + " of " + phoneCols.total + " columns visible");
check("phone column toggle is a 44 px disclosure", phoneCols.toggleH >= 44, phoneCols.toggleH + "px");
await evaluate(`document.querySelector(".table-cols-toggle").click()`);
await waitFor(`document.querySelector("#t-players").closest(".card").classList.contains("scrollable")`, "expanded table becomes scrollable");
check("expanded phone table says that it scrolls", (await evaluate(`(() => { const hint = document.querySelector(".table-scroll-hint"); return !!hint && getComputedStyle(hint).display !== "none" && hint.innerText.includes("Swipe"); })()`)) === true);

// Compact box scores retain EFF and +/- alongside the core stats on phones.
// Check actual player values and the colspan-adjusted footer, not just labels.
for (const w of [320, 375, 390]) {
  await setViewport(w, 844, true);
  await open("/games/21021");
  await waitFor(`!!document.querySelector('#view table[data-compact="box"] tbody tr')`, "compact box score");
  const compactBox = await evaluate(`(() => {
    const visible = (cell) => cell.getClientRects().length > 0;
    const game = Object.entries(window.LEAGUE_DATA).find(([k]) => /\\/games\\/21021$/.test(k))[1];
    const tables = [...document.querySelectorAll('#view table[data-compact="box"]')];
    const signed = (n) => n > 0 ? '+' + n : String(n);
    return tables.map((table) => {
      const tid = Number(table.id.replace('t-box-', ''));
      const source = game.box.filter((b) => b.team_id === tid);
      const ths = [...table.tHead.rows[0].cells];
      const footer = [...table.tFoot.rows[0].cells].filter(visible);
      const rows = [...table.tBodies[0].rows];
      return {
        headers: ths.filter(visible).map((c) => c.textContent.replace(/[▲▼]/g, '').trim()),
        valuesMatch: rows.every((row) => {
          const id = Number(row.querySelector('a').hash.split('/').pop());
          const b = source.find((b) => b.player_id === id);
          return b && row.cells[14].textContent === String(b.eff) && row.cells[15].textContent === signed(b.plus_minus);
        }),
        footerMatch: footer.length === 6 && footer[4].textContent === String(source.reduce((s,b) => s + (b.eff || 0), 0)) && footer[5].textContent === signed(source.reduce((s,b) => s + (b.plus_minus || 0), 0)),
        pageOverflow: document.documentElement.scrollWidth - innerWidth,
        cardOverflow: table.closest('.card').scrollWidth - table.closest('.card').clientWidth,
      };
    });
  })()`);
  check(`collapsed box score keeps EFF and +/- at ${w}px`, compactBox.length === 2 && compactBox.every((t) => t.headers.join(',') === '#,Player,MIN,PTS,REB,AST,EFF,+/−' && t.valuesMatch && t.footerMatch && t.pageOverflow <= 1), JSON.stringify(compactBox));
}
await evaluate(`document.querySelector('[aria-controls^="t-box-"]').click()`);
await sleep(150);
check("full box score still reveals all 16 columns", await evaluate(`[...document.querySelector('#view table[data-compact="box"]').tHead.rows[0].cells].filter((c) => c.getClientRects().length > 0).length === 16`));
await evaluate(`document.querySelector('[aria-controls^="t-box-"]').click()`);
await sleep(150);
check("collapsing restores the eight-column box score", await evaluate(`[...document.querySelector('#view table[data-compact="box"]').tHead.rows[0].cells].filter((c) => c.getClientRects().length > 0).length === 8`));

const expandStandings = async () => {
  await evaluate(`document.querySelector('[aria-controls="t-standings"]').click()`);
  await waitFor('!!document.querySelector("#t-standings.cols-expanded")', "expanded standings");
};
// Keep the core standings on screen and the full table one tap away.
for (const w of [320, 375, 390, 527]) {
  await setViewport(w, 700, true);
  await open(`/standings?season=33&group=${w === 527 ? 16 : 11}`);
  check(`compact standings fit at ${w} px`, await evaluate(`(() => {
    const table = document.querySelector("#t-standings");
    const card = table.closest(".card");
    return [...table.tHead.rows[0].cells].filter(c => c.offsetWidth).map(c => c.textContent).join(",") === "#,Team,W,L,±,Pts" &&
      card.scrollWidth <= card.clientWidth + 1 && [...table.querySelectorAll("a.nm")].every(a => a.scrollWidth <= a.clientWidth + 1);
  })()`));
  await expandStandings();
  const standings = await evaluate(`(() => {
    const table = document.querySelector("#t-standings");
    const card = table.closest(".card");
    return {
      headers: [...table.tHead.rows[0].cells].filter((cell) => cell.getClientRects().length).map((cell) => cell.textContent.trim()).join(","),
      fullRows: [...table.tBodies[0].rows].every((row) => [...row.cells].filter((cell) => cell.getClientRects().length).length === 9),
      toggle: !!card.querySelector(".dashboard-options, .table-cols-toggle"),
      cardOverflow: card.scrollWidth - card.clientWidth,
      pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      localScroll: getComputedStyle(card).overflowX === "auto",
      rowFont: parseFloat(getComputedStyle(table.tBodies[0].rows[0].cells[1]).fontSize),
    };
  })()`);
  check(`full standings are available at ${w} px after expansion`,
    standings.headers === "#,Team,GP,W,L,F,±,Pts,Recent form" && standings.fullRows && standings.toggle &&
    standings.rowFont >= 15 && standings.localScroll && standings.cardOverflow > 1 && standings.pageOverflow <= 1,
    `${standings.headers} / card ${standings.cardOverflow}px / page ${standings.pageOverflow}px`);
  await evaluate(`document.querySelector('[aria-controls="t-standings"]').click()`);
  await waitFor('!!document.querySelector("#t-standings:not(.cols-expanded)")', "compact standings restored");
}

// Teams: same phone budget — PF/PA and the staff columns sit behind the
// "Full stats" disclosure, so the table never scrolls sideways on a phone.
await setViewport(320, 640, true);
await open("/season/33");
await open("/teams?season=33&group=11");
const phoneTeams = await evaluate(`(() => {
  const ths = [...document.querySelectorAll("#t-teams thead th")];
  const card = document.querySelector("#teams-table").closest(".card");
  return {
    visible: ths.filter((th) => th.getClientRects().length > 0).map((th) => th.innerText.trim()),
    total: ths.length,
    cardOverflow: card.scrollWidth - card.clientWidth,
    pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
})()`);
check("phone teams table fits without sideways scroll", phoneTeams.visible.length >= 4 && phoneTeams.visible.length <= 6 && phoneTeams.cardOverflow <= 1 && phoneTeams.pageOverflow <= 1, `${phoneTeams.visible.join(",")} / card ${phoneTeams.cardOverflow}px`);
await evaluate(`document.querySelector(".table-cols-toggle").click()`);
await sleep(150);
const expandedTeams = await evaluate(`(() => { const ths = [...document.querySelectorAll("#t-teams thead th")]; return ths.filter((th) => th.getClientRects().length > 0).length; })()`);
check("phone teams disclosure reveals the full table", expandedTeams === phoneTeams.total, `${expandedTeams}/${phoneTeams.total}`);
await evaluate(`document.querySelector(".table-cols-toggle").click()`);

// aria-sort must describe the active sort both ways.
await setViewport(1440, 1000, false);
await open("/players");
await evaluate(`document.querySelector("#t-players thead th[data-key]").click()`);
await sleep(200);
const ariaSort = await evaluate(`(() => {
  const ths = [...document.querySelectorAll("#t-players thead th")];
  return {
    active: ths.filter((th) => th.getAttribute("aria-sort") === "ascending" || th.getAttribute("aria-sort") === "descending").length,
    none: ths.filter((th) => th.getAttribute("aria-sort") === "none").length,
  };
})()`);
await open("/games");
const gamesOrder = await evaluate(`(() => {
  const rows = [...document.querySelectorAll("#t-games tbody tr")];
  const dates = rows.map((r) => r.querySelector("time")?.getAttribute("datetime") || "");
  return {
    first: dates[0] || "",
    last: dates[dates.length - 1] || "",
    count: dates.length,
    sorted: dates.every((d, i) => i === 0 || dates[i - 1] >= d),
  };
})()`);
check("games are listed newest first", gamesOrder.count > 1 && gamesOrder.sorted && gamesOrder.first >= gamesOrder.last, `${gamesOrder.first} … ${gamesOrder.last}`);

check("sortable headers expose aria-sort", ariaSort.active === 1 && ariaSort.none >= 5, `${ariaSort.active} active / ${ariaSort.none} none`);

// UX-18: comparison content must fit a 320 px phone without panning.
await setViewport(320, 568, true);
await open("/compare/p/17864/15202?season=33&group=16"); // the pair lives in group 16
await waitFor(`!!document.querySelector(".cmp-table")`, "comparison table");
await sleep(150);
const compareNarrow = await evaluate(`(() => {
  const table = document.querySelector(".cmp-table");
  const card = table?.closest(".card");
  const content = card ? card.clientWidth - parseFloat(getComputedStyle(card).paddingLeft) - parseFloat(getComputedStyle(card).paddingRight) : 0;
  return {
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    tableW: table ? Math.round(table.getBoundingClientRect().width) : 0,
    content: Math.round(content),
  };
})()`);
check("comparison fits a 320 px phone", compareNarrow.overflow <= 1 && compareNarrow.tableW <= compareNarrow.content + 1, `${compareNarrow.tableW}px table in ${compareNarrow.content}px card`);

// A season link in the path must move the header pickers with it.
await setViewport(390, 844, true);
await open("/season/31");
check("direct season link updates the header pickers", (await evaluate(`document.querySelector("#season-select").value`)) === "31", await evaluate(`document.querySelector("#season-select").selectedOptions[0].innerText.trim()`));

// UX-21 acceptance: nothing may scroll sideways at the narrowest supported width.
const narrowOverflows = [];
for (const route of ROUTES) {
  await open(route);
  const width = await evaluate(`document.documentElement.scrollWidth - document.documentElement.clientWidth`);
  if (width > 1) narrowOverflows.push(`${route} +${width}px`);
}
check("no horizontal overflow at 320 px", narrowOverflows.length === 0, narrowOverflows.join(", ") || "all " + ROUTES.length + " routes clean");

// ------------------------------------------ Medium UX items (2026-10-19)
// UX-11: sortable headers keep their columnheader semantics (a role="button"
// on <th> would erase them), stay focusable and carry aria-sort.
await setViewport(1440, 1000, false);
await open("/players");
const sortSemantics = await evaluate(`(() => {
  const table = document.querySelector("#t-players");
  const ths = [...table.querySelectorAll("thead th")];
  return {
    buttonRoles: table.querySelectorAll("thead th[role='button']").length,
    scopes: ths.every((th) => th.scope === "col"),
    label: ths[0].getAttribute("aria-label") || "",
    sort: ths[0].getAttribute("aria-sort") || "",
  };
})()`);
check("sort headers keep column semantics", sortSemantics.buttonRoles === 0 && sortSemantics.scopes && /^Sort by /.test(sortSemantics.label) && sortSemantics.sort === "none", `${sortSemantics.label} / ${sortSemantics.sort}`);

// UX-09: percentages keep their percent sign and averages keep one decimal.
const formatting = await evaluate(`(() => {
  const headers = [...document.querySelectorAll("#t-players thead th")].map((th) => th.textContent.replace(/[▲▼]/g, "").trim());
  const col = (name) => headers.indexOf(name);
  const cells = (idx) => [...document.querySelectorAll("#t-players tbody tr")].map((tr) => (tr.children[idx]?.textContent || "").trim());
  const fg = cells(col("FG%"));
  const ppg = cells(col("PPG"));
  const pts = cells(col("PTS"));
  return {
    fg: fg.slice(0, 3),
    ppg: ppg.slice(0, 3),
    pts: pts.slice(0, 3),
    fgOk: fg.length > 0 && fg.every((c) => c === "—" || c.endsWith("%")),
    ppgOk: ppg.length > 0 && ppg.every((c) => c === "—" || (c.includes(".") && c.split(".")[1].length === 1 && !isNaN(Number(c)))),
    ptsOk: pts.length > 0 && pts.every((c) => c === "—" || /^[0-9]+$/.test(c)),
  };
})()`);
check("percentage columns carry a percent sign", formatting.fgOk, formatting.fg.join(" "));
check("per-game averages use one decimal, totals stay whole", formatting.ppgOk && formatting.ptsOk, `PPG ${formatting.ppg.join(" ")} · PTS ${formatting.pts.join(" ")}`);

// UX-07: one native-disclosure stat guide per stats view.
const guideBefore = await evaluate(`(() => { const d = document.querySelector("#view .stat-guide"); return { exists: !!d, open: d ? d.open : false }; })()`);
await evaluate(`(() => { const d = document.querySelector("#view .stat-guide"); d.querySelector("summary").click(); })()`);
await sleep(120);
const guideAfter = await evaluate(`(() => { const d = document.querySelector("#view .stat-guide"); return { open: d.open, text: (d.innerText || "").replace(/\s+/g, " ") }; })()`);
check("stat guide is an expandable disclosure", guideBefore.exists && guideBefore.open === false && guideAfter.open === true);
check("stat guide defines eFG%, TS% and the per-game convention", /eFG%/.test(guideAfter.text) && /TS%/.test(guideAfter.text) && /per game/i.test(guideAfter.text), guideAfter.text.slice(0, 120));

// UX-08: the same measure uses STL/BLK for totals, SPG/BPG for averages.
await setViewport(357, 774, true);
await open("/players/17864");
check("stacked player cards use consistent gaps and four totals in one row", await evaluate(`(() => {
  const cards = [...document.querySelectorAll(".player-stats-grid .card")];
  cards.push(document.querySelector("#t-gamelog").closest(".card"));
  const gaps = cards.slice(1).map((card, i) => card.getBoundingClientRect().top - cards[i].getBoundingClientRect().bottom);
  const chips = [...document.querySelectorAll(".season-totals-summary .q")];
  return gaps.every(gap => gap > 0 && Math.abs(gap - gaps[0]) < 1) &&
    chips.every(chip => chip.offsetTop === chips[0].offsetTop);
})()`));
check("phone game log shows all columns immediately and scrolls inside its card", await evaluate(`(() => {
  const table = document.querySelector("#t-gamelog");
  const card = table.closest(".card");
  const headers = [...table.tHead.rows[0].cells];
  return headers.length === 16 && headers.every(header => header.getBoundingClientRect().width > 0) &&
    !card.querySelector(".table-cols-toggle") && card.scrollWidth > card.clientWidth &&
    document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1;
})()`));
check("player season totals start with four primary stats", await evaluate(`(() => {
  const totals = document.querySelector(".player-season-totals");
  const labels = [...totals.querySelectorAll(".season-totals-summary .q span")].map(label => label.textContent);
  return labels.join(",") === "GP,PTS,REB,AST" && !totals.querySelector("details.season-totals-details").open;
})()`));
await evaluate(`document.querySelector(".season-totals-details summary").click()`);
const detailLabels = await evaluate(`(() => {
  const fullStats = document.querySelector(".season-totals-details");
  const chips = fullStats.open ? [...fullStats.querySelectorAll(".qstrip .q span")].map((s) => s.textContent.trim()) : [];
  const tableHeaders = [...document.querySelectorAll("#view table.data thead th")].map((th) => th.textContent.replace(/[▲▼]/g, "").trim());
  return { chips, tableHeaders };
})()`);
check("player totals label steals/blocks as STL/BLK", detailLabels.chips.includes("STL") && detailLabels.chips.includes("BLK"), detailLabels.chips.join(","));
check("player game log uses STL/BLK", detailLabels.tableHeaders.includes("STL") && detailLabels.tableHeaders.includes("BLK"), detailLabels.tableHeaders.slice(8, 13).join(","));

await open("/games/20863");
const boxHeaders = await evaluate(`([...document.querySelectorAll('#view table.data thead th')].map((th) => th.textContent.replace(/[▲▼]/g, "").trim()))`);
check("box score uses STL/BLK", boxHeaders.includes("STL") && boxHeaders.includes("BLK"), boxHeaders.filter((h) => /ST|BLK/.test(h)).join(","));

// UX-06: the points chart pairs scored/conceded bars and names the pattern.
await setViewport(1440, 1000, false);
await open("/standings");
const chart = await evaluate(`(() => {
  const card = document.querySelector(".pfpa-card");
  const rows = [...card.querySelectorAll(".pfpa-row")];
  const legend = card.querySelector(".pfpa-legend").textContent.split("\\n").map((s) => s.trim()).filter(Boolean).join(" ");
  return {
    title: card.querySelector("h3").textContent.trim(),
    legend,
    rows: rows.length,
    fills: card.querySelectorAll(".pfpa-fill").length,
    emptyRows: card.querySelectorAll(".pfpa-none").length,
    srCaption: (card.querySelector(".sr-only caption") || {}).textContent || "",
    oldBars: document.querySelectorAll(".bar-row").length,
  };
})()`);
check("points chart pairs scored and conceded bars", chart.title === "Points scored vs conceded" && chart.legend.includes("PF points scored") && chart.legend.includes("PA points conceded") && chart.fills % 2 === 0 && chart.fills / 2 + chart.emptyRows === chart.rows && /PF/.test(chart.srCaption) && chart.oldBars === 0, `${chart.rows} rows / ${chart.fills} fills / ${chart.emptyRows} empty`);

// UX-19: a group with no games explains itself instead of showing empty cards.
// Pick a group that still has teams but no games from the bundle, so this keeps
// working as divisions fill in.
const emptyStandingsGroup = await evaluate(`(() => {
  const data = window.LEAGUE_DATA || {};
  const groups = ((data.meta || {}).groups || []).filter((g) => g.season_id === 33 && /GIRL/i.test(g.name));
  for (const g of groups) {
    const games = data[\`33/\${g.group_id}/games\`] || [];
    const teams = data[\`33/\${g.group_id}/teams\`] || [];
    if (teams.length && !games.length) return g.group_id;
  }
  return null;
})()`);
if (emptyStandingsGroup) {
  await open(`/standings?season=33&group=${emptyStandingsGroup}`);
  const emptyStandings = await evaluate(`(() => {
    const empty = document.querySelector("#view .scope-empty");
    return {
      exists: !!empty,
      title: empty ? empty.querySelector(".scope-empty-title").textContent.trim() : "",
      link: empty && empty.querySelector("a") ? empty.querySelector("a").getAttribute("href") : "",
      rows: document.querySelectorAll("#view .pfpa-row").length,
    };
  })()`);
  check("standings with no games explains the empty state", emptyStandings.exists && /no games/i.test(emptyStandings.title) && emptyStandings.link.includes("#/games") && emptyStandings.rows === 0, `g${emptyStandingsGroup} · ${emptyStandings.title}`);
} else {
  check("standings with no games explains the empty state", true, "every group has played — nothing to render");
}

// UX-10: comparison pickers are labelled and options carry team context.
await open("/compare?season=33&group=16");
const cmpLabels = await evaluate(`(() => {
  const sels = [...document.querySelectorAll("#view .compare-pickers select")];
  const opt = (sels[2] ? [...sels[2].options].map((o) => o.textContent.trim()).find((o) => o !== "— choose —") : "") || "";
  return {
    labels: sels.map((s) => (s.labels && s.labels[0] ? s.labels[0].textContent.trim() : "")),
    opt,
    empty: (document.querySelector("#view .cmp-empty") || {}).textContent ? document.querySelector("#view .cmp-empty").textContent.split("\\n").map((s) => s.trim()).filter(Boolean).join(" ") : "",
  };
})()`);
check("comparison pickers are labelled", cmpLabels.labels.join(",") === "Compare,First player,Second player" && cmpLabels.opt.includes("("), cmpLabels.labels.join(","));
check("comparison explains that both sides are required", /Both sides are required/i.test(cmpLabels.empty), cmpLabels.empty.slice(0, 80));

// UX-18: advanced metrics live behind a disclosure that still fits 320 px.
await setViewport(320, 568, true);
await open("/compare/p/17864/15202?season=33&group=16");
const advanced = await evaluate(`(() => {
  const d = document.querySelector("#view details.cmp-advanced");
  const t = d ? d.querySelector("table") : null;
  return {
    exists: !!d,
    closed: d ? !d.open : false,
    tableW: t ? Math.round(t.getBoundingClientRect().width) : 0,
    contentW: d ? Math.round(d.closest(".card").clientWidth) : 0,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  };
})()`);
check("comparison keeps advanced metrics behind a disclosure", advanced.exists && advanced.closed && advanced.tableW > 0 && advanced.tableW <= advanced.contentW + 1 && advanced.overflow === 0, `${advanced.tableW}/${advanced.contentW}px`);
await evaluate(`document.querySelector("#view details.cmp-advanced summary").click()`);
await sleep(150);
const advRows = await evaluate(`document.querySelectorAll("#view details.cmp-advanced table tbody tr").length`);
check("advanced comparison disclosure opens 11 metrics", advRows === 11, `${advRows} rows`);

// UX-17: leaders get a category jump strip that marks the current category.
await setViewport(1440, 1000, false);
await open("/leaders");
const jump = await evaluate(`(() => {
  const chips = [...document.querySelectorAll(".leader-jump .leader-chip")];
  return {
    count: chips.length,
    current: chips.filter((c) => c.getAttribute("aria-current") === "true").length,
    height: chips.length ? Math.round(chips[0].getBoundingClientRect().height) : 0,
    last: chips.length ? chips[chips.length - 1].textContent.trim() : "",
  };
})()`);
check("leaders expose a category jump strip", jump.count === 8 && jump.current === 1 && jump.height >= 32, `${jump.count} chips`);
await evaluate(`document.querySelector(".leader-jump .leader-chip:last-child").click()`);
await sleep(400);
const jumped = await evaluate(`(() => {
  const c = [...document.querySelectorAll(".leader-jump .leader-chip")].find((x) => x.getAttribute("aria-current") === "true");
  return { label: c ? c.textContent.trim() : "", current: document.querySelectorAll(".leader-jump .leader-chip[aria-current='true']").length };
})()`);
check("category chip marks itself after a jump", jumped.current === 1 && jumped.label.length > 0 && jumped.label !== jump.last.replace("✓", "").trim(), jumped.label);

// UX-12/16: six phone nav labels stay readable and unclipped at 320 px.
await setViewport(320, 700, true);
await open("/standings");
const nav = await evaluate(`(() => {
  const labels = [...document.querySelectorAll("#mobile-nav .nav-label")].slice(0, 6).map((el) => ({
    text: el.textContent.trim(),
    size: parseFloat(getComputedStyle(el).fontSize),
    clip: el.scrollWidth - el.clientWidth,
  }));
  return { labels, navH: Math.round(document.querySelector("#mobile-nav").getBoundingClientRect().height) };
})()`);
check("phone nav labels are readable and unclipped", JSON.stringify(nav.labels.map((l) => l.text)) === JSON.stringify(expectedBottomBar) && nav.labels.every((l) => l.size >= 9.5 && l.clip <= 1) && nav.navH <= 70, nav.labels.map((l) => `${l.text} ${l.size}px`).join(" "));

// UX-12: the More tab marks itself while a nested page (teams/players) is open.
await open("/players");
const more = await evaluate(`(() => {
  const details = document.querySelector("#mobile-nav details");
  return {
    current: details ? details.querySelector("summary").getAttribute("aria-current") : null,
    dot: details && details.querySelector(".nav-dot") ? details.querySelector(".nav-dot").dataset.visible : null,
  };
})()`);
check("More marks itself on nested pages", more.current === "page" && more.dot === "true", `aria-current=${more.current} dot=${more.dot}`);

// UX-20: on a phone the search opens a full sheet with a 44 px close.
await open("/standings");
await evaluate(`document.querySelector("#global-search").click()`);
await sleep(320);
const sheet = await evaluate(`(() => {
  const input = document.querySelector("#global-search");
  const wrap = input.closest(".gsearch");
  const close = document.querySelector(".gs-close");
  const r = close ? close.getBoundingClientRect() : { width: 0, height: 0 };
  return {
    surface: wrap.classList.contains("gsearch-surface"),
    expanded: input.getAttribute("aria-expanded"),
    closeW: Math.round(r.width),
    closeH: Math.round(r.height),
  };
})()`);
check("phone search opens a full sheet with a 44 px close", sheet.surface && sheet.expanded === "true" && sheet.closeW >= 44 && sheet.closeH >= 44, `${sheet.closeW}x${sheet.closeH}`);
await evaluate(`(() => {
  const i = document.querySelector("#global-search");
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  set.call(i, "何希言");
  i.dispatchEvent(new Event("input", { bubbles: true }));
})()`);
await sleep(400);
const phoneHits = await evaluate(`(() => {
  const items = [...document.querySelectorAll("#global-results .gs-item")];
  return {
    count: items.length,
    scope: items[0] ? (items[0].querySelector(".gs-scope") || {}).textContent || "" : "",
    sub: items[0] ? (items[0].querySelector(".gs-sub") || {}).textContent || "" : "",
  };
})()`);
check("phone search rows carry their season/group scope", phoneHits.count > 0 && /Season 33/.test(phoneHits.scope), `${phoneHits.count} hits · ${phoneHits.scope.trim()}`);
await evaluate(`(() => {
  const i = document.querySelector("#global-search");
  i.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
})()`);
await sleep(320);
const sheetClosed = await evaluate(`(() => ({
  surface: !!document.querySelector(".gsearch-surface"),
  expanded: document.querySelector("#global-search").getAttribute("aria-expanded"),
}))()`);
check("phone search sheet closes with Escape", !sheetClosed.surface && sheetClosed.expanded === "false", `expanded=${sheetClosed.expanded}`);

await setViewport(503, 725, true);
await open("/player-story/15202?season=33&group=22&gender=boys");
await evaluate(`(() => {
  const input = document.querySelector("#global-search");
  input.click();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "石");
  input.dispatchEvent(new Event("input", { bubbles: true }));
})()`);
await waitFor(`!!document.querySelector('#global-results [data-kind="player"]')`, "cross-division surname results");
const searchFromBoys = await evaluate(`(() => {
  const first = document.querySelector("#global-results a[data-kind]");
  return { kind: first.dataset.kind, section: first.closest(".gs-section-group").querySelector(".gs-section").textContent,
    label: first.querySelector(".gs-label").textContent, href: first.hash };
})()`);
check("Boys search finds 石文嫣 before venue matches", searchFromBoys.kind === "player" && searchFromBoys.section === "Girls players" && searchFromBoys.label === "石文嫣" && searchFromBoys.href.includes("season=33"));
await evaluate(`document.querySelector("#global-results a[data-kind]").click()`);
await waitFor(`document.documentElement.dataset.route === "players/15202"`, "cross-division player profile");
check("cross-division search opens the right player and selects Girls", await evaluate(`document.querySelector(".view-head h2").textContent === "石文嫣" && document.querySelector("#gender-girls").getAttribute("aria-pressed") === "true" && document.querySelector("#group-select").value === "16"`));
const playerToolbar = `(() => {
  const toolbar = document.querySelector(".player-detail-toolbar");
  const actions = [...toolbar.querySelectorAll(".csv-btn")];
  const positions = actions.map((el) => el.getBoundingClientRect());
  const context = toolbar.querySelector(".sub").getBoundingClientRect();
  return {
    labels: actions.map((el) => el.textContent.trim()).join(", "),
    oneActionRow: positions.length === 3 && positions.every((rect) => rect.top === positions[0].top),
    contextBesideActions: context.right <= positions[0].left && context.top >= positions[0].top && context.bottom <= positions[0].bottom,
    consistent: actions.every((el) => {
      const style = getComputedStyle(el);
      return style.textDecorationLine === "none" && style.fontSize === "13px";
    }),
    fits: toolbar.scrollWidth <= toolbar.clientWidth && positions.every((rect) => rect.height >= 44),
  };
})()`;
const phoneToolbar = await evaluate(playerToolbar);
check("player context and all three matching actions fit one row at 503 px", phoneToolbar.oneActionRow && phoneToolbar.contextBesideActions && phoneToolbar.consistent && phoneToolbar.fits, phoneToolbar.labels);
await setViewport(320, 725, true);
const narrowToolbar = await evaluate(playerToolbar);
check("player actions stay together with 44 px targets at 320 px", narrowToolbar.oneActionRow && narrowToolbar.fits, narrowToolbar.labels);

// ------------------------------------------------- review regression checks
await setViewport(1440, 1000, false);

// F1: a player who moved club mid-season has a stats row per team; the roster
// must join the row for the team being viewed, not whichever row came last.
await open("/teams/1515?season=32&group=26");
const dreamsRoster = await evaluate(`(() => {
  const row = [...document.querySelectorAll("#t-roster tbody tr")].find((tr) => tr.innerText.includes("胡靖翹"));
  const lead = [...document.querySelectorAll("#t-leaders tbody tr")].find((tr) => tr.innerText.includes("胡靖翹"));
  return {
    cells: row ? [...row.children].map((td) => td.innerText.trim()) : null,
    leadPts: lead ? lead.children[2].innerText.trim() : null,
  };
})()`);
await open("/teams/1530?season=32&group=26");
const dnaRoster = await evaluate(`(() => {
  const row = [...document.querySelectorAll("#t-roster tbody tr")].find((tr) => tr.innerText.includes("胡靖翹"));
  return row ? [...row.children].map((td) => td.innerText.trim()) : null;
})()`);
check(
  "roster joins stats from the player's own team",
  dreamsRoster.cells?.[4] === "23" && dreamsRoster.cells?.[5] === "11" &&
    dreamsRoster.leadPts === "23" &&
    dnaRoster?.[4] === "7" && dnaRoster?.[5] === "2",
  `Dreams ${dreamsRoster.cells?.[4]}/${dreamsRoster.cells?.[5]} · DNA ${dnaRoster?.[4]}/${dnaRoster?.[5]} · leaders ${dreamsRoster.leadPts}`
);

// F2: FG% / 3P% must sort by the percentages the headers name. The player rows
// ship attempts, not fg_pct/fg3_pct, so the view derives them.
await open("/players?season=32&group=26");
const pctColumn = (index) => evaluate(`(() => {
  const rows = [...document.querySelectorAll("#t-players tbody tr")];
  return rows.map((tr) => (tr.children[${index}] ? tr.children[${index}].innerText.trim() : ""));
})()`);
const toNumbers = (cells) => cells.map((cell) => (cell && cell.endsWith("%") ? parseFloat(cell) : null));
const ordered = (values, direction) => {
  const nums = values.filter((n) => n !== null);
  return nums.every((n, i) => i === 0 || (direction === "desc" ? nums[i - 1] >= n - 1e-9 : nums[i - 1] <= n + 1e-9));
};
const sortBothWays = async (key, index) => {
  await evaluate(`document.querySelector('#t-players th[data-key="${key}"]').click()`);
  await sleep(280);
  const first = toNumbers(await pctColumn(index));
  await evaluate(`document.querySelector('#t-players th[data-key="${key}"]').click()`);
  await sleep(280);
  const second = toNumbers(await pctColumn(index));
  const ok = (ordered(first, "desc") && ordered(second, "asc")) || (ordered(first, "asc") && ordered(second, "desc"));
  return { ok: ok && first.join(",") !== second.join(","), first, second };
};
const fgSort = await sortBothWays("fg_pct", 12);
check("FG% column sorts by the displayed percentage", fgSort.ok, `${fgSort.first.slice(0, 3).join("/")} → ${fgSort.second.slice(0, 3).join("/")}`);
const t3Sort = await sortBothWays("fg3_pct", 13);
check("3P% column sorts by the displayed percentage", t3Sort.ok, `${t3Sort.first.slice(0, 3).join("/")} → ${t3Sort.second.slice(0, 3).join("/")}`);

// F3: Enter on a focused link must follow the link; Enter on a focused row
// still opens the row.
const pressEnter = async () => {
  for (const type of ["keyDown", "keyUp"]) {
    await sess("Input.dispatchKeyEvent", {
      type, key: "Enter", code: "Enter",
      windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13,
    });
  }
  await sleep(400);
};
await open("/players?season=32&group=26");
const linkTarget = await evaluate(`(() => {
  const tr = [...document.querySelectorAll("#t-players tbody tr")].find((row) => row.querySelector('a[href^="#/teams/"]'));
  const a = tr.querySelector('a[href^="#/teams/"]');
  a.focus();
  return { link: a.getAttribute("href"), row: tr.dataset.href };
})()`);
await pressEnter();
const afterLinkEnter = await evaluate("location.hash");
check(
  "Enter on a focused link follows the link, not the row",
  linkTarget.link !== linkTarget.row && afterLinkEnter === linkTarget.link,
  `link ${linkTarget.link} · row ${linkTarget.row} · got ${afterLinkEnter}`
);
await open("/players?season=32&group=26");
const rowTarget = await evaluate(`(() => {
  const tr = document.querySelector("#t-players tbody tr");
  tr.focus();
  return tr.dataset.href;
})()`);
await pressEnter();
const afterRowEnter = await evaluate("location.hash");
check("Enter on a focused row opens the row", afterRowEnter === rowTarget, `${rowTarget} → ${afterRowEnter}`);

// F4: clearing one side of a comparison clears the stale result and URL.
await open("/compare/p/17864/15202?season=33&group=16");
await waitFor(`!!document.querySelector("#cmp-a")`, "comparison pickers");
await evaluate(`(() => {
  const select = document.querySelector("#cmp-a");
  select.value = "";
  select.dispatchEvent(new Event("change", { bubbles: true }));
})()`);
await sleep(400);
const clearedCompare = await evaluate(`(() => ({
  hash: location.hash,
  empty: (document.querySelector("#cmp-result .cmp-empty-body") || {}).innerText || "",
  tables: document.querySelectorAll("#cmp-result table").length,
}))()`);
check(
  "clearing a comparison picker clears the stale result",
  !clearedCompare.hash.includes("17864") && clearedCompare.tables === 0 &&
    /Both sides are required/.test(clearedCompare.empty),
  `${clearedCompare.hash} · tables=${clearedCompare.tables}`
);

// F5: the positional player scope the vanilla dashboard accepted (and README
// documents) must still resolve in the React app.
await open("/players/15376/32/31");
const positional = await evaluate(`(() => {
  const sub = document.querySelector(".view-head .sub");
  const chips = [...document.querySelectorAll(".qstrip .q")].map((q) => q.innerText.replace(/\\s+/g, ""));
  return { hash: location.hash, body: document.body.innerText, sub: sub ? sub.innerText : "", chips };
})()`);
check(
  "legacy positional player link resolves its season+group",
  positional.hash.includes("15376/32/31") && positional.body.includes("陳熹妍") &&
    /season 32/i.test(positional.sub) && positional.chips.includes("43PTS") &&
    !/Not found/i.test(positional.body),
  `${positional.hash} · ${positional.sub} · ${positional.chips.slice(0, 3).join(" ")}`
);

// F9: a forfeit has a recorded score, so the Results table and scoreboard must
// show the W/L instead of "—" and draw colours.
await open("/teams/1598?season=33&group=11");
const forfeitWin = await evaluate(`(() => {
  const row = [...document.querySelectorAll("#t-team-results tbody tr")].find((tr) => (tr.dataset.href || "").includes("20953"));
  return row ? { text: row.children[2].innerText.trim(), cls: row.children[2].className } : null;
})()`);
await open("/teams/1582?season=33&group=11");
const forfeitLoss = await evaluate(`(() => {
  const row = [...document.querySelectorAll("#t-team-results tbody tr")].find((tr) => (tr.dataset.href || "").includes("20953"));
  return row ? { text: row.children[2].innerText.trim(), cls: row.children[2].className } : null;
})()`);
check(
  "forfeit results show the awarded win/loss",
  forfeitWin?.text === "W 20-0" && /winner/.test(forfeitWin?.cls || "") &&
    forfeitLoss?.text === "L 0-20" && /loser/.test(forfeitLoss?.cls || ""),
  `dreams ${forfeitWin?.text} · kidult ${forfeitLoss?.text}`
);
await open("/games/20953?season=33&group=11");
const forfeitScores = await evaluate(`[...document.querySelectorAll(".scoreboard .score")].map((el) => el.className)`);
check(
  "forfeit scoreboard uses win/lose colours",
  forfeitScores.length === 2 && /loser/.test(forfeitScores[0]) && /winner/.test(forfeitScores[1]),
  forfeitScores.join(" | ")
);

// Both h2h rows in CompareView are clickable; the team table must answer the
// keyboard too, not just the player table.
await open("/compare/t/1595/1599?season=33&group=16");
const teamH2H = await evaluate(`(() => {
  const tr = document.querySelector('#cmp-result tr[data-href^="#/games/"]');
  if (!tr) return null;
  tr.focus();
  return tr.dataset.href;
})()`);
await pressEnter();
const teamH2HHit = await evaluate("location.hash");
check(
  "Enter on a focused team comparison row opens its game",
  teamH2H !== null && teamH2HHit === teamH2H,
  `${teamH2H} → ${teamH2HHit}`
);

await setViewport(320, 725, true);
await open("/standings?season=33&group=16");
await evaluate(`document.querySelector("#language-toggle").click()`);
await waitFor(`document.documentElement.lang === "zh-Hant"`, "Traditional Chinese");
check("language changes in place and localizes headings, controls and title", await evaluate(`(() => (
  location.hash === "#/standings?season=33&group=16" &&
  document.querySelector(".view-head h2").textContent === "積分榜" &&
  document.querySelector("#group-select").selectedOptions[0].textContent === "女子 U13" &&
  document.querySelector("#global-search").placeholder === "球員、球隊、賽事…" &&
  document.title.includes("驍籃聯賽數據平台")
))()`));
await sess("Page.reload");
await waitFor(`document.documentElement.lang === "zh-Hant" && document.querySelector(".view-head h2")?.textContent === "積分榜"`, "persisted Traditional Chinese");
check("Traditional Chinese persists after reload", await evaluate(`localStorage.getItem("courtside-language") === "zh-Hant"`));

const translatedRoutes = [
  ["/season/33", "最新賽果"], ["/standings", "小組積分榜"], ["/teams", "球隊"],
  ["/players", "球員數據"], ["/games", "賽事"], ["/leaders", "數據榜"],
  ["/compare/p/17864/15202", "主要數據"], ["/players/17864", "本屆總數"],
  ["/teams/1595", "本屆戰績"], ["/games/20863", "最佳表現"],
  ["/player-story", "女子組球員故事"], ["/player-story/15202", "精彩時刻"],
];
const translatedIssues = [];
for (const width of [320, 527, 1440]) {
  await setViewport(width, 844, width < 768);
  for (const [route, heading] of translatedRoutes) {
    await open(route);
    const view = await evaluate(`({
      text: document.querySelector("#view").innerText,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    })`);
    if (!view.text.includes(heading) || view.overflow > 1) translatedIssues.push(`${width}px ${route} ${view.overflow}px overflow`);
  }
}
check("Traditional Chinese renders on every dashboard route at three widths", !translatedIssues.length,
  translatedIssues.join(", ") || `${translatedRoutes.length * 3} route and width combinations`);
await evaluate(`document.querySelector(".story-toolbar button").click()`);
check("the Story poster preview uses the selected language", await evaluate(`document.querySelector(".story-poster-dialog[open] h2").textContent === "分享故事海報" && document.querySelector(".story-poster-dialog > button").textContent.trim() === "下載 PNG"`));
await evaluate(`document.querySelector(".story-poster-dialog form button").click(); document.querySelector("#language-toggle").click()`);
await waitFor(`document.documentElement.lang === "en"`, "English restored");
check("English can be restored without leaving the story", await evaluate(`location.hash === "#/player-story/15202" && document.querySelector("#story-moments-title").textContent === "Memorable Moments"`));

await setViewport(320, 725, true);
const wrappedDirectoryTitles = [];
for (const language of ["en", "zh-Hant"]) {
  if (language === "zh-Hant") {
    await evaluate(`document.querySelector("#language-toggle").click()`);
    await waitFor(`document.documentElement.lang === "zh-Hant"`, "Traditional Chinese");
  }
  for (const gender of ["girls", "boys"]) {
    await open(`/player-story?gender=${gender}`);
    const fits = await evaluate(`(() => {
      const row = document.querySelector(".story-directory-search .story-section-title");
      const [title, count] = row.children;
      const text = document.createRange();
      text.selectNodeContents(title);
      const lines = text.getClientRects();
      const countBounds = count.getBoundingClientRect();
      return lines.length === 1 && lines[0].right <= countBounds.left &&
        countBounds.right <= row.getBoundingClientRect().right + 1;
    })()`);
    if (!fits) wrappedDirectoryTitles.push(`${language}/${gender}`);
  }
}
check("Story directory headings fit beside the count at 320 px in both languages", !wrappedDirectoryTitles.length,
  wrappedDirectoryTitles.join(", "));

await evaluate('document.querySelector("#language-toggle").click()');
await waitFor('document.documentElement.lang === "en"', "English restored for feature checks");
await open("/standings?season=33&group=16");
await expandStandings();
const form = await evaluate(`(() => {
  const table = document.querySelector("#t-standings");
  const card = table.closest(".card");
  const links = [...table.querySelectorAll(".recent-form-result")];
  const heights = [...table.tBodies[0].rows].map(row => row.getBoundingClientRect().height);
  const [rank, team] = table.tBodies[0].rows[0].cells;
  const last = table.tBodies[0].rows[0].cells[8];
  const rankStart = rank.getBoundingClientRect().left;
  const teamStart = team.getBoundingClientRect().left;
  card.scrollLeft = card.scrollWidth;
  return {
    pinned: card.scrollLeft > 0 && Math.abs(rank.getBoundingClientRect().left - rankStart) < 1 &&
      Math.abs(team.getBoundingClientRect().left - teamStart) < 1,
    formVisible: last.getBoundingClientRect().right <= card.getBoundingClientRect().right + 1,
    links: links.map(link => [link.textContent, link.getAttribute("href")]),
    heights,
  };
})()`);
check("recent form scrolls into view with rank and team pinned", form.pinned && form.formVisible);
check("recent form links to game results",
  form.links.some(([letter, href]) => letter === "W" && href === "#/games/20863") &&
  form.links.some(([letter, href]) => letter === "L" && href === "#/games/20863"));
check("recent form rows stay compact and equal with or without results",
  form.heights.length > 1 && Math.max(...form.heights) <= 42 &&
  Math.max(...form.heights) - Math.min(...form.heights) < 1,
  form.heights.map(height => height.toFixed(1)).join(", ") + " px");

await open("/players/15202?season=33&group=16");
check("player profile uses a consistent heading and action scale", await evaluate(`(() => {
  const fontSize = selector => getComputedStyle(document.querySelector(selector)).fontSize;
  const headings = [...document.querySelectorAll("#view .card h3")];
  return headings.every(heading => getComputedStyle(heading).fontSize === "18px") &&
    fontSize(".player-profile-heading h2") === "24px" &&
    fontSize(".player-profile-back") === fontSize(".player-detail-actions .csv-btn");
})()`));
check("player radar uses the larger plot and readable legend at 320 px", await evaluate(`(() => {
  const radar = document.querySelector(".player-radar .radar");
  const label = radar.querySelector(".chart-label");
  const ratio = radar.getBoundingClientRect().width / radar.viewBox.baseVal.width;
  return radar.viewBox.baseVal.width === 300 && parseFloat(getComputedStyle(label).fontSize) * ratio >= 11 &&
    radar.getAttribute("aria-label").includes("Group average: PTS") &&
    document.querySelectorAll(".player-radar-legend li").length === 2;
})()`));
await evaluate('document.querySelector(".season-totals-details summary").click()');
check("shooting breakdown shows three rates and counts at 320 px", await evaluate(`(() => {
  const stats = document.querySelector(".shooting-breakdown");
  return stats.querySelectorAll("li").length === 3 &&
    [...stats.querySelectorAll("li")].every(row => /\\d+\\/\\d+/.test(row.textContent) && /%|—/.test(row.textContent)) &&
    stats.scrollWidth <= stats.clientWidth + 1;
})()`));

await open("/games/20863");
await evaluate(`window.recordedActions = []; window.posthog.capture = (name, props) => {
  if (!name.startsWith("$")) window.recordedActions.push([name, props.entity_type, props.entity_id, props.action]);
}`);
async function checkCard(label, expected) {
  await evaluate('document.querySelector(".preview-card").click()');
  await waitFor('!!document.querySelector(".share-card[open] .download-card:enabled")', label + " PNG ready");
  check(label + " tracks download and WhatsApp intent", await evaluate(`(() => {
    const link = document.querySelector(".whatsapp-link");
    link.addEventListener("click", event => event.preventDefault(), { once: true });
    link.click();
    const original = HTMLAnchorElement.prototype.click;
    try {
      HTMLAnchorElement.prototype.click = () => {};
      document.querySelector(".download-card").click();
    } finally { HTMLAnchorElement.prototype.click = original; }
    const [share, download] = window.recordedActions.slice(-2);
    return share[0] === "whatsapp_clicked" && download[0] === "card_downloaded" &&
      new URL(link.href).searchParams.get("text").endsWith("/" + share[1] + "s/" + share[2] + "/");
  })()`));
  const summary = await evaluate('document.querySelector(".share-card canvas").getAttribute("aria-label")');
  check(label + " contains the recorded statistics", summary.includes(expected), summary);
  await evaluate('document.querySelector(".share-card .card-head button").click()');
}
await evaluate('document.querySelector(".box-stories summary").click()');
await evaluate(`document.querySelector('.box-stories[open] a[href^="#/player-story/15202?"]').click()`);
await waitFor('!!document.querySelector("#story-player-name")', "box score story");
check("game roster opens the selected player story", await evaluate('document.querySelector("#story-player-name").textContent === "石文嫣"'));
await open("/games/20863");
await checkCard("Scorecard", "Arouse U13 · 47 · 永青U13 · 26");
check("series uses the home perspective and scoped comparison", await evaluate(`
  document.querySelector(".game-series [aria-current] b").textContent === "W 47-26" &&
  document.querySelector(".game-series .row-link").hash.startsWith("#/compare/t/1595/1599?season=33&group=16")`));
await open("/teams/1595");
check("team form links to games", await evaluate(`!!document.querySelector('.team-form a[href="#/games/20863"]')`));
await open("/players/15202?season=33&group=16");
await checkCard("Player card", "PTS · 28");
await evaluate(`document.querySelector(".form-picker button:nth-child(2)").click()`);
await waitFor('document.querySelector(".form-picker button:nth-child(2)").ariaPressed === "true"', "rebound trend");
check("rebound trend links to the right game", await evaluate(`document.querySelector('.form-values a[href="#/games/20863"] b').textContent === "7"`));
await evaluate('document.querySelector(".follow-player").click()');
check("player favourite records the add action", await evaluate(`window.recordedActions.at(-1).join() === "favourite_changed,player,15202,add"`));
await open("/season/33");
await sess("Page.reload");
await waitFor('!!document.querySelector(".saved-player .row-link")', "player favourite after reload");
check("recent and favourite links preserve player scope", await evaluate(
  '[...document.querySelectorAll(".profile-links a")].filter(a => a.hash === "#/players/15202?season=33&group=16").length === 2'
));
check("favourites link to scoped player stories", await evaluate(`document.querySelector(".saved-story").hash === "#/player-story/15202?season=33&group=16"`));
await evaluate('document.querySelector(".saved-player .row-link").click()');
await waitFor('document.querySelector(".follow-player")?.getAttribute("aria-pressed") === "true"', "saved player");
await evaluate('document.querySelector(".follow-player").click()');
await open("/season/33");
await evaluate('document.querySelector(".my-teams > button").click()');
await waitFor('document.activeElement?.id === "my-teams-search"', "team finder opens with focus");
await evaluate(`(() => {
  const input = document.querySelector("#my-teams-search");
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "Arouse");
  input.dispatchEvent(new Event("input", { bubbles: true }));
})()`);
const teamMatch = '.my-teams-search-result[href^="#/teams/1595?"]';
await waitFor(`!!document.querySelector('${teamMatch}')`, "Arouse in the team finder");
await evaluate(`document.querySelector('${teamMatch}').click()`);
await waitFor('document.querySelector(".follow-team")?.getAttribute("aria-pressed") === "false"', "team follow action");
await evaluate(`window.posthog.capture = (name, props) => { if (name === "favourite_changed") window.teamAction = props; }`);
await evaluate('document.querySelector(".follow-team").click()');
check("team favourite records the add action", await evaluate('window.teamAction?.entity_type === "team" && window.teamAction.entity_id === 1595 && window.teamAction.action === "add"'));
check("team finder leads to a follow action that saves the team", await evaluate(
  'document.querySelector(".follow-team").getAttribute("aria-pressed") === "true" && JSON.parse(localStorage.getItem("courtside-followed-teams"))[0].id === 1595'
));
await open("/season/33");
await sess("Page.reload");
await waitFor('!!document.querySelector(".my-teams-row")', "saved team after reload");
check("saved team survives refresh and shows its game", await evaluate(`(() => {
  const row = document.querySelector(".my-teams-row");
  return row.href.includes("#/teams/1595?") && row.textContent.includes("Arouse U13") &&
    /Latest result|Next game/.test(row.textContent);
})()`));
await evaluate('document.querySelector(".my-teams > .my-teams-heading button").click()');
await evaluate('document.querySelector(".my-teams-managed-row button").click()');
await waitFor('!!document.querySelector(".my-teams-undo")', "undo removal");
check("Manage removes a saved team and Undo restores it", await evaluate(`(() => {
  const dialog = document.querySelector(".my-teams-dialog");
  const removed = dialog.open && !document.querySelector(".my-teams-row") && JSON.parse(localStorage.getItem("courtside-followed-teams")).length === 0;
  dialog.querySelector(".my-teams-undo button").click();
  return removed;
})()`));
await waitFor('!!document.querySelector(".my-teams-row") && !!document.querySelector(".my-teams-managed-row")', "saved team restored");
await evaluate('document.querySelector(".my-teams-close").click(); document.querySelector(".my-teams-row").click()');
await waitFor('document.querySelector(".follow-team")?.getAttribute("aria-pressed") === "true"', "saved team page");
await evaluate('document.querySelector(".follow-team").click()');
await open("/season/33");
check("unfollowing from the team page returns My teams to its empty state", await evaluate(
  '!document.querySelector(".my-teams-row") && !!document.querySelector(".my-teams > button")'
));

await open("/standings?season=33&group=16");

await evaluate(`(() => {
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const saturday = new Date(today + "T00:00:00Z");
  saturday.setUTCDate(saturday.getUTCDate() + (saturday.getUTCDay() ? 6 - saturday.getUTCDay() : -1));
  const sunday = new Date(saturday.getTime() + 86400000);
  const games = window.LEAGUE_DATA["33/16/games"];
  const fixture = { ...games[0], status: "scheduled", home_score: null, away_score: null };
  games.push(
    { ...fixture, event_id: 920801, game_date: saturday.toISOString().slice(0, 10) },
    { ...fixture, event_id: 920802, game_date: sunday.toISOString().slice(0, 10), venue: null }
  );
})()`);
await open("/season/33");
const saturdayFixture = await evaluate('!!document.querySelector(\'.weekend-fixtures a[href="#/games/920801"]\')');
await evaluate('document.querySelector(".weekend-fixtures button:nth-child(2)").click()');
check("weekend fixtures switch dates and keep game links", saturdayFixture && await evaluate(`(() => {
  const card = document.querySelector(".weekend-fixtures");
  return card.querySelector("button:nth-child(2)").getAttribute("aria-pressed") === "true" &&
    !!card.querySelector('a[href="#/games/920802"]') && !card.querySelector('a[href="#/games/920801"]') &&
    card.scrollWidth <= card.clientWidth + 1 &&
    card.querySelector('a[href="#/games/920802"] .gr-venue').textContent === "Venue TBC" &&
    [...card.querySelectorAll(".weekend-fixture")].every(row => row.querySelector(".gr-venue").textContent.trim());
})()`));

await setViewport(320, 725, true);
await open("/leaders?season=33&group=16");
await evaluate('document.querySelector(".leaders-mode button:nth-child(2)").click()');
await waitFor('!!document.querySelector(".records-table a")', "single-game records load");
check("record categories match the season leader order", await evaluate(`[...document.querySelectorAll(".single-game-records .leader-chip")].map(button => button.dataset.category).join(",") === "mvp,pts,ast,reb,fg3,blk,ft,stl"`));
check("single-game records rank individual games and link to box scores", await evaluate(`(() => {
  const links = [...document.querySelectorAll(".records-table a")];
  const values = links.map(a => Number(a.closest("tr").cells[4].textContent));
  const names = links.map(a => a.textContent);
  return new Set(names).size === names.length && links.length > 1 &&
    values.every((value, i) => value > 0 && (!i || value <= values[i - 1])) &&
    links.every(a => a.getAttribute("href").startsWith("#/games/")) &&
    document.documentElement.scrollWidth <= 321;
})()`));
await evaluate('document.querySelector(".single-game-records .leader-chip:nth-child(3)").click()');
check("records can switch to assists", await evaluate('document.querySelector(".single-game-records h3").textContent === "Assists in one game"'));
await evaluate('document.querySelector(".leaders-mode button").click()');
check("records can return to the season leaderboards", await evaluate('!!document.querySelector(".leader-jump")'));

// The shootout starts from a recorded score, then keeps its own round state.
await open("/games?season=33&group=16");
await evaluate(`document.querySelector('a[href="#/arcade?season=33&group=16"]').click()`);
await waitFor('!!document.querySelector(".arcade-action")', "mobile shootout");
check("shootout opens from mobile Games with the original league score", await evaluate(`(() => {
  const select = document.querySelector(".arcade-picker select");
  const game = window.LEAGUE_DATA["33/16/games"].find((g) => g.event_id === +select.value);
  const board = [...document.querySelectorAll(".arcade-scoreboard strong")].map((cell) => +cell.textContent);
  return game?.status === "completed" &&
    board[0] === Math.min(game.home_score, game.away_score) &&
    board[1] === Math.max(game.home_score, game.away_score) + 1 &&
    board[2] === board[1] - 1 &&
    document.querySelector(".arcade-original a").hash === "#/games/" + game.event_id &&
    document.documentElement.scrollWidth <= 321;
})()`));

await evaluate(`(() => {
  const select = document.querySelector(".arcade-picker select");
  select.value = "";
  select.dispatchEvent(new Event("change", { bubbles: true }));
})()`);
const shootButton = 'document.querySelector(".arcade-action")';
await waitFor(`${shootButton}.textContent === "Start shootout" && +document.querySelector("[data-arcade-score]").textContent === 0`, "practice reset");
for (let attempt = 0; attempt < 5; attempt++) {
  await evaluate(`${shootButton}.click()`);
  // Click in the same browser task that observes the marker, away from the zone edges.
  await waitFor(`(() => {
    const needle = document.querySelector(".arcade-needle");
    const position = parseFloat(needle?.style.left);
    const timed = ${attempt === 0} ? position < 20 : position > 46 && position < 54;
    if (!timed) return false;
    ${shootButton}.click();
    return true;
  })()`, "time the practice shot");
  await waitFor(`${shootButton}.textContent === ${JSON.stringify(attempt === 4 ? "Play again" : "Next shot")}`, "complete the shot");
}
check("shootout scores makes and misses and completes a five-shot round", await evaluate(`(() => {
  const results = [...document.querySelectorAll(".arcade-attempts li > span[aria-hidden]")].map((item) => item.textContent);
  return results.join("") === "×✓✓✓✓" && +document.querySelector("[data-arcade-score]").textContent === 11 &&
    document.querySelector(".arcade-status").textContent.includes("Target reached!");
})()`));
await evaluate(`${shootButton}.click()`);
check("replaying starts a fresh round", await evaluate(`${shootButton}.textContent === "Shoot" && +document.querySelector("[data-arcade-score]").textContent === 0`));

// Box Score Hero uses the selected division's real game and player details.
await open("/games?season=33&group=16");
await evaluate(`document.querySelector('a[href="#/box-score-hero?season=33&group=16"]').click()`);
await waitFor('!!document.querySelector(".hero-challenge-ready button")', "mobile box score challenge");
await evaluate('document.querySelector(".hero-challenge-ready button").click()');
await waitFor('document.querySelectorAll(".hero-challenge-answers button").length === 4', "four recorded players");
await evaluate('document.querySelector(".hero-challenge-hint").click()');
await evaluate('document.querySelector(".hero-challenge-hint").click()');
await evaluate(`(() => {
  const teamClue = document.querySelector(".hero-challenge-team").textContent;
  const candidates = [...document.querySelectorAll(".hero-challenge-answers button")];
  const match = candidates.find(button => {
    const option = button.querySelector("small:last-child").textContent.split(" · #");
    return option.length === 2 && teamClue === "Team: " + option[0] + " · Jersey #" + option[1];
  });
  match.click();
})()`);
check("both optional hints identify a real player and award one point", await evaluate(`(() => {
  const reveal = document.querySelector(".hero-challenge-result");
  const gameId = reveal.querySelector('a[href^="#/games/"]').hash.match(/games\\/(\\d+)/)[1];
  const playerId = reveal.querySelector('a[href^="#/players/"]').hash.match(/players\\/(\\d+)/)[1];
  const game = window.LEAGUE_DATA["33/16/games/" + gameId];
  const player = game.box.find((row) => row.player_id === +playerId);
  const season = window.LEAGUE_DATA["33/16/players"].find((row) => row.player_id === +playerId);
  const averages = document.querySelector('.hero-challenge-answers button[data-outcome="correct"] small').textContent;
  const shown = [...document.querySelectorAll(".hero-challenge-stats dd")].map((cell) => +cell.textContent);
  return reveal.querySelector("strong").textContent === "Correct · +1" &&
    averages === [season.ppg, season.rpg, season.apg].map((value, i) => Number(value).toFixed(1) + " " + ["PPG", "RPG", "APG"][i]).join(" · ") &&
    shown.join(",") === [player.pts, player.tot_reb, player.ast, player.stl, player.blk].join(",") &&
    document.documentElement.scrollWidth <= 321;
})()`));
const quizGames = [];
for (let round = 0; round < 5; round++) {
  if (round > 0) await evaluate('document.querySelector(".hero-challenge-answers button").click()');
  quizGames.push(await evaluate(`document.querySelector('.hero-challenge-result a[href^="#/games/"]').hash`));
  await evaluate('document.querySelector(".hero-challenge-feedback .hero-challenge-action").click()');
}
check("quiz spans five different real games and offers a fresh session", new Set(quizGames).size === 5 &&
  await evaluate('document.querySelector(".hero-challenge-complete small").textContent.trim() === "/ 15"'));
await evaluate('document.querySelector(".hero-challenge-complete button").click()');
check("quiz replay resets clues, score and streak", await evaluate(`(() => {
  const hud = document.querySelector(".hero-challenge-hud");
  return hud.firstElementChild.textContent === "Round 1 of 5" &&
    [...hud.querySelectorAll("strong")].every((number) => number.textContent === "0") &&
    document.querySelector(".hero-challenge-hint").textContent === "Reveal team (−1 pt)";
})()`));

check("no uncaught page exceptions", pageErrors.length === 0, pageErrors.join(" | ").slice(0, 400));

await close();
finish();
