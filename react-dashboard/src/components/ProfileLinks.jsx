import { useLocale } from "../locale.jsx";
import { contextHash } from "../utils.js";
import { groupName } from "../data.js";

export default function ProfileLinks({ profiles, groups, season }) {
  const { t, group } = useLocale();
  const visible = item => item.season === season && groups.some(g => g.group_id === item.group);
  const players = profiles.players.filter(visible);
  const recent = profiles.recent.filter(visible).slice(0, 5);
  if (!players.length && !recent.length) return null;
  const links = items => items.map(item => {
    const href = contextHash(item.kind + "/" + item.id, item);
    return <a key={href} className="row-link" href={href}>
      {item.name} <small>{t(item.kind === "teams" ? "Team" : "Player")} · {group(groupName(season, item.group))}</small>
    </a>;
  });
  return <section className="card profile-links">
    {!!players.length && <><h3>{t("Favourite players")}</h3>{links(players)}</>}
    {!!recent.length && <details>
      <summary>{t("Recently viewed")}</summary>
      {links(recent)}
      <button className="csv-btn" onClick={profiles.clear}>{t("Clear all history")}</button>
    </details>}
  </section>;
}
