import test from "node:test";
import assert from "node:assert/strict";
import { createScaler } from "../game/res-scale.mjs";

// Feeds frames of `ms` for `totalMs`; returns the scales seen after each change.
function feed(s, ms, totalMs, changes = []) {
  for (let t = 0; t < totalMs; t += ms) if (s.frame(ms)) changes.push(s.scale);
  return changes;
}

test("steady 16.7 ms frames never drop the scale", () => {
  const s = createScaler();
  assert.deepEqual(feed(s, 16.7, 60000), []);
  assert.equal(s.scale, 1);
});

test("a hitch of 6 frames at 34 ms, then steady, never drops the scale", () => {
  const s = createScaler();
  const changes = feed(s, 16.7, 5000);
  for (let i = 0; i < 6; i++) if (s.frame(34)) changes.push(s.scale);
  feed(s, 16.7, 30000, changes);
  assert.deepEqual(changes, []);
  assert.equal(s.scale, 1);
});

test("sustained 30 ms frames drop to 0.75 after about 2 s, then to 0.5, never lower", () => {
  const s = createScaler();
  let t = 0, first = 0;
  while (s.scale === 1 && t < 10000) { s.frame(30); t += 30; }
  first = t;
  assert.equal(s.scale, 0.75);
  assert.ok(first >= 2000 && first <= 2600, `first drop at ${first} ms`);
  assert.deepEqual(feed(s, 30, 20000), [0.5]);
  assert.equal(s.scale, 0.5);
});

test("recovers by 0.25 after 10 s of good frames, up to 1", () => {
  const s = createScaler();
  feed(s, 30, 6000);
  assert.equal(s.scale, 0.5);
  let t = 0;
  while (s.scale === 0.5 && t < 30000) { s.frame(16.7); t += 16.7; }
  assert.equal(s.scale, 0.75);
  assert.ok(t >= 10000 - 250 && t <= 10500, `recovered after ${t} ms`);
  assert.deepEqual(feed(s, 16.7, 30000), [1]);
});

test("at the lowest scale it spares one thing more every 2 s, up to three; the scale does not change", () => {
  const s = createScaler(), seen = [];
  for (let t = 0; t < 30000; t += 30) { s.frame(30); if (seen.at(-1) !== `${s.scale} ${s.spare}`) seen.push(`${s.scale} ${s.spare}`); }
  assert.deepEqual(seen, ["1 0", "0.75 0", "0.5 0", "0.5 1", "0.5 2", "0.5 3"]);
});
test("what was spared comes back one by one before the resolution, later each time it was too soon", () => {
  const s = createScaler(), good = (until) => { let t = 0; while (!until() && t < 1e6) { s.frame(16.7); t += 16.7; } return t; };
  feed(s, 30, 7000);
  assert.deepEqual([s.scale, s.spare], [0.5, 1]);
  const first = good(() => s.spare === 0);
  assert.equal(s.scale, 0.5);
  feed(s, 30, 2600);
  assert.equal(s.spare, 1);
  assert.ok(first > 19000 && good(() => s.spare === 0) > 1.8 * first);
  good(() => s.scale === 1);
  assert.deepEqual([s.scale, s.spare], [1, 0]);
});

test("a slow window resets the good streak", () => {
  const s = createScaler();
  feed(s, 30, 3000);
  assert.equal(s.scale, 0.75);
  feed(s, 16.7, 9000);
  feed(s, 30, 300); // one bad window
  assert.deepEqual(feed(s, 16.7, 9000), []);
  assert.equal(s.scale, 0.75);
});

test("gaps over 500 ms are ignored", () => {
  const s = createScaler();
  for (let i = 0; i < 20; i++) assert.equal(s.frame(900), false);
  assert.equal(s.scale, 1);
});

test("hold(): the next 2 s of frames are ignored (scene entry, resume)", () => {
  const s = createScaler();
  s.hold();
  feed(s, 30, 1990);
  assert.equal(s.scale, 1);
  // After the grace the usual 2 s of slow windows are still needed.
  let t = 0;
  while (s.scale === 1 && t < 10000) { s.frame(30); t += 30; }
  assert.ok(t >= 2000, `dropped ${t} ms after the grace`);
});

test("hold() clears a half-built slow streak", () => {
  const s = createScaler();
  feed(s, 30, 1900);
  s.hold();
  feed(s, 16.7, 2000);
  assert.deepEqual(feed(s, 30, 1900), []);
  assert.equal(s.scale, 1);
});
