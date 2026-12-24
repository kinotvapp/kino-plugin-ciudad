// The ambulance (ambulance.mjs): on a made-up street with a vehicle that does as it is told, for every way it can end; and on the real map with emergency.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { createAmbulance } from "../game/ambulance.mjs";
import { KIND, POSE, createCitizens, hash } from "../game/citizens.mjs";
import { createClear, createEmergency } from "../game/emergency.mjs";
import { createFight } from "../game/fight.mjs";
import { buildLanes, busways, laneRoad } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { VEHICLES } from "../game/vehicles.mjs";
import { loadMap, walkKindsOf } from "../tools/settle_people.mjs";

const T = 32, DT = 1000 / 30, truck = VEHICLES.find((v) => v.id === "delivery-truck"), at = (c, r) => ({ x: (c + 0.5) * T, y: (r + 0.5) * T });
const CREW = { 101: ["driver", 1], 102: ["medic", 1], 201: ["driver", 2], 202: ["medic", 2], 301: ["driver", 3], 302: ["medic", 3], 401: ["driver", 4], 402: ["medic", 4] };
const places = { crews: () => Object.keys(CREW).map(Number), crewOf: (id) => CREW[id] ?? null };

// A street of two lanes, rows 20 and 21, pavement everywhere else. The truck drives in from the west and stands on row 21 at the column of whoever it goes to.
function world({ hour = 10, arrives = 3000, lane = true, stopBy = null, kinds = null, door = null } = {}) {
  const cols = 60, rows = 60, ground = Uint8Array.from({ length: cols * rows }, (_, i) => { const r = Math.floor(i / cols); return r === 20 || r === 21 ? KIND.ROAD : KIND.WALK; });
  kinds?.(ground, cols);
  const citizens = createCitizens({ cols, rows, kinds: ground, perSector: 0, max: 24 }), w = { citizens, hour, arrives, lane, calls: 0, admitted: [], sirens: [], t: 0, cast: new Set() };
  const car = w.car = { reserved: true, placed: false, x: -1e9, y: -1e9, hx: 1, hy: 0, angle: Math.PI / 2, speed: 0, vehicle: truck };
  let state = "off", ms = 0, to = null;
  const emergency = w.emergency = {
    call(_, x, y, view, o) { if (!w.lane) return false; w.calls++; w.calm = !!o?.calm; to = stopBy ?? { x, y: at(0, 21).y, dir: 1 }; car.placed = true; car.x = to.x - 700; car.y = to.y; car.speed = 160; state = "coming"; ms = 0; return true; },
    leave() { if (state === "off") return; state = "leaving"; ms = 0; to = null; car.speed = 100; }, cancel() { this.leave(); }, state: () => state, stop: () => to, off() { state = "off"; car.placed = false; },
    update(dt) {
      ms += dt;
      if (state === "coming" && ms > w.arrives) { state = "there"; car.x = to.x; car.speed = 0; }
      if (state === "leaving") { car.x += 0.1 * dt; if (ms > 2000) this.off(); }
    },
  };
  w.find = (id) => { for (let i = 0; i < citizens.count; i++) if (citizens.at(i).id === id) return citizens.at(i); return null; };
  const people = { find: w.find, admit(p) { w.admitted.push(p.id); citizens.dismiss(p, 180000); } };
  w.kino = { x: at(30, 26).x, y: at(30, 26).y, vx: 0, vy: 0, running: false, alive: true, dir: 0 };
  w.env = { kino: w.kino, view: { x: 400, y: 400, w: 1100, h: 700 }, area: { x: 200, y: 200, w: 1500, h: 1100 }, cars: [car] };
  w.fight = createFight({ citizens, hitKino: () => true });
  w.ambulance = createAmbulance({ citizens, emergency, traffic: door && { waitsFor: () => !!w.jam, take() {}, giveBack() {} }, car, places: door ? { ...places, workplaces: () => [{ kind: "hospital", ...at(...door) }] } : places, people, hourOf: () => w.hour, cast: (id) => w.cast.has(id), siren: { set: (_, v) => { w.siren = v.gain; }, stop: () => { w.siren = 0; } } });
  w.step = () => { w.t += DT; emergency.update(DT); citizens.update(DT, w.kino, w.env.area, w.env.view); w.fight.update(DT, w.kino, w.env.cars); w.ambulance.update(DT, w.env); w.each?.(); };
  w.until = (done, most = 200000) => { const from = w.t; while (!done() && w.t - from < most) w.step(); return done() ? w.t - from : Infinity; };
  w.put = (id, c, r) => { const p = citizens.arrive(id, at(c, r).x, at(c, r).y); assert.ok(p, `${id}`); return p; };
  w.hurt = (id, c, r) => { const p = w.put(id, c, r); citizens.knockOut(p); return p; };
  w.held = () => { const out = []; for (let i = 0; i < citizens.count; i++) if (citizens.at(i).by === "ambulance") out.push(citizens.at(i)); return out; };
  w.member = (role) => w.held().find((p) => CREW[p.id]?.[0] === role);
  // Nobody is left held or down, the crews can go out again, and it is gone.
  w.over = (most = 200000) => {
    assert.ok(w.until(() => w.ambulance.state === "off" && !lies(w), most) < Infinity, `still ${w.ambulance.state} after ${most} ms`);
    assert.deepEqual(w.held().map((p) => p.id), []);
    assert.ok(!w.car.placed && !w.car.siren && !w.siren);
    w.until(() => false, 32000); // whoever was out cold and out of the streets is up
    for (const id of places.crews()) assert.ok(w.find(id) || citizens.ready(id) || w.admitted.includes(id) || w.sent?.has(id), `${id} is nowhere`);
  };
  return w;
}
const lies = (w) => { for (let i = 0; i < w.citizens.count; i++) { const p = w.citizens.at(i); if (p.out > 0 || w.citizens.lifted(p)) return true; } return false; };
const state = (w, s) => () => w.ambulance.state === s;

test("from the fall to its doors closing: two get out in uniform, walk to them, carry them lying between the two, and it drives off", () => {
  const w = world(), p = w.hurt(1, 30, 24), seen = [], sirens = {};
  let last = null, walked = 0, z = 0;
  w.each = () => {
    const s = w.ambulance.state;
    if (seen.at(-1) !== s) seen.push(s);
    sirens[s] = [w.siren > 0, w.car.siren];
    for (const m of w.held()) if (m !== p) { assert.ok(w.ambulance.crewOnDuty(m.id) && w.ambulance.busy(m.id)); if (m.gait >= 0) walked++; assert.ok(!m.run, "they do not run"); }
    if (s !== "carry") { last = null; return; }
    const [a, b] = [w.member("driver"), w.member("medic")];
    assert.ok(w.citizens.lifted(p) && p.pose === POSE.DOWN && p.z >= 20);
    assert.ok(Math.hypot(p.x - a.x, p.y - a.y) < 17 && Math.hypot(p.x - b.x, p.y - b.y) < 17, "one at each end");
    if (last) {
      assert.ok(Math.hypot(p.x - last.x, p.y - last.y) < 2 && Math.abs(p.z - last.z) < 0.01, "no jump");
      assert.equal(a.dir, b.dir);
      assert.ok((p.dir - a.dir) % 4 === 0, `lies along the way: ${p.dir} ${a.dir}`);
    }
    last = { x: p.x, y: p.y, z: p.z }; z = Math.hypot(p.x - (w.car.x - truck.length / 2), p.y - w.car.y);
  };
  w.until(() => w.admitted.length);
  assert.ok(w.t < 25000, `${w.t}`);
  assert.ok(z < 20, `let go ${z} from its back doors`);
  w.over();
  assert.deepEqual(seen, ["off", "coming", "out", "lift", "carry", "in", "leaving", "off"]);
  assert.deepEqual([sirens.coming, sirens.out, sirens.carry, sirens.leaving], [[true, true], [false, true], [false, true], [true, true]]);
  assert.ok(walked > 100);
  assert.deepEqual([w.admitted, w.calls, w.find(1), w.find(101), w.find(102)], [[1], 1, null, null, null]);
  w.until(() => false, 1000);
  assert.ok(!w.ambulance.crewOnDuty(101) && !w.ambulance.busy(101));
});

test("the teams: the first two by day, the others by night, one with somebody in the streets stays; without any they get up as ever", () => {
  for (const [hour, inStreet, want] of [[10, [], 1], [10, [102], 2], [23, [], 3], [3, [301], 4], [10, [101, 202], 0], [23, [302, 402], 0]]) {
    const w = world({ hour });
    inStreet.forEach((id, i) => w.put(id, 12 + i, 30));
    const p = w.hurt(1, 30, 24);
    if (!want) { assert.ok(w.until(() => !(p.out > 0)) < 32000); assert.equal(w.calls, 0); continue; }
    w.until(() => w.held().length === 2);
    assert.deepEqual(w.held().map((m) => CREW[m.id][1]), [want, want], `at ${hour}`);
    w.over(); assert.deepEqual(w.admitted, [1]);
  }
});

test("two at once: the nearest to Kino first; the other lies there until it is back, 90 s at most", () => {
  const w = world(); w.hurt(1, 18, 24); w.hurt(2, 31, 24);
  w.until(() => w.admitted.length === 2);
  assert.deepEqual(w.admitted, [2, 1]);
  w.over();
  const v = world({ arrives: 38000 }), far = v.hurt(1, 18, 24); v.hurt(2, 31, 24); v.hurt(3, 27, 24); // so slow that he would be the third
  const up = v.until(() => !(far.out > 0) || far.id !== 1);
  assert.ok(up > 88000 && up < 97000, `${up}`);
  v.over();
});

test("not for them: whom the mission needs, whoever is too far on foot, or where nothing can drive to", () => {
  for (const how of [(w) => w.cast.add(1), (w) => { w.lane = false; }, () => {}]) {
    const w = world(), p = w.hurt(1, 30, how.length ? 24 : 36);
    how(w);
    assert.ok(w.until(() => !(p.out > 0), 100000) < (w.lane ? 32000 : 97000));
    w.over(); assert.deepEqual([w.admitted, w.held()], [[], []]);
  }
});

// A blow on one of them, or on whoever of the crew is nearer; whom it landed on.
function blow(w, p) {
  const crew = w.held().filter((q) => CREW[q.id]);
  w.kino.x = p.x - 20; w.kino.y = p.y; w.fight.punch();
  w.until(() => crew.some((q) => q.by !== "ambulance"), 1000);
  return crew.find((q) => q.by !== "ambulance");
}
test("Kino hits one of them: on the way there who lies stays so, half way they are put down, by its doors they are taken; the other goes back and it leaves", () => {
  for (const [when, taken] of [["out", 0], ["carry", 0], ["near", 1]]) {
    const w = world(), p = w.hurt(1, 30, 28);
    w.until(state(w, when === "near" ? "carry" : when)); w.until(() => false, when === "out" ? 1000 : 300);
    if (when === "near") w.until(() => Math.hypot(p.x - (w.car.x - 49), p.y - w.car.y) < 50);
    const both = w.held().filter((q) => CREW[q.id]), m = blow(w, w.member("medic")), other = both.find((q) => q !== m).id;
    w.step();
    assert.equal(w.admitted.length, taken, when);
    if (!taken) assert.ok(p.out > 0 && p.pose === POSE.DOWN && p.z === 12, `${when}: out cold again`);
    assert.ok(w.ambulance.crewOnDuty(m.id) && !w.ambulance.busy(m.id), "still in what they wear, and nobody of the crew");
    w.kino.x = at(50, 50).x; w.kino.y = at(50, 50).y;
    assert.ok(w.until(() => !w.find(other), 15000) < Infinity, `${when}: the other one is still about`);
    w.over();
  }
});

test("one of them out cold: the other team comes, for them first", () => {
  const w = world(), p = w.hurt(1, 30, 26);
  w.until(state(w, "carry"));
  const m = w.member("medic");
  w.citizens.knockOut(m);
  w.until(() => w.admitted.length === 2);
  assert.deepEqual(w.admitted, [102, 1]);
  assert.ok(p.id !== 1);
  w.over();
});

test("both of them lost: it leaves by itself, and nobody is held", () => {
  const w = world(); w.hurt(1, 30, 26);
  w.until(state(w, "carry"));
  for (const m of [w.member("medic"), w.member("driver")]) w.citizens.flee(m, m.x, m.y + 10, 4000);
  w.over();
});

test("Kino goes away, or is elsewhere all at once: who was carried is in hospital, who was not lies as before", () => {
  for (const how of ["away", "clear"]) for (const when of ["coming", "out", "carry"]) {
    const w = world(); w.hurt(1, 30, 26);
    w.until(state(w, when)); w.until(() => false, 500);
    if (how === "clear") for (let i = w.citizens.count - 1; i >= 0; i--) { const p = w.citizens.at(i); if (!(p.out > 0) && !w.citizens.lifted(p)) w.citizens.leave(p); }
    if (how === "away" || when === "carry") w.env.area = { x: 20 * T, y: 40 * T, w: 600, h: 600 }; // the camera with him
    w.env.view = { x: 25 * T, y: 45 * T, w: 100, h: 100 };
    w.over();
    if (when === "carry") assert.deepEqual(w.admitted, [1], how);
    if (when === "coming" && how === "away") assert.deepEqual(w.admitted, []);
  }
});

test("where the streets end before it, nobody is seen to come and they are fetched all the same", () => {
  const w = world({ stopBy: { x: at(14, 21).x, y: at(14, 21).y, dir: 1 } });
  w.env.area = { x: 21 * T, y: 200, w: 1000, h: 1100 }; w.env.view = { x: 27 * T, y: 400, w: 600, h: 700 };
  w.hurt(1, 22, 24);
  let most = 0; w.each = () => { most = Math.max(most, w.held().length); };
  w.over(); assert.deepEqual([w.admitted, most], [[1], 0]);
});

test("it does not get there: called off after 40 s, once more, and then they get up as ever", () => {
  const w = world({ arrives: Infinity }), p = w.hurt(1, 30, 24), at0 = [];
  w.each = () => { if (at0.length < w.calls) at0.push(w.t); };
  const up = w.until(() => !(p.out > 0));
  assert.equal(w.calls, 2); assert.ok(at0[1] - at0[0] >= 40000 && at0[1] - at0[0] < 41000 && up < 97000, `${at0} ${up}`);
  w.over();
});

test("no step to be made for 10 s, walking or carrying: they give it up", () => {
  for (const when of ["out", "carry"]) {
    // the pavement of who lies there is over the street from it, and cars never stop coming
    const w = world({ stopBy: { x: at(30, 20).x, y: at(30, 20).y, dir: 1 } }); w.hurt(1, 30, 24);
    const never = { placed: true, hx: 1, hy: 0, x: at(30, 21).x, y: at(30, 21).y, speed: 0, vehicle: { ...truck, length: 1 } };
    w.env.cars.push(never);
    never.x = -1e9;
    w.until(state(w, when));
    w.fight.update = () => {}; // it is there to be waited for, not to hit
    never.x = at(24, 21).x; never.speed = 600;
    w.over(120000);
  }
});

test("somebody takes it from under them: all are let go", () => {
  for (const when of ["coming", "out", "lift", "carry", "in"]) {
    const w = world(); w.hurt(1, 30, 26);
    w.until(state(w, when)); w.step();
    w.lane = false; w.emergency.off(); w.step(); w.step(); w.step();
    assert.deepEqual([w.ambulance.state, w.held().length], ["off", 0], when);
    w.over();
  }
});

for (const part of [0, 1, 2]) test(`whatever happens and whenever, it ends and nobody is held (${part + 1} of 3)`, () => {
  for (let k = part * 40; k < part * 40 + 40; k++) {
    const w = world({ hour: k & 1 ? 23 : 10 }), dice = (n, salt) => hash(5, k, salt) % n;
    for (let i = 0; i < 1 + dice(3, 1); i++) w.hurt(1 + i, 26 + dice(9, 10 + i) + i * 3, 23 + dice(6, 20 + i));
    for (let i = 0; i < 3; i++) {
      w.until(() => false, 1500 + dice(14000, 30 + i));
      const all = Array.from({ length: w.citizens.count }, (_, j) => w.citizens.at(j)), p = all[dice(Math.max(1, all.length), 40 + i)];
      if (!p) continue;
      [() => w.citizens.knockOut(p), () => w.citizens.hold(p), () => w.citizens.flee(p, p.x + 5, p.y, 3000), () => w.citizens.leave(p), () => { (w.sent ??= new Set()).add(p.id); w.citizens.dismiss(p, 20000); }, () => blow(w, p), () => w.emergency.off()][dice(7, 50 + i)]();
      if (w.citizens.held(p) && !p.by && p.pose === POSE.NONE) w.citizens.release(p); // the fight's own way of letting go
      w.kino.x = at(50, 50).x; w.kino.y = at(50, 50).y;
    }
    w.over(400000);
  }
});

const stands = (w) => () => w.emergency.state() === "there";

test("with nobody to fetch it waits by the hospital, without siren and with its crew free; it leaves from there with it, and comes back", () => {
  const w = world({ door: [34, 22] });
  assert.ok(w.until(stands(w), 10000) < Infinity);
  assert.deepEqual([w.calm, w.car.x, w.car.siren, !w.siren, w.ambulance.state, w.held().length, w.calls], [true, at(41, 0).x, false, true, "off", 0, 1]);
  assert.ok(places.crews().slice(0, 4).every((id) => w.citizens.ready(id) && !w.ambulance.busy(id)));
  w.hurt(1, 30, 24);
  w.until(() => w.ambulance.state === "coming");
  w.step();
  assert.deepEqual([w.calm, w.car.siren, w.siren > 0], [false, true, true]);
  w.until(() => w.admitted.length);
  assert.ok(w.until(() => w.ambulance.state === "off" && w.calm && stands(w)(), 60000) < Infinity, "not back");
  assert.deepEqual([w.admitted, w.car.siren, w.held().length, w.calls], [[1], false, 0, 3]);
});

test("Kino leaves: it is put away, and somebody far off is fetched as ever; one put away unseen loses no try", () => {
  const w = world({ door: [34, 22] });
  w.until(stands(w));
  w.kino.x = at(34 + 41, 26).x;
  assert.ok(w.until(() => !w.car.placed, 10000) < Infinity);
  w.until(() => false, 40000);
  assert.equal(w.calls, 1);
  // back by the hospital, and at once elsewhere with somebody on the ground, far from where it stands
  w.kino.x = at(30, 26).x;
  w.until(stands(w));
  w.env.view = { x: 0, y: 0, w: 10, h: 10 }; w.env.area = { x: 0, y: 0, w: 60 * T, h: 60 * T };
  w.kino.x = at(30, 55).x; w.kino.y = at(30, 55).y; w.hurt(1, 30, 24); // too far from the door for it to come home, and more than 40 cells from where it stands
  w.car.x = at(80, 21).x;
  w.until(() => !w.car.placed, 10000);
  assert.equal(w.calls, 2);
  w.until(() => w.calls === 3, 5000);
  assert.deepEqual([w.calls, w.calm, w.ambulance.state], [3, false, "coming"]);
});

test("waiting where nobody sees it, further than on foot: it is put away and comes from close by, without losing a try; seen, it drives from there", () => {
  for (const seen of [false, true]) {
    const w = world({ door: [34, 22] });
    w.until(stands(w));
    w.env.view = seen ? w.env.area : { x: 200, y: 200, w: 700, h: 700 };
    w.hurt(1, 24, 24); // 17 cells from it
    let away = false;
    w.each = () => { away ||= !w.car.placed; };
    w.until(() => w.ambulance.state === "coming");
    assert.deepEqual([away, w.calls, w.calm], [!seen, 2, false], `${seen}`);
    assert.ok(w.until(() => w.admitted.length) < 40000);
  }
});

test("without a team, or without a way there, it does not come; and it does not insist", () => {
  const w = world({ door: [34, 22] });
  [101, 201].forEach((id, i) => w.put(id, 12 + i, 30));
  w.until(() => false, 20000);
  assert.equal(w.calls, 0);
  const v = world({ door: [34, 22], lane: false });
  let asked = 0; const { call } = v.emergency; v.emergency.call = (...a) => { asked++; return call(...a); };
  v.until(() => false, 30000);
  assert.ok(asked >= 3 && asked <= 7, `${asked}`);
  // it stops too far off to make sense: put away, and not asked for again for half a minute
  const u = world({ door: [34, 22] });
  u.until(stands(u));
  u.emergency.state = ((state) => () => (state() === "there" ? "near" : state()))(u.emergency.state);
  u.until(() => !u.car.placed, 10000); u.until(() => false, 20000);
  assert.equal(u.calls, 1);
  u.until(() => u.calls === 2, 20000);
  assert.equal(u.calls, 2);
});

test("with somebody waiting behind it for so long it moves on, and comes back later", () => {
  const w = world({ door: [34, 22] });
  w.until(stands(w));
  w.jam = true;
  const took = w.until(() => w.emergency.state() === "leaving");
  assert.ok(took >= 25000 && took < 28000, `${took}`);
  w.jam = false;
  w.until(() => false, 28000);
  assert.equal(w.calls, 1);
  assert.ok(w.until(() => w.calls === 2, 5000) < Infinity);
});

// ---- The real streets
const map = await loadMap(), { cols, rows } = map, kinds = walkKindsOf(map), lanes = buildLanes(cols, rows, laneRoad(map), busways(map)), isCross = (c, r) => map.tileAt("ground", c, r)?.id === 3;
for (const [name, hour, x, y] of [["Chapinero", 10, 7376, 3504], ["Restrepo", 23, 9850, 3300]]) test(`on the real map, ${name} at ${hour}: three who fell at once are fetched one after the other, and it runs none of its own over`, () => {
  const signals = buildSignals(lanes, cols, rows, isCross), citizens = createCitizens({ cols, rows, kinds, perSector: 0 }), view = { x: x - 422, y: y - 217, w: 844, h: 434 }, area = { x: view.x - 128, y: view.y - 128, w: 1100, h: 690 };
  const traffic = createTraffic({ lanes, vehicles: VEHICLES, count: 20, seed: 2, signals, extra: [truck] }), emergency = createEmergency({ traffic, lanes, signals, isCross, clear: createClear({ lanes, signals, isCross, people: citizens }) }), car = traffic.cars[20];
  const find = (id) => { for (let i = 0; i < citizens.count; i++) if (citizens.at(i).id === id) return citizens.at(i); return null; }, admitted = [], own = [];
  const kino = { x, y, vx: 0, vy: 0, running: false, alive: false }, fight = createFight({ citizens, hitKino: () => true, tell: (what, p) => { const s = what === "run_over" && emergency.state(car); if (s && places.crewOf(p.id) && Math.hypot(p.x - car.x, p.y - car.y) < 50 && car.speed > 20) own.push(p.id); } });
  const ambulance = createAmbulance({ citizens, emergency, traffic, car, places, people: { find, admit(p) { admitted.push(p.id); citizens.dismiss(p, 1e6); } }, siren: { set() {}, stop() {} }, hourOf: () => hour });
  const env = { kino, view, area, cars: traffic.cars };
  let t = 0;
  const step = () => { t += DT; traffic.update(DT, x, y, 1000, 520, t); emergency.update(DT, t, view); citizens.update(DT, { ...kino, x: -9e3, y: -9e3 }, area, view); fight.update(DT, kino, traffic.cars); ambulance.update(DT, env); };
  while (t < 8000) step();
  for (let n = 1, k = 0; n <= 3 && k < 500; k++) { // on pavement by a street
    const c = Math.floor((view.x + hash(9, k, 1) % 844) / T), r = Math.floor((view.y + hash(9, k, 2) % 434) / T), by = (d) => [[d, 0], [-d, 0], [0, d], [0, -d]].some(([a, b]) => lanes.at(c + a, r + b, 0) >= 0 || lanes.at(c + a, r + b, 1) >= 0 || lanes.at(c + a, r + b, 2) >= 0 || lanes.at(c + a, r + b, 3) >= 0);
    if (kinds[r * cols + c] !== KIND.WALK || !(by(1) || by(2))) continue;
    const p = citizens.arrive(n, at(c, r).x, at(c, r).y);
    if (p) { citizens.knockOut(p); n++; }
  }
  const from = t;
  while (t - from < 240000 && !(t - from > 100000 && ambulance.state === "off")) step();
  assert.ok(admitted.filter((id) => id < 10).length >= 2, `${admitted}`); // the third may have to wait too long
  assert.deepEqual(own, []);
  assert.equal(ambulance.state, "off");
  for (let i = 0; i < citizens.count; i++) assert.notEqual(citizens.at(i).by, "ambulance");
});
