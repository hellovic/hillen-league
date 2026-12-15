// League fixtures are published in Hong Kong time (UTC+8).
function instant(date, time) {
  const match = /^(0?[1-9]|1[0-2]):([0-5]\d)\s*(AM|PM)$/i.exec(time?.trim() || "");
  if (!match || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const hour = Number(match[1]) % 12 + (match[3].toUpperCase() === "PM" ? 12 : 0);
  const midnight = Date.parse(date + "T00:00:00Z");
  if (!Number.isFinite(midnight) || new Date(midnight).toISOString().slice(0, 10) !== date) return null;
  return midnight + ((hour - 8) * 60 + Number(match[2])) * 60000;
}

const stamp = ms => new Date(ms).toISOString().slice(0, 19).replace(/[-:]/g, "") + "Z";
const escapeText = value => String(value ?? "").replace(/[\\,;]/g, "\\$&").replace(/\r\n?|\n/g, "\\n");

// RFC 5545 limits content lines to 75 octets, including continuation spaces.
function fold(line) {
  const encoder = new TextEncoder();
  let bytes = 0, out = "";
  for (const char of line) {
    const size = encoder.encode(char).length;
    if (bytes + size > 75) {
      out += "\r\n ";
      bytes = 1;
    }
    out += char;
    bytes += size;
  }
  return out;
}

export function calendarEvent(game, now = Date.now()) {
  if (game.status !== "scheduled") return null;
  const start = instant(game.game_date, game.start_time);
  if (start == null) return null;
  const end = instant(game.game_date, game.end_time);
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Hillen League//CourtSide//EN",
    "BEGIN:VEVENT", "UID:hillen-" + game.event_id + "@hellovic.github.io",
    "DTSTAMP:" + stamp(now), "DTSTART:" + stamp(start),
    ...(end > start ? ["DTEND:" + stamp(end)] : []),
    "SUMMARY:" + escapeText(game.home_name + " vs " + game.away_name),
    "LOCATION:" + escapeText(game.venue),
    "END:VEVENT", "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}
