import test from "node:test";
import assert from "node:assert/strict";
import { createCarhits } from "../game/carhits.mjs";
import { moveBox, solidGrid } from "../game/collide.mjs";
import { createDriving } from "../game/driving.mjs";
import { carOverlaps } from "../game/hit.mjs";
import { createTaking } from "../game/taking.mjs";
import { VEHICLES } from "../game/vehicles.mjs";

const T = 32, DT = 1000 / 60, vehicle = (id) => VEHICLES.find((v) => v.id === id);
// One vehicle at (400, 400) and Kino beside it; what the other modules would do is written down.
function world({ id = "taxi", angle = 0, empty = false, parked = false, driver = false, walls = () => false, at = [440, 400], room = () => true, taken = () => false, patrol = null } = {}) {
  const grid = solidGrid(40, 40, T, walls), me = { x: at[0] - 4, y: at[1] - 4, w: 8, h: 8 }, w = { log: [], me, broken: false, driver, said: [] };
  const thing = w.thing = { vehicle: vehicle(id), x: 400, y: 400, angle, hx: Math.sin(angle), hy: -Math.cos(angle), uid: 7, placed: true, halted: true, speed: 0, empty: empty || parked, parked };
  const traffic = { cars: thing.empty ? [] : [thing], take: (t) => { w.log.push("traffic.take"); t.placed = false; t.x = t.y = -1e9; }, halt: (t, here) => { w.log.push(here ? "halt here" : "halt"); return true; }, resume: () => w.log.push("resume") };
  const standing = w.standing = { list: thing.empty ? [thing] : [], take: (t) => { w.log.push("standing.take"); standing.list = standing.list.filter((o) => o !== t); }, put: (v, x, y, a, uid) => { const t = { ...thing, vehicle: v, x, y, angle: a, hx: Math.sin(a), hy: -Math.cos(a), uid, empty: true, parked: false, placed: true }; standing.list.push(t); return t; } };
  // Who can be robbed is carhits.mjs's own answer; what becomes of the driver is w.how: "fled", "fights" or null.
  const { robbable } = createCarhits({ traffic, citizens: {} });
  w.how = "fled"; w.wants = false;
  const carhits = { empty: () => !w.driver, broken: () => w.broken, alarm: () => w.log.push("alarm"), take: (t) => w.log.push(`carhits.take ${t.uid}`),
    robbable: (t) => w.driver && !w.broken && robbable(t), wants: () => w.wants, rob: () => { w.log.push("rob"); return true; }, unrob: () => w.log.push("unrob"), haul: () => { if (w.how) w.driver = false; w.wants = w.how === "fights"; return w.how; } };
  const driving = w.driving = createDriving({ grids: [grid] });
  const free = (x, y, own) => { const b = { x: x - 4, y: y - 4, w: 8, h: 8 }, c = Math.floor(x / T), r = Math.floor(y / T); return room() && !taken(x, y) && !grid.cells[r * 40 + c] && !carOverlaps(own, b); };
  const taking = w.taking = createTaking({ driving, standing, traffic, carhits, me, free, patrol: patrol?.(w) });
  w.step = (push = 0, ready = true) => { const e = taking.update(DT, ready, push); if (e) w.said.push(e); if (taking.dx || taking.dy) { moveBox(me, taking.dx * 60 * DT / 1000, taking.dy * 60 * DT / 1000, grid); assert.ok(!thing.placed || !carOverlaps(thing, { x: me.x + 2, y: me.y + 2, w: 4, h: 4 }), "through the car"); } driving.update(DT, 0, 0, 0); };
  w.run = (ms, until) => { for (let t = 0; t < ms; t += DT) { w.step(); if (until?.()) return t; } return -1; };
  w.step();
  return w;
}

test("a car whose driver is out: within reach the wheel shows; pressed he walks to the door and drives it, as it was called", () => {
  for (const [angle, at] of [[0, [440, 400]], [0, [400, 350]], [Math.PI / 2, [440, 400]], [0.8, [370, 430]]]) {
    const w = world({ angle, at });
    assert.equal(w.taking.can, w.thing, `${angle}`);
    assert.ok(w.taking.press() && w.taking.busy);
    const t = w.run(4000, () => w.driving.on);
    assert.ok(t > 350 && t < 2600, `${angle}, ${at}: ${t}`);
    assert.deepEqual([w.said, w.log], [["in"], ["carhits.take 7", "traffic.take"]]);
    assert.deepEqual([w.driving.x, w.driving.y, w.driving.angle, w.driving.uid, w.driving.vehicle.id], [400, 400, w.thing.angle, 7, "taxi"]);
    assert.ok(!w.taking.busy);
  }
});

test("not one too far, broken down, or while he has his hands full", () => {
  assert.equal(world({ at: [460, 400] }).taking.can, null, "47 from its side");
  const w = world(); w.broken = true; w.step(); assert.equal(w.taking.can, null);
  assert.equal(w.taking.press(), false);
  const b = world(); b.step(0, false); assert.equal(b.taking.can, null);
});

test("one with its driver in, standing: offered as `rob`; faster than 25 u/s, or a patrol car, not", () => {
  const w = world({ driver: true });
  assert.deepEqual([w.taking.can, w.taking.kind], [w.thing, "rob"]);
  w.thing.speed = 24; w.step(); assert.equal(w.taking.kind, "rob");
  w.thing.speed = 25; w.step(); assert.deepEqual([w.taking.can, w.taking.kind], [null, null]);
  for (const id of ["police", "buseta"]) assert.equal(world({ id, driver: true }).taking.can, null, id);
  assert.equal(world().taking.kind, null, "an empty one");
});

test("to its door and the driver out: who runs leaves it to him, and he drives off", () => {
  const w = world({ driver: true });
  assert.ok(w.taking.press() && w.taking.busy);
  assert.ok(w.run(4000, () => w.driving.on) > 350);
  assert.deepEqual([w.said, w.log], [["in"], ["rob", "carhits.take 7", "traffic.take"]]);
});

test("who fights: his hands are free, and the car is not offered while they want it", () => {
  const w = world({ driver: true });
  w.how = "fights"; w.taking.press();
  assert.ok(w.run(4000, () => !w.taking.busy) > 0);
  w.step();
  assert.deepEqual([w.said, w.log, w.driving.on, w.taking.can, w.taking.press()], [["fight"], ["rob"], false, null, false]);
  w.wants = false; w.step();
  assert.deepEqual([w.taking.can, w.taking.kind], [w.thing, null]);
});

test("he thinks better of it, is hit, or takes too long: it drives on, nobody is left halted", () => {
  const spoils = [(w) => w.step(1), (w) => w.step(0, false), (w) => w.taking.stop(), (w) => w.run(2500)];
  for (const spoil of spoils) for (const ms of [100, 1200]) {
    const w = world({ driver: true, at: [445, 420] });
    w.how = null; w.taking.press(); w.run(ms);
    assert.ok(w.taking.busy);
    spoil(w);
    assert.deepEqual([w.taking.busy, w.log, w.driving.on], [false, ["rob", "unrob"], false]);
  }
});

test("one he has driven before is `own`", () => {
  const w = world(); w.taking.press(); w.run(4000, () => w.driving.on);
  w.taking.press(); w.run(500); w.step();
  assert.deepEqual([w.driving.on, w.taking.can.uid, w.taking.kind], [false, 7, "own"]);
});

test("a parked one: locked, its alarm at once and 0.3 s longer; it leaves its place", () => {
  const w = world({ parked: true }), free = world({ empty: true });
  w.taking.press(); free.taking.press();
  const a = w.run(6000, () => w.driving.on), b = free.run(6000, () => free.driving.on);
  assert.ok(Math.abs(a - b - 300) < 60, `${a} ${b}`);
  assert.deepEqual([w.said, w.log], [["locked", "in"], ["alarm", "carhits.take 7", "standing.take"]]);
  assert.deepEqual([free.said, free.log], [["in"], ["carhits.take 7", "standing.take"]], "one he left himself is open");
});

test("he thinks better of it: the stick; or it is not his to take any more: its driver is back, or somebody hits him", () => {
  for (const spoil of [(w) => w.step(1), (w) => { w.driver = true; w.step(); }, (w) => w.step(0, false)]) for (const ms of [100, 350]) {
    const w = world({ at: [445, 420] });
    w.taking.press(); w.run(ms);
    assert.ok(w.taking.busy);
    spoil(w);
    assert.ok(!w.taking.busy && !w.taking.dx && !w.taking.dy);
    w.run(1500);
    assert.ok(!w.driving.on && !w.log.length);
  }
});

test("the thumb still on the stick as he touches Robar does not call it off; let go of and pushed again, it does", () => {
  const w = world();
  w.taking.press();
  for (let t = 0; t < 2000 && !w.driving.on; t += DT) w.step(1);
  assert.deepEqual([w.driving.on, w.said], [true, ["in"]]);
  const v = world({ at: [445, 420] });
  v.taking.press(); v.step(1); v.step(1); assert.ok(v.taking.busy);
  v.step(0); assert.ok(v.taking.busy);
  v.step(1); assert.ok(!v.taking.busy);
});

test("at the door of one that still rolls, it is told to brake right there", () => {
  const w = world({ driver: true });
  w.thing.halted = false; w.how = null;
  w.taking.press(); w.run(1000);
  assert.deepEqual([w.log, w.taking.busy], [["rob", "halt here"], true], "once, and not before the door");
  w.how = "fled"; w.thing.halted = true; w.run(1000, () => w.driving.on);
  assert.ok(w.driving.on);
});

test("out: it brakes first; beside it on the left; it stays there, open, under its name", () => {
  const w = world(); w.taking.press(); w.run(4000, () => w.driving.on);
  for (let k = 0; k < 90; k++) w.driving.update(DT, 0, -1, 1);
  const y = w.driving.y;
  assert.ok(w.driving.speed > 150 && w.taking.press());
  w.step(); assert.ok(w.driving.on, "out of a moving car");
  assert.ok(w.run(2000, () => !w.driving.on) > 0);
  const [t] = w.standing.list;
  assert.deepEqual([w.said.at(-1), t.uid, t.parked, w.standing.list.length], ["out", 7, false, 1]);
  assert.ok(y - t.y < 60 && w.me.x + 4 < t.x - 12 && !carOverlaps(t, w.me), `${w.me.x} ${t.x}`);
  w.step();
  assert.equal(w.taking.can, t, "and in again");
});

test("no room on the left: on the right, else before or behind it; none at all: he stays in", () => {
  const column = (x) => (c) => c === x;
  for (const [walls, room, where] of [[column(11), () => true, (w) => w.me.x > 410], [(c) => c === 11 || c === 13, () => true, (w) => Math.abs(w.me.x + 4 - 400) < 2], [() => false, () => false, null]]) {
    const w = world({ walls, room, at: [600, 600] });
    w.driving.enter(vehicle("taxi"), 400, 400, 0, 7);
    w.taking.press(); w.run(500);
    if (where) assert.ok(!w.driving.on && where(w), `${w.me.x},${w.me.y}`);
    else assert.deepEqual([w.driving.on, w.said, w.driving.stopping], [true, ["stays"], false]);
  }
});

test("broken down: he has to get out, and cannot get in again", () => {
  const w = world(); w.taking.press(); w.run(4000, () => w.driving.on);
  for (let k = 0; k < 90; k++) w.driving.update(DT, 0, -1, 1);
  w.broken = true;
  assert.ok(w.run(4000, () => !w.driving.on) > 0);
  w.step();
  assert.equal(w.taking.can, null);
});

// A lane shut at its lower end, between two walls: the taxi stands across it, Kino could get out on either side.
const deadEnd = (c, r) => c !== 12 || r > 15;
test("across a dead end he gets out on the side he can walk away from, whichever way the car faces", () => {
  for (const angle of [Math.PI / 2, -Math.PI / 2]) {
    const w = world({ walls: deadEnd, at: [400, 100] });
    w.driving.enter(vehicle("taxi"), 400, 430, angle, 7);
    w.taking.press(); w.run(500);
    assert.ok(!w.driving.on && w.me.y < 420, `${w.me.y}`);
  }
});

test("shut in by a wreck: after a while it is gone; not one that he can walk away from, nor one that still runs", () => {
  for (const [y, broken, stays] of [[450, true, false], [380, true, true], [450, false, true]]) {
    const w = world({ walls: deadEnd, at: [400, y] });
    w.driving.enter(vehicle("taxi"), 400, 420, Math.PI / 2, 7); w.driving.leave();
    w.thing.placed = false;
    w.standing.put(vehicle("taxi"), 400, 420, Math.PI / 2, 7);
    w.broken = broken;
    w.run(2500);
    assert.equal(w.standing.list.length, 1);
    w.run(1500);
    assert.equal(w.standing.list.length, stays ? 1 : 0, `${y} ${broken}`);
  }
});

test("a wreck with no room round it at all: he is out, and it is gone", () => {
  const w = world({ room: () => false, at: [600, 600] });
  w.driving.enter(vehicle("taxi"), 400, 400, 0, 7);
  w.broken = true; w.run(200);
  assert.deepEqual([w.driving.on, w.standing.list.filter((t) => t.x === 400 && t !== w.thing).length, w.me.x + 4, w.me.y + 4], [false, 0, 400, 400]);
});

test("stopped from outside: whatever he was at by the door is over", () => {
  const w = world({ at: [445, 420] });
  w.taking.press(); w.run(100);
  w.taking.stop();
  assert.ok(!w.taking.busy && !w.taking.can && !w.taking.dx && !w.taking.dy);
  w.run(100, () => w.taking.busy);
  assert.ok(!w.driving.on);
});

test("one that was pushed: not to be entered while it slides; left locked, it is broken into like a parked one", () => {
  const sliding = world({ empty: true });
  sliding.thing.lifted = true; sliding.step();
  assert.equal(sliding.taking.can, null);
  const w = world({ empty: true }), free = world({ empty: true });
  w.thing.locked = true;
  w.taking.press(); free.taking.press();
  const a = w.run(6000, () => w.driving.on), b = free.run(6000, () => free.driving.on);
  assert.ok(Math.abs(a - b - 300) < 60, `${a} ${b}`);
  assert.deepEqual(w.said, ["locked", "in"]);
});

test("no door can be reached: no wheel, and the press is nothing to it; one side clear, or the neighbour driven off, and it shows", () => {
  let shut = true;
  const w = world({ parked: true, at: [400, 440], taken: (x) => shut && x !== 400 });
  assert.deepEqual([w.taking.can, w.taking.press()], [null, false]);
  shut = false; w.step();
  assert.equal(w.taking.can, w.thing);
  const round = world({ parked: true, at: [410, 350], taken: (x, y) => x > 400 && y > 360 });
  assert.ok(round.taking.press() && round.run(4000, () => round.driving.on) > 0, "from before it, by the other door");
});

test("a post at the door on his side: he gets in from beside it, never through the car", () => {
  for (const [id, angle] of [["taxi", 0], ["motorbike", 0], ["taxi", Math.PI]]) for (const y of [380, 400, 412]) {
    const w = world({ id, angle, at: [430, y], taken: (x, y) => x > 400 && Math.abs(y - 400) < 9 });
    assert.ok(w.taking.press(), `${id} ${y}`);
    assert.ok(w.run(1500, () => w.driving.on) > 0, `${id} ${angle} ${y}: never in`);
  }
});

test("the nearest has no door free: the one further off that has is offered", () => {
  const w = world({ parked: true, taken: (x) => x < 440 }), further = { ...w.thing, x: 485, uid: 8 };
  w.standing.list.push(further);
  w.step();
  assert.equal(w.taking.can, further);
});

// patrol.mjs, as far as taking.mjs asks it. w.in: its officers are in it; w.none: there are none to get out; w.mine: the police have nothing to do with it.
const police = (officers) => (w) => {
  w.in = officers; w.none = false; w.mine = true;
  return { empty: (t) => !w.in && t.speed < 25, crewed: () => w.in, idle: () => w.mine, taken: (t) => w.log.push(`patrol.taken ${t.uid}`),
    raid: () => { w.log.push("raid"); if (w.none) return false; w.in = w.mine = false; return true; } };
};

test("a patrol car whose officers are out: offered as an empty one; he drives off with it, and once only is it news", () => {
  const w = world({ id: "police", patrol: police(false) });
  assert.deepEqual([w.taking.can, w.taking.kind], [w.thing, null]);
  w.taking.press();
  assert.ok(w.run(4000, () => w.driving.on) > 0);
  assert.deepEqual([w.said, w.log, w.taking.patrolCar], [["in"], ["carhits.take 7", "traffic.take", "patrol.taken 7"], true]);
  w.taking.press(); w.run(500); w.step();
  assert.equal(w.taking.kind, "own");
  w.taking.press();
  assert.ok(w.run(4000, () => w.driving.on) > 0);
  assert.equal(w.taking.patrolCar, false);
});

test("one of the traffic with its officers in: offered as `rob` only nearly standing; at its door they get out, and it is a fight", () => {
  const w = world({ id: "police", driver: true, patrol: police(true) });
  assert.deepEqual([w.taking.can, w.taking.kind], [w.thing, "rob"]);
  w.thing.speed = 25; w.step(); assert.equal(w.taking.can, null);
  w.thing.speed = 0; w.thing.halted = false; w.step();
  assert.ok(w.taking.press() && w.taking.busy);
  w.run(1500);
  assert.deepEqual([w.log, w.taking.busy], [["halt", "halt here"], true], "not before it stands");
  w.thing.halted = true; w.step();
  assert.deepEqual([w.said, w.log, w.driving.on, w.taking.busy], [["fight"], ["halt", "halt here", "raid"], false, false]);
});

test("no officers to get out of it: the touch is spent with a horn, and it drives on", () => {
  const w = world({ id: "police", driver: true, patrol: police(true) });
  w.thing.halted = false; w.taking.press(); w.thing.halted = true; w.none = true;
  w.run(4000, () => !w.taking.busy);
  assert.deepEqual([w.said, w.log], [["honk"], ["halt", "raid", "resume"]]);
});

test("he thinks better of it on his way to a patrol car: it drives on, unless the police have it by then", () => {
  for (const mine of [true, false]) {
    const w = world({ id: "police", driver: true, patrol: police(true), at: [445, 420] });
    w.thing.halted = false; w.taking.press(); w.run(100); w.mine = mine; w.step(1);
    assert.deepEqual(w.log, mine ? ["halt", "resume"] : ["halt"]);
  }
});
