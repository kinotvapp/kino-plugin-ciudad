// Sound triggers from scripted frames: pass-bys (side, once per approach, by kind), horns (contact, long wait, rate
// limit), hard brakes, footsteps from the walk cycle, the ambience level, and silence while muted or switched off.
import test from "node:test";
import assert from "node:assert/strict";
import { createSoundEvents } from "../game/sound-events.mjs";

const T = 32, DT = 1000 / 60;
const car = (o = {}) => ({ x: 0, y: 0, hx: 0, hy: 1, speed: 150, wait: 0, placed: true, vehicle: { kind: "car" }, ...o });
const still = { moving: false, running: false, frame: 0 };
// run n frames; step(f) moves the cars; collects every event (copied: the records are reused)
function run(ev, cars, n, { step = () => {}, muted = false, alive = true, kx = 0, ky = 0, walk = still, before = () => {} } = {}) {
  const out = [];
  for (let f = 0; f < n; f++) {
    step(f);
    before(f);
    ev.update(DT, muted, alive, kx, ky, cars, walk);
    for (let k = 0; k < ev.count; k++) out.push({ ...ev.events[k], f });
  }
  return out;
}
// a car driving south past Kino at x offset dx, from 20 tiles north to 20 tiles south
const southward = (c, dx) => (f) => { c.x = dx; c.y = -20 * T + c.speed * DT / 1000 * f; };

test("a car passing on the left pans left and fires once per approach", () => {
  const ev = createSoundEvents(), c = car(), frames = Math.ceil((40 * T) / (150 * DT / 1000));
  const out = run(ev, [c], frames, { step: southward(c, -1.5 * T) });
  const pass = out.filter((e) => e.name.startsWith("passby"));
  assert.equal(pass.length, 1);
  assert.equal(pass[0].name, "passby-car");
  assert.ok(pass[0].pan0 < 0 && pass[0].pan1 < 0, "pans left");
  assert.ok(pass[0].rate0 > 1 && pass[0].rate1 < 1, "rate ramps down (Doppler)");
  assert.ok(pass[0].gain > 0 && pass[0].gain <= 1);
  // the car is ~1.5 s from its closest approach when the sound starts (the clip is loudest in its middle)
  const tAt = (20 * T) / 150 - pass[0].f * DT / 1000;
  assert.ok(tAt > 1.35 && tAt <= 1.5, "lead " + tAt);
  // driving back north past Kino is a new approach (it went beyond 5 tiles): one more
  c.hy = -1;
  const back = run(ev, [c], frames, { step: (f) => { c.x = 1.5 * T; c.y = 20 * T - c.speed * DT / 1000 * f; } }).filter((e) => e.name.startsWith("passby"));
  assert.equal(back.length, 1);
  assert.ok(back[0].pan0 > 0, "pans right");
});

test("a close pass-by is louder than a far one and none is above 0.6", () => {
  const gains = [0.3 * T, 2.5 * T].map((dx) => {
    const c = car(), g = run(createSoundEvents(), [c], 600, { step: southward(c, dx) }).find((e) => e.name.startsWith("passby")).gain;
    assert.ok(g > 0 && g <= 0.6, "gain " + g);
    return g;
  });
  assert.ok(gains[0] > gains[1], `close ${gains[0]} vs far ${gains[1]}`);
});

test("the pass-by starts about half its clip before the closest approach at bus, car and top moto speeds", () => {
  for (const [kind, speed] of [["heavy", 110], ["car", 150], ["moto", 187]]) for (const dx of [0.5 * T, 2.5 * T]) {
    const ev = createSoundEvents(), c = car({ speed, vehicle: { kind } });
    const pass = run(ev, [c], 600, { step: southward(c, dx) }).filter((e) => e.name.startsWith("passby"));
    assert.equal(pass.length, 1, kind);
    const tAt = ((20 * T) / speed - pass[0].f * DT / 1000) * (pass[0].rate0 + pass[0].rate1) / 2; // in the clip's own time, 3 s long
    assert.ok(tAt > 1.35 && tAt <= 1.5, `${kind} ${speed} u/s, ${dx / T} tiles: lead ${tAt}`);
  }
});

test("a car passing far away, or too slow, makes no pass-by", () => {
  const ev = createSoundEvents(), far = car(), slow = car({ speed: 10 });
  const frames = Math.ceil((40 * T) / (150 * DT / 1000));
  const out = run(ev, [far, slow], frames, { step: (f) => { southward(far, 6 * T)(f); slow.x = T; slow.y = -T + 10 * DT / 1000 * f; } });
  assert.equal(out.filter((e) => e.name.startsWith("passby")).length, 0);
});

test("pass-by sound follows the vehicle kind: the motorbike is the car's, higher and so shorter, and still loudest as it goes by", () => {
  const lead = {};
  for (const [kind, name] of [["heavy", "passby-bus"], ["moto", "passby-car"], ["car", "passby-car"]]) {
    const ev = createSoundEvents(), c = car({ vehicle: { kind } });
    const out = run(ev, [c], 400, { step: southward(c, T) });
    const passes = out.filter((e) => e.name.startsWith("passby"));
    assert.deepEqual(passes.map((e) => e.name), [name]);
    lead[kind] = passes[0];
  }
  const rate = (e) => (e.rate0 + e.rate1) / 2;
  assert.ok(rate(lead.moto) > 1.3 * rate(lead.car) && lead.moto.f > lead.car.f + 15, `${lead.moto.f} ${lead.car.f}`); // half a clip before it is nearest
});

test("a slow car touching Kino honks once; horns obey the 2 s rate limit overall", () => {
  const ev = createSoundEvents(), a = car({ x: 10, y: 0, speed: 5 }), b = car({ x: -10, y: 0, speed: 5, vehicle: { kind: "heavy" } });
  // both touch Kino on every frame for 3 s
  const out = run(ev, [a, b], 180, { before: () => { ev.touch(0); ev.touch(1); } }).filter((e) => e.name.startsWith("horn"));
  assert.equal(out.length, 2, "one per car, not one per frame");
  assert.ok(out[1].f - out[0].f >= 2000 / DT - 1, "2 s apart");
  assert.deepEqual(out.map((e) => e.name).sort(), ["horn-bus", "horn-car"]);
  assert.ok(out.find((e) => e.name === "horn-car").pan0 > 0, "car on the right pans right");
});

test("a car stuck waiting more than 8 s near Kino honks once per wait", () => {
  const ev = createSoundEvents(), c = car({ x: 3 * T, y: 0, speed: 0, vehicle: { kind: "moto" } });
  const horns = (n, w) => run(ev, [c], n, { step: (f) => { c.wait = w(f); } }).filter((e) => e.name.startsWith("horn"));
  assert.equal(horns(60, (f) => 7000 + f * DT).length, 0, "under 8 s");
  assert.deepEqual(horns(600, (f) => 8000 + f * DT).map((e) => e.name), ["horn-moto"], "once over 8 s");
  assert.equal(horns(600, (f) => (f < 10 ? 0 : 8000 + f * DT)).length, 1, "a new wait honks again");
  c.x = 20 * T;
  assert.equal(horns(10, (f) => (f < 5 ? 0 : 9000)).length, 0, "too far to hear");
});

test("a car blocked by Kino honks after ~0.7 s, then every ~3 s while blocked, and again on a new block", () => {
  const ev = createSoundEvents(), c = car({ x: 0, y: -2 * T, speed: 0, vehicle: { kind: "heavy" } });
  const block = (f) => { c.blockedByKino = true; c.kinoMs = (f + 1) * DT; };
  const at = run(ev, [c], 480, { step: block }).filter((e) => e.name.startsWith("horn")).map((e) => (e.f + 1) * DT);
  assert.equal(at.length, 3, `horns at ${at}`); // 8 s: ~0.7, ~3.7, ~6.7
  assert.ok(Math.abs(at[0] - 700) <= DT && Math.abs(at[1] - at[0] - 3000) <= DT && Math.abs(at[2] - at[1] - 3000) <= DT, `horns at ${at}`);
  assert.equal(run(ev, [c], 60, { step: () => { c.blockedByKino = false; c.kinoMs = 0; } }).length, 0, "free: quiet");
  const again = run(ev, [c], 60, { step: block }).filter((e) => e.name.startsWith("horn"));
  assert.deepEqual(again.map((e) => e.name), ["horn-bus"], "a new block honks again, bus horn");
});

test("the blocked-by-Kino horn waits for the global horn rate limit", () => {
  const ev = createSoundEvents(), c = car({ x: 0, y: -2 * T, speed: 0 }), other = car({ x: T, y: 0, speed: 5 });
  // the other car touches Kino at 0.5 s: its horn takes the 2 s slot
  const out = run(ev, [c, other], 300, { step: (f) => { c.blockedByKino = true; c.kinoMs = (f + 1) * DT; }, before: (f) => { if (f === 30) ev.touch(1); } }).filter((e) => e.name.startsWith("horn"));
  assert.equal(out.length, 2);
  assert.ok(out[1].f - out[0].f >= 2000 / DT - 1, `${out[0].f} -> ${out[1].f}`);
});

test("a hard brake near Kino plays once per stop; normal braking does not", () => {
  const ev = createSoundEvents(), c = car({ x: 2 * T, y: 0, speed: 150 });
  const brakes = (n, decel) => run(ev, [c], n, { step: () => { c.speed = Math.max(0, c.speed - decel * DT / 1000); } }).filter((e) => e.name === "brake");
  assert.equal(brakes(30, 200).length, 0, "stop-line braking");
  c.speed = 150;
  assert.equal(brakes(30, 400).length, 1, "full brake, once");
  c.speed = 150; c.x = 6 * T;
  assert.equal(brakes(30, 400).length, 0, "too far");
});

test("footsteps alternate on the walk cycle and are quieter and faster when running", () => {
  const ev = createSoundEvents(), walk = { moving: true, running: false, frame: 1 };
  const steps = (n, running) => run(ev, [], n, { walk, step: (f) => { walk.running = running; walk.frame = 1 + (Math.floor(f / 3) % 8); } }).filter((e) => e.name.startsWith("step"));
  const w = steps(48, false);
  assert.equal(w.length, 4, "two per cycle of 24 updates");
  assert.deepEqual(w.map((e) => e.name), ["step-1", "step-2", "step-1", "step-2"]);
  const r = steps(48, true);
  assert.ok(r[0].gain < w[0].gain && r[0].rate0 > w[0].rate0);
  assert.equal(run(ev, [], 30, { walk: still }).length, 0, "standing still");
});

test("nothing plays while muted or while Kino is off, and no backlog fires after", () => {
  for (const opt of [{ muted: true }, { alive: false }]) {
    const ev = createSoundEvents(), c = car(), walk = { moving: true, running: false, frame: 1 };
    const out = run(ev, [c], 400, { ...opt, walk, step: (f) => { southward(c, T)(f); walk.frame = 1 + (Math.floor(f / 3) % 8); }, before: () => ev.touch(0) });
    assert.equal(out.length, 0, JSON.stringify(opt));
    const after = run(ev, [c], 10, { before: () => ev.touch(0) }).filter((e) => e.name.startsWith("passby"));
    assert.equal(after.length, 0, "the passed car does not fire late");
  }
});

test("ambience level rises with the cars near Kino and stays in 0..1", () => {
  const ev = createSoundEvents(), cars = Array.from({ length: 8 }, (_, i) => car({ x: 1000 * T, y: i * T, speed: 0 }));
  run(ev, cars, 120);
  const empty = ev.level;
  for (const c of cars) c.x = 2 * T;
  run(ev, cars, 300);
  assert.ok(empty > 0 && empty < ev.level && ev.level <= 1, `${empty} -> ${ev.level}`);
});

test("update reuses its event records", () => {
  const ev = createSoundEvents(), walk = { moving: true, running: false, frame: 1 };
  ev.update(DT, false, true, 0, 0, [], walk);
  const rec = ev.events[0];
  walk.frame = 5; ev.update(DT, false, true, 0, 0, [], walk);
  assert.equal(ev.count, 1);
  assert.equal(ev.events[0], rec);
});

test("each ground has its two steps and its loudness, softer running, and each step a little higher or lower", () => {
  for (const [ground, names, gain] of [["road", ["step-1", "step-2"], 0.1], ["tile", ["step-tile-1", "step-tile-2"], 0.105], ["grass", ["step-grass-1", "step-grass-2"], 0.125], ["earth", ["step-earth-1", "step-earth-2"], 0.115]]) {
    for (const running of [false, true]) {
      const ev = createSoundEvents(), walk = { moving: true, running, frame: 1 }, out = [];
      for (let f = 0; f < 48; f++) { walk.frame = 1 + (Math.floor(f / 3) % 8); ev.update(DT, false, true, 0, 0, [], walk, ground); for (let k = 0; k < ev.count; k++) out.push({ ...ev.events[k] }); }
      assert.deepEqual(out.map((e) => e.name), [...names, ...names]);
      assert.ok(out.every((e) => Math.abs(e.gain - gain * (running ? 0.76 : 1)) < 1e-9), ground);
      assert.deepEqual(out.map((e) => +(e.rate0 / (running ? 1.2 : 1)).toFixed(3)), [1, 0.95, 1.04, 0.98]);
    }
  }
});

test("the park comes and goes over about a second and a half", () => {
  const ev = createSoundEvents(), go = (secs, park) => { for (let f = 0; f < secs * 60; f++) ev.update(DT, false, true, 0, 0, [], still, "grass", park); return ev.park; };
  assert.equal(go(1, 0), 0);
  const half = go(0.25, 1), most = go(1.25, 1);
  assert.ok(half > 0.3 && half < 0.6 && most > 0.93 && most < 1, `${half} ${most}`);
  assert.ok(go(1.5, 0) < 0.07);
});

