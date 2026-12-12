import { useEffect, useRef, useState } from "react";
import { api, loadGameBoxes, loadRouteData } from "../data.js";
import { useLocale } from "../locale.jsx";
import { contextHash, n1, setTitle } from "../utils.js";
import "../styles/box-score-hero.css";

const MAX_ROUNDS = 5;
const STATS = [
  ["pts", "Points"], ["tot_reb", "Rebounds"], ["ast", "Assists"], ["stl", "Steals"], ["blk", "Blocks"],
];

function shuffle(items) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

function buildRounds(games) {
  const rounds = [];
  const answers = new Set();
  for (const game of shuffle(games)) {
    // Keep the names distinct even when two roster entries share a name.
    const players = [...new Map(game.box.filter((player) => player.player_name?.trim() && player.player_id &&
      player.minutes && player.minutes !== "0:00" && STATS.every(([key]) => Number.isInteger(player[key])))
      .map((player) => [player.player_name.trim(), player])).values()];
    if (players.length < 4) continue;
    const standout = players.filter((player) => player.jersey_no != null && player.jersey_no !== "" &&
      STATS.some(([key]) => player[key] > 0) &&
      !players.some((other) => other !== player && other.team_id === player.team_id && other.jersey_no === player.jersey_no))
      .sort((a, b) => (b.eff ?? 0) - (a.eff ?? 0))
      .slice(0, 4);
    const answer = shuffle(standout).find((player) => !answers.has(player.player_name));
    if (!answer) continue;
    const others = shuffle(players.filter((player) => player !== answer));
    const opponent = others.find((player) => player.team_id !== answer.team_id);
    const distractors = others.filter((player) => player !== opponent)
      .sort((a, b) => Number(b.team_id === answer.team_id) - Number(a.team_id === answer.team_id))
      .slice(0, opponent ? 2 : 3);
    if (opponent) distractors.push(opponent);
    rounds.push({ game, answer, choices: shuffle([answer, ...distractors]) });
    answers.add(answer.player_name);
    if (rounds.length === MAX_ROUNDS) break;
  }
  return rounds;
}

function Challenge({ ctx, rounds, averages, onReplay }) {
  const { t, language } = useLocale();
  const [index, setIndex] = useState(0);
  const [hints, setHints] = useState(0);
  const [pick, setPick] = useState(null);
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [best, setBest] = useState(0);
  const question = useRef(null);
  const finalScore = useRef(null);
  const result = useRef(null);
  const round = rounds[index];

  useEffect(() => {
    if (pick !== null) result.current?.focus();
    else (finalScore.current ?? question.current)?.focus();
  }, [pick, index]);

  if (!round) {
    return (
      <div ref={finalScore} tabIndex={-1} className="hero-challenge-complete">
        <p>{t("Final score")}</p>
        <strong>{score}<small> / {rounds.length * 3}</small></strong>
        <p>{t("Best streak: {streak}", { streak: best })}</p>
        <button type="button" className="hero-challenge-action" onClick={onReplay}>{t("Play again")}</button>
      </div>
    );
  }

  const { game, answer, choices } = round;
  const revealed = pick !== null;
  const correct = pick === answer.player_id;
  const team = answer.team_id === game.home_team_id ? game.home_name : game.away_name;
  const reward = 3 - hints;
  const date = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeZone: "UTC" })
    .format(new Date(game.game_date + "T00:00:00Z"));

  function guess(player) {
    const hit = player.player_id === answer.player_id;
    const nextStreak = hit ? streak + 1 : 0;
    setPick(player.player_id);
    setStreak(nextStreak);
    if (hit) {
      setScore(score + reward);
      setBest(Math.max(best, nextStreak));
    }
  }

  function advance() {
    setHints(0);
    setPick(null);
    setIndex(index + 1);
  }

  return (
    <div className="hero-challenge-board">
      <div className="hero-challenge-hud">
        <span>{t("Round {round} of {total}", { round: index + 1, total: rounds.length })}</span>
        <span>{t("Score")} <strong>{score}</strong></span>
        <span>{t("Streak")} <strong>{streak}</strong></span>
      </div>
      <div className="hero-challenge-fixture">
        <time dateTime={game.game_date}>{date}</time>
        <div><span>{game.home_name}</span><strong>{game.home_score}–{game.away_score}</strong><span>{game.away_name}</span></div>
      </div>
      <div className="hero-challenge-puzzle">
        <div className="hero-challenge-clues">
          <div className="hero-challenge-shirt" aria-hidden="true">
            <span>{revealed || hints === 2 ? answer.jersey_no : "?"}</span>
          </div>
          <div>
            <h3 ref={question} tabIndex={-1}>{t("Who put up this stat line?")}</h3>
            <dl className="hero-challenge-stats">
              {STATS.map(([key, label]) => <div key={key}><dt>{t(label)}</dt><dd>{answer[key]}</dd></div>)}
            </dl>
            <p className="hero-challenge-team" aria-live="polite">
              {(revealed || hints > 0) && t("Team: {team}", { team })}
              {hints === 2 && !revealed && ` · ${t("Jersey #{number}", { number: answer.jersey_no })}`}
            </p>
          </div>
        </div>
        <p className="hero-challenge-scouting">{t("Compare the players’ season averages.")}</p>
        <div className="hero-challenge-answers">
          {choices.map((player, position) => {
            const season = averages.get(player.player_id);
            const isAnswer = player === answer;
            const wasPicked = pick === player.player_id;
            const outcome = revealed && isAnswer ? "correct" : revealed && wasPicked ? "incorrect" : undefined;
            return (
              <button type="button" key={player.player_id} disabled={revealed} data-outcome={outcome} onClick={() => guess(player)}>
                <span aria-hidden="true">{outcome === "correct" ? "✓" : outcome === "incorrect" ? "×" : "ABCD"[position]}</span>
                <span className="hero-challenge-option">
                  <strong>{player.player_name}</strong>
                  {season && <small>{t("{pts} PPG · {reb} RPG · {ast} APG", {
                    pts: n1(season.ppg), reb: n1(season.rpg), ast: n1(season.apg),
                  })}</small>}
                  {(hints > 0 || revealed) && <small>{player.team_id === game.home_team_id ? game.home_name : game.away_name}
                    {(hints === 2 || revealed) && player.jersey_no != null && ` · #${player.jersey_no}`}
                  </small>}
                </span>
              </button>
            );
          })}
        </div>
        {revealed ? (
          <div className="hero-challenge-feedback">
            <div tabIndex={-1} ref={result} className="hero-challenge-result">
              <strong>{correct ? t("Correct · +{points}", { points: reward }) : t("It was {player}", { player: answer.player_name })}</strong>
              <div>
                <a href={contextHash(`players/${answer.player_id}`, ctx)}>{t("Player profile")} ↗</a>
                <a href={contextHash(`games/${game.event_id}`, ctx)}>{t("View original box score")} ↗</a>
              </div>
            </div>
            <button type="button" className="hero-challenge-action" onClick={advance}>
              {t(index + 1 === rounds.length ? "See results" : "Next round")}
            </button>
          </div>
        ) : (
          <div className="hero-challenge-feedback">
            <span>{t("Correct guess: +{points}", { points: reward })}</span>
            {hints < 2 && (
              <button type="button" className="hero-challenge-hint" onClick={() => setHints(hints + 1)}>
                {t(hints === 0 ? "Reveal team (−1 pt)" : "Reveal jersey (−1 pt)")}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function BoxScoreHero({ ctx }) {
  const { t, scope } = useLocale();
  const [state, setState] = useState({ phase: "ready" });
  const [session, setSession] = useState(0);
  useEffect(() => { setTitle(t("Box Score Hero")); }, [t]);

  async function start() {
    setState({ phase: "loading" });
    try {
      const games = await loadGameBoxes(ctx);
      const rounds = buildRounds(games);
      let averages = new Map();
      if (rounds.length) {
        await loadRouteData(["players"], ctx);
        averages = new Map(api("players", ctx).map((player) => [player.player_id, player]));
      }
      setState({ phase: "play", games, rounds, averages });
    } catch {
      setState({ phase: "error" });
    }
  }

  const { phase, games, rounds, averages } = state;
  return (
    <section className="hero-challenge" aria-labelledby="hero-challenge-title">
      <header className="hero-challenge-heading">
        <p className="eyebrow">{scope(ctx.season, ctx.group)}</p>
        <h2 id="hero-challenge-title">{t("Box Score Hero")}</h2>
        <p>{t("Pick the player behind each real Hillen stat line. Guess without hints to score all three points.")}</p>
      </header>
      {phase === "play" && rounds.length > 0 ? (
        <Challenge key={session} ctx={ctx} rounds={rounds} averages={averages} onReplay={() => {
          setState({ ...state, rounds: buildRounds(games) });
          setSession(session + 1);
        }} />
      ) : (
        <div className="hero-challenge-ready">
          {phase === "play" ? (
            <p>{t("This group needs more recorded player stats. Try another group or season.")}</p>
          ) : (
            <>
              {phase === "error" && <p role="alert">{t("Could not load box scores. Please retry.")}</p>}
              <button type="button" className="hero-challenge-action" disabled={phase === "loading"} onClick={start}>
                {t(phase === "loading" ? "Loading league data…" : phase === "error" ? "Retry" : "Start challenge")}
              </button>
            </>
          )}
        </div>
      )}
      <a className="hero-challenge-other" href={contextHash("arcade", ctx)}>{t("Play Shootout")} ↗</a>
    </section>
  );
}
