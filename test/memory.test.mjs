import test from "node:test";
import assert from "node:assert/strict";
import { createMemory, EVENTS } from "../game/memory.mjs";

const DAY = 1_440_000; // a game day in clock.ms
function setup(o = {}) {
  const clock = { t: 1_800_000_000_000 }, disk = new Map(), writes = [];
  const storage = o.storage ?? { get: async (k) => disk.get(k) ?? null, set: async (k, v) => { writes.push(v); disk.set(k, v); } };
  const make = () => createMemory({ storage, now: () => clock.t, ...o });
  return { clock, disk, writes, make, m: make() };
}

test("every event is remembered, newest first, and repeats merge", () => {
  const { m, clock } = setup({ each: 20 });
  for (const what of EVENTS) { clock.t += 1000; m.note(1, what, "El Centro"); }
  assert.deepEqual(m.of(1).map((e) => e.what), [...EVENTS].reverse());
  clock.t += 1000;
  m.note(1, "bumped", { es: "El Sur", en: "The South" });
  const [first] = m.of(1);
  assert.equal(first.what, "bumped");
  assert.equal(first.n, 2);
  assert.deepEqual(first.where, { es: "El Sur", en: "The South" });
  assert.equal(m.of(1).length, EVENTS.length);
  clock.t += 5000;
  assert.equal(m.of(1)[0].ago, 5000);
  m.note(1, "nonsense");
  assert.equal(m.of(1).length, EVENTS.length);
  assert.deepEqual(m.of(2), []);
});

test("feelings move the right way and calm down with time", () => {
  const after = (...events) => { const s = setup(); for (const e of events) s.m.note(1, e); return s; };
  const now = (...events) => after(...events).m.feels(1);
  assert.equal(now(), 0);
  assert.ok(now("bumped") < 0);
  assert.ok(now("hit") < now("bumped"));
  assert.ok(now("beat_kino") > 0);
  assert.ok(now("hit", "beat_kino") > now("hit"));
  assert.ok(now("talked") > 0);
  assert.ok(now("saw_fight", "saw_fight") > now("hit", "hit"), "witnesses care less");
  assert.equal(now("run_over"), 0, "the car did it, not Kino");
  assert.equal(now("hit", "hit", "hit", "lost_to_kino", "ran_away"), -3);
  assert.equal(now("beat_kino", "beat_kino", "talked", "talked", "talked"), 3);
  const bump = after("bumped"), blow = after("hit");
  bump.clock.t += 1.5 * DAY; blow.clock.t += 1.5 * DAY;
  assert.equal(bump.m.feels(1), 0);
  assert.ok(blow.m.feels(1) < 0);
  blow.clock.t += 8 * DAY;
  assert.equal(blow.m.feels(1), 0);
  assert.equal(blow.m.of(1).length, 1, "calm, not forgotten");
});

test("caps: events per person and people, the oldest forgotten first", () => {
  const { m, clock } = setup({ max: 3, each: 2 });
  for (const what of ["bumped", "hit", "talked"]) { clock.t += 1; m.note(1, what); }
  assert.deepEqual(m.of(1).map((e) => e.what), ["talked", "hit"]);
  m.note(2, "bumped"); m.note(3, "bumped"); m.note(1, "talked"); m.note(4, "bumped");
  assert.deepEqual([1, 2, 3, 4].map((id) => m.of(id).length > 0), [true, false, true, true]);
});

test("saved and loaded, at most once every 5 s, and on leaving", async () => {
  const { m, make, clock, writes } = setup();
  await m.save();
  assert.equal(writes.length, 0, "nothing to save");
  m.note(1, "hit", { es: "El Sur", en: "The South" });
  await m.save();
  m.note(2, "talked", "El Centro");
  await m.save();
  assert.equal(writes.length, 1);
  clock.t += 5000;
  await m.save();
  m.note(3, "bumped");
  await m.save(true);
  assert.equal(writes.length, 3);
  const again = make();
  await again.load();
  for (const id of [1, 2, 3]) assert.deepEqual(again.of(id), m.of(id));
});

test("stays under 40 KB with everybody full", async () => {
  const { m, make, writes, clock } = setup();
  for (let id = 0; id < 200; id++) for (const what of EVENTS) { clock.t += 1000; m.note(100000 + id, what, { es: "Occidente ñandú", en: "The West side" }); }
  await m.save(true);
  assert.ok(Buffer.byteLength(writes[0]) < 40 * 1024);
  const again = make();
  await again.load();
  assert.equal(again.of(100199).length, 8, "the newest survive");
});

test("broken or old saved data, or a storage that fails, never breaks the game", async () => {
  for (const bad of [null, "", "{", "null", "[]", '{"v":0,"p":[]}', '{"v":1,"p":5}', '{"v":1,"p":[5,[1],[2,"x"],[3,[null,[99,1,1],[0,"a",1],[0,1,-1],["length",1,1],["0",1,1],["__proto__",1,1]]]]}']) {
    const { m, disk } = setup();
    disk.set("ciudad.memory", bad);
    await m.load();
    for (const id of [1, 2, 3]) { assert.deepEqual(m.of(id), []); assert.equal(m.feels(id), 0); }
    m.note(1, "hit");
    assert.equal(m.of(1).length, 1);
  }
  const storage = { get: async () => { throw new Error("no"); }, set: async () => { throw new Error("full"); } };
  const { m } = setup({ storage });
  await m.load();
  m.note(1, "hit");
  await m.save(true);
  assert.equal(m.of(1).length, 1);
});

test("a save does not wipe what is still loading", async () => {
  let give;
  const writes = [], storage = { get: () => new Promise((r) => { give = r; }), set: async (k, v) => writes.push(v) };
  const { m } = setup({ storage });
  const loading = m.load();
  m.note(2, "hit");
  await m.save(true);
  assert.equal(writes.length, 0);
  give(JSON.stringify({ v: 1, p: [[1, [[0, 1_700_000_000, 1]]]] }));
  await loading;
  assert.equal(m.of(1).length, 1);
  assert.equal(m.of(2).length, 1);
});

const STORED = JSON.stringify({ v: 1, p: [[1, [[1, 1_799_000_000, 2]]]] }); // two blows

test("a read that fails is tried again, and nothing saved is lost", async () => {
  let fail = true, disk = STORED;
  const writes = [], storage = { get: async () => { if (fail) throw new Error("no"); return disk; }, set: async (k, v) => { writes.push(v); disk = v; } };
  const { m, clock } = setup({ storage });
  await m.load();
  assert.equal(m.complete, false);
  m.note(2, "talked");
  await m.save(true);
  assert.equal(writes.length, 0, "never over what could not be read");
  fail = false;
  clock.t += 5000;
  await m.save();
  assert.equal(writes.length, 1);
  assert.equal(m.complete, true);
  assert.equal(m.of(1)[0].n, 2);
  assert.equal(m.of(2).length, 1);
  assert.match(disk, /\[1,\[\[1,/);
});

test("what is noted before the load adds to what was saved, once", async () => {
  const { m, disk } = setup();
  disk.set("ciudad.memory", STORED);
  m.note(1, "hit");
  await m.load();
  await m.load();
  assert.deepEqual(m.of(1).map((e) => [e.what, e.n]), [["hit", 3]]);
});

test("complete: loaded, and nobody ever forgotten", async () => {
  const a = setup({ max: 1 });
  assert.equal(a.m.complete, false);
  await a.m.load();
  assert.equal(a.m.complete, true);
  a.m.note(1, "hit"); a.m.note(2, "hit");
  assert.equal(a.m.complete, false);
  await a.m.save(true);
  const again = a.make();
  await again.load();
  assert.equal(again.complete, false, "kept with what is saved");
  const full = setup();
  await full.m.load();
  for (let id = 0; id < 120; id++) for (const what of EVENTS) full.m.note(100000 + id, what, { es: "Occidente ñandú", en: "The West side" });
  await full.m.save(true);
  const after = full.make();
  await after.load();
  assert.equal(after.complete, false, "what did not fit is forgotten too");
  const broken = setup();
  broken.disk.set("ciudad.memory", "{");
  await broken.m.load();
  assert.equal(broken.m.complete, false);
});

test("a phone clock set back neither stops saving nor keeps feelings for ever", async () => {
  const { m, clock, writes } = setup();
  m.note(1, "hit");
  await m.save();
  clock.t -= 30 * DAY;
  assert.equal(m.feels(1), 0);
  assert.equal(m.of(1)[0].ago, 30 * DAY);
  m.note(1, "bumped");
  await m.save();
  assert.equal(writes.length, 2);
});

test("on the game's clock: a day is 1 440 000, and the saved time keeps the game minute", async () => {
  const { m, clock, make } = setup();
  clock.t = 5 * DAY + 1500;
  m.note(1, "hit");
  clock.t += 6 * DAY + 1;
  assert.ok(m.feels(1) === 0 && m.of(1)[0].at === 5 * DAY + 1000);
  clock.t = 5 * DAY + 1500;
  assert.equal(m.feels(1), -2);
  await m.save(true);
  const again = make();
  await again.load();
  assert.deepEqual(again.of(1), m.of(1));
});

test("who did it: Kino unless said, and two offenders are two memories", async () => {
  const { m, make, writes, disk } = setup();
  m.note(1, "hit", "Restrepo");
  m.note(1, "hit", "Restrepo", 7);
  m.note(1, "hit", "Restrepo", 0);
  m.note(1, "hit", undefined, 7);
  m.note(1, "hit", "Restrepo", "kino");
  for (const bad of ["freddy", -1, 1.5, {}]) m.note(1, "hit", "Restrepo", bad);
  assert.deepEqual(m.of(1).map((e) => [e.by, e.n]), [["kino", 2], [7, 2], [0, 1]]);
  await m.save(true);
  const rows = JSON.parse(writes[0]).p[0][1];
  assert.deepEqual(rows.map((r) => [r.length, r[4]]), [[4, undefined], [5, 7], [5, 0]], "kino is not written");
  const again = make();
  await again.load();
  assert.deepEqual(again.of(1), m.of(1));
  const noted = make();
  noted.note(1, "hit", "Restrepo", 7);
  await noted.load();
  assert.deepEqual(noted.of(1).map((e) => [e.by, e.n]), [[7, 3], ["kino", 2], [0, 1]]);
  disk.set("ciudad.memory", JSON.stringify({ v: 1, p: [[1, [[1, 5, 1, null, "freddy"], [1, 5, 1]]]] }));
  const tampered = make();
  await tampered.load();
  assert.deepEqual(tampered.of(1).map((e) => e.by), ["kino"]);
});

test("feels is about Kino only", () => {
  const { m } = setup();
  m.note(1, "hit", "Restrepo", 7); m.note(1, "lost_to_kino", "Restrepo", 7);
  assert.equal(m.feels(1), 0);
  m.note(1, "hit");
  assert.equal(m.feels(1), -2);
});

test("a full list drops the neighbours before what Kino did", async () => {
  const { m, clock, make } = setup();
  m.note(1, "hit");
  for (const by of [7, 8, 9]) for (const what of ["hit", "beat_kino", "lost_to_kino"]) { clock.t += 1000; m.note(1, what, "x", by); }
  const list = m.of(1);
  assert.equal(list.length, 8);
  assert.deepEqual([list[0].by, list[0].what, list.at(-1).by], [9, "lost_to_kino", "kino"]);
  assert.ok(!list.some((e) => e.by === 7 && e.what === "hit"), "the oldest neighbour's went");
  await m.save(true);
  const again = make();
  again.note(1, "hit", "x", 10);
  await again.load();
  assert.ok(again.of(1).some((e) => e.by === "kino") && again.of(1)[0].by === 10 && again.of(1).length === 8);
});

test("only Kino's: the oldest goes, and never the one just added", () => {
  const { m } = setup({ each: 2 });
  m.note(1, "bumped"); m.note(1, "hit"); m.note(1, "talked");
  assert.deepEqual(m.of(1).map((e) => e.what), ["talked", "hit"]);
  m.note(1, "hit", "x", 7);
  assert.deepEqual(m.of(1).map((e) => e.by), [7, "kino"]);
});

test("a drowned neighbour weighs on what they feel for Kino, whoever it was", () => {
  const { m } = setup();
  m.note(1, "neighbour_drowned", "el lago", 7);
  assert.equal(m.feels(1), -1);
});

test("who was lost is never what gives way", () => {
  const { m, clock } = setup();
  m.note(1, "neighbour_drowned", "el lago", 9);
  for (const what of EVENTS.filter((e) => e !== "neighbour_drowned").slice(0, 8)) { clock.t += 1000; m.note(1, what); }
  const list = m.of(1);
  assert.equal(list.length, 8);
  assert.ok(list.some((e) => e.by === 9), "the loss stays");
  assert.ok(!list.some((e) => e.what === "bumped"), "the oldest of the rest went");
});

test("robbed: saved last, weighs 3 for 10 days", () => {
  const { m, clock } = setup();
  assert.equal(EVENTS[10], "robbed");
  m.note(1, "robbed");
  assert.equal(m.feels(1), -3);
  clock.t += 8 * DAY;
  assert.equal(m.feels(1), -1);
  clock.t += 2 * DAY;
  assert.equal(m.feels(1), 0);
});

test("drownings take at most 1 from what they feel for Kino", () => {
  for (const drowned of [2, 4]) {
    const { m } = setup();
    for (let by = 0; by < drowned; by++) m.note(1, "neighbour_drowned", "el lago", by);
    assert.equal(m.feels(1), -1, `${drowned}`);
    m.note(1, "hit");
    assert.equal(m.feels(1), -3, "beside what he did to them");
  }
});

test("saw_robbery: saved last, is about Kino, weighs a little more than a fight seen", () => {
  const { m, clock } = setup();
  assert.equal(EVENTS[11], "saw_robbery");
  m.note(1, "saw_robbery", "el parque", 9); // by: who was robbed; the robber is always Kino
  m.note(2, "saw_fight");
  clock.t += DAY;
  assert.ok(m.feels(1) < 0 && m.feels(1) <= m.feels(2));
  // It is Kino's: what others did goes first when there is no room.
  for (const by of [11, 12, 13, 14, 15, 16, 17, 18]) { clock.t += 1000; m.note(1, "bumped", "x", by); }
  assert.ok(m.of(1).some((e) => e.what === "saw_robbery"));
});

test("their car dented: after what the talks and the police add; worse than a bump, less than a robbery", () => {
  const { m, clock } = setup();
  assert.deepEqual(EVENTS.slice(12), ["apologised", "arrested", "bribed", "car", "stole_car"], "saved by position");
  for (const what of ["apologised", "arrested", "bribed"]) { m.note(9, what); assert.ok(Number.isFinite(m.feels(9)), what); }
  const felt = (what) => { const s = setup(); s.clock.t = 100 * DAY; s.m.note(1, what); s.clock.t += 4 * DAY; return s.m.feels(1); };
  assert.ok(felt("bumped") > felt("car") && felt("car") > felt("robbed"), `${["bumped", "car", "robbed"].map(felt)}`);
  m.note(1, "car");
  clock.t += 10 * DAY;
  assert.equal(m.feels(1), 0);
});

test("run over by Kino himself, or their car stolen: as a robbery, more than a blow and for longer; by another car, nothing; kept when saved", async () => {
  const felt = (days, ...note) => { const s = setup(); s.clock.t = 100 * DAY; s.m.note(1, ...note); s.clock.t += days * DAY; return s.m.feels(1); };
  for (const days of [0, 2, 4, 6, 8]) for (const what of ["stole_car", "run_over"]) assert.equal(felt(days, what, "x", "kino", what === "run_over"), felt(days, "robbed"), `${what} after ${days} days`);
  assert.ok(felt(0, "run_over", "x", "kino", true) < felt(0, "hit") && felt(7, "run_over", "x", "kino", true) < 0 && felt(7, "hit") === 0);
  assert.deepEqual([felt(0, "run_over", "x", "kino"), felt(0, "run_over", "x", null)], [0, 0]);
  const saved = new Map(), storage = { get: async (k) => saved.get(k) ?? null, set: async (k, v) => { saved.set(k, v); } }, clock = { t: DAY }, make = () => createMemory({ storage, now: () => clock.t });
  const a = make(); await a.load();
  a.note(1, "run_over", "el parque", "kino", true); a.note(2, "run_over", "el parque", "kino"); a.note(3, "run_over", "el parque", null);
  await a.save(true);
  const b = make();
  b.note(1, "run_over", "la plaza", "kino"); // before what was saved is read
  await b.load();
  assert.deepEqual([1, 2, 3].map((id) => b.of(id).map((e) => [e.what, e.by, e.wheel, e.n])), [[["run_over", "kino", true, 2]], [["run_over", "kino", undefined, 1]], [["run_over", null, undefined, 1]]]);
});
