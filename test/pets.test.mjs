import test from "node:test";
import assert from "node:assert/strict";
import { createPets, farToNear, poseOf, strayHomes } from "../game/pets.mjs";
import { DOORWAY, KIND, POSE } from "../game/citizens.mjs";
import { PET_POSES } from "../game/looks.mjs";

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
  assert.ok(d.sit && poseOf(d) === PET_POSES.dog.sit[2] && dist(d, o) <= 24, `${d.sit} ${poseOf(d)} ${dist(d, o)}`);
  o.pose = POSE.DOWN;
  const barks = [];
  for (let i = 0; i < 300; i++) { tick(pets, { citizens: all }); if (pets.bark) barks.push(i); }
  assert.ok(barks.length === 3 && d.sit && dist(d, o) <= 24, `${barks}: then it sits quietly`);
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
  const thirty = crowd(...Array.from({ length: 30 }, (_, i) => person({ id: i, x: 16 + (i % 10) * 32 })));
  for (let i = 0; i < 10; i++) tick(many, { citizens: thirty });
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

const open40 = new Uint8Array(40 * 40).fill(WALK);
const field = (o = {}) => make({ kinds: open40, cols: 40, rows: 40, ...o });

test("one dog a home: the other of the two has none while it is out", () => {
  const pets = field({ people: couple });
  const two = crowd(person({ id: 3, x: 100, y: 100 }), person({ id: 9, x: 400, y: 400 }));
  for (let i = 0; i < 5; i++) tick(pets, { citizens: two });
  assert.equal(pets.count, 1);
});

for (const [way, swing, most] of [[Math.PI / 4, 0.12, 8], [Math.PI / 4, 0.5, 8], [Math.PI / 8, 0.12, 8], [Math.PI / 8, 0.5, 80]]) test(`a dog keeps its view while its owner wobbles ${swing} rad about ${way.toFixed(2)}`, () => {
  const pets = field(), o = person({ x: 200, y: 200 }), all = crowd(o);
  tick(pets, { citizens: all });
  const d = pets.list[0], changes = [];
  let was = `${d.view}${d.mirror}`;
  for (let i = 0; i < 1500; i++) {
    const a = way + (i % 14 < 7 ? swing : -swing); // slantwise, or between two views: a little more east, then a little more south
    o.x += Math.cos(a) * 0.3; o.y += Math.sin(a) * 0.3;
    tick(pets, { citizens: all });
    const now = `${d.view}${d.mirror}`;
    if (now !== was) { changes.push(i * 16); was = now; }
  }
  assert.ok(changes.every((t, i) => !i || t - changes[i - 1] >= 300) && changes.length < most, `${changes}`);
});

test("it never crosses its owner when they turn round, and takes the outer side of two", () => {
  const pets = field(), o = person({ x: 300, y: 300 }), all = crowd(o);
  tick(pets, { citizens: all });
  const d = pets.list[0];
  walkTo(pets, o, all, 500, 300);
  walkTo(pets, o, all, 300, 300, () => assert.ok(dist(d, o) >= 15, `on top of them: ${dist(d, o)}`));
  for (const beside of [-20, 20]) for (let seed = 1; seed <= 8; seed++) {
    const two = field({ seed }), a = person({ x: 300, y: 300 }), b = person({ id: 8, x: 300 + beside, y: 300 });
    two.withDog = (id) => id === 7;
    tick(two, { citizens: crowd(a, b) });
    assert.ok((two.list[0].x - a.x) * beside < 0, `seed ${seed}: on the side of the other one`);
  }
});

test("now and then it trots ahead, and sniffs only off the road", () => {
  const pets = field({ kinds: new Uint8Array(40 * 400).fill(WALK), rows: 400 }), o = person({ x: 300, y: 100 }), all = crowd(o);
  tick(pets, { citizens: all });
  const d = pets.list[0];
  let ahead = 0, sniffed = 0;
  walkTo(pets, o, all, 300, 8000, () => { if (d.y - o.y > 12) ahead++; if (d.mode === 1) sniffed++; });
  assert.ok(ahead > 100 && sniffed > 100, `${ahead} ${sniffed}`);
  const road = new Uint8Array(40 * 400).fill(CROSS), on = field({ kinds: road, rows: 400 }), q = person({ x: 300, y: 100 });
  tick(on, { citizens: crowd(q) });
  walkTo(on, q, crowd(q), 300, 4000, () => assert.ok(on.list[0].mode === 0 && dist(on.list[0], q) <= 30, "stays with them on the road"));
});

test("the side shift never puts it in a wall", () => {
  const map = Uint8Array.from({ length: 10 * 20 }, (_, i) => (i < 100 || i % 10 === 4 ? WALK : SOLID)); // a square, then a lane
  const pets = make({ kinds: map, cols: 10, rows: 20 }), o = person({ x: 144, y: 318 }), all = crowd(o);
  tick(pets, { citizens: all });
  const d = pets.list[0];
  for (let i = 0; i < 6; i++) {
    o.y += 30;
    tick(pets, { citizens: all });
    assert.equal(map[Math.floor(d.y / 32) * 10 + Math.floor(d.x / 32)], WALK, `${d.x},${d.y}`);
  }
  for (let i = 0; i < 300; i++) {
    tick(pets, { citizens: all });
    assert.equal(map[Math.floor(d.y / 32) * 10 + Math.floor(d.x / 32)], WALK, `${d.x},${d.y}`);
  }
});

test("a drowned owner's dog waits, barks a little, sits and then goes home; off screen it is dropped", () => {
  const pets = field({ people: { 7: ["600,300", 0, null] } }), o = person({ x: 300, y: 300 }), all = crowd(o);
  tick(pets, { citizens: all });
  const d = pets.list[0], view = { x: 0, y: 0, w: 1280, h: 1280 }, at = d.x;
  o.sink = 1;
  let barks = 0;
  for (let i = 0; i < 800; i++) { tick(pets, { citizens: all, view }); if (pets.bark) barks++; }
  assert.ok(barks === 3 && d.sit && Math.abs(d.x - at) < 1, `${barks} ${d.sit} ${d.x}`);
  for (let i = 0; i < 600; i++) tick(pets, { citizens: all, view });
  assert.ok(d.x > at + 100, `not on its way home: ${d.x}`);
  tick(pets, { citizens: all });
  assert.equal(pets.count, 0);
});

test("an owner who jumped is gone: the dog does not run through walls after them", () => {
  const pets = make(), o = person({ x: 48, y: 16 }), all = crowd(o), view = { x: 0, y: 0, w: 320, h: 200 };
  tick(pets, { citizens: all });
  const d = pets.list[0], from = { x: d.x, y: d.y };
  o.x = 48; o.y = 176;
  for (let i = 0; i < 100; i++) tick(pets, { citizens: all, view });
  assert.deepEqual([d.x, d.y], [from.x, from.y]);
  tick(pets, { citizens: all, view: { x: 0, y: 160, w: 320, h: 32 } });
  assert.equal(pets.count, 0, "unseen: dropped");
  tick(pets, { citizens: all });
  assert.ok(dist(pets.list[0], o) <= 30, "and theirs again beside them");
});

test("a stray has had enough after eight seconds, for half a minute", () => {
  const pets = field({ petOf: () => null, strays: [{ x: 300, y: 300 }] });
  tick(pets);
  const d = pets.list[0], kino = { x: d.x + 30, y: d.y, vx: 60, vy: 0, running: false };
  for (let i = 0; i < 500; i++) { kino.x += 0.5; tick(pets, { kino }, 16); }
  assert.ok(dist(d, kino) < 40, "with him");
  for (let i = 0; i < 500; i++) { kino.x += 0.5; tick(pets, { kino }, 16); }
  assert.ok(dist(d, kino) > 100, `still after him: ${dist(d, kino)}`);
  for (let i = 0; i < 100; i++) tick(pets, {}, 250);
  kino.x = d.x + 30; kino.y = d.y;
  for (let i = 0; i < 200; i++) { kino.x += 0.5; tick(pets, { kino }, 16); }
  assert.ok(dist(d, kino) < 40, "and later he may have company again");
});

test("cats run from a dog", () => {
  const pets = field({ petOf: () => CAT, people: { 3: ["600,600", 0, null] }, strays: [{ x: 900, y: 900 }] });
  tick(pets);
  const c = pets.list.find((p) => p.kind === "cat"), dog = pets.list.find((p) => p.kind === "dog");
  dog.x = c.x - 30; dog.y = c.y;
  const was = c.x;
  for (let i = 0; i < 40; i++) tick(pets);
  assert.ok(c.x > was + 50, `${c.x - was}`);
});

test("a cat keeps off crosswalk and road, cuts no wall's corner and does not vanish in the open", () => {
  const view = { x: 0, y: 0, w: 1280, h: 1280 };
  const chased = (map, w, h, home, kino) => {
    const pets = make({ petOf: () => CAT, people: { 3: [home, 0, null] }, kinds: Uint8Array.from(map), cols: w, rows: h });
    for (let seed = 0; !pets.count; seed++) tick(pets);
    const q = pets.list[0];
    for (let i = 0; i < 600 && pets.count; i++) {
      tick(pets, { kino: kino(q, i), view });
      if (pets.count) assert.equal(map[Math.floor(q.y / 32) * w + Math.floor(q.x / 32)], WALK, `${q.x},${q.y}`);
    }
    return q;
  };
  for (const ground of [ROAD, CROSS]) {
    const lane = Array.from({ length: 30 }, (_, i) => [SOLID, WALK, ground][i / 10 | 0]);
    chased(lane, 10, 3, "160,48", (q) => ({ x: q.x, y: q.y - 30, vx: 0, vy: 90, running: true })); // from the wall's side
  }
  // two sidewalk cells touching at a corner only
  const k = chased([WALK, SOLID, SOLID, WALK], 2, 2, "16,16", (q, i) => ({ x: q.x - 20 - (i % 3), y: q.y - 20, vx: 90, vy: 90, running: true }));
  assert.ok(k.x < 32 && k.y < 32);
});

test("who() is asked a few a frame, the first frames too", () => {
  let asked = 0;
  const many = Object.fromEntries(Array.from({ length: 100 }, (_, i) => [i, ["80,16", 0, null]]));
  const pets = make({ petOf: () => (asked++, CAT), people: many });
  for (let n = 1; n <= 10; n++) { tick(pets, { view: ALL }); assert.ok(asked <= 4 * n, `${asked} after ${n}`); }
  assert.equal(pets.count, 12, "still the first fill: there although in view");
});

test("an owner's dog takes the place of a cat nobody sees, never of one on screen", () => {
  const owner = person({ id: 500, x: 300, y: 300 });
  for (const [view, cats] of [[NOWHERE, 1], [{ x: 0, y: 0, w: 200, h: 100 }, 2]]) {
    const pets = make({ petOf: (id) => (id === 500 ? DOG : CAT), people: { 1: ["80,16", 0, null], 2: ["80,16", 0, null] }, max: 2 });
    tick(pets);
    tick(pets, { citizens: crowd({ ...owner, x: 300, y: 176 }), view });
    assert.equal(pets.list.filter((p) => p.kind === "cat").length, cats);
  }
});

test("after a respawn the animals are there at once", () => {
  const pets = make({ petOf: () => CAT, people: couple });
  tick(pets);
  pets.reset();
  assert.equal(pets.count, 0);
  tick(pets, { view: ALL });
  assert.equal(pets.count, 1);
});

test("a standing owner is not stood upon: the dog steps beside them before it sits", () => {
  const pets = field(), o = person({ x: 300, y: 300 }), all = crowd(o);
  tick(pets, { citizens: all });
  const d = pets.list[0];
  for (const [dx, dy] of [[4, 0], [-6, 5], [0, -12]]) {
    walkTo(pets, o, all, o.x + 60, o.y);
    Object.assign(o, { x: d.x + dx, y: d.y + dy }); // they stop right by it
    for (let i = 0; i < 200; i++) tick(pets, { citizens: all });
    assert.ok(dist(d, o) >= 18 && dist(d, o) <= 28 && d.sit, `${d.x - o.x}, ${d.y - o.y} ${d.sit}`);
  }
});

test("trotting ahead it clips no wall's corner", () => {
  // two lanes north to south joined by steps: a dog ahead of a turning owner is by many a corner
  const W = 12, H = 40, map = Uint8Array.from({ length: W * H }, (_, i) => (i % W === 3 || i % W === 4 || (i / W | 0) % 6 === 0 ? WALK : SOLID));
  for (let seed = 1; seed <= 6; seed++) {
    const pets = make({ kinds: map, cols: W, rows: H, seed }), o = person({ x: 112, y: 208 }), all = crowd(o);
    tick(pets, { citizens: all });
    const d = pets.list[0];
    const check = () => assert.equal(map[Math.floor(d.y / 32) * W + Math.floor(d.x / 32)], WALK, `seed ${seed}: ${d.x},${d.y}`);
    for (const [x, y] of [[112, 1150], [112, 980], [330, 980], [40, 980], [112, 980], [112, 400], [200, 400], [112, 400], [112, 600]]) walkTo(pets, o, all, x, y, check);
  }
});

test("after some calm a new quarrel is barked at again", () => {
  const pets = field(), o = person({ x: 300, y: 300 }), all = crowd(o);
  tick(pets, { citizens: all });
  const barks = () => { let n = 0; for (let i = 0; i < 600; i++) { tick(pets, { citizens: all }); if (pets.bark) n++; } return n; };
  o.pose = POSE.HURT;
  assert.equal(barks(), 3);
  assert.equal(barks(), 0, "the same quarrel");
  o.pose = POSE.NONE; barks();
  o.pose = POSE.HURT;
  assert.equal(barks(), 3);
});

test("somebody coming up does not make the dog cross to the other side; a wall does", () => {
  const pets = field(), o = person({ x: 300, y: 100 }), b = person({ id: 8, x: 900, y: 900 }), all = crowd(o, b);
  pets.withDog = (id) => id === 7;
  tick(pets, { citizens: all });
  const d = pets.list[0];
  walkTo(pets, o, all, 300, 200);
  const side = Math.sign(d.x - o.x);
  walkTo(pets, o, all, 300, 300, () => { b.x = o.x + side * 24; b.y = o.y; });
  assert.equal(Math.sign(d.x - o.x), side, "it stayed");
  const lane = Uint8Array.from({ length: 10 * 40 }, (_, i) => (i % 10 === 4 || i % 10 === 5 ? WALK : SOLID)); // two cells wide
  for (let seed = 1; seed <= 6; seed++) for (const [from, to, sign] of [[150, 184, -1], [170, 136, 1]]) {
    const tight = make({ kinds: lane, cols: 10, rows: 40, seed }), q = person({ x: from, y: 100 }), one = crowd(q);
    tick(tight, { citizens: one });
    walkTo(tight, q, one, from, 300);
    walkTo(tight, q, one, to, 600);
    assert.ok((tight.list[0].x - q.x) * sign >= 18, `seed ${seed}, by the wall: ${tight.list[0].x} ${q.x}`);
  }
});

test("a cat with nowhere to run in the open crouches; it does not vanish", () => {
  const map = Uint8Array.from({ length: 81 }, (_, i) => (i === 40 ? WALK : ROAD)); // a sidewalk cell in the middle of the road
  // tiles of 8 u: no leap of the cat's ends on sidewalk
  const pets = make({ petOf: () => CAT, people: { 3: ["36,36", 0, null] }, kinds: map, cols: 9, rows: 9, tile: 8 }), view = { x: 0, y: 0, w: 72, h: 72 };
  for (let i = 0; !pets.count; i++) tick(pets);
  const c = pets.list[0];
  for (let i = 0; i < 300; i++) tick(pets, { kino: { x: c.x - 30, y: c.y, vx: 90, vy: 0, running: true }, view });
  assert.equal(pets.count, 1);
});

test("no leading where the straight way would cut through a wall", () => {
  const map = [WALK, SOLID, WALK, WALK];
  const pets = make({ kinds: Uint8Array.from(map), cols: 2, rows: 2 }), o = person({ x: 19, y: 40 }), all = crowd(o);
  tick(pets, { citizens: all });
  const d = pets.list[0];
  Object.assign(d, { x: 28, y: 20, bx: 28, by: 20, off: 0 });
  o.x = 20; // a step east: the dog is ahead of them
  for (let i = 0; i < 12; i++) {
    tick(pets, { citizens: all });
    assert.ok(!(d.x >= 32 && d.y < 32), `${d.x},${d.y}`);
  }
});

test("a dog on its way home takes its owner back when they come near it", () => {
  const pets = field({ people: { 7: ["900,300", 0, null] } }), o = person({ x: 300, y: 300 }), all = crowd(o), view = { x: 0, y: 0, w: 1280, h: 1280 };
  tick(pets, { citizens: all });
  const d = pets.list[0];
  o.x = 100; o.y = 1000;
  for (let i = 0; i < 1500; i++) tick(pets, { citizens: all, view });
  assert.ok(d.x > 420, `on its way: ${d.x}`);
  o.x = d.x + 30; o.y = d.y;
  tick(pets, { citizens: all, view });
  for (let i = 0; i < 500; i++) { if (i < 300) o.y += 0.6; tick(pets, { citizens: all, view }); } // on screen all along
  assert.ok(dist(d, o) <= 28, `left behind: ${dist(d, o)}`);
});


test("out of the door with its owner in full view, and in after them; whoever goes in without one gets none", () => {
  const pets = make(), o = person({ x: 80, y: 40, move: DOORWAY, leaving: false }), all = crowd(o), VIEW = ALL; // behind the wall of the row above
  tick(pets, { view: VIEW }); // the first fill, which may be in view, is over
  tick(pets, { citizens: all, view: VIEW });
  for (let i = 0; i < 80 && !pets.count; i++) tick(pets, { citizens: all, view: VIEW });
  assert.equal(pets.count, 1);
  const d = pets.list[0];
  assert.ok(dist(d, o) < 1, "not behind the wall");
  while (o.y < 80) { o.y += 0.6; tick(pets, { citizens: all, view: VIEW }); }
  o.move = 0;
  walkTo(pets, o, all, 200, 80);
  assert.ok(kindAt(d) === WALK && dist(d, o) < 60);
  o.move = DOORWAY; o.leaving = true;
  while (o.y > 40) { o.y -= 0.6; tick(pets, { citizens: all, view: VIEW }); }
  let last = null;
  for (let i = 0; i < 200 && pets.count; i++) { last = { x: d.x, y: d.y }; tick(pets, { citizens: crowd(), view: VIEW }); }
  assert.equal(pets.count, 0, "left at the door");
  assert.equal(kindAt(last), SOLID, "vanishes in view");
  // A front garden is not behind a wall: there none appears.
  const garden = make(), out = person({ x: 80, y: 80, move: DOORWAY, leaving: false });
  tick(garden, { view: ALL });
  for (let i = 0; i < 80; i++) tick(garden, { citizens: crowd(out), view: ALL });
  assert.equal(garden.count, 0, "in the garden, in full view");
  const other = make(), leaves = person({ x: 80, y: 60, move: DOORWAY, leaving: true });
  for (let i = 0; i < 80; i++) tick(other, { citizens: crowd(leaves), view: NOWHERE });
  assert.equal(other.count, 0);
});

test("its legs go by the ground it covers, never a new drawing sooner than every other frame", () => {
  for (const speed of [8, 40, 150, 400]) {
    const pets = make(), o = person({ x: 16, y: 16 }), all = crowd(o);
    tick(pets, { citizens: all });
    const d = pets.list[0];
    let at = d.x, was = poseOf(d), changes = 0, standing = 0;
    for (let i = 0; i < 60; i++) {
      o.x += Math.min(speed, 150) * 0.016; // a second of walking
      tick(pets, { citizens: all });
      if (poseOf(d) !== was) changes++;
      if (i > 30 && d.gait < 0) standing++;
      was = poseOf(d);
    }
    assert.ok(d.x > at && changes <= 30, `${speed} u/s: ${changes} drawings in a second`);
    assert.equal(standing, 0, `${speed} u/s: it stands between two steps`);
    for (let i = 0; i < 300; i++) tick(pets, { citizens: all });
    assert.ok(d.sit || d.gait < 0, "still: its legs stop");
  }
});

test("animals and people are queued together, far to near by their feet", () => {
  const out = [], at = (name, y) => ({ name, y });
  const order = [at("front", 130), at("owner", 100), at("lying", 80), at("back", 60)]; // as citizens.order(): near first
  const pets = [at("dog behind", 95), at("dog in front", 105), at("cat behind", 55), at("cat in front", 140), at("cat by the fallen", 79)];
  assert.deepEqual(farToNear(out, order, pets, 5).map((q) => q.name),
    ["cat behind", "back", "cat by the fallen", "lying", "dog behind", "owner", "dog in front", "front", "cat in front"]);
  assert.equal(farToNear(out, order.slice(0, 2), pets, 0), out, "the same array, shortened");
  assert.deepEqual(out.map((q) => q.name), ["owner", "front"]);
});

test("Kino's car never touches an animal, at any speed or rate of frames: they are out of its way in time", () => {
  for (const speed of [40, 120, 235]) for (const dt of [16, 33, 100]) for (const y of [600, 608, 619]) {
    const pets = field({ petOf: () => null, strays: [{ x: 640, y }] }), car = { x: 60, y: 610, hx: 1, hy: 0, speed, vehicle: { length: 48, width: 26 } };
    tick(pets, { area: { x: 0, y: 0, w: 1280, h: 1280 } });
    const p = pets.list[0];
    let moved = 0;
    while (car.x < 1150) { car.x += speed * dt / 1000; tick(pets, { car, area: { x: 0, y: 0, w: 1280, h: 1280 } }, dt); if (p.on) assert.ok(Math.abs(p.x - car.x) > 24 || Math.abs(p.y - car.y) > 13, `${speed}, ${dt}, ${y}: ${p.x - car.x}, ${p.y - car.y}`); moved ||= Math.abs(p.y - y); }
    assert.ok(moved, "it had to jump");
  }
  // A lane between two walls, and a car that turns on the spot beside one.
  const lane = Uint8Array.from({ length: 1600 }, (_, i) => (Math.floor(i / 40) === 19 ? WALK : SOLID)), alley = field({ petOf: () => null, kinds: lane, strays: [{ x: 640, y: 624 }] }), van = { x: 60, y: 624, hx: 1, hy: 0, speed: 200, vehicle: { length: 48, width: 26 } }, all = { x: 0, y: 0, w: 1280, h: 1280 };
  tick(alley, { area: all });
  const clear = (p, c) => Math.abs((p.x - c.x) * c.hx + (p.y - c.y) * c.hy) > 24 || Math.abs((p.y - c.y) * c.hx - (p.x - c.x) * c.hy) > 13;
  for (; van.x < 1150; van.x += 3.2) { tick(alley, { car: van, area: all }); assert.ok(clear(alley.list[0], van), `${alley.list[0].x - van.x}`); }
  const yard = field({ petOf: () => null, strays: [{ x: 640, y: 640 }] }), top = { x: 640, y: 612, hx: 1, hy: 0, speed: 40, vehicle: van.vehicle };
  tick(yard, { area: all });
  for (let a = 0; a < 12; a += 0.06) { top.hx = Math.cos(a); top.hy = Math.sin(a); tick(yard, { car: top, area: all }); assert.ok(clear(yard.list[0], top), `${a}`); }
});

test("one that walks into the car's way is out of it within the same frame; one that had to jump into the road goes back to the pavement", () => {
  const all = { x: 0, y: 0, w: 1280, h: 1280 }, cat = field({ petOf: () => null, strays: [{ x: 640, y: 600 }] }), van = { x: 640, y: 640, hx: 1, hy: 0, speed: 0, vehicle: { length: 48, width: 26 } };
  tick(cat, { area: all });
  const [p] = cat.list;
  for (let k = 0; k < 40; k++) {
    p.x = 640; p.y = 614; p.mode = 2; p.t = 9000; p.tx = 640; p.ty = 700; p.sit = false; // off to the other side of it
    tick(cat, { car: van, area: all }, 100);
    assert.ok(Math.abs(p.y - 640) >= 24.9, `${p.y}`);
  }
  // A pavement one cell wide, a wall above it and the road below.
  const lane = Uint8Array.from({ length: 1600 }, (_, i) => { const r = Math.floor(i / 40); return r === 19 ? WALK : r > 19 ? ROAD : SOLID; }), kerb = field({ petOf: () => null, kinds: lane, strays: [{ x: 640, y: 624 }] }), car = { x: 400, y: 620, hx: 1, hy: 0, speed: 200, vehicle: van.vehicle };
  tick(kerb, { area: all });
  const [q] = kerb.list;
  let road = 0;
  for (let k = 0; k < 400; k++) { car.x += 3.2; tick(kerb, { car, area: all }); if (q.y >= 640) road++; }
  assert.ok(road > 5 && kerb.list[0] === q && q.y < 640, `${road} frames in the road, at ${q.y}`);
});

// s, se, e, ne, n and, mirrored, the west: which way it goes is what is seen.
const WAYS = [[0, 1, 0], [1, 1, 1], [1, 0, 2], [1, -1, 3], [0, -1, 4], [-1, -1, 3, true], [-1, 0, 2, true], [-1, 1, 1, true]];

test("eight ways to go, five views and their mirror", () => {
  for (const [dx, dy, view, mirror = false] of WAYS) {
    const pets = field(), o = person({ x: 600, y: 600 }), all = crowd(o);
    tick(pets, { citizens: all });
    const d = pets.list[0];
    let seen = null, ticks = 0; // well on its way
    walkTo(pets, o, all, 600 + dx * 300, 600 + dy * 300, () => { if (++ticks === 400) seen = { view: d.view, mirror: d.mirror, pose: poseOf(d) }; });
    assert.equal(seen.view, view, `going ${dx}, ${dy}`);
    if (dx) assert.equal(seen.mirror, mirror, `going ${dx}, ${dy}`);
    const [first, n] = PET_POSES.dog.walk[view];
    assert.ok(seen.pose >= first && seen.pose < first + n, `${dx}, ${dy}: ${seen.pose}`);
  }
});

test("every view has its standing, sitting, lying and barking drawing", () => {
  for (const kind of ["dog", "cat"]) for (let view = 0; view < 5; view++) {
    const at = PET_POSES[kind], p = { kind, view, gait: -1, sit: false, sat: 0, jolt: 0, mode: 0 };
    assert.equal(poseOf(p), at.stand[view]);
    assert.equal(poseOf({ ...p, sit: true }), at.sit[view]);
    assert.equal(poseOf({ ...p, sit: true, sat: 60000 }), at.lie[view]);
    assert.equal(poseOf({ ...p, jolt: 100 }), at.bark[view]);
    const [first, n] = at.walk[view];
    for (let gait = 0; gait < 1; gait += 0.01) {
      const k = poseOf({ ...p, gait });
      assert.ok(k >= first && k < first + n, `${kind} view ${view} at ${gait}: ${k}`);
    }
  }
});

test("after some twenty seconds seated a dog lies down, a cat sooner; going again it gets up", () => {
  const pets = field(), o = person({ x: 300, y: 300 }), all = crowd(o);
  tick(pets, { citizens: all });
  const d = pets.list[0], is = (what) => PET_POSES[d.kind][what].includes(poseOf(d));
  walkTo(pets, o, all, 400, 300);
  for (let i = 0; i < 40; i++) tick(pets, { citizens: all }, 250); // 10 s
  assert.ok(is("sit"), `${poseOf(d)}`);
  for (let i = 0; i < 60; i++) tick(pets, { citizens: all }, 250);
  assert.ok(is("lie"), `${poseOf(d)}`);
  walkTo(pets, o, all, 500, 300);
  assert.ok(!is("lie") && !is("sit"), `${poseOf(d)}`);
  const stray = field({ petOf: () => null, strays: [{ x: 80, y: 80 }] });
  tick(stray);
  const s = stray.list[0];
  let lay = false;
  for (let i = 0; i < 4000 && !lay; i++) { tick(stray, {}, 250); lay = PET_POSES.dog.lie.includes(poseOf(s)); }
  assert.ok(lay, "a dog of nobody too");
  const home = make({ petOf: () => CAT, people: couple });
  tick(home);
  const c = home.list[0];
  let at = 0, seated = 0;
  for (let i = 1; i < 2000 && !at; i++) {
    tick(home, {}, 250);
    seated = c.sit ? seated + 250 : 0;
    if (PET_POSES.cat.lie.includes(poseOf(c))) at = seated;
  }
  assert.ok(at >= 6000 && at <= 12000, `a cat lies after ${at} ms`);
});

test("a dog that barks is drawn barking for a moment", () => {
  const pets = field(), o = person({ x: 300, y: 300 }), all = crowd(o);
  tick(pets, { citizens: all });
  const d = pets.list[0];
  for (let i = 0; i < 100; i++) tick(pets, { citizens: all });
  o.pose = POSE.HURT;
  let drawn = 0, barks = 0;
  for (let i = 0; i < 600; i++) {
    tick(pets, { citizens: all });
    if (pets.bark) { barks++; assert.ok(PET_POSES.dog.bark.includes(poseOf(d)), `${poseOf(d)}`); }
    drawn += PET_POSES.dog.bark.includes(poseOf(d)) ? 16 : 0;
  }
  assert.ok(barks === 3 && drawn >= 900 && drawn <= 2400, `${barks} barks, ${drawn} ms`);
});

test("a cat is startled for a moment, back arched, before it runs; cornered it stays so", () => {
  const pets = make({ petOf: () => CAT, people: couple });
  tick(pets);
  const c = pets.list[0], from = c.x, view = { x: -100, y: -100, w: 600, h: 400 }, kino = { x: c.x - 30, y: c.y, vx: 120, vy: 0, running: true };
  for (let i = 0; i < 10; i++) { tick(pets, { kino, view }); assert.ok(c.x === from && PET_POSES.cat.bark.includes(poseOf(c)), `${i}: ${c.x - from} ${poseOf(c)}`); }
  for (let i = 0; i < 20 && pets.count; i++) tick(pets, { kino, view });
  assert.ok(c.x > from && !PET_POSES.cat.bark.includes(poseOf(c)), `${c.x - from} ${poseOf(c)}: then it runs`);
  const map = Uint8Array.from({ length: 81 }, (_, i) => (i === 40 ? WALK : ROAD));
  const shut = make({ petOf: () => CAT, people: { 3: ["36,36", 0, null] }, kinds: map, cols: 9, rows: 9, tile: 8 });
  for (let i = 0; !shut.count; i++) tick(shut);
  const s = shut.list[0];
  for (let i = 0; i < 100; i++) tick(shut, { kino: { x: s.x - 30, y: s.y, vx: 90, vy: 0, running: true }, view: { x: 0, y: 0, w: 72, h: 72 } });
  assert.ok(PET_POSES.cat.bark.includes(poseOf(s)), `${poseOf(s)}`);
});
