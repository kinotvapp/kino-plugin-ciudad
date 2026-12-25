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
  const { m, clock } = setup({ each: EVENTS.length });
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
  assert.deepEqual(EVENTS.slice(12, 17), ["apologised", "arrested", "bribed", "car", "stole_car"], "saved by position");
  for (const what of ["apologised", "arrested", "bribed"]) { m.note(9, what); assert.ok(Number.isFinite(m.feels(9)), what); }
  const felt = (what) => { const s = setup(); s.clock.t = 100 * DAY; s.m.note(1, what); s.clock.t += 4 * DAY; return s.m.feels(1); };
  assert.ok(felt("bumped") > felt("car") && felt("car") > felt("robbed"), `${["bumped", "car", "robbed"].map(felt)}`);
  m.note(1, "car");
  clock.t += 10 * DAY;
  assert.equal(m.feels(1), 0);
});

test("run over by Kino himself, or their car stolen: as a robbery, more than a blow and for longer; by another car, nothing; kept when saved", async () => {
  const felt = (days, ...note) => { const s = setup(); s.clock.t = 100 * DAY; s.m.note(1, ...note); s.clock.t += days * DAY; return s.m.feels(1); };
  for (const days of [0, 2, 4, 6, 8]) for (const what of ["stole_car", "run_over"]) assert.equal(felt(days, what, "x", "kino", null, what === "run_over"), felt(days, "robbed"), `${what} after ${days} days`);
  assert.ok(felt(0, "run_over", "x", "kino", null, true) < felt(0, "hit") && felt(7, "run_over", "x", "kino", null, true) < 0 && felt(7, "hit") === 0);
  assert.deepEqual([felt(0, "run_over", "x", "kino"), felt(0, "run_over", "x", null)], [0, 0]);
  const saved = new Map(), storage = { get: async (k) => saved.get(k) ?? null, set: async (k, v) => { saved.set(k, v); } }, clock = { t: DAY }, make = () => createMemory({ storage, now: () => clock.t });
  const a = make(); await a.load();
  a.note(1, "run_over", "el parque", "kino", null, true); a.note(2, "run_over", "el parque", "kino"); a.note(3, "run_over", "el parque", null);
  await a.save(true);
  const b = make();
  b.note(1, "run_over", "la plaza", "kino"); // before what was saved is read
  await b.load();
  assert.deepEqual([1, 2, 3].map((id) => b.of(id).map((e) => [e.what, e.by, e.wheel, e.n])), [[["run_over", "kino", true, 2]], [["run_over", "kino", undefined, 1]], [["run_over", null, undefined, 1]]]);
});

test("an apology: saved last, helps, and only once a day", () => {
  const { m, clock } = setup();
  assert.equal(EVENTS[12], "apologised");
  clock.t = 100 * DAY;
  m.note(1, "hit");
  assert.equal(m.feels(1), -2);
  m.note(1, "apologised"); m.note(1, "apologised");
  assert.deepEqual([m.feels(1), m.of(1)[0].n], [-1, 1]);
  clock.t += DAY; m.note(1, "apologised");
  assert.deepEqual([m.feels(1), m.of(1)[0].n], [0, 2]);
});

test("a conversation: what about, saved small, and liking him more once a day", async () => {
  const { m, clock, make, writes } = setup();
  clock.t = 100 * DAY + 5000;
  m.note(1, "talked", "el parque", "kino", { topics: ["pet", "wish"], line: "Habló con Kino de Toby." });
  m.note(1, "talked", "el parque", "kino", { topics: ["pet", "wish", "food"], line: "x".repeat(200), old: ["story", "<x>"] });
  assert.equal(m.feels(1), 1);
  m.note(1, "hit", "el parque", 7);
  await m.save(true);
  const again = make();
  await again.load();
  const [, talked] = again.of(1);
  assert.deepEqual([talked.n, talked.by, talked.about.topics, talked.about.line.length, talked.about.old], [1, "kino", ["pet", "wish", "food"], 90, ["story"]]);
  assert.ok(writes.at(-1).length < 260, writes.at(-1));
  clock.t += DAY; m.note(1, "talked"); // nothing new to say of it: what it was about stays
  assert.deepEqual([m.of(1)[0].n, m.of(1)[0].about.topics.length], [2, 3]);
});

test("a broken `about` is left out, not the event", async () => {
  for (const bad of [5, "x", [5, 5], [null, "a"], ["<b>", "a"], [["pet"], {}], []]) {
    const { m } = setup({ storage: { get: async () => JSON.stringify({ v: 1, p: [[1, [[9, 1, 1, null, "kino", bad]]]] }), set: async () => {} } });
    await m.load();
    assert.deepEqual([m.of(1).length, m.of(1)[0].about], [1, undefined], JSON.stringify(bad));
  }
  const { m } = setup({ storage: { get: async () => JSON.stringify({ v: 1, p: [[1, [[9, 1, 1, null, "kino", ["pet", 7]]]]] }), set: async () => {} } });
  await m.load();
  assert.deepEqual(m.of(1)[0].about, { topics: ["pet"], line: "", old: [] });
});

// Talking is cheap: it takes nobody's place who was hurt, or lost somebody.
const HURT = { robbed: ["hit", "robbed"], hit: ["hit"], "run over": ["run_over"], widow: ["neighbour_drowned"] };
const talkOf = (n) => ({ topics: ["story", "worry", "wish", "pet", "job", "home"], line: `Habló con Kino de lo que le pasó, de Bibiana Arbeláez, de su sueño y del cine (${n}).`.slice(0, 90), old: ["money", "prices", "film", "food", "animal", "colour", "hobby", "tv"] });
test("at the limit of people a talk takes the place of nobody hurt, robbed, run over or widowed", () => {
  const { m, clock } = setup({ max: 120 });
  Object.values(HURT).forEach((events, id) => { for (const what of events) m.note(id, what, "el parque", what === "neighbour_drowned" ? 900 : "kino"); });
  for (let id = 10; id < 126; id++) { clock.t += 1000; m.note(id, "hit", "el parque"); }
  clock.t += 5 * DAY; // no drowning is fresh any more
  for (let id = 1000; id < 1119; id++) { clock.t += 1000; m.note(id, "talked", null, "kino", talkOf(id)); }
  for (const id of [0, 1, 2, 3, 10, 125]) assert.ok(m.of(id).length, `${id} is gone`);
  // Nor does who only saw something, while there is somebody else who only saw.
  const { m: street } = setup({ max: 20 });
  for (let id = 0; id < 10; id++) street.note(id, "robbed");
  for (let id = 100; id < 140; id++) street.note(id, "saw_fight");
  assert.ok(Array.from({ length: 10 }, (_, id) => street.of(id).length).every(Boolean));
  // With room, or among who only saw something, a talk is kept.
  const { m: free } = setup({ max: 3 });
  free.note(1, "hit"); free.note(2, "saw_fight"); free.note(3, "saw_fight"); free.note(4, "talked"); free.note(5, "talked");
  assert.deepEqual([1, 2, 3, 4, 5].map((id) => free.of(id).length), [1, 0, 0, 1, 1]);
  free.note(6, "bumped"); // who has only seen is gone: then who has only talked makes room
  assert.deepEqual([1, 3, 5, 6].map((id) => free.of(id).length), [1, 0, 1, 1]);
});

test("over the 40 KB what was said goes first: a hundred talks lose neither victim nor widow", async () => {
  const { m, clock, disk, make } = setup();
  const where = { es: "Plaza de Bolívar", en: "Plaza de Bolívar" };
  for (let id = 0; id < 100; id++) for (const what of ["saw_fight", "saw_run_over", "saw_robbery"]) { clock.t += 1000; m.note(id, what, where, what === "saw_robbery" ? 500 + id : "kino"); }
  for (let id = 0; id < 18; id++) { m.note(id, "hit", where); m.note(id, "robbed", where); }
  m.note(18, "neighbour_drowned", where, 900);
  for (let id = 0; id < 100; id++) { clock.t += 1000; m.note((id + 50) % 100, "talked", null, "kino", talkOf(id)); }
  await m.save(true);
  assert.ok(new TextEncoder().encode(disk.get("ciudad.memory")).length < 40 * 1024);
  const again = make();
  await again.load();
  assert.equal(Array.from({ length: 100 }, (_, id) => again.of(id).length).filter(Boolean).length, 100, "everybody is there");
  for (let id = 0; id < 18; id++) assert.ok(again.of(id).some((e) => e.what === "robbed"), `victim ${id}`);
  assert.ok(again.of(18).some((e) => e.what === "neighbour_drowned"));
  const talks = Array.from({ length: 100 }, (_, id) => again.of(id).find((e) => e.what === "talked").about);
  assert.ok(talks.every((a) => a.topics.length === 6), "what about is kept of all");
  assert.ok(talks.some((a) => a.line && a.old.length) && talks.some((a) => !a.old.length), "the topics of other days go first");
  // Far more than fits: people go, but those hurt last.
  const crowd = setup();
  for (let id = 0; id < 110; id++) for (const what of ["hit", "robbed", "bumped", "saw_fight", "saw_run_over", "run_over"].slice(0, id < 10 ? 6 : 1).map((w) => (id < 10 ? w : "saw_fight"))) { crowd.clock.t += 1000; crowd.m.note(id, what, { es: "ñ".repeat(40), en: "ñ".repeat(40) }); crowd.m.note(id, "bumped", { es: "ñ".repeat(40), en: "ñ".repeat(40) }); crowd.m.note(id, "saw_run_over", { es: "ñ".repeat(40), en: "ñ".repeat(40) }); }
  await crowd.m.save(true);
  const small = crowd.make();
  await small.load();
  for (let id = 0; id < 10; id++) assert.ok(small.of(id).some((e) => e.what === "robbed"), `victim ${id} of the crowd`);
  assert.ok(Array.from({ length: 110 }, (_, id) => small.of(id).length).some((n) => !n), "somebody had to go");
});

test("among one's own events what was only seen or said goes before a blow; a talk keeps no place", () => {
  const { m } = setup({ each: 3 });
  for (const what of ["hit", "robbed", "saw_fight", "apologised", "talked"]) m.note(1, what, "el parque");
  assert.deepEqual(m.of(1).map((e) => e.what), ["talked", "robbed", "hit"]);
  assert.equal(m.of(1)[0].where, undefined);
});

test("forget: gone from everybody, saved only if something was removed", async () => {
  const { m, make, writes, clock } = setup();
  await m.load();
  m.note(1, "hit"); m.note(1, "neighbour_drowned", null, 9); m.note(2, "neighbour_drowned", null, 9); m.note(2, "neighbour_drowned", null, 8); m.note(3, "neighbour_drowned", null, 9);
  await m.save(true);
  m.forget("neighbour_drowned", 7);
  await m.save(true);
  assert.equal(writes.length, 1);
  m.forget("neighbour_drowned", 9);
  clock.t += 5000;
  await m.save();
  assert.equal(writes.length, 2);
  assert.equal(m.complete, true);
  const again = make();
  await again.load();
  assert.deepEqual([1, 2, 3].map((id) => again.of(id).map((e) => e.by)), [["kino"], [8], []]);
});

test("forget before the load: applied to what is read, not to what is noted after it", async () => {
  const { m, make, disk } = setup();
  const before = make();
  before.note(1, "neighbour_drowned", null, 9); before.note(2, "hit");
  await before.save(true);
  m.note(3, "neighbour_drowned", null, 9);
  m.forget("neighbour_drowned", 9);
  m.note(4, "neighbour_drowned", null, 9);
  await m.load();
  assert.deepEqual([1, 2, 3, 4].map((id) => m.of(id).length), [0, 1, 0, 1]);
  await m.save(true);
  assert.equal(JSON.parse(disk.get("ciudad.memory")).p.length, 2);
});

test("a pending forget retries the read, at most once every 5 s, and writes only if something went", async () => {
  let fail = true, reads = 0;
  const writes = [], storage = { get: async () => { reads++; if (fail) throw new Error("no"); return STORED; }, set: async (k, v) => writes.push(v) };
  const { m, clock } = setup({ storage });
  await m.load();
  m.forget("neighbour_drowned", 9);
  await m.save();
  await m.save();
  assert.equal(reads, 2);
  fail = false;
  clock.t += 5000;
  await m.save();
  assert.deepEqual([reads, writes.length, m.of(1).length], [3, 0, 1]);
  assert.equal(m.save(true), undefined, "nothing left to do");
});

test("arrested and bribed: saved last, light", () => {
  const { m } = setup();
  assert.deepEqual(EVENTS.slice(10), ["robbed", "saw_robbery", "apologised", "arrested", "bribed", "car", "stole_car", "took_bribe", "hospital", "pried", "good_ride", "bad_ride"]);
  m.note(1, "hit"); m.note(1, "arrested");
  assert.equal(m.feels(1), -1, "less angry than after the blow alone");
  m.note(2, "bribed");
  assert.equal(m.feels(2), 0);
});

test("took_bribe: the officer's own, saved last", () => {
  const { m } = setup();
  assert.equal(EVENTS[17], "took_bribe");
  m.note(1, "took_bribe");
  assert.equal(m.of(1)[0].what, "took_bribe");
});

test("hospital: saved last, nobody did it, no feeling", () => {
  const { m } = setup();
  assert.equal(EVENTS[18], "hospital");
  m.note(1, "hospital", null, null);
  assert.deepEqual([m.of(1)[0].what, m.of(1)[0].by, m.feels(1)], ["hospital", null, 0]);
});

const days = (m, clock, id, n) => { for (let i = 0; i < n; i++) { m.note(id, "talked"); clock.t += DAY; } };

test("a friend outlives 130 others", async () => {
  const { m, clock, make } = setup({ max: 120 });
  days(m, clock, 1, 6);
  for (const [what, from] of [["bumped", 1000], ["hit", 2000]]) for (let id = from; id < from + 130; id++) { clock.t += 1000; m.note(id, what); }
  const n = (memory) => memory.of(1).find((e) => e.what === "talked")?.n;
  assert.equal(n(m), 6);
  await m.save(true);
  const again = make();
  await again.load();
  assert.equal(n(again), 6);
});

test("friends go after the trusted, and those after the rest", () => {
  const { m, clock } = setup({ max: 3 });
  const kept = () => [1, 2, 3, 4, 5].filter((id) => m.of(id).length);
  days(m, clock, 1, 4); days(m, clock, 2, 2); m.note(3, "hit");
  m.note(4, "neighbour_drowned", null, 9);
  assert.deepEqual(kept(), [1, 2, 4], "the hurt before the trusted");
  days(m, clock, 4, 2); // and no drowning is fresh any more
  m.note(5, "hit");
  assert.deepEqual(kept(), [1, 4, 5], "the oldest of the trusted, not the older friend");
});

test("of one person the talks stay", () => {
  const { m, clock } = setup({ each: 8 });
  m.note(1, "talked");
  for (const what of ["bumped", "hit", "beat_kino", "lost_to_kino", "ran_away", "robbed", "apologised", "arrested", "car"]) { clock.t += 1000; m.note(1, what); }
  assert.equal(m.of(1).length, 8);
  assert.ok(m.of(1).some((e) => e.what === "talked"));
  m.note(2, "talked");
  for (let by = 0; by < 9; by++) m.note(2, "neighbour_drowned", null, by);
  assert.ok(m.of(2).some((e) => e.what === "talked"), "among the drowned too");
});

test("a save from before", async () => {
  const { m, disk } = setup();
  disk.set("ciudad.memory", '{"v":1,"p":[[7,[[9,5760000,6,null]]]]}');
  await m.load();
  assert.deepEqual(m.of(7).map((e) => [e.what, e.n]), [["talked", 6]]);
});

test("pried: saved last, against him for two days, once a day", () => {
  const { m, clock } = setup();
  assert.equal(EVENTS[19], "pried");
  clock.t = 100 * DAY;
  m.note(1, "pried", "el parque"); m.note(1, "pried", "el parque");
  assert.deepEqual([m.of(1)[0].n, m.of(1)[0].where, m.feels(1)], [1, undefined, -1]);
  clock.t += 1.9 * DAY;
  assert.equal(m.feels(1), -1);
  clock.t += 0.1 * DAY;
  assert.equal(m.feels(1), 0);
});

test("a neighbour met yesterday goes after the passers-by", () => {
  const { m, clock } = setup({ max: 3 });
  m.note(1, "talked"); m.note(1, "saw_fight");
  clock.t += DAY;
  m.note(2, "saw_fight"); m.note(3, "saw_fight"); m.note(4, "saw_fight");
  assert.deepEqual([1, 2, 3, 4].map((id) => m.of(id).length > 0), [true, false, true, true]);
});

test("a talk noted before the load on the day of the saved one does not count that day twice", async () => {
  for (const [later, n] of [[0, 3], [DAY, 4]]) {
    const { m, clock, make } = setup();
    clock.t = 100 * DAY;
    days(m, clock, 1, 3);
    clock.t -= DAY; // the third day again
    m.note(1, "hit");
    await m.save(true);
    clock.t += later + 5000;
    const again = make();
    again.note(1, "talked"); again.note(1, "hit");
    await again.load();
    assert.deepEqual(["talked", "hit"].map((what) => again.of(1).find((e) => e.what === what).n), [n, 2], `${later}`);
  }
});

test("over the 40 KB a friend who is the oldest stays, and who has only seen goes before who has talked", async () => {
  const { m, clock, make, writes } = setup();
  const far = { es: "ñ".repeat(40), en: "ñ".repeat(40) };
  days(m, clock, 1, 4);
  m.note(2, "talked");
  for (let id = 10; id < 120; id++) for (const what of ["saw_fight", "saw_run_over", "bumped"]) { clock.t += 1000; m.note(id, what, far); }
  await m.save(true);
  assert.ok(Buffer.byteLength(writes[0]) < 40 * 1024);
  const again = make();
  await again.load();
  assert.equal(again.of(1)[0].n, 4);
  assert.equal(again.of(2).length, 1);
  assert.equal(again.of(10).length, 0, "the oldest who only saw");
});

test("a ride in his taxi: saved last, for him or against him for six days; a save from before goes on", async () => {
  const { m, clock, disk, make } = setup();
  assert.deepEqual(EVENTS.slice(20), ["good_ride", "bad_ride"]);
  clock.t = 100 * DAY;
  disk.set("ciudad.memory", '{"v":1,"p":[[7,[[9,5760000,6,null]]]]}');
  await m.load();
  assert.deepEqual(m.of(7).map((e) => e.what), ["talked"]);
  m.note(1, "good_ride", "el parque"); m.note(2, "bad_ride", "el parque");
  assert.deepEqual([m.feels(1), m.feels(2)], [2, -1]);
  await m.save(true);
  const again = make();
  await again.load();
  assert.deepEqual([1, 2].map((id) => again.of(id)[0].what), ["good_ride", "bad_ride"]);
  clock.t += 6 * DAY;
  assert.deepEqual([m.feels(1), m.feels(2)], [0, 0]);
});
