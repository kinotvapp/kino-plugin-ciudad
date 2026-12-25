import test from "node:test";
import assert from "node:assert/strict";
import { createStory } from "../game/story.mjs";

const at = (c, r) => [(c + 0.5) * 32, (r + 0.5) * 32];
async function setup(o = {}, disk = new Map()) {
  const writes = [], events = [];
  const storage = { get: async (k) => disk.get(k) ?? null, set: async (k, v) => { writes.push(v); disk.set(k, v); } };
  const make = () => createStory({ storage, onEvent: (e) => events.push(`${e.type} ${e.mission.id}`), ...o });
  const s = make();
  await s.load();
  return { s, disk, writes, events, make };
}
const line = (x) => ({ es: x, en: x });
const made = (id, steps) => ({ id, name: line(id), giver: "carlos", offer: [line("?")], accept: { text: line("y"), reply: line("y") }, decline: { text: line("n"), reply: line("n") }, steps, pay: 1 });
const talk = { kind: "hablar", who: "esperanza", goal: line("talk"), lines: [line("hi")], options: [{ text: line("a"), reply: line("a") }, { text: line("b"), reply: line("b") }] };

test("the errand from the offer to the pay", async () => {
  const { s, events } = await setup();
  assert.deepEqual({ ...s.target }, { id: 2416, x: 7376, y: 2128, person: true });
  assert.equal(s.goal, null);
  assert.equal(s.talkWith(6257), null);
  assert.equal(s.talkWith(2416).options.length, 2);
  s.talked(2416, 1); assert.equal(s.mission, null);           // declined: still offered
  s.talked(2416, 0); assert.equal(s.mission.id, "mandado");
  assert.equal(s.carrying.es, "un mercado");
  assert.equal(s.talkWith(6257), null);                       // not her turn before he gets there
  s.reach(7376, 2128); assert.equal(s.step, 0);
  s.reach(12080, 4144); assert.equal(s.step, 1);
  assert.equal(s.target.id, 6257);
  s.talked(2416); assert.equal(s.step, 1);                    // somebody else changes nothing
  s.talked(6257); s.talked(6257);                             // twice pays once
  assert.deepEqual(events, ["start mandado", "done mandado"]);
  assert.deepEqual([s.mission, s.target, s.carrying, s.isDone("mandado")], [null, null, null, true]);
});

test("offered", async () => {
  const { s } = await setup();
  assert.deepEqual(s.offered, { id: "mandado", name: { es: "El mandado", en: "The errand" }, who: 2416 });
  s.talked(2416, 0);
  assert.equal(s.offered, null);
});

test("the target is one object, and where to go is not a person", async () => {
  const { s } = await setup();
  const target = s.target;
  assert.deepEqual([s.isCast(2416), s.isCast(6257), s.isCast(1)], [true, true, false]);
  s.talked(2416, 0);
  assert.equal(s.target, target);
  const [x, y] = at(377, 129);
  assert.deepEqual({ ...s.target }, { id: -1, x, y, person: false });
  s.reach(x - 24 * 32 - 1, y); assert.equal(s.step, 0);
  s.reach(x - 24 * 32, y); assert.equal(s.step, 1);
});

test("goes on where it was", async () => {
  const { s, make, events, writes } = await setup();
  const again = async () => {
    await s.save(true);
    const n = events.length, b = make();
    await b.load();
    assert.equal(events.length, n, "no event on load");
    assert.deepEqual([b.mission, b.step, b.isDone("mandado")], [s.mission, s.step, s.isDone("mandado")]);
    assert.equal(s.save(true), undefined, "nothing new");
  };
  assert.equal(s.save(true), undefined);
  assert.equal(writes.length, 0);
  s.talked(2416, 0); await again();
  s.reach(...at(377, 129)); await again();
  s.talked(6257); await again();
  assert.equal(writes.length, 3);
});

test("unread: nothing offered, nothing written", async () => {
  let fail = true;
  const writes = [], s = createStory({ storage: { get: async () => { if (fail) throw new Error("no"); return null; }, set: async (k, v) => writes.push(v) } });
  await s.load();
  assert.deepEqual([s.read, s.target, s.talkWith(2416)], [false, null, null]);
  s.talked(2416, 0);
  await s.save(true);
  assert.equal(writes.length, 0);
  fail = false;
  await s.save(true);
  assert.deepEqual([s.read, s.mission, s.talkWith(2416).options.length, writes.length], [true, null, 2, 0]);
});

test("a get that never settles", () => {
  const s = createStory({ storage: { get: () => new Promise(() => {}), set: async () => assert.fail("written") } });
  s.load();
  assert.equal(s.save(true), undefined);
  assert.equal(s.target, null);
});

test("broken data starts over", async () => {
  for (const bad of ["{", '{"v":1,"mission":"nope","step":0}', '{"v":1,"mission":"mandado","step":99}', "null"]) {
    const { s } = await setup({}, new Map([["ciudad.story", bad]]));
    assert.deepEqual([s.read, s.mission, s.step, s.target?.id], [true, null, 0, 2416], bad);
    assert.ok(s.talkWith(2416), bad);
  }
});

test("a choice is kept", async () => {
  const { s, make, disk } = await setup({ missions: [made("test", [talk, talk])] });
  s.talked(2416, 0);
  assert.equal(s.talkWith(6257).options.length, 2);
  s.talked(6257, 1);
  await s.save(true);
  const b = make();
  await b.load();
  assert.equal(b.step, 1);
  b.talked(6257);                                             // no choice: the write holds what was read
  await b.save(true);
  assert.equal(JSON.parse(disk.get("ciudad.story")).choices["test.0"], 1);
  await b.save(true);
  const c = make();
  await c.load();
  assert.ok(c.isDone("test"));
});

test("the choice is saved under its mission and step", async () => {
  const { s, disk } = await setup({ missions: [made("test", [talk])] });
  s.talked(2416, 0);
  s.talked(6257, 1);
  await s.save(true);
  assert.deepEqual(JSON.parse(disk.get("ciudad.story")), { v: 1, done: ["test"], mission: null, step: 0, choices: { "test.0": 1 } });
});

test("missions come in order", async () => {
  const { s } = await setup({ missions: [made("one", [talk]), made("two", [talk])] });
  s.talked(2416, 0);
  assert.equal(s.mission.id, "one");
  assert.equal(s.talkWith(2416), null);
  s.talked(6257);
  s.talked(2416, 0);
  assert.equal(s.mission.id, "two");
});

test("a write that fails is tried again", async () => {
  let fail = true;
  const writes = [], s = createStory({ storage: { get: async () => null, set: async (k, v) => { if (fail) throw new Error("full"); writes.push(v); } } });
  await s.load();
  s.talked(2416, 0);
  await s.save(true);
  fail = false;
  await s.save(true);
  assert.equal(writes.length, 1);
});

// A storage that counts its calls, fails on demand, and a clock the test moves.
function flaky() {
  const f = { gets: 0, sets: 0, time: 0, failGet: false, failSet: false };
  f.s = createStory({ now: () => f.time, storage: {
    get: async () => { f.gets++; if (f.failGet) throw new Error("no"); return null; },
    set: async () => { f.sets++; if (f.failSet) throw new Error("full"); },
  } });
  f.frames = async (n = 100) => { for (let i = 0; i < n; i++) await f.s.save(); };
  return f;
}

test("a failing read is tried again 10 s later, or at once on leaving", async () => {
  const f = flaky();
  f.failGet = true;
  await f.s.load();
  await f.frames();
  assert.equal(f.gets, 1);
  f.time = 9999; await f.frames();
  assert.equal(f.gets, 1);
  f.time = 10000; await f.frames();
  assert.equal(f.gets, 2);
  await f.s.save(true);
  assert.equal(f.gets, 3);
});

test("a failing write is tried again 10 s later, or at once on leaving", async () => {
  const f = flaky();
  await f.s.load();
  f.failSet = true;
  f.s.talked(2416, 0);
  await f.frames();
  assert.equal(f.sets, 1);
  f.time = 9999; await f.frames();
  assert.equal(f.sets, 1);
  f.time = 10000; await f.frames();
  assert.equal(f.sets, 2);
  await f.s.save(true);
  assert.equal(f.sets, 3);
  f.failSet = false;
  f.time = 20000; await f.frames();
  assert.equal(f.sets, 4);
  f.s.reach(...at(377, 129)); await f.frames();               // healthy again: a change is written at once
  assert.equal(f.sets, 5);
});

test("a change during a slow write is written by the same call", async () => {
  const pending = [];
  let disk = null, sets = 0, flying = 0;
  const s = createStory({ storage: { get: async () => null, set: (k, v) => new Promise((r) => {
    sets++;
    assert.equal(++flying, 1, "one write at a time");
    pending.push(() => { flying--; disk = v; r(); });
  }) } });
  await s.load();
  s.talked(2416, 0);
  const first = s.save();
  s.reach(...at(377, 129));
  assert.equal(s.save(true), undefined);                      // leaving, and never called again
  pending[0]();
  await new Promise(setImmediate);
  pending[1]?.();
  await first;
  assert.equal(sets, 2);
  assert.equal(JSON.parse(disk).step, 1);
});

test("choices saved as a list start over", async () => {
  const { s, disk } = await setup({ missions: [made("test", [talk, talk])] }, new Map([["ciudad.story", '{"v":1,"done":[],"mission":"test","step":0,"choices":[]}']]));
  s.talked(6257, 1);
  await s.save(true);
  assert.deepEqual(JSON.parse(disk.get("ciudad.story")).choices, { "test.0": 1 });
});

test("a mission already done is not active again", async () => {
  const { s } = await setup({}, new Map([["ciudad.story", '{"v":1,"done":["mandado"],"mission":"mandado","step":1}']]));
  assert.deepEqual([s.mission, s.step, s.target, s.talkWith(6257), s.isDone("mandado")], [null, 0, null, null, true]);
});

test("carried until it is handed over", async () => {
  const give = { ...talk, kind: "entregar" }, { s } = await setup({ missions: [{ ...made("test", [talk, give, talk]), thing: line("box") }] });
  s.talked(2416, 0);
  const seen = [s.carrying?.es];
  for (let i = 0; i < 2; i++) { s.talked(6257); seen.push(s.carrying?.es ?? null); }
  assert.deepEqual(seen, ["box", "box", null]);
});
