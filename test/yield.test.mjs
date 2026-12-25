// The real map: where a crosswalk has no lights the cars give way (traffic.mjs, crossing.mjs), so that people get across.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FOV, Z_RUN, liveZ, placeRadius, keepRadius } from "../game/camera.mjs";
import { KIND, cityKinds, createCitizens } from "../game/citizens.mjs";
import { createCrossing } from "../game/crossing.mjs";
import { carOverlaps } from "../game/hit.mjs";
import { createInWay } from "../game/in-way.mjs";
import { clampCamera } from "../game/kit/td-math.mjs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes, busways, laneRoad } from "../game/lanes.mjs";
import { createParked } from "../game/parked.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { VEHICLES } from "../game/vehicles.mjs";
import { createWays } from "../game/ways.mjs";

const T = 32, FULL = !!process.env.KINO_SIM_FULL;
const map = await loadTiled(new URL("../game/assets/city.tmj", import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
const { cols, rows } = map, kinds = cityKinds(map), kind = (c, r) => kinds[r * cols + c], isCross = (c, r) => kind(c, r) === KIND.CROSS;
const lanes = buildLanes(cols, rows, laneRoad(map), busways(map)), signals = buildSignals(lanes, cols, rows, isCross), ways = createWays({ cols, rows, kinds });
const parked = createParked(map.objects, VEHICLES);
const finder = createCrossing({ lanes, signals, cols, rows, isCross });
// Every crosswalk without lights: its cells, and the sidewalk at both ends.
const places = Array.from({ length: finder.zones }, () => []);
kinds.forEach((k, i) => { const z = finder.zoneOf(i); if (z >= 0) places[z].push([i % cols, Math.floor(i / cols)]); });
const sides = places.map((cells) => {
  const cs = cells.map(([c]) => c), rs = cells.map(([, r]) => r), c0 = Math.min(...cs), c1 = Math.max(...cs), r0 = Math.min(...rs), r1 = Math.max(...rs), walk = ([c, r]) => kind(c, r) === KIND.WALK;
  return [[[c0 - 1, r0], [c1 + 1, r0]], [[c0, r0 - 1], [c0, r1 + 1]]].find((ends) => ends.every(walk));
});

/** Five minutes at that crosswalk, with somebody who wants to cross every `every` ms from one side or the other. */
function cross(z, { yields = true, every = 12000, ms = 300000, seed = 1, count = 20, kino = null, each = null }) {
  const [c, r] = sides[z][0], cam = { x: 0, y: 0, w: 0, h: 0 };
  clampCamera(cam, c * T, r * T, liveZ(Z_RUN), FOV, 2400 / 1080, cols * T, rows * T);
  const half = Math.hypot(cam.w, cam.h) / 2, area = { x: cam.x - cam.w / 2 - 128, y: cam.y - cam.h / 2 - 128, w: cam.w + 256, h: cam.h + 256 };
  const crossing = createCrossing({ lanes, signals, cols, rows, isCross }), far = { x: -9000, y: -9000, vx: 0, vy: 0, running: false };
  const traffic = createTraffic({ lanes, tile: T, vehicles: VEHICLES, seed, count, signals, fits: (car) => !crossing.endangers(car, citizens, clock), walkers: yields ? () => crossing : null });
  traffic.setParked(parked.list);
  const inWay = createInWay(traffic);
  let clock = 0, safe = 0;
  const citizens = createCitizens({ cols, rows, kinds, mayCross: (a, b) => crossing.safe(a, b, traffic.cars, clock), next: ways.nextCell, fills: () => false });
  const at = ([a, b]) => ({ x: a * T + 16, y: b * T + 16 }), send = (p, to) => { const ask = ways.ask({ x: p.x, y: p.y }, to, 1, true); ask.run(Infinity); citizens.send(p, ask.way ?? ask.trip.first); };
  const waits = [], here = [], stands = new Float64Array(count), was = new Float64Array(2 * count), m = { asked: 0, across: 0, longest: 0, hit: 0, queue: 0, onIt: 0, gives: 0 }, box = { x: 0, y: 0, w: 8, h: 8 };
  for (let next = 20000, id = 1; clock < ms;) {
    clock += 16;
    if (clock > next && clock < ms - 40000) {
      const from = at(sides[z][id % 2]), to = at(sides[z][1 - id % 2]), p = citizens.arrive(id++, from.x, from.y);
      next += every;
      if (p) { here.push({ p, to, since: clock }); send(p, to); m.asked++; }
    }
    const k = kino?.(clock) ?? null;
    crossing.watch(citizens, k, 16);
    inWay.update(16, k && { x: k.x - 4, y: k.y - 4, w: 8, h: 8 });
    each?.({ clock, traffic });
    traffic.update(16, cam.x, cam.y, keepRadius(half), placeRadius(half), clock);
    citizens.update(16, far, area, area);
    if (crossing.safe(...places[z][0], traffic.cars, clock)) safe += 16;
    for (let k = here.length - 1; k >= 0; k--) {
      const { p, since, to } = here[k];
      box.x = p.x - 4; box.y = p.y - 4;
      if (citizens.inStreet(p) && traffic.cars.some((o) => o.placed && o.speed > 5 && carOverlaps(o, box))) m.hit++;
      if (p.there) { waits.push(clock - since); m.across++; citizens.leave(p); here.splice(k, 1); } else if (p.lost && p.move === 0 && kind(Math.floor(p.x / T), Math.floor(p.y / T)) === KIND.WALK) send(p, to); // from where they are, as presence.mjs does
    }
    traffic.cars.forEach((o, i) => {
      if (!o.placed || Math.hypot(o.x - was[2 * i], o.y - was[2 * i + 1]) > 8) { stands[i] = 0; was[2 * i] = o.x; was[2 * i + 1] = o.y; } else stands[i] += 16;
      m.queue = Math.max(m.queue, stands[i]);
      if (o.placed && o.speed < 1 && o.yieldTo === z && Math.hypot(o.x - c * T, o.y - r * T) < 4 * T) m.gives += 16;
      if (o.placed && o.speed < 1 && o.yieldTo === z && places[z].some(([a, b]) => carOverlaps(o, { x: a * T + 2, y: b * T + 2, w: T - 4, h: T - 4 }))) m.onIt++;
    });
  }
  for (const { since } of here) waits.push(clock - since);
  return { ...m, longest: Math.max(0, ...waits), mean: waits.reduce((a, b) => a + b, 0) / waits.length, safe: safe / ms, red: traffic.stats.redEntries, breaker: traffic.stats.breakerFires };
}

test("the crosswalks without lights: those of La Candelaria, with sidewalk at both ends", () => {
  assert.ok(places.length >= 9 && sides.every(Boolean), `${places.length}: ${sides.map(String)}`);
});
for (let z = 0; z < places.length; z++) test(`the crosswalk at ${places[z][0]}: everybody gets across within half a minute, nobody is hit, and no car stands for a minute`, () => {
  const m = cross(z, { seed: z + 1 });
  if (FULL) console.log(z, String(places[z][0]), JSON.stringify(m), "\n   without", JSON.stringify(cross(z, { seed: z + 1, yields: false })));
  assert.ok(m.asked >= 15 && m.across === m.asked, `${m.across} of ${m.asked} across`);
  assert.ok(m.longest <= 30000, `${m.longest} ms, ${Math.round(m.mean)} on average`);
  assert.ok(m.queue < 60000, `a car stood for ${m.queue} ms`);
  assert.deepEqual([m.hit, m.onIt, m.red, m.breaker], [0, 0, 0, 0], "hit, standing on it, red entries, gridlocks");
});
test("a steady stream of people, one every 3 s: the cars get their turn too", () => {
  const m = cross(1, { every: 3000, seed: 21 });
  assert.ok(m.across === m.asked && m.asked > 70 && m.longest <= 30000 && m.queue < 30000 && !m.hit && !m.onIt, JSON.stringify(m));
});
test("Kino at the kerb: they stop for him while he walks up to it or waits a moment, not for as long as he just stands there", () => {
  const [c, r] = sides[1][0], stand = (vy) => (t) => (t > 60000 && t < 120000 ? { x: c * T + 16, y: (r + 0.5) * T, vx: 0, vy, dir: 0 } : null), run = (kino) => cross(1, { every: 1e9, ms: 130000, seed: 2, kino });
  const none = run(null).gives, stands = run(stand(0)), walks = run(stand(1));
  assert.ok(stands.gives - none > 500 && stands.gives - none < 14000 && walks.gives - none > 40000, `${none}, ${stands.gives}, ${walks.gives} ms`);
});

test("far from every crosswalk without lights no car looks for one: near() says so, and never no within the distance", () => {
  assert.ok(places.length > 0);
  for (const [c, r] of places.flat()) for (const [dx, dy] of [[500, 0], [-500, 0], [0, 500], [0, -500]]) assert.ok(finder.near(c * T + 16 + dx, r * T + 16 + dy, 540));
  assert.equal(finder.near(-9999, -9999, 540), false);
});
test("Kino stands about on it: after some seconds the other lane drives on, and in his they honk and go round him; nobody waits for long", () => {
  const [[c, r0], [, r1]] = sides[1], top = Math.min(r0, r1), on = { x: c * T + 16, y: (top + 1.5) * T, vx: 0, vy: 0, dir: 0 }, passed = { near: 0, far: 0 }, before = new Map();
  let honks = 0, hit = 0;
  const m = cross(1, { every: 1e9, ms: 160000, seed: 4, kino: (t) => (t > 40000 ? on : null), each: ({ clock, traffic }) => {
    // who brakes for him honks in the first seconds; then he is to them as something parked
    for (const o of traffic.cars) if (clock > 40000 && o.placed && o.blockedByKino && o.kinoMs > 700 && o.kinoMs <= 716) honks++;
    if (clock < 43000) return; // who was driving there as he came is past
    for (const o of traffic.cars) {
      if (!o.placed) continue;
      if (o.speed > 5 && carOverlaps(o, { x: on.x - 4, y: on.y - 4, w: 8, h: 8 })) hit++;
      const was = before.get(o.uid), side = Math.sign(o.x - on.x);
      if (was && was !== side && Math.abs(o.x - on.x) < 40) passed[o.hx < 0 ? "near" : "far"]++;
      before.set(o.uid, side);
    }
  } });
  assert.ok(passed.far > 15 && passed.near > 5 && honks > 0 && !hit && m.queue < 30000, JSON.stringify({ passed, honks, hit, queue: m.queue }));
});
test("a car that has to stop as it drives over such a crosswalk rolls off it first", () => {
  for (const z of [1, 5]) {
    const [[a, b]] = places[z], cells = places[z].map(([x, y]) => ({ x: x * T + 2, y: y * T + 2, w: T - 4, h: T - 4 }));
    let car = null, on = 0;
    cross(z, { every: 1e9, ms: 60000, seed: 5 + z, each: ({ clock, traffic }) => {
      if (!car && clock > 25000) { car = traffic.cars.find((o) => o.placed && o.vehicle.kind === "car" && o.speed > 20 && cells.some((q) => carOverlaps(o, q))) ?? null; if (car) traffic.halt(car); }
      if (car?.halted && cells.some((q) => carOverlaps(car, q))) on++;
    } });
    assert.ok(car?.halted && !on, `${a},${b}: ${car?.vehicle.id} ${on}`);
  }
});
test("something is left right behind it that nobody can get past, while cars are on their way: none of them stops on the crosswalk, and people get across", { todo: "a car stands on the crosswalk and people do not get across for 84 s; from before PACE: at PACE 1 seeds 1 to 4 show it (seed: 6 here)" }, () => {
  const z = 5, cells = places[z].map(([a, b]) => ({ x: a * T + 2, y: b * T + 2, w: T - 4, h: T - 4 })), left = { x: 215 * T, y: 35.2 * T, w: 48, h: 26, angle: Math.PI, halted: true };
  let given = 0, on = 0, waited = 0;
  const m = cross(z, { every: 8000, ms: 120000, seed: 6, count: 30, each: ({ clock, traffic }) => {
    if (!given && clock > 30000 && !traffic.cars.some((o) => o.placed && Math.hypot(o.x - left.x, o.y - left.y) < 60)) { traffic.giveBack(left); given = clock; }
    if (!given || clock < given + 5000) return;
    assert.equal(traffic.passable(left), false);
    for (const o of traffic.cars) if (o.placed && o.speed < 1) { waited++; if (cells.some((q) => carOverlaps(o, q))) on++; }
  } });
  assert.ok(given && waited > 1000, "no car came");
  assert.ok(!on && m.across === m.asked && m.longest <= 30000 && !m.hit, JSON.stringify({ on, ...m }));
});
