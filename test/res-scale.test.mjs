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

const steps = (s, ms, totalMs) => { const seen = []; for (let t = 0; t < totalMs; t += ms) { s.frame(ms); const now = `${s.scale} ${s.spare}`; if (seen.at(-1) !== now) seen.push(now); } return seen; };

test("a slow phone: pixels first, to the page's own, then what is spared, one thing every 2 s, then fewer pixels still", () => {
  assert.deepEqual(steps(createScaler({ max: 2 }), 30, 40000), ["2 0", "1.5 0", "1 0", "1 1", "1 2", "1 3", "1 4", "0.75 4", "0.5 4"]);
  assert.deepEqual(steps(createScaler({ max: 1.3 }), 30, 7000), ["1.3 0", "1 0", "1 1", "1 2"]);
  assert.deepEqual(steps(createScaler(), 30, 40000), ["1 0", "1 1", "1 2", "1 3", "1 4", "0.75 4", "0.5 4"], "a screen with no more pixels than the page");
});
test("each step takes some 2 s of slow frames, and only a change of the scale says so", () => {
  const s = createScaler({ max: 2 });
  let t = 0;
  while (s.scale === 2 && t < 10000) { s.frame(30); t += 30; }
  assert.ok(t >= 2000 && t <= 2600, `first drop at ${t} ms`);
  assert.deepEqual(feed(s, 30, 40000), [1, 0.75, 0.5]);
});
test("a quick one takes them back the other way round, up to where it began", () => {
  for (const max of [1.3, 2]) {
    const s = createScaler({ max }), down = steps(s, 30, 40000);
    assert.deepEqual(steps(s, 16.7, 200000), down.reverse());
  }
});
test("the scale comes back after 10 s of good frames", () => {
  const s = createScaler({ max: 2 });
  feed(s, 30, 3000);
  let t = 0;
  while (s.scale === 1.5 && t < 30000) { s.frame(16.7); t += 16.7; }
  assert.equal(s.scale, 2);
  assert.ok(t >= 10000 - 250 && t <= 10500, `recovered after ${t} ms`);
});
test("what was spared comes back later each time it was too soon", () => {
  const s = createScaler(), good = () => { let t = 0; while (s.spare && t < 1e6) { s.frame(16.7); t += 16.7; } return t; };
  feed(s, 30, 3000);
  assert.equal(s.spare, 1);
  const first = good();
  feed(s, 30, 2600);
  assert.equal(s.spare, 1);
  assert.ok(first > 19000 && good() > 1.8 * first);
});

test("a slow window resets the good streak", () => {
  const s = createScaler({ max: 2 });
  feed(s, 30, 3000);
  assert.equal(s.scale, 1.5);
  feed(s, 16.7, 9000);
  feed(s, 30, 300); // one bad window
  assert.deepEqual(feed(s, 16.7, 9000), []);
  assert.equal(s.scale, 1.5);
});

test("gaps over 500 ms are ignored", () => {
  const s = createScaler();
  for (let i = 0; i < 20; i++) assert.equal(s.frame(900), false);
  assert.equal(s.scale, 1);
});

test("hold(): the next 2 s of frames are ignored (scene entry, resume)", () => {
  const s = createScaler({ max: 2 });
  s.hold();
  feed(s, 30, 1990);
  assert.equal(s.scale, 2);
  // After the grace the usual 2 s of slow windows are still needed.
  let t = 0;
  while (s.scale === 2 && t < 10000) { s.frame(30); t += 30; }
  assert.ok(t >= 2000, `dropped ${t} ms after the grace`);
});

test("hold() clears a half-built slow streak", () => {
  const s = createScaler({ max: 2 });
  feed(s, 30, 1900);
  s.hold();
  feed(s, 16.7, 2000);
  assert.deepEqual(feed(s, 30, 1900), []);
  assert.equal(s.scale, 2);
});
