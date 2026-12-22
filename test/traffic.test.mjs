import test from "node:test";
import assert from "node:assert/strict";
import { buildLanes, laneCells, DIR } from "../game/lanes.mjs";
import { createTraffic, swingMask } from "../game/traffic.mjs";
import { buildSignals } from "../game/signals.mjs";
import { carOverlaps, HIT_MIN_SPEED } from "../game/hit.mjs";
import { createSoundEvents } from "../game/sound-events.mjs";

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
  assert.ok(S.junctions.every((j) => j.approaches.length === 3 && j.cycle === 29000));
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
  const tr = createTraffic({ lanes: L, tile: T, vehicles, count: 30, seed: 2, signals: S });
  let moving = 0, frames = 0;
  for (let t = 16; t <= 300000; t += 16) {
    tr.update(16, N * T / 2, N * T / 2, 1e9, 0, t);
    if (t > 240000) for (const c of tr.cars) { frames++; if (c.speed > 20) moving++; }
  }
  assert.ok(tr.stats.breakerFires > 0, "breaker fires");
  assert.ok(moving / frames > 0.15, `moving in the last minute ${(moving / frames).toFixed(3)}`); // breakerFires > 0 is what distinguishes the fix; this only guards that traffic still flows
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
    for (let t = 0; t < 1200; t += 16) { // past him, short of braking for the junction at row 14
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
