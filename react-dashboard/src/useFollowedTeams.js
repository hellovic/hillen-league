import { trackAction } from "./analytics.js";
import { useCallback, useEffect, useState } from "react";

function read(key, valid) {
  try {
    const rows = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(rows)) return rows.filter(valid);
  } catch {
    // Storage may be disabled or contain an older format.
  }
  return [];
}

function useLocalList(key, valid) {
  const [rows, setRows] = useState(() => read(key, valid));
  useEffect(() => {
    const sync = (event) => {
      if (event.key === key || event.key === null) setRows(read(key, valid));
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [key, valid]);
  const save = useCallback((next) => {
    setRows(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Keep the in-memory list for this visit.
    }
  }, [key]);
  return [rows, save];
}

const validTeam = item => Number.isInteger(item?.id) && typeof item.name === "string" && typeof item.groupName === "string";
const validProfile = item => Number.isInteger(item?.id) && typeof item.name === "string" &&
  ["teams", "players"].includes(item.kind) && Number.isInteger(item.season) && Number.isInteger(item.group);

export function useFollowedTeams() {
  const [teams, save] = useLocalList("courtside-followed-teams", validTeam);
  return {
    teams,
    follow(team, position = teams.length) {
      if (teams.some(({ id }) => id === team.id)) return;
      const next = [...teams];
      next.splice(position, 0, team);
      save(next);
      trackAction("favourite_changed", "team", team.id, "add");
    },
    unfollow(id) {
      if (!teams.some(team => team.id === id)) return;
      trackAction("favourite_changed", "team", id, "remove");
      save(teams.filter((team) => team.id !== id));
    },
  };
}

const same = (a, b) => a.kind === b.kind && a.id === b.id && a.season === b.season && a.group === b.group;

export function useProfiles() {
  const [players, save] = useLocalList("courtside-players", validProfile);
  const [recent, update] = useLocalList("courtside-recent", validProfile);
  const has = profile => players.some(item => same(item, profile));
  return {
    players, recent, has,
    toggle(profile) {
      trackAction("favourite_changed", "player", profile.id, has(profile) ? "remove" : "add");
      save(has(profile) ? players.filter(item => !same(item, profile)) : [profile, ...players]);
    },
    visit(profile) {
      if (!validProfile(profile) || (recent.length && same(recent[0], profile))) return;
      update([profile, ...recent.filter(item => !same(item, profile))].slice(0, 12));
    },
    clear: () => update([]),
  };
}
