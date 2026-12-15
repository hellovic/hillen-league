import { test } from "node:test";
import assert from "node:assert/strict";
import { calendarEvent } from "../src/calendar.js";

const fixture = { event_id: 23472, game_date: "2026-12-13", start_time: "07:00 PM", end_time: "08:00 PM",
  status: "scheduled", home_name: "St Patricks School", away_name: "林文燦", venue: "彩榮路體育館(B)" };

test("Hong Kong fixtures use UTC including midnight and noon", () => {
  assert.match(calendarEvent(fixture), /DTSTART:20261213T110000Z\r\nDTEND:20261213T120000Z/);
  assert.match(calendarEvent({ ...fixture, start_time: "12:00 AM" }), /DTSTART:20261212T160000Z/);
  assert.match(calendarEvent({ ...fixture, start_time: "12:00 PM" }), /DTSTART:20261213T040000Z/);
});

test("escape and fold multilingual fields without splitting characters", () => {
  const venue = fixture.venue.repeat(6);
  const file = calendarEvent({ ...fixture, venue: venue + ", A;B\nHall" });
  assert.ok(file.split("\r\n").every(line => Buffer.byteLength(line) <= 75));
  assert.ok(file.replaceAll("\r\n ", "").includes(venue + "\\, A\\;B\\nHall"));
});

test("skip completed or undated games and avoid guessing an end time", () => {
  for (const change of [{ status: "completed" }, { start_time: "" }, { game_date: "2026-02-31" }])
    assert.equal(calendarEvent({ ...fixture, ...change }), null);
  assert.doesNotMatch(calendarEvent({ ...fixture, end_time: null }), /DTEND/);
});
