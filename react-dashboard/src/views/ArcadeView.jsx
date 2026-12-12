import { useEffect, useRef, useState } from "react";
import { api } from "../data.js";
import { useLocale } from "../locale.jsx";
import { contextHash, setTitle, sortByKickoff } from "../utils.js";
import { drawCourt, rim, spots } from "../arcade/court.js";
import "../styles/arcade.css";

const SHOT_POINTS = [2, 2, 3, 3, 3];
const MAX_POINTS = SHOT_POINTS.reduce((sum, points) => sum + points, 0);
const ZONE_MIN = 0.38;
const ZONE_MAX = 0.62;
const SWEEP_MS = 1100;
const FLIGHT_MS = 950;

function meterAt(elapsed) {
  return 1 - Math.abs((elapsed / SWEEP_MS) % 2 - 1);
}

function shotPosition(start, progress, aim, made) {
  const arrival = .78;
  const targetX = made ? 0 : Math.sign(aim - .5) * .65;
  if (progress >= arrival) {
    const drop = (progress - arrival) / (1 - arrival);
    return [targetX, rim[1] - drop ** 1.4 * 2.9, rim[2] + drop * .55];
  }
  const time = progress / arrival;
  return [
    start[0] + (targetX - start[0]) * time,
    start[1] + (rim[1] - start[1]) * time + 6.5 * time * (1 - time),
    start[2] + (rim[2] - start[2]) * time,
  ];
}

function fixtureOptions(ctx) {
  return sortByKickoff(api("games", ctx).filter((game) => {
    const { home_score: home, away_score: away } = game;
    return game.status === "completed" && Number.isInteger(home) && Number.isInteger(away)
      && Math.abs(home - away) < MAX_POINTS;
  }), "desc");
}

function Shootout({ game }) {
  const tr = useLocale().t;
  const canvas = useRef(null);
  const needle = useRef(null);
  const phaseStarted = useRef(0);
  const [phase, setPhase] = useState("ready");
  const [shots, setShots] = useState([]);
  const [flight, setFlight] = useState(null);
  const spot = spots[Math.min(shots.length, spots.length - 1)];
  const homeTrails = game && game.home_score <= game.away_score;
  const team = game ? (homeTrails ? game.home_name : game.away_name) : tr("You");
  const rival = game && (homeTrails ? game.away_name : game.home_name);
  const start = game ? (homeTrails ? game.home_score : game.away_score) : 0;
  const target = game ? Math.max(game.home_score, game.away_score) + 1 : 8;
  const points = shots.reduce((sum, shot) => sum + shot, 0);
  const won = start + points >= target;
  const lastShot = shots.at(-1);

  useEffect(() => {
    const context = canvas.current.getContext("2d");
    let frameId;
    const animateShot = (now) => {
      const elapsed = Math.max(0, now - phaseStarted.current);
      const progress = Math.min(1, elapsed / FLIGHT_MS);
      if (context) drawCourt(context, shotPosition(spot, progress, flight.aim, !!flight.points), spot);
      if (progress < 1) {
        frameId = requestAnimationFrame(animateShot);
        return;
      }
      setShots([...shots, flight.points]);
      setPhase(shots.length + 1 === spots.length ? "final" : "feedback");
    };

    // The court stays still while the player times their release.
    if (context) drawCourt(context, spot, spot);
    if (phase === "aiming") {
      const animateMeter = (now) => {
        const elapsed = Math.max(0, now - phaseStarted.current);
        needle.current.style.left = `${meterAt(elapsed) * 100}%`;
        frameId = requestAnimationFrame(animateMeter);
      };
      frameId = requestAnimationFrame(animateMeter);
    } else if (phase === "flight") {
      frameId = requestAnimationFrame(animateShot);
    }
    return () => cancelAnimationFrame(frameId);
  }, [phase, flight, shots, spot]);

  const action = () => {
    const now = performance.now();
    if (phase === "aiming") {
      const aim = meterAt(now - phaseStarted.current);
      const made = aim >= ZONE_MIN && aim <= ZONE_MAX;
      setFlight({ aim, points: made ? SHOT_POINTS[shots.length] : 0 });
      setPhase("flight");
    } else {
      if (phase === "final") setShots([]);
      setPhase("aiming");
    }
    phaseStarted.current = now;
  };

  const actionLabel = { ready: "Start shootout", aiming: "Shoot", flight: "Ball in flight", feedback: "Next shot", final: "Play again" };
  const feedback = lastShot === 0 ? tr("Miss") : tr("Made · +{points}", { points: lastShot });
  const status = phase === "final"
    ? `${feedback}. ${tr(won ? "Target reached!" : "Target missed")}`
    : phase === "feedback" ? feedback : tr("Shot {shot} of {total} · {points} points", {
      shot: shots.length + 1, total: spots.length, points: SHOT_POINTS[shots.length],
    });

  return (
    <div className="arcade-console">
      <div className="arcade-scoreboard">
        <div><span>{team}</span><strong data-arcade-score>{start + points}</strong></div>
        <div><span>{tr("Target to win")}</span><strong>{target}</strong></div>
        {rival && <div><span>{rival}</span><strong>{target - 1}</strong></div>}
      </div>
      <div className="arcade-scene">
        <canvas ref={canvas} width={960} height={540} aria-hidden="true" />
        <ol className="arcade-attempts" aria-label={tr("Shot results")}>
          {SHOT_POINTS.map((value, index) => (
            <li key={index} className={index === shots.length ? "current" : undefined}>
              <span aria-hidden="true">{shots[index] == null ? value : shots[index] ? "✓" : "×"}</span>
              <span className="arcade-sr">{tr("Shot {shot}", { shot: index + 1 })} {shots[index] == null ? "" : shots[index] ? tr("Made · +{points}", { points: value }) : tr("Miss")}</span>
            </li>
          ))}
        </ol>
      </div>
      <div className="arcade-controls">
        <div className="arcade-timing">
          <div className="arcade-status" role="status">{status}</div>
          <div className="arcade-meter" aria-hidden="true">
            <span className="arcade-zone" style={{ left: `${ZONE_MIN * 100}%`, width: `${(ZONE_MAX - ZONE_MIN) * 100}%` }} />
            {phase === "aiming" && <span ref={needle} className="arcade-needle" />}
          </div>
        </div>
        <button type="button" className="arcade-action" aria-disabled={phase === "flight"} onClick={() => {
          if (phase !== "flight") action();
        }} onKeyDown={(event) => {
          if (event.repeat && [" ", "Enter"].includes(event.key)) event.preventDefault();
        }}>{tr(actionLabel[phase])}</button>
      </div>
      <p className="arcade-help">{tr("Tap Shoot or press Space on the button when the white marker enters the green zone.")}</p>
    </div>
  );
}

export default function ArcadeView({ ctx }) {
  const { t: tr, scope } = useLocale();
  const fixtures = fixtureOptions(ctx);
  const [selection, setSelection] = useState(() => fixtures[0]?.event_id ?? "");
  const game = fixtures.find((fixture) => fixture.event_id === selection);

  useEffect(() => { setTitle(tr("Hillen Shootout")); }, [tr]);

  return (
    <section className="arcade" aria-labelledby="arcade-title">
      <div className="arcade-heading">
        <div>
          <p className="eyebrow">{scope(ctx.season, ctx.group)}</p>
          <h2 id="arcade-title">{tr("Hillen Shootout")}</h2>
          <p>{tr("Five shots to turn a real Hillen result around.")}</p>
        </div>
        <label className="arcade-picker">
          {tr("Matchup")}
          <select value={selection} onChange={(event) => setSelection(+event.target.value || "")}>
            <option value="">{tr("Practice court")}</option>
            {fixtures.map((fixture) => (
              <option key={fixture.event_id} value={fixture.event_id}>
                {fixture.home_name} {fixture.home_score}–{fixture.away_score} {fixture.away_name} · {fixture.game_date}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Shootout key={selection} game={game} />
      {game && <p className="arcade-original">
        <a href={`#/games/${game.event_id}`}>{tr("View original box score")} ↗</a>
      </p>}
      <p className="arcade-original"><a href={contextHash("box-score-hero", ctx)}>{tr("Play Box Score Hero")} ↗</a></p>
    </section>
  );
}
