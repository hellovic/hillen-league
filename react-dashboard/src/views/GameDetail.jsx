import { GameActions } from "../components/ShareCard.jsx";
import { GameHighlights } from "../components/StatHighlights.jsx";
import { useLocale } from "../locale.jsx";
import { useEffect, useState } from "react";
import { api } from "../data.js";
import { contextHash, fmtDate, resultOf, sortByKickoff, csvDownload, hasResult, setTitle, signed } from "../utils.js";
import { ShareButton } from "../components/Buttons.jsx";
import MobileColumnsToggle from "../components/MobileColumnsToggle.jsx";
import SortTable from "../components/SortTable.jsx";
import GameVideo from "../components/GameVideo.jsx";
import StatGuide from "../components/StatGuide.jsx";
import { GUIDE_GROUPS } from "../glossary.js";
import { ScoreMarginChart } from "../charts.jsx";

const BOX_COLS = [
  { kh: "MIN", key: "minutes", num: true },
  { kh: "2PT", key: "fg2m", num: true },
  { kh: "3PT", key: "fg3m", num: true },
  { kh: "FG", key: "fgm", num: true },
  { kh: "FT", key: "ftm", num: true },
  { kh: "PTS", key: "pts", num: true },
  { kh: "REB", key: "tot_reb", num: true },
  { kh: "AST", key: "ast", num: true },
  { kh: "STL", key: "stl", num: true },
  { kh: "BLK", key: "blk", num: true },
  { kh: "TO", key: "tov", num: true },
  { kh: "PF", key: "pf", num: true },
  { kh: "EFF", key: "eff", num: true },
  { kh: "+/−", key: "plus_minus", num: true },
];

const BEST_STATS = [
  ["pts", "PTS"], ["fg2m", "2PT"], ["fg3m", "3PT"], ["ftm", "FT"],
  ["tot_reb", "REB"], ["ast", "AST"], ["stl", "STL"], ["blk", "BLK"], ["eff", "EFF"],
];

function gameMargins(game, home, away, tr) {
  if (game.status !== "completed") return [];
  const hasOvertime = home.ot > 0 || away.ot > 0;
  const periods = [
    ["q1", "Q1"],
    ["q2", tr("Halftime")],
    ["q3", "Q3"],
    ["q4", hasOvertime ? "Q4" : tr("Final")],
  ];
  if (hasOvertime) periods.push(["ot", "OT"]);

  let homeTotal = 0;
  let awayTotal = 0;
  const points = [];
  for (const [key, label] of periods) {
    const scores = [home[key], away[key]];
    if (!scores.every((score) => Number.isInteger(score) && score >= 0)) return [];
    homeTotal += scores[0];
    awayTotal += scores[1];
    points.push({ label, margin: homeTotal - awayTotal });
  }
  return homeTotal === game.home_score && awayTotal === game.away_score ? points : [];
}

function teamTotals(rows) {
  const a = rows.reduce((acc, b) => {
    ["fg2m", "fg2a", "fg3m", "fg3a", "fgm", "fga", "ftm", "fta", "off_reb", "def_reb", "tot_reb",
      "ast", "stl", "blk", "fb", "ba", "tov", "pf", "eff", "pts"].forEach((k) => {
      acc[k] = (acc[k] || 0) + (b[k] || 0);
    });
    acc.plus_minus += b.plus_minus || 0;
    return acc;
  }, { plus_minus: 0 });
  return a;
}

function sortVal(key, b) {
  if (key === "minutes") {
    const m = String(b.minutes || "0:00").match(/^(\d+):(\d+)$/);
    return m ? +m[1] * 60 + +m[2] : 0;
  }
  return b[key];
}

export default function GameDetail({ ctx, id, onAdoptContext }) {
  const { t: tr, group, language } = useLocale();
  const [teamSort, setTeamSort] = useState({});
  /* Per-card "full box score" state: each team card expands independently. */
  const [fullBox, setFullBox] = useState({});
  let g = null;
  let err = null;
  try {
    g = api("games/" + id);
  } catch (e) {
    err = e;
  }

  useEffect(() => {
    if (g && (g.season_id !== ctx.season || g.group_id !== ctx.group)) {
      onAdoptContext(g.season_id, g.group_id);
    }
  }, [g && g.season_id, g && g.group_id, ctx.season, ctx.group]);

  useEffect(() => {
    if (!g || g.error) {
      setTitle(tr("Not found"));
      return;
    }
    const statusNote =
      g.status !== "completed"
        ? g.status === "forfeit" ? "Forfeit" : g.status === "not_played" ? "Not played" : "Scheduled"
        : "";
    setTitle(group(g.group_name), g.game_date, `${g.home_name} ${tr("vs")} ${g.away_name}`, tr(statusNote));
  }, [g && g.event_id, tr, group]);

  if (err) return <div className="empty">{tr(err.message)}</div>;
  if (!g) return null;
  if (g.error) return <div className="empty">{tr(g.error)}</div>;

  const scope = { season: g.season_id, group: g.group_id };
  const meetings = sortByKickoff(api("games", scope).filter(game =>
    hasResult(game) && Number.isFinite(game.home_score) && Number.isFinite(game.away_score) &&
    ((game.home_team_id === g.home_team_id && game.away_team_id === g.away_team_id) ||
     (game.home_team_id === g.away_team_id && game.away_team_id === g.home_team_id))
  ), "desc");
  const hw = g.home_score > g.away_score;
  const aw = g.away_score > g.home_score;
  const qOf = (tid) => (g.quarters || []).find((q) => q.team_id === tid) || {};
  const homeQuarters = qOf(g.home_team_id);
  const awayQuarters = qOf(g.away_team_id);
  const margins = gameMargins(g, homeQuarters, awayQuarters, tr);
  const marginLabel = tr("{team} score margin", { team: g.home_name });
  const tsOf = (tid) => (g.team_stats || []).find((s) => s.team_id === tid) || {};
  const boxOf = (tid) => g.box.filter((b) => b.team_id === tid);
  const boxRows = (tid) => {
    const st = teamSort[tid];
    const rows = boxOf(tid);
    if (!st || !st.key) return rows;
    return [...rows].sort((a, b) => {
      const va = sortVal(st.key, a);
      const vb = sortVal(st.key, b);
      const r = typeof va === "number" && typeof vb === "number"
        ? va - vb
        : String(va ?? "").localeCompare(String(vb ?? ""), "zh");
      return st.dir === "desc" ? -r : r;
    });
  };

  const boxColumns = [
    { key: "__jersey", label: "#", num: true, sortable: false },
    { key: "__player", label: "Player", sortable: false },
    ...BOX_COLS.map((c) => ({ key: c.key, label: c.kh, num: c.num })),
  ];

  const boxFooter = (tid) => {
    const totals = teamTotals(boxOf(tid));
    return (
      <tr>
        <td colSpan="3"><b>{tr("Team total")}</b></td>
        <td className="num mono">{totals.fg2m}-{totals.fg2a}</td>
        <td className="num mono">{totals.fg3m}-{totals.fg3a}</td>
        <td className="num mono">{totals.fgm}-{totals.fga}</td>
        <td className="num mono">{totals.ftm}-{totals.fta}</td>
        <td className="num mono">{totals.pts}</td>
        <td className="num">{totals.tot_reb}</td><td className="num">{totals.ast}</td><td className="num">{totals.stl}</td>
        <td className="num">{totals.blk}</td><td className="num">{totals.tov}</td><td className="num">{totals.pf}</td>
        <td className="num">{totals.eff}</td>
        <td className="num">{totals.plus_minus > 0 ? "+" : ""}{totals.plus_minus}</td>
      </tr>
    );
  };

  const renderBoxRow = (b) => {
    const dnp = b.minutes === "0:00";
    return [
      <td className="num mono" key="jersey">{b.jersey_no ?? "—"}</td>,
      <td key="player">
        <a className="row-link nm" title={b.player_name} href={`#/players/${b.player_id}`}>
          {b.player_name}
        </a>
      </td>,
      <td className="num mono" key="min">
        {dnp ? <span className="badge np" aria-label={tr("Did not play")}>DNP</span> : b.minutes}
      </td>,
      <td className="num mono" key="2pt">{b.fg2m}-{b.fg2a}</td>,
      <td className="num mono" key="3pt">{b.fg3m}-{b.fg3a}</td>,
      <td className="num mono" key="fg">{b.fgm}-{b.fga}</td>,
      <td className="num mono" key="ft">{b.ftm}-{b.fta}</td>,
      <td className="num mono" key="pts">{b.pts}</td>,
      <td className="num" key="reb">{b.tot_reb}</td>,
      <td className="num" key="ast">{b.ast}</td>,
      <td className="num" key="stl">{b.stl}</td>,
      <td className="num" key="blk">{b.blk}</td>,
      <td className="num" key="tov">{b.tov}</td>,
      <td className="num" key="pf">{b.pf}</td>,
      <td className="num" key="eff">{b.eff}</td>,
      <td className={`num ${b.plus_minus >= 0 ? "winner" : "loser"}`} key="pm">
{signed(b.plus_minus)}
      </td>,
    ];
  };

  const downloadBoxCsv = () =>
    csvDownload(
      "box_score.csv",
      ["Team", "Jersey", "Player", "MIN", "2PT", "3PT", "FG", "FT", "REB", "AST", "STL", "BLK", "TO", "PF", "EFF", "+/-", "PTS"],
      g.box.map((b) => [
        b.team_id === g.home_team_id ? g.home_name : g.away_name, b.jersey_no, b.player_name,
        b.minutes, `${b.fg2m}-${b.fg2a}`, `${b.fg3m}-${b.fg3a}`, `${b.fgm}-${b.fga}`, `${b.ftm}-${b.fta}`,
        b.tot_reb, b.ast, b.stl, b.blk, b.tov, b.pf, b.eff, b.plus_minus, b.pts,
      ])
    );

  const teamBoxCard = (tid) => {
    const name = tid === g.home_team_id ? g.home_name : g.away_name;
    const color = tsOf(tid).shirt_color;
    const players = boxOf(tid).filter(p => p.player_id && p.player_name);
    const win = tid === g.home_team_id ? hw : aw;
    return (
      <div className="card" key={`box-${tid}`}>
        <div className="card-head">
        <h3>
          {name} {color ? <span className="pill">{color}</span> : null}{" "}
          <span className="cn">{tr(win ? "WINNER" : "LOSER")}</span>
          <button className="csv-btn csv-export team-table-csv" type="button" title={tr("Download as CSV")} onClick={downloadBoxCsv}>
            CSV
          </button>
        </h3>
          <StatGuide items={GUIDE_GROUPS.boxscore} />
        </div>
        {players.length > 0 && <details className="box-stories">
          <summary>{tr("Player stories")} · {players.length}</summary>
          <div>{players.map(player =>
            <a key={player.player_id} href={contextHash(`player-story/${player.player_id}`, scope)}>
              {player.player_name} <span aria-hidden="true">›</span>
            </a>
          )}</div>
        </details>}
        <MobileColumnsToggle
          controls={`t-box-${tid}`}
          expanded={!!fullBox[tid]}
          onToggle={() => setFullBox((prev) => ({ ...prev, [tid]: !prev[tid] }))}
          label="Full box score"
        />
        <div id={`box-tbl-${tid}`}>
          <SortTable
            columns={boxColumns}
            rows={boxRows(tid)}
            tableId={`t-box-${tid}`}
            pin={2}
            compact="box"
            compactExpanded={!!fullBox[tid]}
            sort={teamSort[tid] || null}
            onSort={(next) => setTeamSort((prev) => ({ ...prev, [tid]: next }))}
            rowKey={(b) => b.player_id}
            rowHref={(b) => `#/players/${b.player_id}`}
            rowClass={(b) => (b.minutes === "0:00" ? "dnp-row" : undefined)}
            renderRow={renderBoxRow}
            footer={boxFooter(tid)}
            emptyText="No box score"
          />
        </div>
      </div>
    );
  };

  const quarterTable = (() => {
    const h = homeQuarters;
    const a = awayQuarters;
    const qs = ["q1", "q2", "q3", "q4"];
    if ((h.ot || 0) !== 0 || (a.ot || 0) !== 0) qs.push("ot");
    const labels = qs.map((_, i) => (i < 4 ? "Q" + (i + 1) : "OT"));
    const cells = (team) => qs.map((k) => <td className="num" key={k}>{team[k] ?? "—"}</td>);
    return (
      <table className="data quarter-table">
        <thead>
          <tr><th></th>{labels.map((l) => <th key={l}>{l}</th>)}<th>{tr("Total")}</th></tr>
        </thead>
        <tbody>
          <tr>
            <td>{g.home_name}</td>{cells(h)}
            <td className="num total">{g.home_score ?? "—"}</td>
          </tr>
          <tr>
            <td>{g.away_name}</td>{cells(a)}
            <td className="num total">{g.away_score ?? "—"}</td>
          </tr>
        </tbody>
      </table>
    );
  })();

  const leadersFor = (tid, key) => {
    const rows = boxOf(tid);
    const max = Math.max(0, ...rows.map((b) => b[key] || 0));
    if (max === 0) return { players: [{ id: null, name: "NIL" }], value: 0 };
    return { players: rows.filter((b) => (b[key] || 0) === max).map((b) => ({ id: b.player_id, name: b.player_name })), value: max };
  };
  const bestLeaders = (list) =>
    list.map((p, i) =>
      p.id
        ? <div key={i}><a className="row-link" href={`#/players/${p.id}`}>{p.name}</a></div>
        : <div key={i} className="nil">{p.name}</div>
    );

  const bestTable = (
    <div className="card">
      <h3>最佳表現 {language === "en" && <span className="cn">Best Performance</span>}</h3>
      <table className="data best-table">
        <thead>
          <tr><th className="side">主隊</th><th className="num"></th><th></th><th className="num"></th><th className="side">客隊</th></tr>
        </thead>
        <tbody>
          {BEST_STATS.map(([key, label]) => {
            const h = leadersFor(g.home_team_id, key);
            const a = leadersFor(g.away_team_id, key);
            return (
              <tr key={key}>
                <td>{bestLeaders(h.players)}</td>
                <td className="num mono">{h.value}</td>
                <td className="bst">{label}</td>
                <td className="num mono">{a.value}</td>
                <td>{bestLeaders(a.players)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      <div className="game-navigation">
        <a className="back" href="#/games">{tr("← Games")}</a>
        <ShareButton kind="games" id={id} />
      </div>
      <div className="view-head">
        <h2 className="game-detail-heading">{group(g.group_name)} · {g.game_date}</h2>
        <div className="toolbar detail-actions">
          <div className="sub">{g.venue || ""} · {g.start_time || ""}–{g.end_time || ""}</div>

        </div>
      </div>

      <div className="card">
        <div className="scoreboard">
          <div className="team">
            <div className="tname"><a className="row-link" href={`#/teams/${g.home_team_id}`}>{g.home_name}</a></div>
            <div className="tcolor">{hasResult(g) && hw && <strong className="winner">{tr("WINNER")} </strong>}{tsOf(g.home_team_id).shirt_color || ""}</div>
            <div className={`score ${hasResult(g) ? (hw ? "winner" : aw ? "loser" : "draw") : "draw"}`}>
              {g.home_score ?? "—"}
            </div>
          </div>
          <div className="vs">–</div>
          <div className="team">
            <div className="tname"><a className="row-link" href={`#/teams/${g.away_team_id}`}>{g.away_name}</a></div>
            <div className="tcolor">{hasResult(g) && aw && <strong className="winner">{tr("WINNER")} </strong>}{tsOf(g.away_team_id).shirt_color || ""}</div>
            <div className={`score ${hasResult(g) ? (aw ? "winner" : hw ? "loser" : "draw") : "draw"}`}>
              {g.away_score ?? "—"}
            </div>
          </div>
        </div>
        {g.status === "completed" ? (
          <>
            {quarterTable}
            {margins.length > 0 && (
              <div className="game-swing">
                <p>{marginLabel}</p>
                <ScoreMarginChart points={margins} label={marginLabel} tieLabel={tr("Tied")} />
              </div>
            )}
          </>
        ) : g.status === "forfeit" ? (
          <div className="empty">
            <b>{tr("Forfeit")}</b> — {tr("{team} awarded the win ({score} default).", { team: hw ? g.home_name : g.away_name, score: `${g.home_score ?? "—"}–${g.away_score ?? "—"}` })}
          </div>
        ) : (
          <div className="empty">
            {tr(g.status === "not_played" ? "Game not played (walkover / no result)." : "Scheduled — no result yet.")}
          </div>
        )}
        <GameActions game={g} />
      </div>

      <section className="card game-series">
        <h3>{tr("Head-to-head")} · {tr("Season {season}", scope)}</h3>
        <a className="row-link" href={contextHash(`compare/t/${g.home_team_id}/${g.away_team_id}`, scope)}>
          {tr("⇄ Compare")} · {g.home_name} / {g.away_name}
        </a>
        {meetings.length ? meetings.map(game => {
          const result = resultOf(game, g.home_team_id);
          return <a key={game.event_id} href={`#/games/${game.event_id}`} aria-current={game.event_id === g.event_id ? "page" : undefined}>
            {fmtDate(game.game_date)} · {g.home_name} <b className={result.cls}>{result.text}</b>
            {game.status === "forfeit" && tr("Forfeit")}
          </a>;
        }) : <p>{tr("No completed games yet.")}</p>}
      </section>
      {g.status === "completed" && <GameVideo key={id} videos={g.videos} />}
      {g.status === "completed" && <GameHighlights game={g} home={homeQuarters} away={awayQuarters} periods={margins.length} boxOf={boxOf} />}
      {g.status === "completed" ? bestTable : null}
      {g.status === "completed" ? teamBoxCard(g.home_team_id) : null}
      {g.status === "completed" ? teamBoxCard(g.away_team_id) : null}
    </>
  );
}
