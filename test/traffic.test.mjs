import test from "node:test";
import assert from "node:assert/strict";
import { buildLanes, laneCells, DIR } from "../game/lanes.mjs";
import { createTraffic, swingMask } from "../game/traffic.mjs";
import { buildSignals } from "../game/signals.mjs";
import { PACE } from "../game/driving.mjs";
import { carOverlaps, HIT_MIN_SPEED } from "../game/hit.mjs";
import { createSoundEvents } from "../game/sound-events.mjs";
import { VEHICLES } from "../game/vehicles.mjs";
import { createCrossing } from "../game/crossing.mjs";

const lattice = (w, p, size) => {
  const on = (x) => [0, 1, 2].some((k) => x >= 4 + k * p && x < 4 + k * p + w);
  return Array.from({ length: size }, (_, r) => Array.from({ length: size }, (_, c) => (on(c) || on(r) ? "#" : ".")).join(""));
};
const SIZE = 30, T = 32;
const rows = lattice(2, 10, SIZE);
const lanes = buildLanes(SIZE, SIZE, (c, r) => rows[r]?.[c] === "#");
const cells = laneCells(lanes);
const vehicles = [
  { id: "taxi", kind: "car", length: 48, width: 24 },
  { id: "moto", kind: "moto", length: 22, width: 10 },
  { id: "bus", kind: "heavy", length: 85, width: 30 },
];
const CAM = [SIZE * T / 2, SIZE * T / 2], KEEP = 600, PLACE = 100;
const make = (o = {}) => createTraffic({ lanes, tile: T, vehicles, count: 12, seed: 7, ...o });
const step = (tr, ms, cb, keep = KEEP, each = cb, clock = () => 0) => { for (let t = 0; t < ms; t += 16) { tr.update(16, CAM[0], CAM[1], keep, PLACE, clock()); each?.(); } };

test("deterministic for a seed", () => {
  const a = make(), b = make();
  step(a, 30000); step(b, 30000);
  assert.deepEqual(a.cars.map((c) => [c.x, c.y]), b.cars.map((c) => [c.x, c.y]));
  assert.ok(a.cars.some((c) => c.x > 0));
});

test("cars stay on lane cells", () => {
  const tr = make();
  step(tr, 60000, () => {
    for (const c of tr.cars) if (c.x > -1e8) assert.equal(cells[Math.floor(c.y / T) * SIZE + Math.floor(c.x / T)], 1, `${c.x},${c.y}`);
  });
});

test("follower keeps the gap behind a stopped car", () => {
  // a straight road: one lane going south, a stopped car ahead of a moving one
  const tr = make({ count: 2 });
  const lead = tr.cars[0], fol = tr.cars[1];
  tr.put(0, 14 * T + 16, 10 * T + 16, lanes.at(14, 10, 2), lanes.at(14, 11, 2), lanes.at(14, 12, 2));
  tr.put(1, 14 * T + 16, 4 * T + 16, lanes.at(14, 4, 2), lanes.at(14, 5, 2), lanes.at(14, 6, 2));
  lead.cruise = 0; lead.speed = 0;
  for (let t = 0; t < 10000; t += 16) {
    tr.update(16, 14 * T, 7 * T, 1e9, 0);
    lead.speed = 0;
    assert.ok(fol.y < lead.y, "follower never reaches the leader");
  }
  const gap = lead.y - fol.y - lead.vehicle.length / 2 - fol.vehicle.length / 2;
  assert.ok(gap >= 18, `gap ${gap}`);
  assert.ok(fol.speed < 1);
});

test("cars turn at junctions", () => {
  const tr = make();
  let turned = false;
  const prev = tr.cars.map(() => [0, 0]);
  // keepR huge: nothing respawns, so a 90 degree change between two straight headings is a real turn
  step(tr, 60000, null, 1e9, () => {
    tr.cars.forEach((c, i) => {
      if (!c.placed || Math.max(Math.abs(c.hx), Math.abs(c.hy)) < 0.999) return; // mid-curve
      if (Math.abs(c.hx * prev[i][0] + c.hy * prev[i][1]) < 0.1 && (prev[i][0] || prev[i][1])) turned = true;
      prev[i][0] = c.hx; prev[i][1] = c.hy;
    });
  });
  assert.ok(turned);
});

// a turn rides a curve: the heading follows its tangent a few degrees per frame, slowly, and the body points where it goes
test("turns are slow curves: <= 8 deg per frame, body within 15 deg of travel, <= 70 u/s while turning", () => {
  const tr = make();
  const pa = new Float64Array(12).fill(NaN), px = new Float64Array(12), py = new Float64Array(12);
  let turning = 0, rate = 0, slip = 0, speed = 0;
  step(tr, 60000, null, 1e9, () => tr.cars.forEach((c, i) => {
    const mx = c.x - px[i], my = c.y - py[i], m = Math.hypot(mx, my);
    if (c.placed && !Number.isNaN(pa[i]) && m < 40) {
      let d = c.angle - pa[i];
      d = Math.abs(d - 2 * Math.PI * Math.round(d / (2 * Math.PI))) * 180 / Math.PI;
      if (d > 0.01) { turning++; rate = Math.max(rate, d); speed = Math.max(speed, c.speed); }
      if (m > 0.3) slip = Math.max(slip, Math.acos(Math.min(1, (mx * Math.sin(c.angle) - my * Math.cos(c.angle)) / m)) * 180 / Math.PI);
    }
    pa[i] = c.placed ? c.angle : NaN; px[i] = c.x; py[i] = c.y;
  }));
  assert.ok(turning > 100, `turning frames ${turning}`);
  assert.ok(rate <= 8, `heading change ${rate.toFixed(1)} deg/frame`);
  assert.ok(slip <= 15, `body off travel ${slip.toFixed(1)} deg`);
  assert.ok(speed <= 70, `speed while turning ${speed.toFixed(1)}`);
});

test("cars converging on one junction cell never overlap", () => {
  const tr = make({ count: 2 });
  const [a, b] = tr.cars;
  // a drives south down column 14, b east along row 15: both reach cell (14,15)
  tr.put(0, 14 * T + 16, 12 * T + 16, lanes.at(14, 12, 2), lanes.at(14, 13, 2), lanes.at(14, 14, 2));
  tr.put(1, 11 * T + 16, 15 * T + 16, lanes.at(11, 15, 1), lanes.at(12, 15, 1), lanes.at(13, 15, 1));
  const ext = (c) => [Math.abs(c.hx) * c.vehicle.length / 2 + Math.abs(c.hy) * c.vehicle.width / 2, Math.abs(c.hy) * c.vehicle.length / 2 + Math.abs(c.hx) * c.vehicle.width / 2];
  step(tr, 1400, null, 1e9, () => { // bodies longer than a cell may graze a neighbour cell by a few units; the breaker may overlap after 3 s of waiting
    const ea = ext(a), eb = ext(b);
    assert.ok(Math.abs(a.x - b.x) >= ea[0] + eb[0] - 8 || Math.abs(a.y - b.y) >= ea[1] + eb[1] - 8, `overlap at ${a.x},${a.y} / ${b.x},${b.y}`);
  });
});

// With lights a car waits up to a red phase at each junction, so "flowing" means: no car waits longer than one cycle
// plus 10 s and the gridlock breaker (a 20 s last resort) never fires.
test("traffic keeps flowing", () => {
  const signals = buildSignals(lanes, SIZE, SIZE, () => false);
  const tr = make({ count: 20, signals });
  const wait = new Float64Array(20);
  let t = 0, worst = 0, moving = 0, frames = 0;
  step(tr, 60000, null, 1e9, () => {
    tr.cars.forEach((c, i) => { wait[i] = c.placed && c.speed <= 20 ? wait[i] + 16 : 0; worst = Math.max(worst, wait[i]); if (c.placed) { frames++; if (c.speed > 20) moving++; } });
  }, () => (t += 16));
  assert.ok(worst < signals.junctions[0].cycle + 10000, `longest wait ${worst} ms`);
  assert.equal(tr.stats.breakerFires, 0);
  assert.ok(frames > 0 && moving / frames > 0.3, `moving ${moving}/${frames}`); // cars were placed and they drove
});

test("placement gives up", () => {
  const tr = make({ count: 30 });
  // keepR holding about 3 lane cells around a spot in a street
  const x = 14 * T + 16, y = 12 * T + 16;
  assert.doesNotThrow(() => { for (let i = 0; i < 5; i++) tr.update(16, x, y, 34, 0); });
  const near = tr.cars.filter((c) => Math.hypot(c.x - x, c.y - y) <= 34).length;
  assert.ok(near < 30 && near <= 3, `near ${near}`);
});

// one lane on the left, four on the right, straight and long: any node of the ring takes a car
test("cars are placed in the ring round the camera, on any of its nodes alike", () => {
  const N = 200, at = [2, 20, 21, 22, 23], long = at.flatMap((c, k) => Array.from({ length: N }, (_, r) => ({ c, r, dir: 2, next: [k * N + (r + 1) % N], prev: [k * N + (r + N - 1) % N] })));
  const L = { nodes: long, cols: 40, rows: N, at: () => -1 }, X = 12 * T, Y = 100 * T, PLACE = 12 * T, KEEP = 40 * T, inRing = (n) => { const d = Math.hypot(n.c * T + 16 - X, n.r * T + 16 - Y); return d >= PLACE && d <= KEEP; };
  const parts = new Map(), part = (c, r) => `${c}:${Math.floor(r / 10)}`; // ten nodes of a lane: how many are in the ring, how many cars they got
  for (const n of long) if (inRing(n)) { const p = parts.get(part(n.c, n.r)) ?? { nodes: 0, cars: 0 }; p.nodes++; parts.set(part(n.c, n.r), p); }
  let placed = 0;
  for (let seed = 1; seed <= 6000; seed++) {
    const tr = createTraffic({ lanes: L, tile: T, vehicles: [vehicles[0]], count: 1, seed }), car = tr.cars[0];
    tr.update(0, X, Y, KEEP, PLACE);
    if (!car.placed) continue;
    placed++;
    assert.ok(inRing({ c: (car.x - 16) / T, r: (car.y - 16) / T }), `placed at ${car.x / T},${car.y / T}`);
    parts.get(part(Math.floor(car.x / T), Math.floor(car.y / T))).cars++;
  }
  assert.ok(placed > 4000, `placed ${placed}`);
  const each = placed / [...parts.values()].reduce((sum, p) => sum + p.nodes, 0);
  for (const [k, p] of parts) assert.ok(Math.abs(p.cars - each * p.nodes) <= 4 * Math.sqrt(each * p.nodes), `${k}: ${p.cars} cars on ${p.nodes} nodes, ${(each * p.nodes).toFixed(1)} expected`);
});

test("the vehicle mix follows the spawn weights (missing weight counts as 1)", () => {
  const table = [{ id: "a", kind: "car", length: 48, width: 24, weight: 9 }, { id: "b", kind: "car", length: 48, width: 24, weight: 1 }];
  const pick = (seed) => createTraffic({ lanes, tile: T, vehicles: table, count: 200, seed }).cars.map((c) => c.vehicle.id).join();
  const ids = pick(3).split(",");
  assert.ok(ids.filter((v) => v === "a").length >= 150, "a dominates");
  assert.equal(pick(3), pick(3)); // deterministic per seed
});

test("a turn sweeps more cells around the turn cell for a longer body", () => {
  // bits follow AROUND: +a, -a, +b, -b, +a+b, -a-b, +a-b, -a+b (a = old heading, b = new heading), then the cells two
  // out, a from -2 to 2 and b from -2 to 2: bit 9 is -2a-b, bit 18 is +a+2b
  const bus = swingMask(85.33, 30, 32), sedan = swingMask(48, 25.7, 32), moto = swingMask(22.4, 12, 32);
  assert.equal(bus & 0b111111, 0b111111, "a bus swings into the cells on both headings and both near diagonals");
  assert.equal(bus & (1 << 9 | 1 << 18), 1 << 9 | 1 << 18, "a bus's tail and nose reach two cells out, across the other lanes");
  assert.ok(sedan & (1 << 5), "a sedan's rear swings into the diagonal behind the turn");
  assert.equal(sedan >>> 8, 0, "a sedan stays next to the turn cell");
  assert.equal(moto, 1 << 1 | 1 << 2, "a moto only touches the cells it comes from and turns into");
  assert.equal(bus & (1 << 6 | 1 << 7), 0, "nothing reaches the far diagonal or the inner corner");
});

// --- traffic lights (lattice junction at cells 14-15 x 14-15; southbound lane is column 14, its stop node (14,13)) ---
const SIG = buildSignals(lanes, SIZE, SIZE, () => false);
const LINE = 14 * T; // the stop node's cell edge toward the junction
const lit = (light) => ({ ...SIG, stateOf: (i) => (SIG.stopOf[i] >= 0 ? light.state : -1), leftStateOf: (i) => (SIG.stopOf[i] >= 0 ? light.state : -1) });
const taxi = [vehicles[0]];
const south = (tr, i, r) => tr.put(i, 14 * T + 16, r * T + 16, lanes.at(14, r, 2), lanes.at(14, r + 1, 2), lanes.at(14, r + 2, 2));
const inJunction = (c) => { const k = Math.floor(c.x / T), r = Math.floor(c.y / T); return k >= 14 && k <= 15 && r >= 14 && r <= 15; };
const run = (tr, ms, each) => { for (let t = 0; t < ms; t += 16) { tr.update(16, 14 * T, 10 * T, 1e9, 0, t); each?.(); } };

test("lights: a car stops at the line on red and goes on green", () => {
  assert.ok(SIG.stopOf[lanes.at(14, 13, 2)] >= 0);
  const light = { state: 2 };
  const tr = make({ count: 1, vehicles: taxi, signals: lit(light) });
  const car = tr.cars[0];
  south(tr, 0, 6);
  run(tr, 6000, () => assert.ok(car.y + car.vehicle.length / 2 <= LINE, `nose ${car.y + car.vehicle.length / 2}`));
  assert.ok(car.speed < 1 && car.y + car.vehicle.length / 2 > LINE - 6, `stopped at the line, nose ${car.y + car.vehicle.length / 2}`);
  light.state = 0;
  let entered = false;
  run(tr, 4000, () => { entered ||= inJunction(car); });
  assert.ok(entered, "crossed on green");
  assert.equal(tr.stats.redEntries, 0);
});

test("lights: yellow past the point of no return goes on; yellow with room to stop stops", () => {
  const light = { state: 0 };
  const tr = make({ count: 1, vehicles: taxi, signals: lit(light) });
  const car = tr.cars[0];
  south(tr, 0, 6);
  let slowest = Infinity, crossed = false;
  run(tr, 4000, () => {
    const room = LINE - (car.y + car.vehicle.length / 2);
    if (light.state === 0 && room > 0 && room < car.speed * car.speed / (2 * 400) - 4) light.state = 1;
    if (light.state === 1 && !crossed) { slowest = Math.min(slowest, car.speed); if (room < 0) crossed = true; }
  });
  assert.ok(crossed && slowest > 100, `crossed ${crossed}, slowest ${slowest}`);
  const tr2 = make({ count: 1, vehicles: taxi, signals: lit({ state: 1 }) });
  south(tr2, 0, 6);
  run(tr2, 4000);
  assert.ok(tr2.cars[0].speed < 1 && tr2.cars[0].y + tr2.cars[0].vehicle.length / 2 <= LINE, "stopped on yellow");
});

// A motorbike stops at the centre of its stop node (shorter than half a cell past it): with the box open in that cell and
// the light turning yellow, it either stops there without a snap or goes on, and never enters on red.
test("lights: a motorbike caught by yellow in the stop node's cell stops without a snap or goes on, never on red", () => {
  const moto = [vehicles[1]];
  let snaps = 0, worst = 0, cases = 0, reds = 0;
  for (let v = 40; v <= 190; v += 10) for (let y = 13 * T; y < 13 * T + 16; y += 0.25) {
    const light = { state: 0 };
    const tr = make({ count: 1, vehicles: moto, signals: lit(light) });
    const car = tr.cars[0];
    tr.put(0, 14 * T + 16, y, lanes.at(14, 12, 2), lanes.at(14, 13, 2), lanes.at(14, 14, 2));
    if (car.boxS < 0) continue;
    cases++;
    car.cruise = car.speed = v;
    light.state = 1;
    for (let t = 0; t < 3000; t += 16) {
      if (t >= 2000) light.state = 2;
      const before = car.speed;
      tr.update(16, 14 * T, 10 * T, 1e9, 0, t);
      if (before - car.speed > 400 * 16 / 1000 + 1e-6) { snaps++; worst = Math.max(worst, before - car.speed); }
    }
    reds += tr.stats.redEntries;
  }
  assert.ok(cases >= 500, `cases ${cases}`);
  assert.equal(snaps, 0, `snaps ${snaps}, worst drop ${worst.toFixed(1)} u/s`);
  assert.equal(reds, 0, "red entries");
});

// Watch every car's nose cross a stop line: is its route through that junction a left turn, and was its light (the arrow
// for a left, else the straight-and-right lamp) red then? Counts lefts and other moves per junction kind (3 a T, 4 a 4-way).
function lineCrossings(L, S, n, count, ms) {
  const J = new Uint8Array(n * n);
  for (const j of S.junctions) for (const x of j.cells) J[x.r * n + x.c] = j.approaches.length;
  const turnsLeft = (route, s) => {
    const d = L.nodes[s].dir;
    let inside = false;
    for (let p = route.indexOf(s) + 1; p < route.length; p++) {
      const nd = L.nodes[route[p]];
      if (J[nd.r * n + nd.c]) inside = true; else if (inside) return false;
      if (nd.dir === (d + 3) % 4) return true;
    }
    return false;
  };
  const tr = createTraffic({ lanes: L, tile: T, vehicles, count, seed: 7, signals: S });
  const ref = new Int32Array(count).fill(-1), front = new Float64Array(count);
  const out = { lefts: { 3: 0, 4: 0 }, others: 0, wrong: [], tr };
  for (let t = 16; t <= ms; t += 16) {
    tr.update(16, n * T / 2, n * T / 2, 1e9, 0, t);
    tr.cars.forEach((c, i) => {
      if (!c.placed) return;
      if (S.stopOf[c.to] >= 0 && c.to !== ref[i]) { ref[i] = c.to; front[i] = -Infinity; }
      if (ref[i] < 0) return;
      const s = L.nodes[ref[i]], [dx, dy] = DIR[s.dir];
      const f = (c.x + c.hx * c.vehicle.length / 2 - s.c * T - 16 - dx * 16) * dx + (c.y + c.hy * c.vehicle.length / 2 - s.r * T - 16 - dy * 16) * dy;
      if (front[i] <= 0 && f > 0) { // the nose crosses the line now
        const left = turnsLeft([c.from, c.to, ...c.ahead], ref[i]), kind = S.junctions[S.stopOf[ref[i]] >> 2].approaches.length;
        if (left) out.lefts[kind]++; else out.others++;
        if ((left ? S.leftStateOf : S.stateOf)(ref[i], t) === 2) out.wrong.push(`${left ? "left" : "go"} t=${t}`);
      }
      front[i] = f;
      if (f > 2 * T) ref[i] = -1;
    });
  }
  return out;
}

test("lights: no left turn at a 4-way junction; straight and right only on their phase", () => {
  const { lefts, others, wrong, tr } = lineCrossings(lanes, SIG, SIZE, 20, 180000);
  assert.ok(others >= 30, `straight or right ${others}`);
  assert.equal(lefts[4], 0, "left turns at 4-way junctions");
  assert.deepEqual(wrong, []);
  assert.equal(tr.stats.redEntries, 0);
  assert.equal(tr.stats.breakerFires, 0);
});

test("lights: a junction offering no move at all sends cars straight on, never into a left turn", () => {
  // signals that allow nothing: the move picked at the entry must fall back to straight on, not to an unknown move
  const none = { ...SIG, exitOf: () => -1 }, onJunction = new Uint8Array(SIZE * SIZE);
  for (const j of SIG.junctions) for (const x of j.cells) onJunction[x.r * SIZE + x.c] = 1;
  const tr = make({ count: 12, signals: none }), N = lanes.nodes;
  let t = 0, lefts = 0, through = 0;
  step(tr, 30000, null, 1e9, () => {
    for (const c of tr.cars) for (let q = 1; q < c.ahead.length; q++) {
      const a = N[c.ahead[q - 1]], b = N[c.ahead[q]];
      if (!onJunction[b.r * SIZE + b.c]) continue;
      if (a.c === b.c && a.r === b.r && b.dir === (a.dir + 3) % 4) lefts++; // a left link inside a junction in the plan
      if (b.dir === a.dir) through++;
    }
  }, () => (t += 16));
  assert.ok(through > 0);
  assert.equal(lefts, 0, "planned left turns");
});

test("lights: at a T a car turns left only on its arrow (or the stem's phase)", () => {
  // a ring road with a street across its middle: two T junctions, four bends
  const n = 28, rd = (c, r) => c >= 2 && r >= 2 && c < n - 2 && r < n - 2 && (c < 4 || c >= n - 4 || r < 4 || r >= n - 4 || (c >= 13 && c < 15));
  const L = buildLanes(n, n, rd), S = buildSignals(L, n, n, () => false);
  assert.equal(S.junctions.length, 2);
  assert.ok(S.junctions.every((j) => j.approaches.length === 3 && j.cycle === 33000));
  const { lefts, others, wrong, tr } = lineCrossings(L, S, n, 10, 240000);
  assert.ok(lefts[3] >= 10 && others >= 10, `lefts ${lefts[3]}, straight or right ${others}`);
  assert.deepEqual(wrong, []);
  assert.equal(tr.stats.redEntries, 0);
  assert.equal(tr.stats.breakerFires, 0);
});

test("lights: on green a car waits at the line while its exits are blocked, never inside the junction", () => {
  const tr = make({ count: 4, vehicles: taxi, signals: lit({ state: 0 }) });
  const car = tr.cars[0], blocks = tr.cars.slice(1);
  // a stopped car on each way out: straight on (south), right turn (west), left turn (east)
  south(tr, 1, 17);
  tr.put(2, 12 * T + 16, 14 * T + 16, lanes.at(12, 14, 3), lanes.at(11, 14, 3), lanes.at(10, 14, 3));
  tr.put(3, 17 * T + 16, 15 * T + 16, lanes.at(17, 15, 1), lanes.at(18, 15, 1), lanes.at(19, 15, 1));
  south(tr, 0, 6);
  for (const b of blocks) b.cruise = 0;
  run(tr, 8000, () => {
    for (const b of blocks) b.speed = 0;
    assert.ok(!(car.speed < 1 && inJunction(car)), `stopped in the junction at ${car.x},${car.y}`);
  });
  assert.ok(car.speed < 1 && car.y + car.vehicle.length / 2 <= LINE, `waits at the line, nose ${car.y + car.vehicle.length / 2}`);
  for (const b of blocks) b.cruise = 150;
  let entered = false;
  run(tr, 8000, () => { entered ||= inJunction(car); assert.ok(!(car.speed < 1 && inJunction(car))); });
  assert.ok(entered, "goes once the exits clear");
});

test("lights: a bus sent on green never stops with any part of its body in the junction (30 seeds)", () => {
  const bus = [vehicles[2]], stop = lanes.at(14, 13, 2);
  const jc = (x, y) => { const k = Math.floor(x / T), r = Math.floor(y / T); return k >= 14 && k <= 15 && r >= 14 && r <= 15; };
  for (let seed = 1; seed <= 30; seed++) {
    const tr = createTraffic({ lanes, tile: T, vehicles: bus, count: 2, seed, signals: SIG });
    const [lead, car] = tr.cars;
    let green = 0; while (SIG.stateOf(stop, green) !== 0) green += 100;
    // 88 u of road after the junction: less than the bus's length + gap
    tr.put(0, 14 * T + 16, 19 * T + 16 + 18, lanes.at(14, 19, 2), lanes.at(14, 20, 2), lanes.at(14, 21, 2));
    south(tr, 1, 6);
    lead.cruise = 0; lead.speed = 0;
    const h = car.vehicle.length / 2 - 2, y0 = car.y;
    for (let t = 0; t < 12000; t += 16) {
      tr.update(16, 14 * T, 14 * T, 1e9, 0, green); lead.speed = 0;
      const inJ = jc(car.x, car.y) || jc(car.x + car.hx * h, car.y + car.hy * h) || jc(car.x - car.hx * h, car.y - car.hy * h);
      assert.ok(!(car.speed <= 20 && inJ), `seed ${seed}: stopped in the junction at ${car.x},${car.y}`);
    }
    assert.ok(car.y - y0 > 50 && car.speed <= 20 && !jc(car.x, car.y), `seed ${seed}: bus moved ${car.y - y0} and waits before the line, y ${car.y}`);
  }
});

test("a car's angle stays in [0, 2pi) and its speed never drops faster than the brake", () => {
  const tr = make({ count: 12, signals: SIG });
  const prev = new Float64Array(12);
  for (let t = 0; t < 120000; t += 16) {
    tr.update(16, CAM[0], CAM[1], KEEP, PLACE, t);
    for (let i = 0; i < 12; i++) {
      const c = tr.cars[i];
      if (!c.placed) { prev[i] = 0; continue; }
      assert.ok(c.angle >= 0 && c.angle < 2 * Math.PI, `angle ${c.angle}`);
      assert.ok(prev[i] - c.speed <= 400 * 16 / 1000 + 1e-6, `speed ${prev[i]} -> ${c.speed}`);
      prev[i] = c.speed;
    }
  }
});

test("lights on short blocks: a turn's held cells never outlive it (no breaker, no overlap)", () => {
  // streets every 4 cells: a car leaving a junction meets the next stop line 2 cells later, right after its turn
  const N = 26, on = (x) => x >= 4 && x < 22 && (x - 4) % 4 < 2;
  const rd = (c, r) => c >= 0 && r >= 0 && c < N && r < N && (on(c) || on(r));
  const L = buildLanes(N, N, rd), S = buildSignals(L, N, N, () => false);
  assert.ok(S.junctions.length >= 9);
  const depth = (a, b) => {
    let min = Infinity;
    const sa = Math.sin(a.angle), ca = Math.cos(a.angle), sb = Math.sin(b.angle), cb = Math.cos(b.angle);
    for (const [nx, ny] of [[sa, -ca], [ca, sa], [sb, -cb], [cb, sb]]) {
      const ra = a.vehicle.length / 2 * Math.abs(sa * nx - ca * ny) + a.vehicle.width / 2 * Math.abs(ca * nx + sa * ny);
      const rb = b.vehicle.length / 2 * Math.abs(sb * nx - cb * ny) + b.vehicle.width / 2 * Math.abs(cb * nx + sb * ny);
      min = Math.min(min, ra + rb - Math.abs((b.x - a.x) * nx + (b.y - a.y) * ny));
    }
    return min;
  };
  for (const seed of [1, 2, 3]) {
    const tr = createTraffic({ lanes: L, tile: T, vehicles, count: 10, seed, signals: S });
    for (let t = 0; t < 120000; t += 16) {
      tr.update(16, N * T / 2, N * T / 2, 1e9, 0, t);
      for (let i = 0; i < tr.cars.length; i++) for (let j = i + 1; j < tr.cars.length; j++) {
        const a = tr.cars[i], b = tr.cars[j];
        if (a.placed && b.placed && Math.abs(a.x - b.x) < 90 && Math.abs(a.y - b.y) < 90) assert.ok(depth(a, b) <= 2, `seed ${seed} t ${t}: cars ${i} and ${j} overlap`);
      }
    }
    assert.equal(tr.stats.breakerFires, 0, `seed ${seed}`);
  }
});

// A real gridlock under lights: on 2-cell blocks 30 cars fill the loops around blocks, so each queue's head waits (at its
// green or its red) for the tail of the next queue. Nothing drains, so the breaker must still fire and get traffic going.
test("lights: a gridlock through cars waiting at lights still trips the breaker, and traffic moves again", () => {
  const N = 26, on = (x) => x >= 4 && x < 22 && (x - 4) % 4 < 2;
  const rd = (c, r) => c >= 0 && r >= 0 && c < N && r < N && (on(c) || on(r));
  const L = buildLanes(N, N, rd), S = buildSignals(L, N, N, () => false);
  // Not every fleet locks up: 7 of 60 did (seeds 2, 3, 28...), so the first that does is looked for. In all 60 traffic flowed at the end,
  // 0.136 to 0.226 of the time; 0.131 to 0.298, and 11 of 60, without the 4 s all lamps are red for those on foot.
  let fires = 0;
  for (let seed = 1; seed <= 60 && !fires; seed++) {
    const tr = createTraffic({ lanes: L, tile: T, vehicles, count: 30, seed, signals: S });
    let moving = 0, frames = 0;
    for (let t = 16; t <= 300000; t += 16) {
      tr.update(16, N * T / 2, N * T / 2, 1e9, 0, t);
      if (t > 240000) for (const c of tr.cars) { frames++; if (c.speed > 20) moving++; }
    }
    fires = tr.stats.breakerFires;
    assert.ok(moving / frames > 0.12, `seed ${seed}: moving in the last minute ${(moving / frames).toFixed(3)}`);
  }
  assert.ok(fires > 0, "the breaker never fires");
});

// --- Kino in the road (southbound lane is column 14; column 13 is the sidewalk beside it) ---
const kinoAt = (x, y) => ({ x: x - 4, y: y - 4, w: 8, h: 8 }); // his 8 u box around a centre
const still = { moving: false, running: false, frame: 0 };

test("kino: a car stops GAP behind Kino in its lane, honks after ~0.7 s and every ~3 s, and goes on when he leaves", () => {
  const tr = make({ count: 1, vehicles: taxi }), car = tr.cars[0], ev = createSoundEvents({ tile: T });
  const kino = kinoAt(14 * T + 16, 12 * T + 16);
  south(tr, 0, 6);
  tr.setObstacle(kino);
  const horns = [];
  let stoppedAt = -1;
  for (let t = 0; t < 9000; t += 16) {
    tr.update(16, 14 * T, 10 * T, 1e9, 0, t);
    assert.ok(!carOverlaps(car, kino), `touched Kino at t ${t}`);
    if (stoppedAt < 0 && car.speed < 1) stoppedAt = t;
    ev.update(16, false, true, kino.x + 4, kino.y + 4, tr.cars, still);
    for (let k = 0; k < ev.count; k++) if (ev.events[k].name.startsWith("horn")) horns.push(t);
  }
  const gap = kino.y - (car.y + car.vehicle.length / 2);
  assert.ok(car.speed < 1 && car.blockedByKino && car.kinoMs > 5000, `stopped ${car.speed}, blocked ${car.blockedByKino}, ${car.kinoMs} ms`);
  assert.ok(gap >= 18 && gap <= 24, `gap ${gap}`);
  assert.equal(tr.stats.breakerFires, 0);
  assert.ok(horns.length >= 2 && horns[0] <= stoppedAt + 1000, `horns ${horns}, stopped at ${stoppedAt}`);
  assert.ok(Math.abs(horns[1] - horns[0] - 3000) <= 50, `repeat ${horns[1] - horns[0]} ms`);
  tr.setObstacle(null); // he walks off
  for (let t = 9000; t < 12000; t += 16) tr.update(16, 14 * T, 10 * T, 1e9, 0, t);
  assert.ok(!car.blockedByKino && car.kinoMs === 0 && car.y > kino.y + 40, `moved on to ${car.y}`);
});

test("kino: a stopped or crawling car with Kino at its nose stays put (no run-over from a standstill)", () => {
  for (const v of [0, 15]) {
    const tr = make({ count: 1, vehicles: taxi }), car = tr.cars[0];
    south(tr, 0, 6);
    car.speed = v;
    const kino = kinoAt(14 * T + 16, car.y + car.vehicle.length / 2 + 2); // overlapping the bumper
    tr.setObstacle(kino);
    const y0 = car.y;
    for (let t = 0; t < 3000; t += 16) {
      tr.update(16, 14 * T, 10 * T, 1e9, 0, t);
      assert.ok(car.speed < HIT_MIN_SPEED, `speed ${car.speed}`);
    }
    assert.ok(car.speed === 0 && car.blockedByKino && car.y - y0 < 1, `v ${v}: speed ${car.speed}, moved ${car.y - y0}`);
  }
});

test("kino: a car that cannot stop in time brakes as hard as it can and hits him slower; one that can, never touches him", () => {
  let hits = 0, stops = 0;
  for (let d = 0; d <= 80; d += 2) {
    const tr = make({ count: 1, vehicles: taxi }), car = tr.cars[0];
    south(tr, 0, 6);
    const kino = kinoAt(14 * T + 16, car.y + car.vehicle.length / 2 + d + 4); // his near edge d ahead of the nose
    tr.setObstacle(kino);
    const v0 = car.speed;
    let hit = false, touched = false, blocked = false, hitSpeed = 0;
    for (let t = 0; t < 3000; t += 16) {
      tr.update(16, 14 * T, 10 * T, 1e9, 0, t);
      if (!touched && car.blockedByKino) blocked = true; // sure to stop short of him before any contact
      if (!touched && carOverlaps(car, kino)) { touched = true; hitSpeed = car.speed; hit = car.speed >= HIT_MIN_SPEED; }
    }
    if (blocked) { stops++; assert.ok(!touched, `d ${d}: a car that could stop still touched Kino`); } else if (touched) {
      // the full brake may still stop it inside the 1 u margin; when it reaches him it has braked first
      if (hit) hits++;
      assert.ok(hitSpeed <= v0 - 400 * 0.016 + 1e-6, `d ${d}: it braked before the hit (${v0} -> ${hitSpeed})`);
    }
  }
  assert.ok(hits >= 3 && stops >= 20, `hits ${hits}, stops ${stops}`);
});

test("kino: on the sidewalk beside the lane he never stops a car", () => {
  const tr = make({ count: 1, vehicles: vehicles }), car = tr.cars[0];
  for (const kind of [0, 2]) { // a taxi and a bus
    tr.cars[0].vehicle = vehicles[kind];
    south(tr, 0, 6);
    const v0 = car.speed, kino = kinoAt(14 * T - 4, 9 * T + 16); // his box ends at the lane cell's edge
    tr.setObstacle(kino);
    for (let t = 0; t < 1200 / PACE; t += 16) { // past him, short of braking for the junction at row 14
      tr.update(16, 14 * T, 10 * T, 1e9, 0, t);
      assert.ok(!car.blockedByKino, `${car.vehicle.id} stopped for Kino on the sidewalk`);
      assert.ok(car.speed >= v0 - 1e-6, `${car.vehicle.id} slowed to ${car.speed}`);
    }
    assert.ok(car.y > kino.y + 40, `${car.vehicle.id} drove past him`);
  }
});

test("kino: a moving car's side hitting him is still a hit", () => {
  const tr = make({ count: 1, vehicles: taxi }), car = tr.cars[0];
  south(tr, 0, 6);
  tr.update(16, 14 * T, 10 * T, 1e9, 0, 0);
  const kino = kinoAt(car.x + car.vehicle.width / 2 + 2, car.y); // stepping into its side
  tr.setObstacle(kino);
  const v = car.speed;
  tr.update(16, 14 * T, 10 * T, 1e9, 0, 16);
  assert.ok(!car.blockedByKino && car.speed >= v - 1e-6, "no brake for Kino at its side");
  assert.ok(carOverlaps(car, kino) && car.speed >= HIT_MIN_SPEED, "the side hits him");
});

test("kino: a car inside a junction when he steps in waits there; the car it holds up never trips the breaker", () => {
  const tr = make({ count: 2, vehicles: taxi, signals: lit({ state: 0 }) }), [car, cross] = tr.cars;
  south(tr, 0, 6);
  // west along row 14, across its path; straight on or right (north), never toward Kino south of the junction
  tr.put(1, 22 * T + 16, 14 * T + 16, lanes.at(22, 14, 3), lanes.at(21, 14, 3), lanes.at(20, 14, 3));
  cross.cruise = 0; cross.speed = 0; // held back until the southbound car is in the junction
  let kino = null, t = 0;
  for (; t < 6000 && !kino; t += 16) {
    tr.update(16, 14 * T, 12 * T, 1e9, 0, t);
    if (inJunction(car)) { kino = kinoAt(14 * T + 16, car.y + car.vehicle.length / 2 + 40); tr.setObstacle(kino); cross.cruise = 150; }
  }
  assert.ok(kino, "the car reached the junction");
  for (const end = t + 40000; t < end; t += 16) {
    tr.update(16, 14 * T, 12 * T, 1e9, 0, t);
    assert.ok(!carOverlaps(car, kino), "touched Kino");
  }
  assert.ok(car.speed < 1 && car.blockedByKino && inJunction(car), `waits in the junction at ${car.x},${car.y}`);
  assert.ok(cross.speed < 1 && cross.x > 16 * T && !cross.blockedByKino && cross.blk === 0, "the crossing car waits for the junction, held by the car");
  assert.equal(tr.stats.breakerFires, 0, "breaker fires");
  tr.setObstacle(null);
  let crossed = false;
  for (const end = t + 8000; t < end; t += 16) { tr.update(16, 14 * T, 12 * T, 1e9, 0, t); crossed ||= cross.x < 14 * T || cross.y < 13 * T; }
  assert.ok(crossed && car.y > kino.y, "both go on once he leaves");
  assert.equal(tr.stats.breakerFires, 0);
});

// Kino walking or running toward a car: once it brakes for him it never lets go of the brake; it either stops or hits him
// at a speed a full brake has already cut
for (const [gait, speed] of [["walking", 80], ["running", 160]]) {
  test(`kino: ${gait} toward a car, it never releases the brake: it stops or hits after braking`, () => {
    for (let d = 60; d <= 160; d += 20) {
      const tr = make({ count: 1, vehicles: taxi }), car = tr.cars[0];
      south(tr, 0, 6);
      const v0 = car.speed, kino = kinoAt(14 * T + 16, car.y + car.vehicle.length / 2 + d + 4);
      tr.setObstacle(kino);
      let braking = false, wasBlocked = false, touchedAt = -1, prev = car.speed;
      for (let t = 0; t < 4000 && touchedAt < 0; t += 16) {
        kino.y -= speed * 0.016;
        tr.update(16, 14 * T, 10 * T, 1e9, 0, t);
        if (braking) assert.ok(car.speed <= prev + 1e-9, `d ${d}: sped up again at t ${t} (${prev} -> ${car.speed})`);
        if (car.speed < prev - 1e-9) braking = true;
        if (wasBlocked) assert.ok(car.blockedByKino, `d ${d}: the blocked state dropped at t ${t}`);
        wasBlocked ||= car.blockedByKino;
        if (carOverlaps(car, kino)) touchedAt = t;
        prev = car.speed;
      }
      assert.ok(braking && touchedAt >= 0, `d ${d}: braked ${braking}, met him ${touchedAt}`);
      assert.ok(car.speed < HIT_MIN_SPEED || car.speed < v0 - 20, `d ${d}: met him at ${car.speed.toFixed(1)} u/s from ${v0.toFixed(1)}`);
    }
  });
}

test("kino: a bus brakes for him with his centre 1 u on the sidewalk side of the lane edge (his box in the lane)", () => {
  const tr = make({ count: 1, vehicles: [vehicles[2]] }), car = tr.cars[0];
  south(tr, 0, 6);
  const kino = kinoAt(14 * T - 1, 11 * T + 16);
  tr.setObstacle(kino);
  let blocked = false;
  for (let t = 0; t < 4000; t += 16) {
    tr.update(16, 14 * T, 10 * T, 1e9, 0, t);
    blocked ||= car.blockedByKino;
    assert.ok(!(carOverlaps(car, kino) && car.speed >= HIT_MIN_SPEED), `hit at ${car.speed.toFixed(1)} u/s`);
  }
  assert.ok(blocked && car.speed < 1, `blocked ${blocked}, speed ${car.speed}`);
});

// --- vehicles stopped in a lane (setParked): two streets each way with blocks 28 cells long. Southbound is column 4,
// northbound column 5; the light before the southern junction is at (4, 33) ---
const LONG = 40, wide = (x) => x === 4 || x === 5 || x === 34 || x === 35;
const longLanes = buildLanes(LONG, LONG, (c, r) => c >= 0 && r >= 0 && c < LONG && r < LONG && (wide(c) || wide(r)));
const longSig = buildSignals(longLanes, LONG, LONG, () => false), green = { ...longSig, stateOf: (i) => (longSig.stopOf[i] >= 0 ? 0 : -1), leftStateOf: (i) => (longSig.stopOf[i] >= 0 ? 0 : -1) };
const inLane = (r, o = {}) => ({ x: 4 * T + 16, y: r * T + 16, w: 48, h: 26, angle: Math.PI, kind: "car", ...o }); // double-parked, facing south
const boxOf = (p) => ({ x: p.x, y: p.y, hx: Math.sin(p.angle), hy: -Math.cos(p.angle), vehicle: { length: p.w, width: p.h } });
// how far apart two bodies are (separating axes); below 0 they overlap
function apart(a, b) {
  let most = -Infinity;
  for (const [nx, ny] of [[a.hx, a.hy], [-a.hy, a.hx], [b.hx, b.hy], [-b.hy, b.hx]]) {
    const r = (c) => c.vehicle.length / 2 * Math.abs(c.hx * nx + c.hy * ny) + c.vehicle.width / 2 * Math.abs(-c.hy * nx + c.hx * ny);
    most = Math.max(most, Math.abs((a.x - b.x) * nx + (a.y - b.y) * ny) - r(a) - r(b));
  }
  return most;
}
const street = (o = {}) => createTraffic({ lanes: longLanes, tile: T, vehicles: taxi, count: 1, seed: 7, signals: green, ...o });
const go = (tr, i, c, r, d) => { const [dx, dy] = DIR[d]; tr.put(i, c * T + 16, r * T + 16, longLanes.at(c, r, d), longLanes.at(c + dx, r + dy, d), longLanes.at(c + 2 * dx, r + 2 * dy, d)); };
const turnBy = (a, b) => { const d = a - b; return Math.abs(d - 2 * Math.PI * Math.round(d / (2 * Math.PI))) * 180 / Math.PI; };
const DT = 1000 / 60;
function drive(tr, ms, each, dt = DT) { for (let t = dt; t <= ms; t += dt) { tr.update(dt, 20 * T, 20 * T, 1e9, 0, t); if (each?.(t) === true) return t; } return -1; }
const out = (c) => !c.arc && Math.abs(c.x - c.tx) + Math.abs(c.y - c.ty) > 1; // the body is off its lane's line, not in a turn

test("parked: an empty list, or things outside every lane, change nothing", () => {
  const run = (list) => { const tr = make({ signals: SIG }); if (list) tr.setParked(list); let t = 0; step(tr, 60000, null, KEEP, null, () => (t += 16)); return tr.cars.map((c) => [c.x, c.y, c.speed]); };
  const today = run(null);
  assert.deepEqual(run([]), today);
  assert.deepEqual(run([{ x: 13 * T + 16, y: 9 * T, w: 48, h: 26, angle: 0, kind: "car" }]), today, "in a kerb bay");
});

test("parked: a car stops behind it, looks for 0.6-1.5 s, goes round it slowly and smoothly and is back in its lane", () => {
  const waits = [];
  for (let seed = 1; seed <= 12; seed++) {
    const tr = street({ seed }), car = tr.cars[0], thing = inLane(16), body = boxOf(thing);
    go(tr, 0, 4, 8, 2); tr.setParked([thing]);
    let stopped = -1, left = -1, back = -1, gap = 0, turn = 0, prev = car.angle, px = car.x, py = car.y;
    drive(tr, 20000, (t) => {
      assert.ok(apart(car, body) >= 0.3, `t ${t}: ${apart(car, body)} from it`);
      assert.ok(Math.hypot(car.x - px, car.y - py) <= Math.max(car.cruise, 80) * DT / 1000 * 1.2, "no jump");
      turn = Math.max(turn, turnBy(car.angle, prev)); prev = car.angle; px = car.x; py = car.y;
      if (stopped < 0 && car.speed < 1) { stopped = t; gap = thing.y - 24 - car.y - 24; }
      if (left < 0 && out(car)) left = t;
      if (left > 0 && back < 0) { assert.ok(car.speed <= 71, `speed ${car.speed} beside it`); if (!out(car) && car.y > thing.y) back = t; }
      return car.y > 28 * T;
    });
    assert.ok(stopped > 0 && gap >= 18 && gap <= 24, `gap ${gap}`);
    assert.ok(left > stopped && back > left && back - left < 5000, `stopped ${stopped}, left ${left}, back ${back}`);
    assert.ok(turn > 1 && turn <= 8, `${turn} degrees a frame`);
    assert.ok(car.x === 4 * T + 16 && car.hy === 1 && car.speed > 100, "in its lane, at speed again");
    waits.push(left - stopped);
  }
  assert.ok(Math.min(...waits) >= 600 && Math.max(...waits) <= 1900, `waits ${waits.map(Math.round)}`);
  assert.ok(Math.max(...waits) - Math.min(...waits) > 300, "not all wait the same");
});

const DRIVERS = VEHICLES.filter((v) => v.kind !== "heavy"), bus = VEHICLES.find((v) => v.kind === "heavy");
test("parked: every car and motorbike clears anything from a motorbike to a bus, both ways and across, and stays by the road", () => {
  const sizes = [[22.4, 12], [48, 26], [51.2, 28.84], [85.33, 30]];
  let cases = 0;
  for (const v of DRIVERS) for (const [w, h] of sizes) for (const o of [{}, { angle: Math.PI + 0.1 }, { shift: 5 }, { shift: -5, angle: Math.PI - 0.1 }]) for (const [c, r, d] of [[4, 8, 2], [5, 31, 0], [31, 4, 3], [8, 5, 1]]) {
    const [dx, dy] = DIR[d], side = o.shift ?? 0; // toward the kerb, or a little over the line
    const x = c * T + 16 + dx * 10 * T - dy * side, y = r * T + 16 + dy * 10 * T + dx * side;
    const thing = { x, y, w, h, angle: d * Math.PI / 2 + (o.angle ?? Math.PI) - Math.PI, kind: "car" }, body = boxOf(thing);
    const tr = street({ vehicles: [v] }), car = tr.cars[0], name = `${v.id} past ${w} x ${h} ${JSON.stringify(o)} heading ${d}`;
    const reach = (w * Math.abs(Math.sin(o.angle ?? 0)) + h) / 2 - side;
    if (reach > 17 || reach + v.width / 2 > 29) continue; // it stands in the next lane too, or there is no room left there
    cases++;
    go(tr, 0, c, r, d); tr.setParked([thing]);
    let gone = false, prev = car.angle;
    drive(tr, 12000, () => {
      assert.ok(apart(car, body) >= 0.3, `${name}: ${apart(car, body)}`);
      const l = v.length / 2, m = v.width / 2;
      for (const [p, q] of [[l, m], [l, -m], [-l, m], [-l, -m]]) { // how far the corners leave the two lanes: 10 since the cars are 57 long, not 48
        const a = car.x + car.hx * p - car.hy * q, b = car.y + car.hy * p + car.hx * q, across = d % 2 ? b : a;
        assert.ok(across > 4 * T - 10 && across < 6 * T + 10, `${name}: a corner at ${across}`);
      }
      assert.ok(turnBy(car.angle, prev) <= 8, `${name}: turned ${turnBy(car.angle, prev)}`);
      prev = car.angle; gone ||= out(car);
      return (car.x - x) * dx + (car.y - y) * dy > 200;
    });
    assert.ok(gone && (car.x - x) * dx + (car.y - y) * dy > 200 && !out(car), `${name}: got past`);
  }
  assert.ok(cases > 200, `cases ${cases}`);
});

test("parked: at any frame rate it stops where it can still go round, and does", () => {
  for (const dt of [8, 16, 33, 50, 100]) for (let y = 7; y < 9; y += 0.1) {
    const tr = street(), car = tr.cars[0], body = boxOf(inLane(16));
    tr.put(0, 4 * T + 16, y * T, longLanes.at(4, 6, 2), longLanes.at(4, 9, 2), longLanes.at(4, 10, 2)); tr.setParked([inLane(16)]);
    drive(tr, 15000, () => { assert.ok(apart(car, body) > 0, `step ${dt}, from ${y}`); return car.y > 22 * T; }, dt);
    assert.ok(car.y > 22 * T, `step ${dt}, from ${y}: it waits at ${car.y / T}`);
  }
});

test("parked: nobody goes round a car that waits, at a light or behind the first in line; each looks for itself", () => {
  const red = street({ count: 3, signals: { ...green, stateOf: (i) => (longSig.stopOf[i] >= 0 ? 2 : -1) } });
  [25, 22, 19].forEach((r, i) => go(red, i, 4, r, 2));
  drive(red, 60000, () => assert.ok(!red.cars.some(out), "round a car at a light"));
  assert.ok(red.cars.every((c) => c.speed < 1));
  const tr = street({ count: 3 }), left = [-1, -1, -1], first = [-1, -1, -1];
  [12, 9, 6].forEach((r, i) => go(tr, i, 4, r, 2)); tr.setParked([inLane(16)]);
  drive(tr, 30000, (t) => {
    tr.cars.forEach((c, i) => {
      if (first[i] < 0 && c.speed < 1 && Math.abs(16 * T + 16 - 24 - c.y - 24 - 20) < 5) first[i] = t;
      if (left[i] < 0 && out(c)) left[i] = t;
    });
    for (let i = 0; i < 3; i++) for (let j = 0; j < i; j++) assert.ok(apart(tr.cars[i], tr.cars[j]) > 2, `${i} and ${j}`);
    return tr.cars.every((c) => c.y > 24 * T);
  });
  assert.ok(left.every((t, i) => first[i] > 0 && t - first[i] >= 590), `first in line ${first}, off ${left}`);
  assert.ok(left[0] < left[1] && left[1] < left[2]);
});

test("parked: it waits for who comes, and who comes later waits for it", () => {
  // the other one, northbound, meets it at a different moment each time
  let waited = 0, stopped = 0;
  for (let r = 13; r <= 33; r++) {
    const tr = street({ count: 2 }), [car, other] = tr.cars, thing = inLane(12), body = boxOf(thing);
    go(tr, 0, 4, 7, 2); tr.setParked([thing]); go(tr, 1, 5, r, 0); other.cruise = 0; other.speed = 0;
    let peak = 0, slowed = false, off = -1, beside = -1;
    drive(tr, 30000, (t) => {
      if (t > 1000) other.cruise = 150;
      peak = Math.max(peak, other.speed); slowed ||= other.y > 8 * T && other.speed < peak - 60;
      assert.ok(apart(car, other) > 2 && apart(car, body) > 0.3 && apart(other, body) > 0.3, `row ${r}, t ${t}`);
      if (off < 0 && out(car)) off = t;
      if (beside < 0 && other.y < 12 * T) beside = t;
      return car.y > 20 * T && beside > 0;
    });
    assert.ok(car.y > 20 * T && beside > 0, `row ${r}: both got through`);
    if (off > beside) waited++; else if (slowed) stopped++;
    assert.equal(tr.stats.breakerFires, 0);
  }
  assert.ok(waited >= 3 && stopped >= 3, `waited ${waited}, made the other wait ${stopped}`);
});

test("parked: a second lane the same way is taken first, left or right, when nobody is in it or comes from behind", () => {
  // two lanes south side by side; the graph is written out, as buildLanes makes none today
  const N = 60, two = [];
  for (const c of [4, 5]) for (let r = 0; r < N; r++) two.push({ c, r, dir: 2, next: [(c - 4) * N + (r + 1) % N], prev: [(c - 4) * N + (r + N - 1) % N] });
  const L = { nodes: two, cols: 10, rows: N, at: (c, r, d) => (d === 2 && (c === 4 || c === 5) && r >= 0 && r < N ? (c - 4) * N + r : -1) };
  for (const c of [4, 5]) {
    const tr = createTraffic({ lanes: L, tile: T, vehicles: taxi, count: 2, seed: 3 }), [car, other] = tr.cars, south = (i, k, r) => tr.put(i, k * T + 16, r * T + 16, L.at(k, r, 2), L.at(k, r + 1, 2), L.at(k, r + 2, 2));
    south(0, c, 10); south(1, 9 - c, 3); other.cruise = 0; other.speed = 0;
    tr.setParked([{ ...inLane(20), x: c * T + 16 }]);
    let off = -1, passed = -1;
    drive(tr, 20000, (t) => {
      if (car.speed < 1 && car.y > 15 * T && other.cruise === 0) other.cruise = 170;
      if (off < 0 && out(car)) off = t;
      if (passed < 0 && other.y > car.y) passed = t;
      assert.ok(apart(car, other) > 2);
      return car.y > 28 * T;
    });
    assert.ok(passed > 0 && off > passed && car.y > 28 * T && !out(car), `column ${c}: passed by ${passed}, off ${off}`);
  }
});

test("parked: near a junction, or with the next lane taken too, nobody ever goes round: they wait, and no breaker", () => {
  const twin = { x: 5 * T + 16, y: 16 * T, w: 48, h: 26, angle: 0, kind: "car" };
  for (const list of [[inLane(31)], [inLane(29)], [inLane(7)], [inLane(16), twin], [inLane(16, { h: 40 })]]) {
    const tr = street({ count: 3, vehicles: [taxi[0], bus] });
    tr.setParked(list);
    const r = list[0].y / T - 0.5 > 10 ? 8 : 5; // for the one just past the junction, from the other side of it
    if (r === 8) { go(tr, 0, 4, 9, 2); go(tr, 1, 4, 6, 2); go(tr, 2, 5, 31, 0); } else { go(tr, 0, 4, 1, 2); }
    drive(tr, 120000, (t) => {
      assert.ok(!out(tr.cars[0]) && !out(tr.cars[1]), `${JSON.stringify(list)}, t ${t}`);
      for (const c of tr.cars) for (const p of list) if (c.placed) assert.ok(apart(c, boxOf(p)) > 2, `t ${t}`);
    });
    assert.ok(r !== 8 || tr.cars[0].speed < 1);
    assert.equal(tr.stats.breakerFires, 0);
  }
});

test("parked: drivers turn off before a street where they would be held up for good; buses before any", () => {
  // how many cars drive down the west street, whose far end is blocked, or its middle (only a bus cannot get past)
  const entries = (vehicles, list) => {
    const tr = createTraffic({ lanes: longLanes, tile: T, vehicles, count: 14, seed: 5, signals: longSig }), was = new Uint8Array(14);
    tr.setParked(list);
    let n = 0;
    for (let t = DT; t < 240000; t += DT) {
      tr.update(DT, 20 * T, 20 * T, 1e9, 0, t);
      tr.cars.forEach((c, i) => { const on = c.placed && c.tx === 4 * T + 16 && c.hy === 1 && c.y > 8 * T && c.y < 12 * T; if (on && !was[i] && t > 20000) n++; was[i] = on; });
    }
    assert.equal(tr.stats.breakerFires, 0);
    return n;
  };
  const cars = [entries(taxi, []), entries(taxi, [inLane(30)]), entries(taxi, [inLane(20)])], buses = [entries([bus], []), entries([bus], [inLane(20)])];
  assert.ok(cars[0] >= 5 && cars[1] === 0 && cars[2] >= 3, `cars ${cars}`);
  assert.ok(buses[0] >= 3 && buses[1] === 0, `buses ${buses}`);
});

test("parked: a bus waits as long as it takes and goes on when the thing leaves", () => {
  const tr = street({ vehicles: [bus] }), car = tr.cars[0], thing = inLane(16);
  go(tr, 0, 4, 8, 2); tr.setParked([thing]);
  drive(tr, 60000, () => assert.ok(!out(car)));
  const gap = thing.y - 24 - car.y - bus.length / 2;
  assert.ok(car.speed < 1 && gap >= 18 && gap <= 24 && car.wait === 0, `gap ${gap}, wait ${car.wait}`);
  tr.setParked([]);
  drive(tr, 4000);
  assert.ok(car.y > 20 * T);
  assert.equal(tr.stats.breakerFires, 0);
});

// Kino, while a car goes round: in the lane beside, or in its own past the thing
test("parked: it brakes for Kino on both lanes, holds the way, and goes on when he leaves", () => {
  for (const [c, r] of [[5, 17], [5, 16], [4, 19]]) for (const early of [false, true]) {
    const tr = street({ count: 2 }), [car, other] = tr.cars, kino = kinoAt(c * T + 16, r * T + 16), body = boxOf(inLane(16));
    go(tr, 0, 4, 8, 2); go(tr, 1, 5, 33, 0); other.cruise = 0; other.speed = 0;
    tr.setParked([inLane(16)]);
    if (early) tr.setObstacle(kino);
    drive(tr, 20000, () => { if (!early && out(car) && car.y > 14.3 * T) { tr.setObstacle(kino); return true; } assert.ok(!early || !out(car), "it set off with him in the way"); return false; });
    if (!early) {
      other.cruise = 150; // it must not get in either
      drive(tr, 20000, () => { assert.ok(!carOverlaps(car, kino), `touched him at ${c},${r}`); assert.ok(apart(car, other) > 2 && apart(car, body) > 0); });
      assert.ok(car.speed < 1 && car.blockedByKino && out(car), `at ${c},${r}: speed ${car.speed}, blocked ${car.blockedByKino}`);
    }
    tr.setObstacle(null);
    drive(tr, 15000, () => { assert.ok(apart(car, other) > 2 && apart(car, body) > 0); return car.y > 26 * T; });
    assert.ok(car.y > 26 * T && !out(car));
    assert.equal(tr.stats.breakerFires, 0);
  }
});

test("parked: stepping out in front of a car on the wrong side is a hit like any other", () => {
  const tr = street(), car = tr.cars[0];
  go(tr, 0, 4, 8, 2); tr.setParked([inLane(16)]);
  drive(tr, 20000, () => out(car) && car.speed > 60 && car.y > 15.5 * T);
  const kino = kinoAt(5 * T + 16, car.y + 24 + 5);
  tr.setObstacle(kino);
  let hit = 0;
  drive(tr, 1000, () => { if (carOverlaps(car, kino)) hit = Math.max(hit, car.speed); });
  assert.ok(hit >= HIT_MIN_SPEED, `speed ${hit}`);
});

// the lanes are free again afterwards: a car each way crosses the place without slowing down
function crossesFreely(tr, i, c, r, d) {
  const car = tr.cars[i], v = car.cruise = 150;
  go(tr, i, c, r, d);
  const y = car.y;
  drive(tr, 1500, () => assert.ok(car.speed >= v - 1e-6, `slowed to ${car.speed} at ${car.x / T},${car.y / T}`));
  assert.ok(Math.abs(car.y - y) > 200);
}
test("parked: the thing leaving halfway, another list, or the car taken elsewhere: nothing stays held", () => {
  for (const how of ["leaves", "again", "elsewhere", "far"]) for (const at of [13.8, 15, 16.5, 18]) {
    const tr = street({ count: 2 }), [car, other] = tr.cars;
    go(tr, 0, 4, 8, 2); go(tr, 1, 34, 20, 2); other.cruise = 0; other.speed = 0;
    tr.setParked([inLane(16)]);
    drive(tr, 20000, () => out(car) && car.y > at * T);
    assert.ok(out(car));
    if (how === "elsewhere") go(tr, 0, 35, 20, 0);
    else if (how === "far") { tr.update(DT, 1e6, 1e6, 100, 0, 0); assert.ok(!car.placed); go(tr, 0, 35, 20, 0); }
    else {
      tr.setParked(how === "again" ? [inLane(16)] : []);
      let prev = car.angle;
      drive(tr, 6000, () => { assert.ok(turnBy(car.angle, prev) <= 8); prev = car.angle; return car.y > 24 * T; });
      assert.ok(car.y > 24 * T && !out(car), how);
      go(tr, 0, 35, 20, 0);
    }
    tr.setParked([]);
    crossesFreely(tr, 1, 5, 24, 0); crossesFreely(tr, 1, 4, 10, 2);
  }
});

test("parked: one that comes onto its way back stops it short; it goes on when that one leaves", () => {
  for (const next of [inLane(19), { ...inLane(18), x: 5 * T + 16 }]) {
    const tr = street(), car = tr.cars[0], first = inLane(16);
    go(tr, 0, 4, 8, 2); tr.setParked([first]);
    drive(tr, 20000, () => out(car) && car.y > 14.5 * T);
    tr.setParked([first, next]);
    drive(tr, 30000, (t) => assert.ok(apart(car, boxOf(next)) > 0 && apart(car, boxOf(first)) > 0, `t ${t}`));
    assert.ok(car.speed < 1 && out(car), "waits on the way");
    tr.setParked([first]);
    drive(tr, 6000, () => { assert.ok(apart(car, boxOf(first)) > 0); return car.y > 24 * T; });
    assert.ok(car.y > 24 * T && !out(car));
    assert.equal(tr.stats.breakerFires, 0);
  }
});

test("parked: two close together are gone round in one go, two far apart one by one", () => {
  for (const [r, times] of [[16, 1], [18, 1], [21, 2], [25, 2]]) {
    const tr = street(), car = tr.cars[0], list = [inLane(14), inLane(r)];
    go(tr, 0, 4, 6, 2); tr.setParked(list);
    let n = 0, was = false;
    drive(tr, 30000, () => { const o = Math.abs(car.x - car.tx) > 12; if (o && !was) n++; was = o; for (const p of list) assert.ok(apart(car, boxOf(p)) > 0.3); return car.y > 29 * T; });
    assert.ok(car.y > 29 * T && n === times, `row ${r}: ${n} times`);
  }
});

test("parked: one that appears past a green light: the junction is given back, and the car waits at the line or turns", () => {
  let straight = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const tr = street({ seed }), car = tr.cars[0], J = (x, y) => x > 4 * T && x < 6 * T && y > 34 * T && y < 36 * T;
    go(tr, 0, 4, 24, 2);
    if (!car.ahead.includes(longLanes.at(4, 36, 2))) continue;
    straight++;
    drive(tr, 5000, () => car.boxS >= 0);
    assert.ok(car.boxS >= 0 && car.y < 33 * T);
    tr.setParked([inLane(37)]);
    drive(tr, 20000, () => assert.ok(!(car.speed < 20 && (J(car.x, car.y) || J(car.x + car.hx * 22, car.y + car.hy * 22) || J(car.x - car.hx * 22, car.y - car.hy * 22))), "stopped in the junction"));
  }
  assert.ok(straight >= 3, `going straight on ${straight}`);
});

// shortcut: the strip in the middle of an avenue three cells wide is not used to go round (drivers wait, or turn off before)
test("parked: on an avenue with a strip between its lanes nobody goes round; drivers turn off before", () => {
  const on = (x) => x === 4 || x === 5 || x === 34 || x === 35, rd = (c, r) => c >= 0 && r >= 0 && c < LONG && r < LONG && ((c >= 4 && c <= 6) || c === 34 || c === 35 || on(r));
  const L = buildLanes(LONG, LONG, rd), S = buildSignals(L, LONG, LONG, () => false);
  assert.ok(L.at(4, 20, 2) >= 0 && L.at(6, 20, 0) >= 0 && L.at(5, 20, 0) < 0);
  const tr = createTraffic({ lanes: L, tile: T, vehicles: taxi, count: 14, seed: 5, signals: S });
  tr.setParked([inLane(20)]);
  let came = 0;
  const was = new Uint8Array(14);
  drive(tr, 180000, (t) => tr.cars.forEach((c, i) => {
    assert.ok(!c.placed || (!out(c) && apart(c, boxOf(inLane(20))) > 0));
    const here = c.placed && c.tx === 4 * T + 16 && c.y > 8 * T && c.y < 12 * T;
    if (here && !was[i] && t > 20000) came++;
    was[i] = here;
  }));
  assert.equal(came, 0);
  assert.equal(tr.stats.breakerFires, 0);
});

// The first in line behind one stands beside the other, whose way round is kept clear: nobody would ever get to either.
test("parked: two on opposite sides, too close for a car to wait between them: nobody is sent into the street", { todo: "at 8.5 and 9 cells a right turner waits 44 s for whoever stands at the cross line (no zebras on this map); from before PACE, by seed: seed 4 at PACE 1 gives 71 s" }, () => {
  for (let gap = 3; gap <= 9; gap += 0.5) {
    const tr = createTraffic({ lanes: longLanes, tile: T, vehicles: taxi, count: 14, seed: 5, signals: longSig }), still = new Float64Array(14);
    tr.setParked([inLane(19), { x: 5 * T + 16, y: (19 - gap) * T + 16, w: 48, h: 26, angle: 0, kind: "car" }]);
    let longest = 0; // standing in that street
    drive(tr, 240000, () => tr.cars.forEach((c, i) => {
      still[i] = c.placed && c.speed < 5 && c.x < 6 * T && c.x > 4 * T && c.y > 6 * T && c.y < 34 * T ? still[i] + DT : 0;
      longest = Math.max(longest, still[i]);
    }));
    assert.ok(longest < 30000, `${gap} cells apart: somebody stands for ${Math.round(longest / 1000)} s`);
    assert.equal(tr.stats.breakerFires, 0);
  }
});

// A T with crosswalks: the first behind the thing waits for the bus at the light beside it, the bus for the second car, which
// stands where the bus swings through its only turn, and the second car for the first.
test("parked: three that wait for each other round one get going again", () => {
  const T3 = buildLanes(LONG, LONG, (c, r) => c >= 0 && r >= 0 && c < LONG && r <= 35 && (wide(c) || wide(r))), stem = (c, r) => (c === 34 || c === 35) && (r === 32 || r === 33), S = buildSignals(T3, LONG, LONG, stem);
  const tr = createTraffic({ lanes: T3, tile: T, vehicles: [taxi[0], { ...bus, weight: 1e-9 }], count: 3, seed: 2, signals: S }), [first, second, coach] = tr.cars;
  Object.assign(coach, { vehicle: bus, cls: 1, swing: swingMask(bus.length, bus.width, T) });
  const up = (i, c, r, d) => { const dy = d ? 1 : -1; tr.put(i, c * T + 16, r * T + 16, T3.at(c, r, d), T3.at(c, r + dy, d), T3.at(c, r + 2 * dy, d)); };
  tr.setParked([{ x: 35 * T + 16, y: 27 * T + 16, w: 48, h: 26, angle: 0, kind: "car" }]);
  up(0, 35, 31, 0); up(1, 35, 33, 0); up(2, 34, 27, 2);
  let ring = false, over = 0;
  const end = drive(tr, 180000, () => {
    ring ||= first.speed < 1 && second.speed < 1 && coach.speed < 1 && coach.blk === 1 && second.lead === 0;
    if (apart(coach, first) < -2 || apart(coach, second) < -2 || apart(first, second) < -2) over++;
    return first.y < 20 * T && coach.x < 30 * T;
  });
  assert.ok(ring, "the three do wait for each other");
  assert.ok(end > 0, `first at ${first.x / T},${first.y / T}, bus at ${coach.x / T},${coach.y / T}`);
  assert.equal(over, 0, "overlap frames");
});

// how long it is out of its lane at most: nothing on its way makes it stop, or it would not have set off
const heldFor = (tr, ms, each) => { let since = 0, longest = 0; drive(tr, ms, (t) => { since = tr.cars[0].go >= 0 ? since + DT : 0; longest = Math.max(longest, since); return each?.(t); }); return longest; };
test("parked: it never sets off without the road to come back: not over a crosswalk or a line, not behind who stands ahead, not into one in the next lane", () => {
  const S = buildSignals(longLanes, LONG, LONG, (c, r) => (c === 4 || c === 5) && (r === 32 || r === 33)), lamp = (light) => ({ ...S, stateOf: (i) => (S.stopOf[i] >= 0 ? light : -1), leftStateOf: (i) => (S.stopOf[i] >= 0 ? light : -1) });
  assert.ok(S.stopOf[longLanes.at(4, 31, 2)] >= 0);
  const tally = { line: [0, 0], ahead: [0, 0], beside: [0, 0] }, score = (what, went) => tally[what][went ? 1 : 0]++;
  for (const light of [0, 2]) for (let r = 24; r < 32; r += 0.25) { // ever nearer to the crosswalk
    const tr = street({ signals: lamp(light) }), car = tr.cars[0];
    go(tr, 0, 4, 18, 2); tr.setParked([inLane(r)]);
    let went = false;
    const held = heldFor(tr, 15000, () => { if (car.go >= 0) { went = true; assert.ok(car.y + car.hy * 24 <= 32 * T, `row ${r}: over the line, nose ${(car.y + car.hy * 24) / T}`); assert.ok(car.boxS < 0, "it holds the junction before it is back"); } });
    assert.ok(held <= 4500, `row ${r}, light ${light}: ${held} ms on the way`); score("line", went);
  }
  for (let r = 17; r < 27; r += 0.25) { // somebody stands ahead
    const tr = street({ count: 2 }), [car, ahead] = tr.cars, body = boxOf(inLane(14));
    tr.put(1, 4 * T + 16, r * T, longLanes.at(4, Math.floor(r) - 1, 2), longLanes.at(4, Math.floor(r) + 1, 2), longLanes.at(4, Math.floor(r) + 2, 2)); ahead.cruise = 0; ahead.speed = 0;
    if (apart(ahead, body) < 4) continue;
    go(tr, 0, 4, 7, 2); tr.setParked([inLane(14)]);
    let went = false;
    const held = heldFor(tr, 15000, () => { went ||= car.go >= 0; assert.ok(apart(car, ahead) > 2); });
    assert.ok(held <= 4500, `standing at ${r}: ${held} ms on the way`); score("ahead", went);
  }
  for (let r = 8; r < 28; r += 0.25) { // one in the next lane
    const other = { x: 5 * T + 16, y: r * T, w: 48, h: 26, angle: 0, kind: "car" }, tr = street(), car = tr.cars[0];
    go(tr, 0, 4, 8, 2); tr.setParked([inLane(18), other]);
    let went = false;
    const held = heldFor(tr, 15000, () => { went ||= car.go >= 0; assert.ok(apart(car, boxOf(other)) > 0.3); });
    assert.ok(held <= 4500, `one at ${r} in the next lane: ${held} ms on the way`); score("beside", went);
  }
  for (const [what, [no, yes]] of Object.entries(tally)) assert.ok(no >= 4 && yes >= 4, `${what}: ${yes} set off, ${no} did not`);
});

test("parked: what stands askew by the kerb is in the lane for everybody or for nobody", () => {
  let inIt = 0, clear = 0;
  for (let a = 0; a <= 90; a += 15) for (let off = 12; off <= 60; off += 4) {
    const askew = { x: 6 * T + off - 16, y: 16 * T + 16, w: 48, h: 26, angle: a * Math.PI / 180, kind: "car" };
    const tr = street(), car = tr.cars[0]; // northbound, in its lane
    go(tr, 0, 5, 26, 0); tr.setParked([askew]);
    let slowed = false;
    drive(tr, 3000, () => { slowed ||= car.speed < 30; });
    const two = street(), past = two.cars[0]; // southbound, round one beside it
    go(two, 0, 4, 8, 2); two.setParked([inLane(16), askew]);
    drive(two, 15000, () => past.y > 24 * T);
    assert.equal(past.y > 24 * T, !slowed, `${a} degrees, ${off - 16} past the kerb: ${slowed ? "in" : "not in"} the lane, and the other ${past.y > 24 * T ? "goes" : "does not go"} by`);
    if (slowed) inIt++; else clear++;
  }
  assert.ok(inIt >= 10 && clear >= 10, `${inIt} in the lane, ${clear} clear of it`);
});

test("parked: Kino on the sidewalk is safe where the body passes the kerb, and stops nobody elsewhere", () => {
  let near = 0;
  // his box against the far kerb or the near one; there before it sets off, or stepping there ahead of its nose
  for (const v of DRIVERS) for (const x of [6 * T, 4 * T - 8]) for (const early of [true, false]) for (let y = early ? 12 : 15.25; y < 22; y += 0.25) {
    const tr = street({ vehicles: [v] }), car = tr.cars[0], kino = { x, y: y * T, w: 8, h: 8 }, name = `${v.id}, Kino at ${x / T},${y}`;
    go(tr, 0, 4, 8, 2); tr.setParked([inLane(16)]);
    if (!early) drive(tr, 20000, () => car.go >= 0);
    tr.setObstacle(kino);
    let hit = 0;
    drive(tr, 9000, () => { if (carOverlaps(car, kino)) hit = Math.max(hit, car.speed); });
    assert.equal(hit, 0, `${name}: hit at ${hit}`);
    if (car.y < 23 * T) near++;
    if (y > 21 || (x > 5 * T ? y > 18 : y > 15.5 && y < 17)) assert.ok(car.y > 23 * T, `${name}: it stands at ${car.y / T}`);
    tr.setObstacle(null);
    drive(tr, 9000, () => car.y > 23 * T);
    assert.ok(car.y > 23 * T, `${name}, who is gone: it stands at ${car.y / T}`);
  }
  assert.ok(near >= 20, `${near} stopped for him`);
});

test("parked: two going round face to face take turns where their ways meet", () => {
  let near = 0;
  for (let gap = 6; gap <= 12; gap += 0.25) {
    const list = [inLane(14), { x: 5 * T + 16, y: (14 + gap) * T + 16, w: 48, h: 26, angle: 0, kind: "car" }], tr = street({ count: 2 }), [a, b] = tr.cars;
    go(tr, 0, 4, 7, 2); go(tr, 1, 5, 33, 0); tr.setParked(list);
    let both = false; // on their way at once, for there is room for both
    drive(tr, 40000, (t) => {
      if (a.look > 0 && b.look > 0) { a.look = b.look; a.goAt = b.goAt; } // they make up their minds at the same moment
      both ||= a.go >= 0 && b.go >= 0;
      assert.ok(apart(a, b) > 2, `${gap} cells apart, t ${t}`); for (const p of list) assert.ok(apart(a, boxOf(p)) > 0.3 && apart(b, boxOf(p)) > 0.3); return a.y > 28 * T && b.y < 12 * T; });
    assert.ok(a.y > 28 * T && b.y < 12 * T, `${gap} cells apart: at ${a.y / T} and ${b.y / T}`);
    if (!both) near++;
  }
  assert.ok(near >= 3, `${near} took turns`);
});

test("parked: a stream that never ends lets it out", () => {
  const tr = street({ count: 8 }), [car, ...stream] = tr.cars;
  for (let i = 1; i < 8; i++) { go(tr, i, 34, 6 + 3 * i, 2); stream[i - 1].cruise = 0; } // waiting for their turn elsewhere
  go(tr, 0, 4, 6, 2); tr.setParked([inLane(14)]);
  let wait = 0;
  const off = drive(tr, 60000, () => {
    wait = Math.max(wait, car.look);
    const next = stream.findIndex((o) => o.cruise === 0 || o.y < 7 * T);
    // far enough apart not to stop before the cells beside it, too near for a gap to go round in
    if (next >= 0 && !stream.some((o) => o.x < 6 * T && o.y > 20.5 * T)) { go(tr, next + 1, 5, 33, 0); stream[next].cruise = stream[next].speed = 150; }
    return out(car);
  });
  assert.ok(off > 0 && wait > 9000 && wait < 20000, `off at ${off}, after ${wait} ms`);
});

test("parked: a motorbike behind one that lies on the stop line does not hold the junction", () => {
  let waits = 0;
  for (let y = 33; y < 34; y += 0.05) {
    const tr = street({ vehicles: [VEHICLES.find((v) => v.kind === "moto")] }), car = tr.cars[0];
    go(tr, 0, 4, 26, 2); tr.setParked([{ x: 4 * T + 16, y: y * T, w: 22, h: 12, angle: Math.PI / 2, kind: "moto" }]);
    drive(tr, 8000);
    if (car.y > 34 * T || car.speed > 1) continue;
    waits++;
    assert.ok(car.boxS < 0, `one at ${y}: the box is open, from ${car.y / T}`);
  }
  assert.ok(waits >= 10, `waits ${waits}`);
});

// --- parked near a bend: a ring road with a street across its middle; buses and lorries in the fleet, whose swing makes the
// cells round a bend shared two cells out ---
const RING = 48, ringLanes = buildLanes(RING, RING, (c, r) => c >= 2 && r >= 2 && c < RING - 2 && r < RING - 2 && (c < 4 || c >= RING - 4 || r < 4 || r >= RING - 4 || c === 23 || c === 24)), ringSig = buildSignals(ringLanes, RING, RING, () => false);
// a taxi and the black van, alone in a fleet of every kind
const lone = ["taxi", "suv"].map((id) => { for (let seed = 1; ; seed++) if (createTraffic({ lanes: ringLanes, tile: T, vehicles: VEHICLES, count: 1, seed, signals: ringSig }).cars[0].vehicle.id === id) return seed; });
const ringTraffic = (seed, count = 1) => createTraffic({ lanes: ringLanes, tile: T, vehicles: VEHICLES, count, seed, signals: ringSig });
// the way along the top of the ring and round a corner, either way: its nodes, and the first one past the bend
const bends = [[26, 1], [21, 3]].map(([c, d]) => {
  const start = ringLanes.at(c, d === 1 ? 3 : 2, d), dc = DIR[d][0], tr = ringTraffic(1);
  const from = (t) => t.put(0, c * T + 16, ringLanes.nodes[start].r * T + 16, start, ringLanes.at(c + dc, ringLanes.nodes[start].r, d), ringLanes.at(c + 2 * dc, ringLanes.nodes[start].r, d));
  from(tr);
  const way = [start, tr.cars[0].to];
  for (let n = way[1]; way.length < 44; way.push(n)) { const { next, dir } = ringLanes.nodes[n]; n = next.find((m) => ringLanes.nodes[m].dir === dir) ?? next[0]; }
  const turn = way.findIndex((n) => ringLanes.nodes[n].dir !== d);
  return { way, turn, from };
});
// a thing `at` cells along the way, counted from the bend
const nearBend = ({ way, turn }, at) => { const n = ringLanes.nodes[way[turn + Math.round(at)]], [dx, dy] = DIR[n.dir], f = (at - Math.round(at)) * T; return { x: n.c * T + 16 + dx * f, y: n.r * T + 16 + dy * f, w: 48, h: 26, angle: n.dir * Math.PI / 2, kind: "car" }; };

test("parked: past a bend, whoever is sent into the street gets past it", () => {
  let open = 0, shut = 0;
  for (const bend of bends) for (let at = 2; at <= 11; at += 0.25) {
    const thing = nearBend(bend, at), body = boxOf(thing), street = new Set(bend.way.slice(0, bend.turn + Math.floor(at) - 1));
    const gets = lone.map((seed) => {
      const tr = ringTraffic(seed), car = tr.cars[0];
      tr.setParked([thing]); bend.from(tr);
      return drive(tr, 30000, () => { assert.ok(apart(car, body) > 0.3); return (car.x - body.x) * body.hx + (car.y - body.y) * body.hy > 60 && Math.abs((car.x - body.x) * body.hy - (car.y - body.y) * body.hx) < 40; }) > 0;
    });
    const tr = ringTraffic(3, 24);
    tr.setParked([thing]);
    let sent = false;
    drive(tr, 15000, () => { sent ||= tr.cars.some((c) => c.placed && c.vehicle.kind !== "heavy" && street.has(c.to)); });
    assert.ok(!sent || (gets[0] && gets[1]), `${at} cells past the bend: drivers are sent in, but do taxi and van get past? ${gets}`);
    if (sent) open++; else shut++;
  }
  assert.ok(open >= 8 && shut >= 8, `open ${open}, shut ${shut}`);
});

test("parked: before a bend it does not set off if it would end where cars wait for room round the bend", () => {
  let went = 0;
  for (const bend of bends) for (let at = -12; at <= -2; at += 0.25) for (const seed of lone) {
    const tr = ringTraffic(seed), car = tr.cars[0];
    tr.setParked([nearBend(bend, at), nearBend(bend, 4)]); bend.from(tr); // the second leaves no room past the bend
    const held = heldFor(tr, 25000);
    assert.ok(held <= 4500, `${-at} cells before the bend: ${held} ms on the way`);
    if (held > 0) went++;
  }
  assert.ok(went >= 8, `${went} went round`);
});

// A T without crosswalks: the bus at the line beside it stands on cells the first in line needs, and swings through his
test("parked: two that wait for each other, by the cells they hold, get going again", () => {
  const L = buildLanes(LONG, LONG, (c, r) => c >= 0 && r >= 0 && c < LONG && r <= 35 && (wide(c) || wide(r))), S = buildSignals(L, LONG, LONG, () => false);
  for (const y of [29.55, 29.65]) { // 0.1 up since a car's nose is 5 u further on; from 29.75 they stay, as from 29.9 with the short ones
    const tr = createTraffic({ lanes: L, tile: T, vehicles: [VEHICLES[0], bus], count: 2, seed: 2, signals: S }), [car, coach] = tr.cars;
    Object.assign(car, { vehicle: VEHICLES[0], cls: 2, cruise: 150, swing: swingMask(VEHICLES[0].length, VEHICLES[0].width, T) }); Object.assign(coach, { vehicle: bus, cls: 1, cruise: 110, swing: swingMask(bus.length, bus.width, T) });
    tr.setParked([{ x: 35 * T + 16, y: y * T, w: 48, h: 26, angle: 0, kind: "car" }]);
    tr.put(0, 35 * T + 16, 33 * T + 16, L.at(35, 33, 0), L.at(35, 32, 0), L.at(35, 31, 0)); tr.put(1, 34 * T + 16, 27 * T + 16, L.at(34, 27, 2), L.at(34, 28, 2), L.at(34, 29, 2));
    let ring = false;
    const end = drive(tr, 180000, () => { ring ||= car.speed < 1 && coach.blk === 0 && car.look > 5000; assert.ok(apart(car, coach) > -2); return car.y < 20 * T && coach.x < 30 * T; });
    assert.ok(ring, "they do wait for each other");
    assert.ok(end > 0, `car at ${car.y / T}, bus at ${coach.y / T}`);
  }
});

// --- cars told to stop (halt), to drive on (resume) or to go (remove). The long streets again, with crosswalks two cells deep
// on every arm of every junction ---
const nearJ = (v) => [2, 3, 6, 7, 32, 33, 36, 37].includes(v), zebra = (c, r) => (wide(c) && !wide(r) && nearJ(r)) || (wide(r) && !wide(c) && nearJ(c));
const zebraSig = buildSignals(longLanes, LONG, LONG, zebra), allLit = (light) => ({ ...zebraSig, stateOf: (i) => (zebraSig.stopOf[i] >= 0 ? light : -1), leftStateOf: (i) => (zebraSig.stopOf[i] >= 0 ? light : -1) });
const city = (o = {}) => street({ signals: allLit(0), ...o }), STEPS = [DT, 33, 100];
const corners = (c, grow = 0) => [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([p, q]) => { const l = p * (c.vehicle.length / 2 + grow), w = q * (c.vehicle.width / 2 + grow); return [c.x + c.hx * l - c.hy * w, c.y + c.hy * l + c.hx * w]; });
// is part of the body, 1 u in, in a junction or on a crosswalk?
const inTheWay = (c) => corners(c, -1).some(([x, y]) => { const a = Math.floor(x / T), b = Math.floor(y / T); return (wide(a) && wide(b)) || zebra(a, b); });
const noTouch = (tr, name) => tr.cars.forEach((a, i) => tr.cars.forEach((b, j) => { if (j < i && a.placed && b.placed && Math.hypot(a.x - b.x, a.y - b.y) < 120) assert.ok(apart(a, b) > -1, `${name}: ${i} and ${j} overlap`); }));

test("halt: it brakes where it is and stays, the others go round it, and it drives on when told", () => {
  for (const dt of STEPS) for (const v of [20, 90, 150, 187]) {
    const tr = city({ count: 2 }), [car, other] = tr.cars, name = `step ${dt}, from ${v}`;
    go(tr, 0, 4, 10, 2); go(tr, 1, 4, 7, 2); other.cruise = 0; other.speed = 0;
    car.cruise = car.speed = v;
    drive(tr, 200, null, dt);
    const y = car.y, v0 = car.speed;
    tr.halt(car);
    assert.ok(!car.halted, "not before it stands");
    const at = drive(tr, 3000, () => car.halted, dt);
    assert.ok(at > 0 && car.speed === 0 && car.y - y <= v0 * v0 / 800 + v0 * dt / 1000 + 1, `${name}: stood after ${at} ms, ${car.y - y} u on`);
    const stood = car.y;
    other.cruise = 150;
    let went = false;
    drive(tr, 12000, () => { noTouch(tr, name); went ||= out(other); return other.y > car.y + 300; }, dt);
    assert.ok(went && other.y > car.y + 250 && car.y === stood && car.halted, `${name}: the other at ${other.y / T}`);
    tr.resume(car);
    drive(tr, 6000, () => noTouch(tr, name), dt);
    assert.ok(!car.halted && car.y > stood + Math.min(100, v) && car.cruise === v, `${name}: drives on`);
    assert.equal(tr.stats.breakerFires, 0);
  }
});

test("halt: at a line it gives the junction back, on red and on green; the cross street flows", () => {
  for (const dt of STEPS) for (const light of [2, 0]) {
    const lamp = { ...allLit(0), stateOf: (i) => (zebraSig.stopOf[i] < 0 ? -1 : longLanes.nodes[i].dir === 2 ? light : 0) }, tr = city({ count: 2, signals: lamp }), [car, across] = tr.cars;
    go(tr, 0, 4, 22, 2); go(tr, 1, 20, 34, 3); across.cruise = 0; across.speed = 0;
    drive(tr, 6000, () => (light ? car.speed < 1 : car.boxS >= 0 && car.y > 28.5 * T), dt);
    assert.ok(car.y < 32 * T && (light || car.boxS >= 0), `at ${car.y / T}, box ${car.boxS}`);
    tr.halt(car);
    assert.ok(drive(tr, 3000, () => car.halted, dt) > 0 && !inTheWay(car), `step ${dt}: stands at ${car.y / T}`);
    across.cruise = 150;
    let slowest = Infinity;
    drive(tr, 6000, () => { if (across.x < 14 * T && across.x > 6 * T && !across.arc) slowest = Math.min(slowest, across.speed); return across.x < 4 * T || across.y < 32 * T; }, dt);
    assert.ok((across.x < 4 * T || across.y < 32 * T) && slowest > 50, `step ${dt}: the other at ${across.x / T},${across.y / T}, slowest ${slowest}`);
    tr.resume(car);
    drive(tr, 6000, null, dt);
    assert.ok(light ? car.y < 32 * T : car.y > 32 * T, `step ${dt}, light ${light}: at ${car.y / T}`);
    assert.equal(tr.stats.redEntries, 0);
  }
});

test("halt: in a junction, on a crosswalk or in a turn it rolls on until it is out of the way", () => {
  for (const dt of STEPS) for (let seed = 1; seed <= 6; seed++) for (let y = 31.5; y < 40; y += 0.5) {
    const tr = city({ seed }), car = tr.cars[0];
    go(tr, 0, 4, 24, 2);
    let far = 0, last = car.y, lx = car.x; // from the line on: y along the street, then as far as it drives
    drive(tr, 8000, () => { if (car.y > 31 * T) far += Math.hypot(car.x - lx, car.y - last); lx = car.x; last = car.y; return far > (y - 31) * T; }, dt);
    const was = inTheWay(car), x0 = car.x, y0 = car.y;
    tr.halt(car);
    const at = drive(tr, 6000, () => car.halted, dt);
    assert.ok(at > 0 && car.speed === 0 && !inTheWay(car), `step ${dt}, seed ${seed}, ${y}: at ${car.x / T},${car.y / T} after ${at}`);
    assert.ok(Math.hypot(car.x - x0, car.y - y0) < 8.5 * T, // cells on to where it may stand; 8.40 at most measured
      `rolled ${Math.hypot(car.x - x0, car.y - y0) / T} cells`);
    if (!was) continue;
    assert.ok(at > 100);
  }
});

test("halt: round a bend it rolls on past the cells the other lane's turns need", () => {
  for (const dt of STEPS) for (const bend of bends) for (let at = -3; at <= 3; at += 0.5) {
    const tr = ringTraffic(lone[0]), car = tr.cars[0], { c, r } = ringLanes.nodes[bend.way[bend.turn]], X = c * T + 16, Y = r * T + 16;
    bend.from(tr);
    let turned = false;
    drive(tr, 15000, () => { turned ||= car.arc; const d = Math.hypot(car.tx - X, car.ty - Y) / T; return turned || at < 0 ? (at < 0 ? d <= -at : d >= at && !car.arc) : false; }, dt);
    tr.halt(car);
    assert.ok(drive(tr, 8000, () => car.halted, dt) > 0, `step ${dt}, ${at} from the bend: at ${car.x / T},${car.y / T}`);
    assert.ok(!car.arc && Math.hypot(car.tx - X, car.ty - Y) - 24 > T, `step ${dt}, ${at}: stands ${Math.hypot(car.tx - X, car.ty - Y) / T} cells from the bend`);
  }
});

test("halt: with Kino in its way in a junction it stands there, keeps its way out, and clears it when told", () => {
  for (const dt of STEPS) {
    const tr = city({ count: 3 }), [car, across, other] = tr.cars; // the last one needs cells it holds ahead of it
    for (let seed = 1; !go(tr, 0, 4, 24, 2) && !car.ahead.includes(longLanes.at(4, 36, 2)); seed++); // straight on
    go(tr, 1, 20, 34, 3); across.cruise = 0; across.speed = 0; go(tr, 2, 34, 20, 2); other.cruise = 0; other.speed = 0;
    drive(tr, 8000, () => car.y > 33.2 * T, dt); // so that its nose is short of the other lane
    tr.setObstacle(kinoAt(4 * T + 16, car.y + 60));
    drive(tr, 3000, () => car.speed < 1, dt);
    assert.ok(inTheWay(car));
    tr.halt(car);
    const at = drive(tr, 5000, () => car.halted, dt);
    assert.ok(at >= 1400 && at < 2500 && inTheWay(car), `step ${dt}: stands after ${at}`);
    across.cruise = other.cruise = 150; go(tr, 2, 0, 35, 1);
    drive(tr, 40000, () => { noTouch(tr, "beside it"); assert.ok(other.x < 2 * T, "the way out is taken"); }, dt);
    assert.ok(car.halted && car.wait === 0 && !car.blockedByKino && across.speed < 1 && across.x > 6 * T, `the other at ${across.x / T}`);
    tr.setObstacle(null); tr.resume(car);
    drive(tr, 15000, () => { noTouch(tr, "driving on"); return across.x < 3 * T || across.y < 32 * T; }, dt);
    assert.ok(!car.halted && (across.x < 3 * T || across.y < 32 * T) && !(car.tx === 4 * T + 16 && inTheWay(car)), `step ${dt}: ${car.y / T}, the other ${across.x / T},${across.y / T}`);
    assert.equal(tr.stats.breakerFires, 0);
  }
});

test("halt here: it brakes where it is, in the way or not, at rest or rolling, and drives on when told", () => {
  for (const kino of [true, false]) {
    const tr = city({ count: 1 }), [car] = tr.cars;
    go(tr, 0, 4, 24, 2);
    drive(tr, 8000, () => car.y > 33.2 * T, 1000 / 60);
    if (kino) { tr.setObstacle(kinoAt(4 * T + 16, car.y + 60)); drive(tr, 3000, () => car.speed < 1, 1000 / 60); }
    const from = car.y;
    tr.halt(car, true);
    const at = drive(tr, 3000, () => car.halted, 1000 / 60);
    assert.ok(at >= 0 && at < (kino ? 100 : 1200) && Math.abs(car.y - from) < 2 * T, `${kino}: ${at} ${car.y - from}`);
    tr.setObstacle(null); tr.resume(car);
    drive(tr, 12000, () => !car.halted && !inTheWay(car), 1000 / 60);
    assert.ok(!car.halted && !inTheWay(car), "it stays in the way");
  }
});
test("halt: on its way round something it gets back to its lane first", () => {
  for (const dt of STEPS) for (const y of [13.6, 14.5, 16, 17.5, 18.4]) {
    const tr = city({ count: 2 }), [car, next] = tr.cars, things = [inLane(16)];
    go(tr, 0, 4, 9, 2); go(tr, 1, 4, 6, 2); tr.setParked(things);
    drive(tr, 15000, () => car.go >= 0 && car.y > y * T, dt);
    assert.ok(car.go >= 0);
    tr.halt(car);
    assert.ok(drive(tr, 6000, () => { noTouch(tr, "round"); return car.halted; }, dt) > 0 && car.x === 4 * T + 16 && car.hy === 1 && car.y > 17 * T, `step ${dt}: stands at ${car.x / T},${car.y / T}`);
    drive(tr, 30000, () => { noTouch(tr, "the next one"); assert.ok(apart(next, boxOf(things[0])) > 0); return next.y > car.y + 200; }, dt);
    assert.ok(next.y > car.y + 200, `step ${dt}: the next one waits at ${next.y / T}, behind ${car.y / T}`);
  }
});

test("halt: a bus behind it waits; two in a row, and one beside a parked thing, are gone round together", () => {
  for (const dt of STEPS) {
    const tr = city({ count: 2, vehicles: [bus] }), [car, coach] = tr.cars;
    go(tr, 0, 4, 14, 2); go(tr, 1, 4, 9, 2);
    tr.halt(car);
    drive(tr, 30000, () => assert.ok(!out(coach)), dt);
    assert.ok(coach.speed < 1 && coach.wait === 0 && car.halted);
    tr.resume(car);
    drive(tr, 12000, () => noTouch(tr, "buses"), dt);
    assert.ok(coach.y > 20 * T, `the bus behind drives on, at ${coach.y / T}`);
    for (const parked of [false, true]) {
      const row = city({ count: 4 }), [a, b, c, d] = row.cars;
      go(row, 0, 4, 18, 2); go(row, 1, 4, 14, 2); go(row, 2, 4, 10, 2); go(row, 3, 4, 7, 2);
      row.halt(a);
      drive(row, 1500, () => b.speed < 1, dt); // it comes to stand behind the first
      if (parked) { drive(row, 100, null, dt); row.halt(a); row.halt(b); row.setParked([inLane(26)]); } else row.halt(b);
      let rounds = 0, was = false;
      drive(row, 40000, () => { noTouch(row, "a row"); const o = out(c); if (o && !was) rounds++; was = o; return c.y > 29 * T && d.y > 29 * T; }, dt);
      assert.ok(a.halted && b.halted && c.y > 28 * T && d.y > 28 * T, `step ${dt}, ${parked}: at ${[a, b, c, d].map((o) => (o.y / T).toFixed(1))}`);
      if (!parked) assert.equal(rounds, 1, "both in one go");
      row.setParked([]); // the halted ones stay
      drive(row, 500, null, dt);
      assert.ok(a.halted && b.halted);
      assert.equal(row.stats.breakerFires, 0);
    }
  }
});

test("halt: resumed at once it hardly slows; told again while it starts, it stays", () => {
  for (const dt of STEPS) {
    const tr = city({ count: 2 }), [car, other] = tr.cars, pace = car.cruise;
    go(tr, 0, 4, 8, 2); go(tr, 1, 34, 20, 2); other.cruise = 0; other.speed = 0;
    drive(tr, 300, null, dt);
    tr.halt(car); tr.resume(car);
    const v = car.speed;
    drive(tr, 500, () => assert.ok(car.speed >= v - 1e-6 && !car.halted), dt);
    tr.halt(car); drive(tr, dt, null, dt); tr.resume(car); // while it brakes
    drive(tr, 1500, () => assert.ok(!car.halted), dt);
    assert.ok(car.speed > 100);
    tr.halt(car); drive(tr, 2000, () => car.halted, dt);
    tr.resume(car); drive(tr, 1000, null, dt); tr.halt(car); // before it has got going
    const y = car.y;
    other.cruise = 150; go(tr, 1, 4, 7, 2);
    drive(tr, 12000, () => other.y > y + 200, dt);
    assert.ok(car.halted && car.y === y && car.cruise === 0 && other.y > y + 200, "and is gone round");
    tr.resume(car); tr.resume(car);
    drive(tr, 5000, null, dt);
    assert.ok(!car.halted && car.y > y + 50 && car.cruise === pace);
  }
});

test("halt: a stream of cars going round it does not keep it from driving on", () => {
  const tr = city({ count: 7 }), car = tr.cars[0];
  go(tr, 0, 4, 18, 2); tr.halt(car); drive(tr, 1000);
  for (let i = 1; i < 7; i++) go(tr, i, 4, 14 - 2.25 * (i - 1) | 0, 2);
  drive(tr, 12000, () => { noTouch(tr, "queue"); return tr.cars.some((c) => c.go > 60); });
  tr.resume(car);
  const going = tr.cars.map((c) => c.go >= 0);
  const at = drive(tr, 20000, () => { noTouch(tr, "starting"); tr.cars.forEach((c, i) => assert.ok(c.go < 0 || going[i], `${i} sets off round it although it starts`)); return !car.halted; });
  assert.ok(at > 3000 && at < 8000, `drove on after ${at} ms`);
});

test("halt: remove takes it off the street; it is placed again far from the camera, and leaves nothing held", () => {
  for (const [r, kino] of [[14, false], [33, true]]) for (const dt of STEPS) { // in the street, and stuck in a junction
    const tr = city({ count: 2 }), [car, other] = tr.cars, pace = car.cruise;
    go(tr, 0, 4, 9, 2); go(tr, 1, 34, 20, 2); other.cruise = 0; other.speed = 0;
    drive(tr, 9000, () => car.y > r * T || car.arc, dt);
    if (kino) tr.setObstacle({ x: car.x + car.hx * 60 - 20, y: car.y + car.hy * 60 - 20, w: 40, h: 40 });
    tr.halt(car);
    assert.ok(drive(tr, 6000, () => car.halted, dt) > 0);
    tr.update(dt, 1e6, 1e6, 100, 0, 0); // the camera far away does not take it off, as it does the others
    assert.ok(car.placed && car.halted && !other.placed);
    tr.setObstacle(null); tr.remove(car);
    assert.ok(!car.placed && !car.halted && car.x < -1e8 && car.cruise === pace);
    tr.update(dt, 20 * T, 20 * T, 1e9, 13 * T, 0);
    assert.ok(!car.placed || Math.hypot(car.x - 20 * T, car.y - 20 * T) >= 13 * T);
    go(tr, 0, 35, 20, 0);
    crossesFreely(tr, 1, 5, 24, 0); crossesFreely(tr, 1, 4, 10, 2);
  }
});

test("halt: people may cross ahead of it, and are across before it drives on; it makes no noise and hurts nobody", () => {
  const plain = (c, r) => zebra(c, r) || ((c === 4 || c === 5) && r === 20), S = { ...buildSignals(longLanes, LONG, LONG, plain), stateOf: () => 0, leftStateOf: () => 0 }, tr = street({ signals: S }), car = tr.cars[0];
  const crossing = createCrossing({ lanes: longLanes, signals: S, cols: LONG, rows: LONG, near: () => true, isCross: plain }), safe = (t) => crossing.safe(4, 20, tr.cars, t) && crossing.safe(5, 20, tr.cars, t);
  const ev = createSoundEvents({ tile: T });
  go(tr, 0, 4, 8, 2);
  drive(tr, 3000, () => car.y > 16 * T);
  assert.ok(!safe(0), "a car is coming");
  tr.halt(car);
  drive(tr, 1000, () => car.halted);
  assert.ok(car.y + 24 < 20 * T - 40 && safe(0), `stands at ${car.y / T}`);
  let horns = 0;
  drive(tr, 20000, () => { assert.equal(car.speed, 0); ev.update(DT, false, true, car.x + 20, car.y, tr.cars, still); horns += ev.count; });
  assert.equal(horns, 0);
  tr.resume(car);
  assert.ok(!safe(0), "nobody sets foot on it any more");
  const at = drive(tr, 9000, () => car.y + 24 > 20 * T);
  assert.ok(at > 4070, `it is there after ${at} ms: the slowest need 3 s, on three cells 4.1`);
});

test("halt: just past a junction, with somebody close behind who already holds the cells under its tail, it can still drive on", () => {
  // LONG ends four cells past the southern junction, so this goes the other way: north through (5, 34), in a fleet with buses,
  // whose way out of a junction is four cells of the next street
  let tried = 0;
  for (const dt of STEPS) for (let seed = 1; seed <= 40; seed++) for (let y = 28.5; y < 32; y += 0.5) {
    const tr = city({ count: 2, seed, vehicles: VEHICLES }), [car, next] = tr.cars, up = longLanes.at(5, 32, 0);
    if (car.vehicle.kind === "heavy" || next.vehicle.kind === "heavy") continue;
    go(tr, 0, 5, 38, 0); if (!car.ahead.includes(up)) continue;
    drive(tr, 5000, () => car.y < 36.4 * T, dt);
    go(tr, 1, 5, 38, 0); if (!next.ahead.includes(up)) continue;
    drive(tr, 5000, () => car.y < y * T, dt);
    tr.halt(car);
    drive(tr, 6000, null, dt);
    if (next.y > 36 * T) continue; // it did not follow it out
    assert.ok(car.halted);
    tried++;
    tr.resume(car);
    const at = drive(tr, 12000, () => { noTouch(tr, "close behind"); return !car.halted && car.speed > 20; }, dt);
    assert.ok(at > 0, `step ${dt}, seed ${seed}, ${y}: it stays at ${car.y / T}, ${next.y / T} behind`);
  }
  assert.ok(tried >= 10, `${tried} tried`);
});

test("halt: whenever it is told to drive on, it does not run into who is just passing it", () => {
  for (const dt of STEPS) for (let wait = 0; wait <= 6000; wait += 200) {
    const tr = city({ count: 2 }), [car, other] = tr.cars;
    go(tr, 0, 4, 14, 2); go(tr, 1, 4, 10, 2); tr.halt(car);
    if (wait) drive(tr, wait, null, dt);
    tr.resume(car);
    const past = [false, false];
    drive(tr, 14000, () => { noTouch(tr, `step ${dt}, told after ${wait}`); tr.cars.forEach((c, i) => { past[i] ||= c.y > 20 * T; }); return past[0] && past[1]; }, dt);
    assert.ok(!car.halted && past[0] && past[1], `step ${dt}, told after ${wait}: at ${car.y / T} and ${other.y / T}`);
  }
  for (const dt of STEPS) for (const y of [13.6, 14.5, 15.5]) { // one whom Kino keeps beside it
    const tr = city({ count: 2 }), [car, other] = tr.cars;
    go(tr, 0, 4, 14, 2); go(tr, 1, 4, 10, 2); tr.halt(car);
    drive(tr, 9000, () => other.go >= 0 && other.y > y * T, dt);
    tr.setObstacle(kinoAt(other.x, other.y + 60)); tr.resume(car);
    drive(tr, 10000, () => noTouch(tr, "Kino beside it"), dt);
    assert.ok(car.halted && other.go >= 0 && other.speed < 1, `step ${dt}, ${y}: it waits, at ${car.y / T}, for the one at ${other.y / T}`);
    tr.setObstacle(null);
    const past = [false, false];
    drive(tr, 12000, () => { noTouch(tr, "Kino gone"); tr.cars.forEach((c, i) => { past[i] ||= c.y > 20 * T; }); return past[0] && past[1]; }, dt);
    assert.ok(past[0] && past[1], `step ${dt}, ${y}`);
  }
});

test("halt: a motorbike just over the line rolls on, and one short of it does not enter on red afterwards", () => {
  let stood = 0;
  for (let over = -6; over <= 12; over += 0.25) {
    const lamp = { state: 0 }, S = { ...zebraSig, stateOf: (i) => (zebraSig.stopOf[i] >= 0 ? lamp.state : -1), leftStateOf: (i) => (zebraSig.stopOf[i] >= 0 ? lamp.state : -1) };
    const tr = street({ signals: S, vehicles: [VEHICLES.find((v) => v.kind === "moto")] }), car = tr.cars[0];
    go(tr, 0, 4, 24, 2); car.cruise = car.speed = 12;
    drive(tr, 30000, () => car.y > 31.5 * T + over);
    car.cruise = 150; tr.halt(car);
    assert.ok(drive(tr, 12000, () => car.halted) > 0);
    lamp.state = 2;
    if (car.y < 32 * T) { stood++; assert.ok(car.y <= 31.5 * T + 1, `${over}: it stands ${car.y - 31.5 * T} past the last place before the line`); }
    tr.resume(car);
    const before = car.y < 32 * T;
    drive(tr, 8000);
    assert.ok(!before || car.y < 32 * T, `${over}: it went on red`);
    assert.equal(tr.stats.redEntries, 0);
  }
  assert.ok(stood >= 10);
});

test("halt: told to stop at the very moment it was going to go round something, it stays", () => {
  const tr = city(), car = tr.cars[0];
  go(tr, 0, 4, 8, 2); tr.setParked([inLane(16)]);
  drive(tr, 5000, () => car.look > 100);
  car.goAt = car.look;
  tr.halt(car);
  drive(tr, 5000, () => assert.ok(!out(car)));
  assert.ok(car.halted && car.y < 15 * T);
});

test("halt: told again at every blow it still comes to stand, and says whether it took", () => {
  for (const dt of STEPS) {
    const tr = city(), car = tr.cars[0];
    assert.equal(tr.halt(car), false, "it is not on the street");
    for (let seed = 1; !go(tr, 0, 4, 24, 2) && !car.ahead.includes(longLanes.at(4, 36, 2)); seed++); // straight on
    drive(tr, 8000, () => car.y > 33.2 * T, dt);
    tr.setObstacle(kinoAt(4 * T + 16, car.y + 60));
    drive(tr, 3000, () => car.speed < 1, dt);
    let next = 0;
    const at = drive(tr, 6000, (t) => { if (t > next && !car.halted) { assert.equal(tr.halt(car), true); next = t + 300; } return car.halted; }, dt); // he mashes the button
    assert.ok(at > 0 && at < 3500, `step ${dt}: stands after ${at}`);
    assert.equal(tr.halt(car), true, "it stands already");
  }
});

test("halt: one that stands badly right behind it does not keep it from driving on", () => {
  let badly = 0;
  for (const dt of STEPS) for (let seed = 1; seed <= 40; seed++) for (let y = 28.5; y < 32; y += 0.5) {
    const tr = city({ count: 2, seed, vehicles: VEHICLES }), [car, next] = tr.cars, up = longLanes.at(5, 32, 0);
    if (car.vehicle.kind === "heavy" || next.vehicle.kind === "heavy") continue;
    go(tr, 0, 5, 38, 0); if (!car.ahead.includes(up)) continue;
    drive(tr, 5000, () => car.y < 36.4 * T, dt);
    go(tr, 1, 5, 38, 0); if (!next.ahead.includes(up)) continue;
    drive(tr, 5000, () => car.y < y * T, dt);
    tr.halt(car);
    drive(tr, 6000, null, dt);
    if (next.y > 36 * T) continue;
    tr.halt(next); drive(tr, 3000, () => next.halted, dt);
    assert.ok(car.halted && next.halted);
    if (inTheWay(next)) badly++;
    tr.resume(car);
    const at = drive(tr, 12000, () => { noTouch(tr, "two halted"); return !car.halted && car.speed > 20; }, dt);
    assert.ok(at > 0 && next.halted, `step ${dt}, seed ${seed}, ${y}: it stays at ${car.y / T}, ${next.y / T} behind`);
    tr.resume(next);
    assert.ok(drive(tr, 12000, () => { noTouch(tr, "and the other"); return !next.halted && next.speed > 20; }, dt) > 0);
  }
  assert.ok(badly >= 10, `${badly} stood badly`);
});

test("halt: remove gives back the junction it stood in", () => {
  for (const dt of STEPS) {
    const tr = city({ count: 3 }), [car, across, other] = tr.cars;
    for (let seed = 1; !go(tr, 0, 4, 24, 2) && !car.ahead.includes(longLanes.at(4, 36, 2)); seed++);
    for (const [i, c, r, d] of [[1, 20, 34, 3], [2, 34, 20, 2]]) { go(tr, i, c, r, d); tr.cars[i].cruise = 0; tr.cars[i].speed = 0; }
    drive(tr, 8000, () => car.y > 33.2 * T, dt);
    tr.setObstacle(kinoAt(4 * T + 16, car.y + 60));
    tr.halt(car);
    assert.ok(drive(tr, 6000, () => car.halted, dt) > 0 && inTheWay(car) && car.nres > 0, "it stands in the junction and holds its way out");
    tr.setObstacle(null);
    across.cruise = other.cruise = 150; go(tr, 2, 0, 35, 1);
    drive(tr, 6000, null, dt);
    assert.ok(across.x > 6 * T && other.x < 2 * T, "both wait");
    tr.remove(car);
    const past = [false, false];
    for (let t = dt; t < 15000 && !(past[0] && past[1]); t += dt) {
      tr.update(dt, 20 * T, 20 * T, 1e9, 1e9, t); // nobody is placed again
      past[0] ||= across.x < 4 * T || across.y < 34 * T; past[1] ||= other.x > 6 * T || other.y > 36 * T;
    }
    assert.ok(!car.placed && past[0] && past[1], `step ${dt}: at ${across.x / T},${across.y / T} and ${other.x / T},${other.y / T}`);
  }
});

test("passable: who stands where the others can go round, with no bus shut in behind them", () => {
  const stood = (r, vehicles = taxi) => { const tr = city({ count: 2, vehicles }), [car] = tr.cars; go(tr, 0, 4, r, 2); assert.equal(tr.passable(car), false, "it drives"); tr.halt(car); drive(tr, 8000, () => car.halted, 16); assert.ok(car.halted); return tr; };
  const free = stood(18), line = stood(31), coach = stood(18, [bus]);
  assert.equal(free.passable(free.cars[0]), true);
  assert.equal(line.passable(line.cars[0]), false, `at the line, ${line.cars[0].y / T}`);
  assert.equal(coach.passable(coach.cars[0]), true, "a bus that stands can be passed as well");
  go(coach, 1, 4, 10, 2);
  assert.equal(coach.passable(coach.cars[0]), false, "a bus is on its way there and has no other");
  free.resume(free.cars[0]); drive(free, 6000, null, 16);
  assert.equal(free.passable(free.cars[0]), false, "it has driven on");
});

test("fits: whoever puts the cars on the street may refuse a place", () => {
  const asked = [], tr = make({ fits: (car) => { asked.push(car); return car.x > 10 * T; } });
  for (let t = 16; t < 2000; t += 16) tr.update(16, 0, 0, 1e9, 0, t);
  assert.ok(asked.length > 12 && tr.cars.every((c) => c.placed));
  const none = make({ fits: () => false });
  none.update(16, 0, 0, 1e9, 0, 16);
  assert.ok(none.cars.every((c) => !c.placed && c.x < -1e8));
  for (let t = 32; t < 1000; t += 16) none.update(16, 0, 0, 1e9, 0, t);
  assert.ok(none.cars.every((c) => !c.placed));
});

test("the game's cars are as many of each as their weights: motorbikes and trucks too", () => {
  for (const seed of [1, 2, 3]) {
    // twenty cars for each unit of weight (they go down to a twentieth): exactly as many of each as it weighs
    const count = Math.round(20 * VEHICLES.reduce((n, v) => n + v.weight, 0)), ids = make({ vehicles: VEHICLES, count, seed }).cars.map((c) => c.vehicle.id);
    for (const v of VEHICLES) assert.equal(ids.filter((id) => id === v.id).length, Math.round(20 * v.weight), `${v.id}, seed ${seed}`);
  }
});

test("left right in front of a car: it backs up as far as it needs, then goes round it; not into who stands behind", () => {
  for (const close of [2, 8, 16]) {
    const tr = city({ count: 2 }), [car, behind] = tr.cars, y = 18 * T + 26;
    go(tr, 0, 4, 18, 2); car.cruise = car.speed = 0; car.ty = y; drive(tr, 50, null, 16);
    tr.setParked([{ x: 4 * T + 16, y: car.y + 48 + close, w: 48, h: 26, angle: Math.PI, kind: "car" }]);
    car.cruise = 150;
    let back = 0;
    const at = drive(tr, 30000, () => { back = Math.max(back, y - car.y); noTouch(tr, `${close}`); return car.y > 25 * T; }, 16);
    assert.ok(at > 0, `${close}: it stays at ${car.y / T}`);
    assert.ok(Math.abs(back - (20 - close)) < 3, `${close}: back by ${back}`);
    const two = city({ count: 2 }), [a, b] = two.cars;
    go(two, 0, 4, 18, 2); go(two, 1, 4, 16, 2); for (const c of [a, b]) c.cruise = c.speed = 0;
    a.ty = y; b.ty = y - 50; drive(two, 50, null, 16);
    two.setParked([{ x: 4 * T + 16, y: a.y + 50, w: 48, h: 26, angle: Math.PI, kind: "car" }]);
    a.cruise = 150;
    drive(two, 5000, () => { assert.ok(a.y - b.y > 49, "into the one behind"); }, 16);
    assert.ok(behind);
  }
});

test("held off a junction, and stopped by something before it got to its line: once the way is open it asks the light; past the line it goes on", () => {
  let light = 2;
  const lamp = { ...allLit(0), stateOf: (i) => (zebraSig.stopOf[i] < 0 ? -1 : light), leftStateOf: (i) => (zebraSig.stopOf[i] < 0 ? -1 : light) };
  // With the crosswalk's cells as it had them, or none.
  for (const holds of [true, false]) for (const [v, r, goes] of [["taxi", 29, false], ["taxi", 30, false], ["taxi", 31, true], ["motorbike", 30, false], ["motorbike", 32, true]]) for (const dt of STEPS) {
    light = 2;
    const tr = city({ signals: lamp, vehicles: [VEHICLES.find((o) => o.id === v)] }), [car] = tr.cars;
    go(tr, 0, 4, r, 2);
    if (holds) { light = 0; drive(tr, 4000, () => car.boxS >= 0, dt); if (!goes) assert.ok(car.boxS >= 0 && car.nres > 3); light = 2; car.boxS = -1; car.nres = car.ahead.findIndex((n) => longLanes.nodes[n].r >= 34); }
    car.short = true; car.speed = 0; // as in a long run of thefts: the vehicle that Kino had left there is gone, and the light is red by now
    drive(tr, 5000, null, dt);
    const over = car.y + car.vehicle.length / 2 > 32 * T + 1 || Math.abs(car.x - 4.5 * T) > 1;
    assert.deepEqual([over, tr.stats.redEntries], [goes, 0], `${v} from row ${r}: at ${car.x / T},${car.y / T}`);
    light = 0;
    assert.ok(goes || drive(tr, 9000, () => car.y > 36 * T || Math.abs(car.x - 4.5 * T) > 3 * T, dt) > 0, "it stays");
  }
});

// --- giving way at a crosswalk without lights: in rows 24 and 25 of the street down columns 4 and 5 ---
function walking(o = {}, wanted = 0) {
  const zone = (k) => { const c = k % longLanes.cols, r = Math.floor(k / longLanes.cols); return (c === 4 || c === 5) && (r === 24 || r === 25) ? 0 : -1; }, w = { wanted, zoneOf: zone, near: () => true, isCross: (k) => zone(k) >= 0 || o.cross?.(k) || false };
  const tr = street({ ...o, walkers: () => ({ ...w, wanted: () => w.wanted }) });
  return { tr, w, car: tr.cars[0] };
}
test("giving way: it says so from afar, stops softly before the crosswalk, waits until they are across and drives on", () => {
  for (const v of ["taxi", "motorbike", "buseta"]) for (const dt of [DT, 50]) {
    const { tr, w, car } = walking({ vehicles: [VEHICLES.find((o) => o.id === v)] });
    go(tr, 0, 4, 8, 2);
    drive(tr, 500, null, dt);
    assert.equal(car.yieldTo, -1);
    w.wanted = 1; drive(tr, dt, null, dt);
    assert.equal(car.yieldTo, 0, "from fourteen cells away");
    let last = car.speed, hardest = 0;
    drive(tr, 6000, () => { hardest = Math.max(hardest, (last - car.speed) / (dt / 1000)); last = car.speed; return car.speed === 0; }, dt);
    const nose = car.y + car.vehicle.length / 2;
    assert.ok(nose < 24 * T - 2 && nose > 24 * T - 14, `${v}, ${dt}: nose at ${nose - 24 * T}`);
    assert.ok(hardest <= 300, `${v}, ${dt}: ${hardest} u/s2`);
    w.wanted = 2; drive(tr, 9000, null, dt);
    assert.ok(car.speed === 0 && car.yieldTo === 0, "with somebody on it");
    w.wanted = 0;
    assert.ok(drive(tr, 4000, () => car.y > 27 * T, dt) > 0);
  }
});

test("giving way: not when it is too near to stop at its ease; six seconds for who does not start, and once under way it goes", () => {
  const { tr, w, car } = walking();
  go(tr, 0, 4, 8, 2);
  drive(tr, 6000, () => car.y + 24 > 24 * T - 50 * PACE * PACE); // as far as it takes to stop goes with the square of the speed
  w.wanted = 1;
  assert.ok(drive(tr, 1500, () => { assert.equal(car.yieldTo, -1); return car.y > 26 * T; }) > 0);
  const b = walking({}, 1); go(b.tr, 0, 4, 8, 2);
  const at = drive(b.tr, 8000, () => b.car.speed === 0), from = b.car.y;
  const left = drive(b.tr, 9000, () => b.car.y > from + 2);
  assert.ok(at > 0 && left > 5500 && left < 7500, `${left}`);
  b.w.wanted = 2;
  assert.ok(drive(b.tr, 3000, () => b.car.y > 27 * T) > 0, "it stops again in the middle");
  assert.equal(b.car.passes, -1, "the next time it gives way again");
});

test("giving way: not where it would stand on another crosswalk or in a junction; who is behind waits, and says so too", () => {
  const near = walking({ cross: (k) => Math.floor(k / longLanes.cols) === 22 }, 1); go(near.tr, 0, 4, 8, 2);
  assert.ok(drive(near.tr, 8000, () => { assert.equal(near.car.yieldTo, -1); return near.car.y > 27 * T; }) > 0);
  const { tr, w } = walking({ count: 2 }, 1), [first, second] = tr.cars;
  go(tr, 0, 4, 14, 2); go(tr, 1, 4, 10, 2);
  drive(tr, 5000);
  assert.ok(first.speed === 0 && second.speed === 0 && first.yieldTo === 0 && second.yieldTo === 0);
  assert.ok(drive(tr, 6000, () => first.speed > 5) > 0);
  assert.ok(first.yieldTo === -1 && second.yieldTo === 0 && second.stoodMs === 0, "its six seconds have not begun");
  w.wanted = 0; assert.ok(drive(tr, 8000, () => second.y > 27 * T) > 0);
});

// One car going south on a straight stretch, taken off its lane, put `across` u to its right, `back` u behind a node's middle and `turned` degrees round.
function off({ across, back, turned }) {
  const tr = make({ count: 1 }), car = tr.cars[0];
  tr.put(0, 14 * T + 16, 17 * T + 16, lanes.at(14, 17, 2), lanes.at(14, 18, 2), lanes.at(14, 19, 2));
  assert.ok(tr.detach(car));
  const angle = Math.PI + turned * Math.PI / 180;
  Object.assign(car, { x: 14 * T + 16 - across, y: 17 * T + 16 - back, tx: 14 * T + 16 - across, ty: 17 * T + 16 - back, angle, hx: Math.sin(angle), hy: -Math.cos(angle), speed: 0 });
  return { tr, car };
}
const OFF = [{ across: 7, back: 0, turned: 14 }, { across: 7.9, back: 15.9, turned: 16 }, { across: -7.9, back: 15.9, turned: -16 }];

test("attached off its line it is eased onto it as it drives: never a jump, and then on it to the last digit", () => {
  for (const dt of [16, 50]) for (const how of OFF) {
    const { tr, car } = off(how), from = { x: car.x, y: car.y, angle: car.angle };
    assert.ok(tr.attach(car), `${how.across} ${how.back} ${how.turned}`);
    assert.ok(Math.hypot(car.x - from.x, car.y - from.y) < 1e-9 && Math.abs(car.angle - from.angle) < 1e-9, `put on its line at once: ${car.x - from.x}, ${car.y - from.y}`);
    for (let ms = 0; ms < 2000; ms += dt) { // the junction is further on
      const { x, y, angle } = car;
      tr.update(dt, CAM[0], CAM[1], 1e9, PLACE, 0);
      const moved = Math.hypot(car.x - x, car.y - y), turn = Math.abs(car.angle - angle) * 180 / Math.PI;
      assert.ok(moved <= car.speed * dt / 1000 + 1, `${dt} ms: ${moved} u at ${car.speed} u/s`);
      assert.ok(turn <= (dt > 16 ? 9 : 3), `${dt} ms: ${turn} degrees`);
      if (ms >= 1500) assert.deepEqual([car.x, car.y, car.hx, car.hy], [car.tx, car.ty, 0, 1], `${dt} ms: not on its line after ${ms}`);
    }
  }
});

test("attached and standing, halted, it does not creep; driven on it eases from there", () => {
  const { tr, car } = off(OFF[1]), at = [car.x, car.y, car.angle];
  assert.ok(tr.attach(car, true));
  for (let ms = 0; ms < 3000; ms += 16) tr.update(16, CAM[0], CAM[1], 1e9, PLACE, 0);
  assert.ok(car.halted);
  assert.deepEqual([car.x, car.y, car.angle], at);
  tr.resume(car);
  for (let ms = 0; ms < 8000; ms += 16) {
    const { x, y } = car;
    tr.update(16, CAM[0], CAM[1], 1e9, PLACE, 0);
    assert.ok(Math.hypot(car.x - x, car.y - y) <= car.speed * 0.016 + 1);
  }
  assert.equal(car.x, car.tx);
});
