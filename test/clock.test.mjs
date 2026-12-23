import test from "node:test";
import assert from "node:assert/strict";
import { createClock } from "../game/clock.mjs";

const DAY = 24 * 60 * 1000; // ms of play in one day
function setup(o = {}) {
  const disk = new Map(), writes = [];
  const storage = { get: async (k) => disk.get(k) ?? null, set: async (k, v) => { writes.push(v); disk.set(k, v); } };
  const make = (more) => createClock({ storage, ...o, ...more });
  return { disk, writes, make, c: make() };
}
const at = (hour, minute = 0) => setup({ start: hour * 60 + minute }).c;

test("starts at seven on day 0, one game minute a second", () => {
  const { c } = setup();
  assert.deepEqual([c.ms, c.day, c.hour, c.minuteOfDay], [420000, 0, 7, 420]);
  c.advance(1000);
  assert.equal(c.minuteOfDay, 421);
  c.advance(59000);
  assert.equal(c.hour, 8);
  c.advance(500);
  assert.deepEqual([c.minuteOfDay, c.hour], [480, 8 + 0.5 / 60]);
});

test("a full day, and midnight", () => {
  const { c } = setup();
  c.advance(DAY);
  assert.deepEqual([c.day, c.minuteOfDay, c.ms], [1, 420, DAY + 420000]);
  const n = at(23, 59);
  n.advance(999);
  assert.equal(n.day, 0);
  n.advance(1);
  assert.deepEqual([n.day, n.hour, n.minuteOfDay, n.ms], [1, 0, 0, DAY]);
});

test("night from 19 to 6", () => {
  for (const [h, m, night] of [[18, 59, false], [19, 0, true], [0, 0, true], [5, 59, true], [6, 0, false], [12, 0, false]]) assert.equal(at(h, m).isNight, night, `${h}:${m}`);
});

test("text in both languages", () => {
  for (const [h, m, es, en] of [[19, 5, "7:05 p. m.", "7:05 pm"], [12, 0, "12:00 p. m.", "12:00 pm"], [0, 0, "12:00 a. m.", "12:00 am"], [7, 30, "7:30 a. m.", "7:30 am"]]) {
    assert.equal(at(h, m).text("es"), es);
    assert.equal(at(h, m).text("es-CO"), es);
    assert.equal(at(h, m).text("en"), en);
  }
});

test("a huge or broken dt", () => {
  const { c } = setup();
  c.advance(1000 * DAY + 1000);
  assert.deepEqual([c.day, c.minuteOfDay], [1000, 421]);
  for (const bad of [NaN, Infinity, -5000, undefined]) c.advance(bad);
  assert.equal(c.ms, 1000 * DAY + 421000);
});

test("saved and loaded, at most every 10 s, and on leaving", async () => {
  const { c, make, writes } = setup();
  await c.save();
  c.advance(9999);
  await c.save();
  assert.equal(writes.length, 1);
  c.advance(1);
  await c.save();
  assert.equal(writes.length, 2);
  c.advance(1);
  await c.save(true);
  assert.equal(writes.length, 3);
  assert.equal(c.save(true), undefined, "nothing new");
  const again = make();
  await again.load();
  assert.equal(again.ms, c.ms);
});

test("garbage starts at start", async () => {
  for (const bad of [null, "", "{", "null", "5", "[]", '{"v":0,"ms":5}', '{"v":1,"ms":"5"}', '{"v":1,"ms":-1}', '{"v":1,"ms":1e999}']) {
    const { c, disk } = setup({ start: 60 });
    disk.set("ciudad.clock", bad);
    await c.load();
    assert.equal(c.ms, 60000, String(bad));
  }
});

test("a read that fails never resets the saved time: it is tried again", async () => {
  let fail = true, disk = JSON.stringify({ v: 1, ms: DAY });
  const writes = [], c = createClock({ storage: { get: async () => { if (fail) throw new Error("no"); return disk; }, set: async (k, v) => { writes.push(v); disk = v; } } });
  await c.load();
  c.advance(2000);
  await c.save();
  await c.save(true);
  assert.equal(writes.length, 0);
  fail = false;
  c.advance(10000);
  await c.save();
  assert.equal(c.ms, DAY + 12000);
  assert.deepEqual(JSON.parse(disk), { v: 1, ms: DAY + 12000 });
  assert.equal(writes.length, 1);
});

test("a write that fails is tried again", async () => {
  let fail = true;
  const writes = [], c = createClock({ storage: { get: async () => null, set: async (k, v) => { if (fail) throw new Error("full"); writes.push(v); } } });
  await c.load();
  await c.save(true);
  fail = false;
  await c.save(true);
  assert.equal(writes.length, 1);
});

test("what is played while loading counts, and is not saved over the old time", async () => {
  let give;
  const writes = [], c = createClock({ storage: { get: () => new Promise((r) => { give = r; }), set: async (k, v) => writes.push(v) } });
  const loading = c.load();
  c.advance(3000);
  await c.save(true);
  assert.equal(writes.length, 0);
  give(JSON.stringify({ v: 1, ms: DAY }));
  await loading;
  assert.equal(c.ms, DAY + 3000);
});

test("the day of the week: a game starts on a Monday", () => {
  const { c } = setup();
  const names = [];
  for (let i = 0; i < 8; i++, c.advance(DAY)) names.push([c.weekday, c.weekdayName("es"), c.weekdayName("en")]);
  assert.deepEqual(names.map((n) => n[0]), [0, 1, 2, 3, 4, 5, 6, 0]);
  assert.deepEqual(names.map((n) => n[1]), ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo", "lunes"]);
  assert.deepEqual(names.map((n) => n[2]), ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday", "Monday"]);
  const n = at(23, 59);
  n.advance(1000);
  assert.equal(n.weekdayName("es-CO"), "martes");
});

test("the part of the day, at its edges", () => {
  for (const [h, m, part, es, en] of [[0, 0, "early morning", "de la madrugada", "in the early hours"], [5, 59, "early morning", "de la madrugada", "in the early hours"],
    [6, 0, "morning", "de la mañana", "in the morning"], [11, 59, "morning", "de la mañana", "in the morning"], [12, 0, "afternoon", "de la tarde", "in the afternoon"],
    [18, 59, "afternoon", "de la tarde", "in the afternoon"], [19, 0, "night", "de la noche", "at night"], [23, 59, "night", "de la noche", "at night"]]) {
    const c = at(h, m);
    assert.deepEqual([c.part, c.partName("es"), c.partName("en")], [part, es, en], `${h}:${m}`);
  }
});

test("skipTo jumps forwards only, and day and hour go with it", () => {
  const c = createClock({ storage: { get: async () => null, set: async () => {} } });
  c.skipTo(1_440_000 + 7 * 60000);
  assert.deepEqual([c.day, c.hour, c.weekday], [1, 7, 1]);
  c.skipTo(0); c.skipTo(NaN); c.skipTo(Infinity);
  assert.equal(c.ms, 1_440_000 + 7 * 60000);
});
