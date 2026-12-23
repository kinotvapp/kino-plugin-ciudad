import test from "node:test";
import assert from "node:assert/strict";
import { createChatter } from "../game/chatter.mjs";

const couple = (x = 50) => { const a = { id: 1, x, y: 0 }, b = { id: 2, x: x + 16, y: 0 }; a.mate = b; a.mateId = 2; b.mate = a; b.mateId = 1; return [a, b]; };
// What is said over `ms`, each turn heard for `voice` ms: [when, syllables, who].
function run(people, { ms = 120000, voice = 800, fits = () => true, heard = true, kino = { x: 0, y: 0 } } = {}) {
  const chatter = createChatter({ seed: 3 }), said = [], crowd = { count: people.length, at: (i) => people[i] };
  let t = 0, until = 0, who = -1;
  for (; t < ms; t += 50) chatter.update(50, crowd, kino, fits, (id) => id === who && t < until, (n, id) => { said.push([t, n, id]); if (heard) { who = id; until = t + voice; } return heard; });
  return said;
}

test("a couple near him chat by turns, 4 to 9 syllables, 1 to 3 s apart, with a longer rest now and then", () => {
  const said = run(couple());
  assert.ok(said.length > 20, `${said.length}`);
  for (const [, n] of said) assert.ok(n >= 4 && n <= 9, `${n}`);
  for (let i = 1; i < said.length; i++) assert.notEqual(said[i][2], said[i - 1][2]);
  const gaps = said.slice(1).map(([t], i) => t - said[i][0] - 800); // silence after the voice ends
  for (const g of gaps) assert.ok((g >= 950 && g <= 3100) || (g >= 5950 && g <= 10100), `${g}`);
  assert.ok(gaps.some((g) => g > 5000) && gaps.filter((g) => g < 3200).length > gaps.length / 2, gaps.join());
});

test("nobody alone, far, or in no state to chat; the nearest couple; what is not heard is tried again", () => {
  assert.deepEqual(run([{ id: 3, x: 10, y: 0, mate: null, mateId: -1 }]), []);
  assert.deepEqual(run(couple(200)), []);
  const [a, b] = couple();
  assert.deepEqual(run([a, b], { fits: (p) => p !== b }), []);
  a.mateId = 9; b.mateId = 9;
  assert.deepEqual(run([a, b]), [], "a mate who is somebody else by now");
  const [c, d] = couple(20), far = couple(80);
  far[0].id = far[1].mateId = 5; far[1].id = far[0].mateId = 6;
  assert.ok(run([...far, c, d]).every(([, , id]) => id <= 2));
  assert.ok(run(couple(), { ms: 5000, heard: false }).length >= 3);
});
