import test from "node:test";
import assert from "node:assert/strict";
import { createPets, poseOf, strayHomes } from "../game/pets.mjs";
import { KIND, POSE } from "../game/citizens.mjs";

const { SOLID, WALK, ROAD, CROSS } = KIND;
// W sidewalk, # wall, r road, x crosswalk
const MAP = [
  "WWWWWWWWWW",
  "W########W",
  "WWWWWWWWWW",
  "rrrrxrrrrr",
  "rrrrxrrrrr",
  "WWWWWWWWWW",
];
const cols = 10, rows = MAP.length, kinds = Uint8Array.from(MAP.join(""), (c) => ({ W: WALK, "#": SOLID, r: ROAD, x: CROSS })[c]);
const kindAt = (p) => kinds[Math.floor(p.y / 32) * cols + Math.floor(p.x / 32)];
const DOG = { kind: "dog", name: "Toby", coat: { key: "golden" } }, CAT = { kind: "cat", name: "Luna", coat: { key: "orange" } };
const NOWHERE = { x: -999, y: -999, w: 1, h: 1 }, ALL = { x: -500, y: -500, w: 2000, h: 2000 };
const idle = { x: -900, y: -900, vx: 0, vy: 0, running: false };
const person = (o = {}) => ({ id: 7, x: 48, y: 16, pose: POSE.NONE, sink: 0, ...o });
const crowd = (...list) => ({ list, get count() { return list.length; }, at: (i) => list[i] });
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const make = (o = {}) => { const p = createPets({ petOf: () => DOG, kinds, cols, rows, ...o }); p.withDog = () => true; return p; };
const tick = (pets, o = {}, dt = 16) => pets.update(dt, { kino: idle, citizens: crowd(), view: NOWHERE, area: ALL, ...o });
function walkTo(pets, o, citizens, x, y, each) {
  while (dist(o, { x, y }) > 0.01) {
    const d = dist(o, { x, y }), k = Math.min(1, 40 * 0.016 / d);
    o.x += (x - o.x) * k; o.y += (y - o.y) * k;
    tick(pets, { citizens });
    each?.();
  }
}

test("six in ten owners have their dog out; it is the dog of their card", () => {
  const pets = createPets({ petOf: () => DOG, kinds, cols, rows });
  let out = 0;
  for (let id = 0; id < 1000; id++) out += pets.withDog(id) ? 1 : 0;
  assert.ok(out > 540 && out < 660, `${out}`);
  const one = make(), o = person();
  tick(one, { citizens: crowd(o) });
  assert.equal(one.count, 1);
  const d = one.list[0];
  assert.deepEqual([d.kind, d.coat, d.name, d.owner], ["dog", "golden", "Toby", 7]);
  assert.ok(dist(d, o) >= 12 && kindAt(d) === WALK, "beside them, not under them");
});

test("the dog walks in its owner's steps: round walls, over the crosswalk, never through or alone", () => {
  const pets = make(), o = person({ x: 304, y: 16 }), all = crowd(o);
  tick(pets, { citizens: all });
  const d = pets.list[0];
  const check = () => {
    assert.notEqual(kindAt(d), SOLID, `in a wall at ${d.x},${d.y}`);
    if (kindAt(d) !== WALK) assert.ok(dist(d, o) <= 90, `alone on the road, ${dist(d, o)} from them`);
  };
  walkTo(pets, o, all, 16, 16, check);
  walkTo(pets, o, all, 16, 80, check);
  walkTo(pets, o, all, 144, 80, check);
  walkTo(pets, o, all, 144, 176, check);
  walkTo(pets, o, all, 300, 176, check);
  for (let i = 0; i < 400; i++) { tick(pets, { citizens: all }); check(); }
  assert.ok(dist(d, o) <= 24, `left ${dist(d, o)} behind`);
});

test("it sits when they stand, barks and stays by them when they fight or fall", () => {
  const pets = make(), o = person({ x: 16, y: 16 }), all = crowd(o);
  tick(pets, { citizens: all });
  walkTo(pets, o, all, 120, 16);
  const d = pets.list[0];
  for (let i = 0; i < 500; i++) tick(pets, { citizens: all });
  assert.ok(d.sit && poseOf(d) === 7 && dist(d, o) <= 24, `${d.sit} ${poseOf(d)} ${dist(d, o)}`);
  o.pose = POSE.DOWN;
  const barks = [];
  for (let i = 0; i < 300; i++) { tick(pets, { citizens: all }); if (pets.bark) barks.push(i); }
  assert.ok(barks.length >= 2 && barks.length <= 3 && !d.sit && dist(d, o) <= 24, `${barks}`);
});

test("no dog appears or vanishes on screen, and there are twelve animals at most", () => {
  const pets = make(), o = person(), view = { x: 0, y: 0, w: 320, h: 200 };
  tick(pets, { view: NOWHERE }); // the first fill is over
  tick(pets, { citizens: crowd(o), view });
  assert.equal(pets.count, 0, "owner on screen: not now");
  tick(pets, { citizens: crowd(o), view: NOWHERE });
  assert.equal(pets.count, 1);
  tick(pets, { view });
  assert.equal(pets.count, 1, "their dog stays while it is seen");
  tick(pets, { view: NOWHERE });
  assert.equal(pets.count, 0);
  const many = make();
  tick(many, { citizens: crowd(...Array.from({ length: 30 }, (_, i) => person({ id: i, x: 16 + (i % 10) * 32 }))) });
  assert.equal(many.count, 12);
});

const couple = { 3: ["80,16", 0, 9], 9: ["80,16", 0, 3] };

test("a home with a cat has it by its door, one for a couple; hardly any in the Centro", () => {
  const pets = make({ petOf: () => CAT, people: couple });
  tick(pets);
  assert.equal(pets.count, 1);
  const c = pets.list[0];
  assert.deepEqual([c.kind, c.coat, c.name], ["cat", "orange", "Luna"]);
  assert.ok(dist(c, { x: 80, y: 16 }) < 48 && kindAt(c) === WALK);
  const many = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [i, ["80,16", 0, null]]));
  const seen = (key) => {
    const p = createPets({ petOf: () => CAT, people: many, zoneAt: () => ({ key }), kinds, cols, rows, max: 500 });
    for (let i = 0; i < 60; i++) tick(p);
    return p.count;
  };
  assert.ok(seen("restrepo") > 150 && seen("centro") < 50, `${seen("restrepo")} ${seen("centro")}`);
});

test("a cat runs from a running Kino and is gone over a wall, coming back only later and off screen", () => {
  const pets = make({ petOf: () => CAT, people: couple });
  tick(pets);
  const c = pets.list[0], view = { x: -100, y: -100, w: 600, h: 400 };
  const from = { x: c.x, y: c.y };
  const kino = { x: c.x - 30, y: c.y, vx: 120, vy: 0, running: true };
  for (let i = 0; i < 40 && pets.count; i++) { tick(pets, { kino, view }); if (pets.count) assert.equal(kindAt(c), WALK); }
  assert.ok(dist(c, kino) > 60, `${dist(c, from)}`);
  const shut = make({ petOf: () => CAT, people: { 3: ["16,16", 0, null] }, kinds: Uint8Array.from(kinds, (k, i) => (i === 0 ? WALK : SOLID)) });
  tick(shut);
  const s = shut.list[0];
  for (let i = 0; i < 100 && shut.count; i++) tick(shut, { kino: { x: s.x - 20, y: s.y, vx: 120, vy: 0, running: true }, view });
  assert.equal(shut.count, 0, "over the wall");
  for (let i = 0; i < 110; i++) tick(shut, {}, 1000 / 4);
  for (let i = 0; i < 20; i++) tick(shut, { view }, 250);
  assert.equal(shut.count, 0, "not back in sight");
  tick(shut);
  assert.equal(shut.count, 1);
});

test("dogs scare cats and pigeons; a cat creeps up on a pigeon and never catches it", () => {
  const pets = make({ petOf: () => CAT, people: couple });
  tick(pets);
  const c = pets.list[0], bird = { x: c.x + 60, y: c.y, flying: false };
  const pigeons = { count: 1, list: [bird] };
  let scared = null;
  for (let i = 0; i < 600 && !scared; i++) { tick(pets, { pigeons }); scared = pets.scares[0]; }
  assert.ok(scared && scared.r < 10 && dist(c, bird) >= 18, `${dist(c, bird)}`);
  const dog = make(), o = person({ x: 16, y: 16 }), all = crowd(o);
  tick(dog, { citizens: all });
  walkTo(dog, o, all, 80, 16);
  const near = { x: dog.list[0].x + 10, y: 16, flying: false };
  o.x += 30; tick(dog, { citizens: all, pigeons: { count: 1, list: [near] } });
  assert.equal(dog.scares[0]?.r, 30);
});

test("a dog of nobody lies about, and follows Kino for a while when he walks slowly past", () => {
  const pets = make({ petOf: () => null, strays: [{ x: 80, y: 80 }] });
  tick(pets);
  const d = pets.list[0];
  assert.equal(d.role, "stray");
  const kino = { x: d.x + 30, y: 80, vx: 60, vy: 0, running: false };
  for (let i = 0; i < 180; i++) { kino.x = Math.min(300, kino.x + 0.6); tick(pets, { kino }); }
  assert.ok(dist(d, kino) < 60, `${dist(d, kino)}`);
});

test("strays: one for every 150 people, on sidewalks, most in the south", () => {
  const big = new Uint8Array(100 * 100).fill(WALK);
  const at = strayHomes({ kinds: big, cols: 100, rows: 100, people: 2577, markets: [{ x: 100, y: 100 }] });
  assert.equal(at.length, 17);
  assert.ok(at.filter((p) => p.y > 0.6 * 3200).length >= 9);
});

test("the dog is seen beside its owner: not north or south of them when they walk or stand", () => {
  const open = new Uint8Array(40 * 40).fill(WALK);
  const pets = make({ kinds: open, cols: 40, rows: 40 }), o = person({ x: 400, y: 400 }), all = crowd(o);
  tick(pets, { citizens: all });
  const d = pets.list[0];
  const seen = (what) => {
    const dx = Math.abs(d.x - o.x), dy = Math.abs(d.y - o.y);
    assert.ok(dx >= 18 || dy >= 25.5, `${what}: ${d.x - o.x}, ${d.y - o.y}`);
    if (what !== "walking") assert.ok(dx <= 28 && dy <= 28, `${what}: far, ${dx}, ${dy}`);
  };
  seen("at first");
  for (const [x, y] of [[600, 400], [600, 600], [300, 600], [300, 300]]) {
    walkTo(pets, o, all, (o.x + x) / 2, (o.y + y) / 2);
    let n = 0;
    walkTo(pets, o, all, x, y, () => { if (n++ > 60) seen("walking"); });
    for (let i = 0; i < 200; i++) tick(pets, { citizens: all });
    seen(`standing at ${x},${y}`);
  }
});

test("on a narrow sidewalk the dog stays off the wall: behind them along the way", () => {
  const lane = Uint8Array.from({ length: 30 * 3 }, (_, i) => (i % 3 === 1 ? WALK : SOLID)); // one cell wide, north to south
  const pets = make({ kinds: lane, cols: 3, rows: 30 }), o = person({ x: 48, y: 200 }), all = crowd(o);
  tick(pets, { citizens: all });
  const d = pets.list[0];
  const check = () => assert.equal(lane[Math.floor(d.y / 32) * 3 + Math.floor(d.x / 32)], WALK, `${d.x},${d.y}`);
  check();
  walkTo(pets, o, all, 48, 600, check);
  for (let i = 0; i < 300; i++) { tick(pets, { citizens: all }); check(); }
  assert.ok(dist(d, o) >= 25.5 && dist(d, o) <= 30, `${dist(d, o)}`);
});
