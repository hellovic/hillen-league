import { useState } from "react";
import { useLocale } from "../locale.jsx";
import { resultOf, fmtDate, sortByKickoff } from "../utils.js";

const valid = (n) => Number.isInteger(n) && n >= 0;
const metrics = [["pts", "PTS"], ["reb", "REB"], ["ast", "AST"]];

function ShareBar({ values, className = "" }) {
  return <div className={`stat-share ${className}`} aria-hidden="true">
    {values.map((value, i) => <span key={i} style={{ flexGrow: value }} />)}
  </div>;
}

export function GameHighlights({ game, home, away, periods, boxOf }) {
  const { t } = useLocale();
  const teams = [game.home_name, game.away_name];
  const winner = game.home_score === game.away_score ? -1 : Number(game.away_score > game.home_score);
  const boxes = [boxOf(game.home_team_id), boxOf(game.away_team_id)];
  const complete = boxes.every((rows, i) => rows.length &&
    rows.every((row) => valid(row.pts)) &&
    rows.reduce((sum, row) => sum + row.pts, 0) === [game.home_score, game.away_score][i]);
  const differences = complete ? [
    ["Offensive rebounds", "off_reb"],
    ["Turnovers", "tov"],
    ["Free throws made", "ftm"],
    ["Assists", "ast"],
    ["Steals", "stl"],
    ["Blocks", "blk"],
    ["Three-pointers made", "fg3m"],
  ].flatMap(([label, key]) => {
    if (!boxes.every((rows) => rows.every((row) => valid(row[key])))) return [];
    const values = boxes.map((rows) => rows.reduce((sum, row) => sum + row[key], 0));
    const gap = Math.abs(values[0] - values[1]);
    return gap ? [{ label, values, gap }] : [];
  }).sort((a, b) => b.gap - a.gap).slice(0, 3) : [];
  return <>
    {!!periods && <section className="card quarter-winners">
      <h3>{t("Quarter winners")}</h3>
      <div className="quarter-winner-grid">
        {["q1", "q2", "q3", "q4", "ot"].slice(0, periods).map((key, i) => {
          const values = [home[key], away[key]];
          const tied = values[0] === values[1];
          return <div key={key}>
            <b>{i === 4 ? "OT" : `Q${i + 1}`}</b>
            <span>{tied ? t("Tied") : teams[Number(values[1] > values[0])]}</span>
            <strong aria-label={`${teams[0]} ${values[0]}, ${teams[1]} ${values[1]}`}>{values.join(" – ")}</strong>
            <ShareBar values={values} className={tied ? "" : values[1] > values[0] ? "quarter-away" : "quarter-home"} />
          </div>;
        })}
      </div>
    </section>}
    {winner >= 0 && differences.length > 0 && <section className="card game-differences">
      <h3>{t("Why they won")}</h3>
      <p className="muted">{t("Largest differences in recorded team stats")}</p>
      <div className="game-difference-teams"><b>{teams[0]}</b><b>{teams[1]}</b></div>
      {differences.map(({ label, values }) => <div key={label} className="game-difference">
        <b className={winner === 0 ? "winner" : "loser"}>{values[0]}</b>
        <div>{t(label)}<ShareBar values={values} className={winner === 0 ? "home-won" : "away-won"} /></div>
        <b className={winner === 1 ? "winner" : "loser"}>{values[1]}</b>
      </div>)}
    </section>}
  </>;
}

export function ScoringMix({ player }) {
  const { t } = useLocale();
  const { fg2m, fg3m, ftm, pts } = player;
  const values = [fg2m * 2, fg3m * 3, ftm];
  if (![fg2m, fg3m, ftm, pts].every(valid) || !pts || values.reduce((a, b) => a + b, 0) !== pts) return null;
  return <section className="card scoring-mix">
    <h3>{t("Scoring mix")}</h3>
    <p><strong>{t("{points} total points", { points: pts })}</strong></p>
    <ShareBar values={values} className="scoring-share" />
    <ul>{["2PT", "3PT", "FT"].map((label, i) => <li key={label}><i aria-hidden="true" />{label} <b>{values[i]}</b></li>)}</ul>
  </section>;
}

const appeared = game => game.status === "completed" && /^\d+:\d+$/.test(game.minutes) && /[1-9]/.test(game.minutes);

export function PlayerForm({ games }) {
  const { t } = useLocale();
  const [stat, select] = useState("pts");
  const recent = sortByKickoff(games.filter(appeared)).slice(-5);
  if (!recent.length) return null;
  const values = recent.map(game => game[stat]).filter(Number.isFinite);
  const peak = Math.max(1, ...values);
  const avg = values.length ? (values.reduce((sum, n) => sum + n, 0) / values.length).toFixed(1) : "—";
  return <section className="card player-form">
    <h3>{t("Recent games")} · {recent.length}</h3>
    <div className="form-picker">
      {[["pts", "PTS"], ["tot_reb", "REB"], ["ast", "AST"], ["stl", "STL"]].map(([key, label]) =>
        <button key={key} className="csv-btn" aria-pressed={stat === key} onClick={() => select(key)}>{label}</button>)}
    </div>
    <div className="form-values">
      {recent.map(game => <a key={game.event_id} href={`#/games/${game.event_id}`} title={game.opponent}>
        <b>{game[stat] ?? "—"}</b>
        <span style={{ height: 56 * (game[stat] || 0) / peak }} />
        {fmtDate(game.game_date)}
      </a>)}
    </div>
    <small aria-live="polite">{t("Per game")} · {avg}</small>
  </section>;
}

export function PlayerResultSplits({ games }) {
  const { t } = useLocale();
  const played = games.filter(appeared);
  const splits = ["winner", "loser"].map((result) => played.filter((game) => resultOf(game, game.team_id).cls === result));
  if (!splits.some((games) => games.length)) return null;
  return <section className="player-result-splits">
    <h4>{t("Player splits by result")} <small className="muted">{t("Per game")}</small></h4>
    <table className="data">
      <thead><tr><th scope="col">{t("Stat")}</th>
        <th scope="col" className="num winner">{t("Wins")} ({splits[0].length})</th>
        <th scope="col" className="num loser">{t("Losses")} ({splits[1].length})</th>
      </tr></thead>
      <tbody>{metrics.map(([key, label]) => <tr key={key}><th scope="row">{label}</th>
        {splits.map((games, i) => {
          const values = games.map((game) => game[key === "reb" ? "tot_reb" : key]);
          return <td key={i} className="num">{values.length && values.every(valid) ? (values.reduce((a, b) => a + b, 0) / values.length).toFixed(1) : "—"}</td>;
        })}
      </tr>)}</tbody>
    </table>
  </section>;
}

export function RosterContribution({ players }) {
  const { t } = useLocale();
  const [metric, setMetric] = useState("pts");
  if (!players.some((player) => metrics.some(([key]) => player[key] > 0))) return null;
  const ranked = players.filter((player) => valid(player[metric]) && player[metric] > 0)
    .sort((a, b) => b[metric] - a[metric] || a.player_id - b.player_id);
  const total = ranked.reduce((sum, player) => sum + player[metric], 0);
  const rest = ranked.slice(3).reduce((sum, player) => sum + player[metric], 0);
  const rows = ranked.slice(0, 3).map((player) => ({ ...player, value: player[metric] }));
  if (rest) rows.push({ player_id: "rest", player_name: t("Rest of team"), value: rest });
  const label = metrics.find(([key]) => key === metric)[1];
  return <section className="card roster-contribution">
    <div className="contribution-heading">
      <h3>{t("Roster contribution")}</h3>
      <div role="group" aria-label={t("Contribution stat")}>
        {metrics.map(([key, label]) => <button key={key} type="button" aria-pressed={metric === key}
          onClick={() => setMetric(key)}>{label}</button>)}
      </div>
    </div>
    {rows.length ? <ul>{rows.map((row) => <li key={row.player_id}>
      <div>{row.player_id === "rest" ? <b>{row.player_name}</b> : <a className="row-link" href={`#/players/${row.player_id}`}>{row.player_name}</a>}
        <small className="muted">{row.value} {label}</small></div>
      <ShareBar values={[row.value, total - row.value]} className="contribution-share" />
      <strong>{Math.round(row.value / total * 100)}%</strong>
    </li>)}</ul> : <p className="muted">{t("No recorded totals for this stat.")}</p>}
  </section>;
}
