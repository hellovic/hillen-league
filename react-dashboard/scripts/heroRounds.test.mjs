import test from "node:test";
import assert from "node:assert/strict";
import { buildRounds } from "../src/arcade/heroRounds.js";

function game(event_id, names) {
  return { event_id, box: names.map((player_name, i) => ({
    player_name, player_id: i + 1, team_id: i % 2, jersey_no: i, minutes: "1:00",
    pts: i + 1, tot_reb: 0, ast: 0, stl: 0, blk: 0, eff: 20 - i,
  })) };
}
const names = ["陳小明", "A. Lee", "林文", "O’Neil"];

test("placeholders, duplicates and DNPs cannot appear in any slot", () => {
  for (const extra of ["///", ".", " UNKNOWN ", "Unknown Player #9", "N/A", "未知", "123", "Ａ．Ｌｅｅ", null]) {
    assert.deepEqual(buildRounds([game(1, [...names.slice(0, 3), extra])]), []);
  }
  const fixture = game(1, names);
  fixture.box[0].minutes = "00:00";
  assert.deepEqual(buildRounds([fixture]), []);
});

test("replay can select outside the top four and avoids identical stat lines", () => {
  const fixture = game(1, [...names, "李五", "李六"]);
  fixture.box[5].pts = fixture.box[4].pts;
  const previous = fixture.box.slice(0, 4).map(answer => ({ game: fixture, answer }));
  const [{ answer, choices }] = buildRounds([fixture], previous);
  assert.equal(answer.pts, 5);
  assert.equal(choices.length, 4);
  assert.deepEqual(choices.filter(p => p.pts === 5), [answer]);
});

test("replay rotates games and answers when the group has enough of both", () => {
  const games = Array.from({ length: 10 }, (_, i) => game(i, names.map(name => name + i)));
  const first = buildRounds(games);
  const both = first.concat(buildRounds(games, first));
  assert.equal(new Set(both.map(r => r.game.event_id)).size, 10);
  assert.equal(new Set(both.map(r => r.answer.player_name)).size, 10);
});

test("all four choices come from the top eight nonzero performances", () => {
  const fixture = game(1, Array.from({ length: 12 }, (_, i) => "陳明" + i));
  fixture.box[0].pts = 0;
  const previous = fixture.box.slice(1, 8).map(answer => ({ game: fixture, answer }));
  const [{ answer, choices }] = buildRounds([fixture], previous);
  assert.equal(answer, fixture.box[8]);
  assert.ok(choices.every(player => fixture.box.slice(1, 9).includes(player)));
});

test("skip a game with fewer than four nonzero stat lines", () => {
  const fixture = game(1, names);
  fixture.box[0].pts = 0;
  assert.deepEqual(buildRounds([fixture]), []);
});
