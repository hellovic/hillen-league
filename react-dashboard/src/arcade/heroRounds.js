const MAX_ROUNDS = 5;
const PLAYER_LIMIT = 8;
export const STATS = [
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

function nameKey(name) {
  if (typeof name !== "string") return "";
  const key = name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  if (!/\p{L}/u.test(key)) return "";
  return /^(?:unknown(?:player)?|playerunknown|unnamed|anonymous|noname|na|null|undefined|tbd|player|未知(?:球員)?|不詳|不明|無名氏?|匿名|未命名|待定|球員)\d*$/.test(key) ? "" : key;
}

function eligiblePlayers(box) {
  const names = new Set();
  const ids = new Set();
  return box.filter(player => {
    const key = nameKey(player.player_name);
    if (!key || !player.player_id || names.has(key) || ids.has(player.player_id) ||
        !/^\d+:\d+$/.test(player.minutes) || !/[1-9]/.test(player.minutes) ||
        !STATS.some(([stat]) => player[stat] > 0) ||
        !STATS.every(([stat]) => Number.isInteger(player[stat]) && player[stat] >= 0)) return false;
    names.add(key);
    ids.add(player.player_id);
    return true;
  });
}

export function buildRounds(games, previous = []) {
  const recentGames = new Set(previous.map(round => round.game.event_id));
  const recentAnswers = new Set(previous.map(round => nameKey(round.answer.player_name)));
  const rounds = [];
  const answers = new Set();
  // Stable sorting keeps random order within each group, even in small divisions.
  const fixtures = shuffle(games).sort((a, b) => recentGames.has(a.event_id) - recentGames.has(b.event_id));
  for (const game of fixtures) {
    // Shuffle before ranking to break efficiency ties fairly at the cutoff.
    const players = shuffle(eligiblePlayers(game.box))
      .sort((a, b) => (b.eff ?? -Infinity) - (a.eff ?? -Infinity))
      .slice(0, PLAYER_LIMIT);
    if (players.length < 4) continue;
    const candidates = shuffle(players).filter(player =>
      !answers.has(nameKey(player.player_name)) && /^\d+$/.test(player.jersey_no) &&
      !players.some(other => other !== player && other.team_id === player.team_id &&
        String(other.jersey_no) === String(player.jersey_no)));
    candidates.sort((a, b) => recentAnswers.has(nameKey(a.player_name)) - recentAnswers.has(nameKey(b.player_name)));
    for (const answer of candidates) {
      // A second matching stat line would make the question impossible without hints.
      const others = shuffle(players.filter(player => STATS.some(([key]) => player[key] !== answer[key])));
      if (others.length < 3) continue;
      const opponent = others.find(player => player.team_id !== answer.team_id);
      const choices = others.filter(player => player !== opponent).slice(0, opponent ? 2 : 3);
      if (opponent) choices.push(opponent);
      rounds.push({ game, answer, choices: shuffle([answer, ...choices]) });
      answers.add(nameKey(answer.player_name));
      break;
    }
    if (rounds.length === MAX_ROUNDS) break;
  }
  return rounds;
}
