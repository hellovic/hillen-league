import { useEffect, useRef, useState } from "react";
import { api, groupName, searchMatches } from "../data.js";
import { useLocale } from "../locale.jsx";
import { contextHash, fmtDate, kickoffMinutes, resultOf, todayHk } from "../utils.js";

const RESULT_TEXT = {
  winner: "Won {score} vs {opponent}",
  loser: "Lost {score} vs {opponent}",
  draw: "Drew {score} vs {opponent}",
};
const HK_TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Hong_Kong", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

export default function MyTeams({ ctx, groups, myTeams, upcoming, results }) {
  const { t: tr, group } = useLocale();
  const dialog = useRef(null);
  const searchInput = useRef(null);
  const undoButton = useRef(null);
  const [finding, setFinding] = useState(false);
  const [query, setQuery] = useState("");
  const [removed, setRemoved] = useState(null);

  useEffect(() => {
    if (finding) searchInput.current?.focus();
    else if (removed) undoButton.current?.focus();
  }, [finding, removed]);

  const directory = groups.flatMap((division) => (
    (api("teams", { season: ctx.season, group: division.group_id }) || []).map((team) => ({
      id: team.team_id,
      name: team.team_name,
      groupName: division.name,
      group: division.group_id,
      season: ctx.season,
      href: contextHash(`teams/${team.team_id}`, { ...ctx, group: division.group_id }),
    }))
  ));
  const inScope = new Map(directory.map((team) => [team.id, team]));
  const visible = myTeams.teams.map(({ id }) => inScope.get(id)).filter(Boolean);
  const matches = finding
    ? searchMatches({ players: [], teams: directory, games: [] }, query, { season: ctx.season })
    : [];
  const today = todayHk();
  const [hour, minute] = HK_TIME.format(new Date()).split(":").map(Number);
  const minuteOfDay = hour * 60 + minute;

  const show = (find = false) => {
    setFinding(find);
    dialog.current.showModal();
  };
  const reset = () => {
    setFinding(false);
    setQuery("");
    setRemoved(null);
  };

  const detail = (team) => {
    const hasTeam = (game) => game.home_team_id === team.id || game.away_team_id === team.id;
    const opponent = (game) => game.home_team_id === team.id ? game.away_name : game.home_name;
    const next = upcoming.find((game) => {
      if (!hasTeam(game) || !game.game_date || game.game_date < today) return false;
      const kickoff = kickoffMinutes(game);
      return game.game_date > today || kickoff < 0 || kickoff >= minuteOfDay;
    });
    if (next) {
      return {
        label: tr("Next game"),
        summary: [fmtDate(next.game_date), next.start_time || tr("Time TBC")].join(" · "),
        extra: [`${tr("vs")} ${opponent(next)}`, next.venue || tr("Venue TBC")].join(" · "),
      };
    }

    const latest = results.find((game) => hasTeam(game) &&
      Number.isFinite(game.home_score) && Number.isFinite(game.away_score));
    if (!latest) return { summary: tr("No fixtures or results yet.") };
    const { text, cls } = resultOf(latest, team.id);
    return {
      label: tr("Latest result"),
      summary: tr(RESULT_TEXT[cls], { score: text.slice(2).replace("-", "–"), opponent: opponent(latest) }),
      extra: fmtDate(latest.game_date),
    };
  };

  return (
    <section className="card my-teams" aria-labelledby="my-teams-heading">
      <div className="my-teams-heading">
        <h3 id="my-teams-heading">{tr("My teams")}</h3>
        {myTeams.teams.length > 0 && (
          <button type="button" className="csv-btn" onClick={() => show()}>{tr("Manage")}</button>
        )}
      </div>
      {visible.length ? (
        <ul className="my-teams-list">
          {visible.map((team) => {
            const game = detail(team);
            return (
              <li key={team.id}>
                <a className="my-teams-row" href={team.href}>
                  <span className="my-teams-star" aria-hidden="true">★</span>
                  <span className="my-teams-info">
                    <strong>{team.name}</strong>
                    <span>{game.label && <span className="gr-group">{game.label}</span>} {game.summary}</span>
                    {game.extra && <span className="muted">{game.extra}</span>}
                  </span>
                  <span className="my-teams-chevron" aria-hidden="true">›</span>
                </a>
              </li>
            );
          })}
        </ul>
      ) : (
        <>
          <p className="muted">{tr(myTeams.teams.length ? "No followed teams in this season and division." : "Follow teams to see their fixtures and results here.")}</p>
          <button type="button" className="csv-btn" onClick={() => show(true)}>{tr("Find a team")}</button>
        </>
      )}

      <dialog ref={dialog} className="my-teams-dialog" aria-labelledby="my-teams-dialog-title" onClose={reset}>
        <div className="my-teams-heading">
          <h3 id="my-teams-dialog-title">{tr(finding ? "Find a team" : "Manage My teams")}</h3>
          <button type="button" className="csv-btn my-teams-close" aria-label={tr("Close")} onClick={() => dialog.current.close()}>×</button>
        </div>
        {finding ? (
          <>
            <label className="sr-only" htmlFor="my-teams-search">{tr("Search team names")}</label>
            <input ref={searchInput} id="my-teams-search" type="search" value={query} autoComplete="off"
              placeholder={tr("Search team names")} onChange={(event) => setQuery(event.target.value)} />
            <p className="muted">{tr("Open a team and choose Follow team.")}</p>
            {matches.length > 0 ? (
              <ul className="my-teams-list">
                {matches.map((team) => (
                  <li key={team.href}>
                    <a className="my-teams-search-result" href={team.href} onClick={() => dialog.current.close()}>
                      <strong>{team.label}</strong>
                      <span className="muted">{group(groupName(team.season, team.group))}</span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : query.trim() && <p role="status">{tr("No teams found.")}</p>}
            <button type="button" className="csv-btn" onClick={() => { setFinding(false); setQuery(""); }}>{tr("Back to saved teams")}</button>
          </>
        ) : (
          <>
            <p className="muted">{tr("Saved on this browser")}</p>
            <ul className="my-teams-list">
              {myTeams.teams.map((saved, position) => {
                const team = inScope.get(saved.id) || saved;
                return (
                  <li className="my-teams-managed-row" key={team.id}>
                    <span className="my-teams-info">
                      <strong>{team.name}</strong>
                      <span className="muted">{group(team.groupName)}</span>
                    </span>
                    <button type="button" className="csv-btn" aria-label={tr("Remove {team}", { team: team.name })}
                      onClick={() => { myTeams.unfollow(team.id); setRemoved({ team: saved, position }); }}>{tr("Remove")}</button>
                  </li>
                );
              })}
            </ul>
            {removed && (
              <div className="my-teams-undo">
                <span role="status">{tr("{team} removed.", { team: removed.team.name })}</span>
                <button ref={undoButton} type="button" className="csv-btn" onClick={() => {
                  myTeams.follow(removed.team, removed.position);
                  setRemoved(null);
                  dialog.current.querySelector(".my-teams-find").focus();
                }}>{tr("Undo")}</button>
              </div>
            )}
            <button type="button" className="my-teams-find" onClick={() => setFinding(true)}>{tr("Find a team")}</button>
          </>
        )}
      </dialog>
    </section>
  );
}
