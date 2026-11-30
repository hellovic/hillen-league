/** Division regressions and the shorter scheduled-refresh smoke checks. */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { reporter, sleep, startBrowser } from "./browser.mjs";

const EVIDENCE = process.env.VERIFY_EVIDENCE_DIR;
if (EVIDENCE) mkdirSync(EVIDENCE, { recursive: true });
const { base: BASE, sess, evaluate, waitFor, setViewport, open, pageErrors, close } = await startBrowser();
const { results, check, finish } = reporter();

async function click(gender) {
  await evaluate(`document.querySelector('#gender-${gender}').click()`);
  await waitFor(`document.querySelector('#gender-${gender}').getAttribute('aria-pressed') === 'true'
    && document.documentElement.dataset.renderedHash === location.hash`, `selected ${gender}`);
}

async function scoped(gender, expectedCards) {
  const girls = gender === "girls";
  const label = girls ? "Girls" : "Boys";
  const info = await evaluate(`(() => {
    const data = window.LEAGUE_DATA;
    const matchIds = data.meta.groups.filter(g => /GIRL/i.test(g.name) === ${girls})
      .flatMap(g => data[[g.season_id, g.group_id, 'games'].join('/')] || [])
      .map(game => game.event_id);
    const text = selector => [...document.querySelectorAll(selector)].map(node => node.textContent);
    return {
      cards: text('.season-card h3'),
      latest: text('.results .gr-group'),
      upcoming: text('.weekend-fixtures .gr-group'),
      footer: document.querySelector('#foot-counts').textContent,
      games: new Set(matchIds).size,
    };
  })()`);
  check(`${gender} overview card count`, info.cards.length === expectedCards, String(info.cards.length));
  check(`${gender} cards do not mix`, info.cards.every(name => /Girl/i.test(name) === girls));
  check(`${gender} results do not mix`, info.latest.every(name => name.startsWith(label)));
  check(`${gender} fixtures do not mix`, info.upcoming.every(name => name.startsWith(label)));
  check(`${gender} scoped footer`, info.footer.includes(`${info.games} games`), info.footer);
}
if (process.argv.includes("--refresh-smoke")) {
  for (const [gender, girls] of [["girls", true], ["boys", false]]) {
    await open('/season/33?gender=' + gender);
    const fixture = await evaluate(`(() => {
        const data = window.LEAGUE_DATA;
        for (const group of data.meta.groups) {
          if (group.season_id !== 33 || /GIRL/i.test(group.name) !== ${girls}) continue;
          const prefix = '33/' + group.group_id;
          const game = (data[prefix + '/games'] || []).find(row => row.status === 'completed');
          if (game && data[prefix + '/standings']?.length) return [group.group_id, game.event_id];
        }
        return null;
      })()`);
    if (!fixture) throw new Error("No completed game with standings for " + gender);
    const [group, event] = fixture;
    const scope = `?season=33&group=${group}&gender=${gender}`;
    await open('/games' + scope);
    await waitFor(`!!document.querySelector('#t-games tbody tr')`, gender + ' fixtures');
    await open('/standings' + scope);
    await waitFor(`!!document.querySelector('#view table tbody tr')`, gender + ' standings');
    await open('/games/' + event + scope);
    await waitFor(`!!document.querySelector('[id^=box-tbl-]')`, gender + ' box score');
    check(gender + ' fixtures, standings and box score render', await evaluate(
      `document.querySelector('#gender-${gender}').getAttribute('aria-pressed') === 'true'`));
  }
  check('no page exceptions', pageErrors.length === 0, pageErrors.join(';'));
  await close();
  finish();
  process.exit();
}
await sess('Network.enable');await sess('Network.setBlockedURLs',{urls:['*data/33-5-players.json*']});await open('/players?season=33&group=5&gender=boys');check('lazy player list failure shows retry',await evaluate(`!!document.querySelector('#view [role=alert] button')`));await sess('Network.setBlockedURLs',{urls:[]});await evaluate(`document.querySelector('#view [role=alert] button').click()`);await waitFor(`!!document.querySelector('#t-players tbody tr')`,'list retry');check('lazy player list retry restores rows',await evaluate(`document.querySelectorAll('#t-players tbody tr').length>0`));await sess('Page.navigate',{url:BASE+'/'});await waitFor(`document.querySelectorAll('.season-card').length===7`,'default Girls');
await setViewport(1440,1000,false);await open('/season/33');check('Girls is the default',await evaluate(`document.querySelector('#gender-girls').getAttribute('aria-pressed')==='true'`));await scoped('girls',7);
check('switch left of theme',await evaluate(`document.querySelector('.gender-switch').getBoundingClientRect().right<=document.querySelector('#theme-toggle').getBoundingClientRect().left`));
await click('boys');await scoped('boys',30);check('Boys URL survives reload',await evaluate(`location.hash.includes('gender=boys')`));await evaluate(`window.__scopeReloadPending=true`);await sess('Page.reload');await waitFor(`!window.__scopeReloadPending && document.querySelectorAll('.season-card').length===30 && !!document.querySelector('#gender-boys')`,'Boys reload');check('Boys selected after reload',await evaluate(`document.querySelector('#gender-boys').getAttribute('aria-pressed')==='true'`));
check('Boys seasons only include available data',await evaluate(`[...document.querySelector('#season-select').options].map(x=>x.value).join(',')==='33'`));
await open('/standings?season=33&group=3&gender=boys');check('Boys picker has 30 groups',await evaluate(`document.querySelector('#group-select').options.length===30`));check('Boys picker excludes Girls',await evaluate(`[...document.querySelector('#group-select').options].every(x=>!/GIRL/i.test(x.textContent))`));
await evaluate(`(()=>{const i=document.querySelector('#global-search');i.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'DNA');i.dispatchEvent(new Event('input',{bubbles:true}));})()`);await waitFor(`document.querySelectorAll('#global-results a[data-kind]').length>0`,'search boys');check('Boys search keeps teams and games in Boys',await evaluate(`(() => { const scopes = [...document.querySelectorAll('#global-results a:not([data-kind=player]) .gs-scope')]; return scopes.length > 0 && scopes.every(x => !/GIRL/i.test(x.textContent)); })()`));
const searchResult = await evaluate(`(() => {
  const link = document.querySelector('#global-results a[data-kind]');
  link.click();
  return link.hash;
})()`);
await waitFor(`document.documentElement.dataset.renderedHash === ${JSON.stringify(searchResult)}`, "Boys search destination");
check("Boys search selection preserves Boys", await evaluate(`document.querySelector('#gender-boys').getAttribute('aria-pressed') === 'true'`));
await open('/standings?season=33&group=3&gender=boys');await click('girls');check('switch clears search',await evaluate(`document.querySelector('#global-search').value==='' && !document.querySelector('#global-results a[data-kind]')`));check('Girls picker stays separate',await evaluate(`document.querySelector('#group-select').options.length===7 && [...document.querySelector('#group-select').options].every(x=>/GIRL/i.test(x.textContent))`));
await open('/games/20985');check('Boys game deep link adopts Boys',await evaluate(`document.querySelector('#gender-boys').getAttribute('aria-pressed')==='true' && !!document.querySelector('[id^=box-tbl-]')`));await click('girls');check('switch from a detail returns to overview',await evaluate(`location.hash.startsWith('#/season/33') && document.querySelectorAll('.season-card').length===7`));
await open('/players/15627?season=33&group=4');check('Boys player deep link adopts Boys',await evaluate(`document.querySelector('#gender-boys').getAttribute('aria-pressed')==='true' && !!document.querySelector('#t-gamelog')`));
await open('/season/31');check('older Girls season link remains usable',await evaluate(`document.querySelector('#gender-girls').getAttribute('aria-pressed')==='true' && document.querySelector('#season-select').value==='31'`));await click('boys');check('switch from older season chooses available Boys season',await evaluate(`document.querySelector('#season-select').value==='33' && document.querySelectorAll('.season-card').length===30`));
for(const width of [1440,390,375,320]){
 await setViewport(width,width===1440?1000:844,width<768);
 for(const gender of ['girls','boys']){
  await click(gender);await scoped(gender,gender==='girls'?7:30);
  check(`${width} ${gender} no overflow`,await evaluate(`document.documentElement.scrollWidth<=innerWidth`));
  check(`${width} switch stays left of theme`,await evaluate(`document.querySelector('.gender-switch').getBoundingClientRect().right<=document.querySelector('#theme-toggle').getBoundingClientRect().left`));
  check(`${width} controls have touch targets`,await evaluate(`[...document.querySelectorAll('.gender-switch button')].every(x=>x.getBoundingClientRect().height>=44)`));
  if(EVIDENCE && (width===390||width===1440)){const shot=await sess('Page.captureScreenshot',{format:'png'});writeFileSync(join(EVIDENCE, `${gender}-${width}.png`),Buffer.from(shot.result.data,'base64'));}
 }
}
await evaluate(`document.querySelector('#theme-toggle').click()`);
await waitFor(`document.documentElement.dataset.theme === 'light'`, "light theme");
check("theme toggle still works", true);
await sess('Page.navigate',{url:BASE+'/'});await waitFor(`document.querySelectorAll('.season-card').length===7`,'fresh Girls default');check('fresh bare URL defaults to Girls after Boys use',await evaluate(`document.querySelector('#gender-girls').getAttribute('aria-pressed')==='true'`));
const saver = await sess('Page.addScriptToEvaluateOnNewDocument',{source:"if(navigator.connection) Object.defineProperty(navigator.connection,'saveData',{value:true,configurable:true});"});
await sess('Page.navigate',{url:BASE+'/?save-data-test=1#/season/33'});await waitFor(`document.querySelectorAll('.season-card').length===7`,'save-data overview');await sleep(1000);
check('data saver avoids background statistics fetch',await evaluate(`navigator.connection.saveData && !performance.getEntriesByType('resource').some(x=>x.name.includes('-players.json'))`));
await sess('Page.removeScriptToEvaluateOnNewDocument',{identifier:saver.result.identifier});
await sess('Page.navigate',{url:BASE+'/#/season/33'});await waitFor(`!!window.LEAGUE_DATA?.['33/16/players']`,'selected player prefetch');
check('normal mode prepares only selected group',await evaluate(`Object.keys(window.LEAGUE_DATA).filter(x=>{const p=x.split('/');return p.length===3 && p[0]==='33' && p[2]==='players' && window.LEAGUE_DATA[x].length>0}).join(',')==='33/16/players'`));
check('no page exceptions',pageErrors.length===0,pageErrors.join(';'));
if (EVIDENCE) writeFileSync(join(EVIDENCE, "gender-checks.json"), JSON.stringify(results, null, 2));
await close();
finish();
