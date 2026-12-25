// Long traffic simulations on the real city with lights: no car-car overlap, no red-light entry (a left turn obeys its
// arrow), no gridlock breaker, no car stopped inside a junction, no U-turn at a light, left turns at T junctions only,
// the outer ring lane gets cars in and out, waits under the junction's cycle + 10 s, >= 40 % of car-frames moving.
// Seeds 1-3 x 20/40 cars x 10 min take ~10 s; KINO_SIM_FULL=1 also prints the numbers.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTiled } from "../game/kit/tiled.mjs";
import { buildLanes, busways, DIR, laneRoad, laneCells } from "../game/lanes.mjs";
import { PACE } from "../game/driving.mjs";
import { carOverlaps, HIT_MIN_SPEED } from "../game/hit.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { VEHICLES } from "../game/vehicles.mjs";
import { FOV, Z_RUN, liveZ, placeRadius, keepRadius } from "../game/camera.mjs";
import { clampCamera } from "../game/kit/td-math.mjs";
import { CARRERA_30, CITY_AT, OLD, chicoAt, elDorado, joining } from "../tools/layout.mjs";
import { drawPieces } from "../tools/make_city.mjs";

const FULL = !!process.env.KINO_SIM_FULL;
const SEEDS = [1, 2, 3], COUNTS = [20, 40], SIM_MS = 10 * 60000, STEP = 16, T = 32;
const load = (rel) => loadTiled(new URL(rel, import.meta.url).href, { loadJson: async (u) => JSON.parse(readFileSync(new URL(u))), loadImage: async () => null });
const map = await load("../game/assets/city.tmj");
const { cols, rows } = map;
// the pieces of the map: a cell of the city, San Cristóbal or Chicó where it was drawn -> where it is
const { calles, cols: classes } = drawPieces(7), [CX, CY] = CITY_AT, ZY = chicoAt(calles)[1];
const city = (c, r) => ({ c: c + CX, r: r + CY }), chico = (c, r) => ({ c, r: r + ZY });
const inCity = (n) => n.c >= CX && n.c < CX + 166;
const gid = (c, r) => map.tileAt("ground", c, r)?.id;
const lanes = buildLanes(cols, rows, laneRoad(map), busways(map));
const signals = buildSignals(lanes, cols, rows, (c, r) => gid(c, r) === 3);
const nodes = lanes.nodes;
const inJ = new Uint8Array(cols * rows);
for (const j of signals.junctions) for (const x of j.cells) inJ[x.r * cols + x.c] = j.approaches.length; // 3 a T, 4 a 4-way
const CYCLE = Math.max(...signals.junctions.map((j) => j.cycle));
const CYCLE4 = signals.junctions.find((j) => j.approaches.length === 4).cycle, CYCLE_T = signals.junctions.find((j) => j.approaches.length === 3).cycle;
// the junctions of the old centre, in the same order as before the barrio, so the scenarios below stay put
const centreJ = signals.junctions.filter((j) => inCity(j.cells[0]) && j.cells[0].c <= CX + 108), barrioJ = signals.junctions.filter((j) => j.cells[0].c > CX + 108);
// the kind of junction (3 or 4 approaches) whose stop line comes first on a car's route, 0 if none in its plan
function nextJunction(c) {
  for (let p = 0; p < c.ahead.length + 2; p++) {
    const n = p === 0 ? c.from : p === 1 ? c.to : c.ahead[p - 2];
    if (signals.stopOf[n] >= 0) return signals.junctions[signals.stopOf[n] >> 2].approaches.length;
  }
  return 0;
}
// the outer lane of the ring road (counter-clockwise: west on top, south on the left, east at the bottom, north on the right)
let cMin = Infinity, cMax = -1, rMin = Infinity, rMax = -1;
for (const n of nodes) if (inCity(n) && n.r > CY && n.r <= CY + OLD.SOUTH + 1) { // the city's ring, not the hillside's streets nor Chicó's
  cMin = Math.min(cMin, n.c); cMax = Math.max(cMax, n.c); rMin = Math.min(rMin, n.r); rMax = Math.max(rMax, n.r); }
const outer = nodes.map((n) => inCity(n) && ((n.r === rMin && n.dir === 3) || (n.c === cMin && n.dir === 2) || (n.r === rMax && n.dir === 1) || (n.c === cMax && n.dir === 0)));
// does the route after stop node s turn left inside the junction it leads to? (route: from, to, then the plan)
function turnsLeft(c, s) {
  const d = nodes[s].dir;
  let inside = false, p = c.from === s ? 0 : c.to === s ? 1 : -1;
  if (p < 0) { p = c.ahead.indexOf(s) + 2; if (p < 2) return false; }
  for (p++; p < c.ahead.length + 2; p++) {
    const n = nodes[p === 1 ? c.to : c.ahead[p - 2]];
    if (inJ[n.r * cols + n.c]) inside = true; else if (inside) return false;
    if (n.dir === (d + 3) % 4) return true;
  }
  return false;
}

// camera radii as main.js computes them while Kino runs on a 2400x1080 phone
const cam = { x: 0, y: 0, w: 0, h: 0 };
const spotCells = [...[0, 8, 17, 26, 34].map((k) => centreJ[k].cells[0]), city(4, 4), barrioJ[4].cells[0], city(163, 29), // the barrio, and the ring junction of a hillside street
  chico(38, 138), chico(105, 144), // the suburb: a junction of its winding street and one of its bends
  { c: 170, r: joining(calles)[1].y + CY }, // a street that joins Chicó to the city
  { c: elDorado(classes)[0] + 3, r: CARRERA_30[0] + 1 }, // Carrera 30 at El Dorado
  { c: 214, r: 20 }]; // a bend of La Candelaria's drive
const spots = spotCells.map(({ c, r }) => {
  clampCamera(cam, c * T + 16, r * T + 16, liveZ(Z_RUN), FOV, 2400 / 1080, cols * T, rows * T);
  return [cam.x, cam.y];
});
const halfDiag = Math.hypot(cam.w, cam.h) / 2, KEEP = keepRadius(halfDiag), PLACE = placeRadius(halfDiag);
// Kino on the sidewalk cell nearest each camera spot that borders a lane, his 8 u box pressed against the curb
const lane = laneCells(lanes), isLane = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows && lane[r * cols + c] === 1;
function curbBox(c0, r0) {
  for (let R = 0; R < 20; R++) for (let r = r0 - R; r <= r0 + R; r++) for (let c = c0 - R; c <= c0 + R; c++) {
    if (Math.max(Math.abs(c - c0), Math.abs(r - r0)) !== R || c < 0 || r < 0 || c >= cols || r >= rows || isLane(c, r)) continue;
    for (const [dc, dr] of DIR) if (isLane(c + dc, r + dr)) return { x: c * T + 12 + dc * 12, y: r * T + 12 + dr * 12, w: 8, h: 8 };
  }
  throw new Error("no sidewalk near " + c0 + "," + r0);
}
const curbs = spotCells.map(({ c, r }) => curbBox(c, r));

// penetration depth of two cars' oriented bodies (separating axis test); <= 0 means apart
function depth(a, b) {
  let min = Infinity;
  const sa = Math.sin(a.angle), ca = Math.cos(a.angle), sb = Math.sin(b.angle), cb = Math.cos(b.angle);
  const axes = [[sa, -ca], [ca, sa], [sb, -cb], [cb, sb]];
  for (const [nx, ny] of axes) {
    const ra = a.vehicle.length / 2 * Math.abs(sa * nx - ca * ny) + a.vehicle.width / 2 * Math.abs(ca * nx + sa * ny);
    const rb = b.vehicle.length / 2 * Math.abs(sb * nx - cb * ny) + b.vehicle.width / 2 * Math.abs(cb * nx + sb * ny);
    min = Math.min(min, ra + rb - Math.abs((b.x - a.x) * nx + (b.y - a.y) * ny));
  }
  return min;
}

// a frame where the body turned: heading change, speed, and (on a junction cell) the body corners, 1 u in, on road cells.
// Turns off junction cells are the ring road's 4 corner bends.
const isRoad = (c, r) => (gid(c, r) === 0 || gid(c, r) === 3) && !map.tileAt("buildings", c, r);
function turnMetrics(m, c, before, mx, my, moved) {
  const sa = Math.sin(c.angle), ca = Math.cos(c.angle);
  if (moved > 0.3) m.slip = Math.max(m.slip, Math.acos(Math.min(1, (mx * sa - my * ca) / moved)) * 180 / Math.PI);
  let d = c.angle - before;
  d = Math.abs(d - 2 * Math.PI * Math.round(d / (2 * Math.PI))) * 180 / Math.PI;
  if (d <= 0.01) return;
  m.turnFrames++; m.turnRate = Math.max(m.turnRate, d); m.turnSpeed = Math.max(m.turnSpeed, c.speed);
  const l = c.vehicle.length / 2 - 2, w = c.vehicle.width / 2 - 2; // body corners pulled 2 u in: no deeper than 2 u off road
  m.roadChecks++;
  if (!inJ[Math.floor(c.y / T) * cols + Math.floor(c.x / T)]) m.cornerChecks++;
  for (const [u, v] of [[l, w], [l, -w], [-l, w], [-l, -w]]) {
    const x = c.x + sa * u + ca * v, y = c.y - ca * u + sa * v;
    if (!isRoad(Math.floor(x / T), Math.floor(y / T))) m.offRoad++;
  }
}

function simulate(seed, count) {
  const tr = createTraffic({ lanes, tile: T, vehicles: VEHICLES, count, seed, signals });
  const m = { kinoBlocked: 0, overlaps: 0, worstDepth: 0, redEntries: 0, stoppedInJunction: 0, junctionEntries: 0, bannedTurns: 0, leftTurns: 0, leftsAt4: 0, maxWait4: 0, maxWaitT: 0, ringIn: 0, ringOut: 0, snaps: 0, maxWait: 0, moving: 0, frames: 0, turnFrames: 0, turnRate: 0, slip: 0, turnSpeed: 0, offRoad: 0, roadChecks: 0, cornerChecks: 0 };
  const wait = new Float64Array(count), px = new Float64Array(count), py = new Float64Array(count), pa = new Float64Array(count);
  const pf = new Int32Array(count).fill(-1), pt = new Int32Array(count).fill(-1), pn = new Int32Array(count).fill(-1);
  const lastTo = new Int32Array(count), ref = new Int32Array(count).fill(-1), front = new Float64Array(count), dir = new Int8Array(count).fill(-1), was = new Uint8Array(count);
  const per = SIM_MS / spots.length, drop = new Float64Array(count);
  for (let t = 0; t < SIM_MS; t += STEP) {
    const [x, y] = spots[Math.floor(t / per)];
    tr.setObstacle(curbs[Math.floor(t / per)]);
    tr.update(STEP, x, y, KEEP, PLACE, t + STEP);
    const now = t + STEP;
    for (let i = 0; i < count; i++) {
      const c = tr.cars[i];
      // a car taken off and placed again in one frame is a jump too: it moved farther than its speed allows, backwards, or
      // its route does not continue the last one
      const mx = c.x - px[i], my = c.y - py[i], moved = Math.hypot(mx, my), back = mx * Math.sin(pa[i]) - my * Math.cos(pa[i]) < 0;
      const jumped = !c.placed || moved > Math.max(drop[i], c.speed) * STEP / 1000 + 0.5 || back || (c.from !== pf[i] && c.from !== pt[i] && c.from !== pn[i]);
      px[i] = c.x; py[i] = c.y; pf[i] = c.from; pt[i] = c.to; pn[i] = c.ahead[0];
      if (jumped) { drop[i] = c.speed; wait[i] = 0; ref[i] = -1; dir[i] = -1; was[i] = 1; pa[i] = c.angle; if (!c.placed) continue; }
      else turnMetrics(m, c, pa[i], mx, my, moved);
      pa[i] = c.angle;
      m.frames++;
      if (c.blockedByKino) m.kinoBlocked++;
      if (drop[i] - c.speed > 400 * STEP / 1000 + 1e-6) m.snaps++;
      drop[i] = c.speed;
      if (c.speed > 20) { m.moving++; wait[i] = 0; } else {
        m.maxWait = Math.max(m.maxWait, wait[i] += STEP);
        const k = nextJunction(c);
        if (k === 4) m.maxWait4 = Math.max(m.maxWait4, wait[i]); else if (k === 3) m.maxWaitT = Math.max(m.maxWaitT, wait[i]);
      }
      const at = (k) => inJ[Math.floor((c.y + c.hy * k) / T) * cols + Math.floor((c.x + c.hx * k) / T)];
      const here = at(0), half = c.vehicle.length / 2 - 2; // 2 u in from the ends: the stop line is the junction edge
      if (c.speed <= 20 && (here || at(half) || at(-half))) m.stoppedInJunction++; // centre, nose or tail on a junction cell // same threshold as waiting / moving
      if (here && !was[i]) m.junctionEntries++;
      was[i] = here;
      // a U-turn (the lane we head for reverses) or a left turn (it swings counter-clockwise) while on a junction cell
      const d = nodes[c.to].dir;
      if (dir[i] >= 0 && d === (dir[i] + 2) % 4 && here) m.bannedTurns++;
      if (dir[i] >= 0 && d === (dir[i] + 3) % 4 && here) { m.leftTurns++; if (here === 4) m.leftsAt4++; }
      dir[i] = d;
      if (!jumped && c.to !== lastTo[i]) { if (outer[c.to] && !outer[lastTo[i]]) m.ringIn++; if (!outer[c.to] && outer[lastTo[i]]) { m.ringOut++; } }
      lastTo[i] = c.to;
      // red entry, measured here independently of the traffic module: the front crosses the stop line on red
      if (signals.stopOf[c.to] >= 0 && c.to !== ref[i]) { ref[i] = c.to; front[i] = -Infinity; }
      if (ref[i] >= 0) {
        const s = nodes[ref[i]], [dx, dy] = DIR[s.dir];
        const lx = s.c * T + 16 + dx * 16, ly = s.r * T + 16 + dy * 16;
        const f = (c.x + c.hx * c.vehicle.length / 2 - lx) * dx + (c.y + c.hy * c.vehicle.length / 2 - ly) * dy;
        if (front[i] <= 0 && f > 0 && (turnsLeft(c, ref[i]) ? signals.leftStateOf : signals.stateOf)(ref[i], now) === 2) m.redEntries++;
        front[i] = f;
        if (f > 2 * T) ref[i] = -1;
      }
    }
    for (let i = 0; i < count; i++) {
      const a = tr.cars[i];
      if (!a.placed) continue;
      for (let j = i + 1; j < count; j++) {
        const b = tr.cars[j];
        if (!b.placed || Math.abs(a.x - b.x) > 90 || Math.abs(a.y - b.y) > 90) continue;
        const d = depth(a, b);
        if (d > 2) { m.overlaps++; m.worstDepth = Math.max(m.worstDepth, d); }
      }
    }
  }
  m.movingFraction = m.moving / m.frames;
  m.breakerFires = tr.stats.breakerFires;
  m.statsRedEntries = tr.stats.redEntries;
  return m;
}

for (const seed of SEEDS) for (const count of COUNTS) {
  test(`real city, seed ${seed}, ${count} cars, 10 min: no overlap, no red entry, no jam`, () => {
    const m = simulate(seed, count);
    if (FULL) console.log(`seed ${seed} cars ${count}`, JSON.stringify({ ...m, movingFraction: +m.movingFraction.toFixed(3) }));
    assert.equal(m.kinoBlocked, 0, "car-frames stopped by Kino on the sidewalk");
    assert.equal(m.overlaps, 0, `overlap frames ${m.overlaps}, worst depth ${m.worstDepth.toFixed(1)}`);
    assert.equal(m.redEntries, 0, "red entries (measured)");
    assert.equal(m.statsRedEntries, 0, "red entries (stats)");
    assert.equal(m.breakerFires, 0, "breaker fires");
    assert.equal(m.stoppedInJunction, 0, "car-frames stopped inside a junction");
    assert.equal(m.snaps, 0, "frames where speed dropped faster than the brake");
    assert.equal(m.bannedTurns, 0, "U-turns at signalled junctions");
    assert.ok(m.leftTurns > m.leftsAt4, "left turns on T arrows");
    assert.equal(m.leftsAt4, 0, "left turns at 4-way junctions");
    assert.ok(m.ringIn > 0 && m.ringOut > 0, `outer ring lane entered ${m.ringIn}, left ${m.ringOut}`);
    assert.ok(m.junctionEntries >= 500 * PACE, `junction entries ${m.junctionEntries}`); // 472 to 507 (20 cars) measured
    assert.ok(m.maxWait < CYCLE + 10000, `max wait ${m.maxWait} ms`);
    assert.ok(m.maxWait4 < CYCLE4 + 10000, `max wait before a 4-way ${m.maxWait4} ms`);
    assert.ok(m.maxWaitT < CYCLE_T + 10000, `max wait before a T ${m.maxWaitT} ms`);
    assert.ok(m.movingFraction >= 0.4, `moving ${m.movingFraction.toFixed(3)}`);
    assert.ok(m.turnFrames >= 1000, `turning frames ${m.turnFrames}`);
    assert.ok(m.turnRate <= 8, `heading change ${m.turnRate.toFixed(1)} deg/frame`);
    assert.ok(m.slip <= 15, `body off travel ${m.slip.toFixed(1)} deg`);
    assert.ok(m.turnSpeed <= 70, `speed while turning ${m.turnSpeed.toFixed(1)}`);
    assert.ok(m.roadChecks >= 1000, `junction turn frames checked ${m.roadChecks}`);
    assert.ok(m.cornerChecks >= 20, `ring corner turn frames ${m.cornerChecks}`);
    assert.equal(m.offRoad, 0, "body corners off road while turning in a junction");
  });
}

// no left turns for buses, so the outer lane was a trap; since the hillside streets a right turn on the east side leaves it
// A bus never turns left at a light, so the outer ring lane is a trap unless a right turn leads off it. By the graph, not by
// waiting for one to turn: it happens about once in ten minutes at one junction.
test("a bus on the outer ring lane can always leave it, and from every lane of the map it can reach the city and come back", () => {
  const cell = (n) => nodes[n].r * cols + nodes[n].c;
  const moves = (n) => nodes[n].next.flatMap((m) => (inJ[cell(m)] ? [0, 1].map((k) => signals.exitOf(m, k)).filter((x) => x >= 0) : [m]));
  const back = nodes.map(() => []);
  for (let n = 0; n < nodes.length; n++) if (!inJ[cell(n)]) for (const m of moves(n)) back[m].push(n);
  const free = new Uint8Array(nodes.length), todo = [];
  for (let n = 0; n < nodes.length; n++) if (!inJ[cell(n)] && !outer[n] && back[n].some((b) => outer[b]) && cell(back[n].find((b) => outer[b])) !== cell(n)) { free[n] = 1; todo.push(n); }
  assert.ok(todo.length > 0, "no way off the outer lane");
  while (todo.length) for (const b of back[todo.pop()]) if (!free[b]) { free[b] = 1; todo.push(b); }
  for (let n = 0; n < nodes.length; n++) if (outer[n] && !inJ[cell(n)]) assert.ok(free[n], `trapped at ${nodes[n].c},${nodes[n].r}`);
  // off a junction a bend's turn is followed by its way on: one turn per cell
  const out = nodes.map((n, i) => (inJ[cell(i)] ? [] : moves(i).flatMap((m) => (cell(m) === cell(i) ? nodes[m].next.filter((x) => nodes[x].dir === nodes[m].dir) : [m])))), inn = nodes.map(() => []);
  out.forEach((xs, i) => xs.forEach((x) => inn[x].push(i)));
  const main = nodes.findIndex((n, i) => inCity(n) && n.c === CX + 56 && !inJ[cell(i)] && inn[i].length);
  for (const [adj, what] of [[inn, "cannot get to the city"], [out, "is never reached from it"]]) {
    const got = new Set([main]);
    for (const i of got) for (const j of adj[i]) got.add(j);
    for (let n = 0; n < nodes.length; n++) if (!inJ[cell(n)] && inn[n].length) assert.ok(got.has(n), `a bus at ${nodes[n].c},${nodes[n].r} dir ${nodes[n].dir} ${what}`);
  }
});

// the ring road's corner bends, one of the suburb street's, one of the hillside's and one of La Candelaria's: cells outside junctions where a link changes direction.
// One interior bend keeps the run short; they are all alike.
const corners = new Map();
const box = ({ c, r }, w = 2) => (n) => n.c >= c && n.c < c + w && n.r >= r && n.r < r + 2;
const ringCell = (n) => [[3, 3], [163, 3], [3, OLD.SOUTH], [163, OLD.SOUTH]].some(([c, r]) => box(city(c, r))(n)), sample = (n) => box(chico(62, 124))(n) || box(city(212, 10), 1)(n) || box({ c: 214, r: 20 }, 1)(n);
for (const n of nodes) if (!inJ[n.r * cols + n.c] && (ringCell(n) || sample(n)) && n.next.some((j) => nodes[j].dir !== n.dir)) corners.set(n.r * cols + n.c, { c: n.c, r: n.r });

// dense fleet with the camera parked on a corner: a bend allows one turn per cell, so no 2-cycle phantom turn jams it
test("ring corners, a suburb bend, a hillside one and one of La Candelaria: 30 cars, camera on each, no breaker, no overlap, no snap, slow and smooth turns", () => {
  assert.ok(corners.size > 4, `ring corner cells ${corners.size}`);
  const count = 30, ms = 3 * 60000, tot = { fires: 0, overlaps: 0, snaps: 0, turnSpeed: 0, turnRate: 0, turnFrames: 0, worst: 0 };
  for (const { c: cc, r: rr } of corners.values()) {
    const tr = createTraffic({ lanes, tile: T, vehicles: VEHICLES, count, seed: 1, signals });
    const px = new Float64Array(count), py = new Float64Array(count), pa = new Float64Array(count), pv = new Float64Array(count), was = new Uint8Array(count);
    for (let t = 0; t < ms; t += STEP) {
      tr.update(STEP, cc * T + 16, rr * T + 16, 700, 400, t + STEP);
      for (let i = 0; i < count; i++) {
        const a = tr.cars[i];
        if (!a.placed) { was[i] = 0; continue; }
        const moved = Math.hypot(a.x - px[i], a.y - py[i]);
        if (was[i] && moved <= Math.max(pv[i], a.speed) * STEP / 1000 + 0.5) { // a placement jump is not a turn
          if (pv[i] - a.speed > 400 * STEP / 1000 + 1e-6) tot.snaps++;
          let d = a.angle - pa[i]; d = Math.abs(d - 2 * Math.PI * Math.round(d / (2 * Math.PI))) * 180 / Math.PI;
          if (d > 0.01) { tot.turnFrames++; tot.turnRate = Math.max(tot.turnRate, d); tot.turnSpeed = Math.max(tot.turnSpeed, a.speed); }
        }
        was[i] = 1; pv[i] = a.speed; pa[i] = a.angle; px[i] = a.x; py[i] = a.y;
        for (let j = i + 1; j < count; j++) {
          const b = tr.cars[j];
          if (b.placed && Math.abs(a.x - b.x) < 90 && Math.abs(a.y - b.y) < 90 && depth(a, b) > 2) tot.overlaps++;
        }
      }
    }
    if (FULL) console.log("corner", cc, rr, tr.stats.breakerFires);
    tot.worst = Math.max(tot.worst, tr.stats.breakerFires);
    tot.fires += tr.stats.breakerFires;
  }
  if (FULL) console.log("corners", corners.size, JSON.stringify(tot));
  assert.equal(tot.fires, 0, `breaker fires (worst corner ${tot.worst})`);
  assert.equal(tot.overlaps, 0, "overlap frames");
  assert.equal(tot.snaps, 0, "speed drops faster than the brake");
  assert.ok(tot.turnFrames > 0);
  assert.ok(tot.turnSpeed <= 70, `turn speed ${tot.turnSpeed.toFixed(1)}`);
  assert.ok(tot.turnRate <= 8, `heading change ${tot.turnRate.toFixed(1)} deg/frame`);
});

// portrait phone (1080x2400): the placement ring must clear the visible rect and still hold the fleet
test("portrait screen: no car is placed inside the view, and the fleet stays mostly placed", () => {
  const pc = { x: 0, y: 0, w: 0, h: 0 }, count = 20;
  const [sx, sy] = [centreJ[17].cells[0].c * T + 16, centreJ[17].cells[0].r * T + 16];
  clampCamera(pc, sx, sy, liveZ(Z_RUN), FOV, 1080 / 2400, cols * T, rows * T);
  const hd = Math.hypot(pc.w, pc.h) / 2;
  let placements = 0, inView = 0, placedSum = 0, frames = 0;
  // Six fleets: how many are about hangs on the luck of one (11.9 to 14.4 of 20 before trucks and motorbikes were in it); of six, 13.4 to 14.1.
  for (let seed = 1; seed <= 6; seed++) for (let t = 0, tr = createTraffic({ lanes, tile: T, vehicles: VEHICLES, count, seed, signals }), was = new Uint8Array(count); t < 60000; t += STEP) {
    tr.update(STEP, pc.x, pc.y, keepRadius(hd), placeRadius(hd), t);
    let n = 0;
    for (let i = 0; i < count; i++) {
      const c = tr.cars[i];
      if (c.placed) n++;
      if (c.placed && !was[i]) {
        placements++;
        const r = Math.hypot(c.vehicle.length, c.vehicle.width) / 2;
        if (Math.abs(c.x - pc.x) < pc.w / 2 + r && Math.abs(c.y - pc.y) < pc.h / 2 + r) inView++;
      }
      was[i] = c.placed ? 1 : 0;
    }
    if (t >= 10000) { placedSum += n; frames++; }
  }
  assert.ok(placements > 0);
  assert.equal(inView, 0, "placements inside the visible rect");
  assert.ok(placedSum / frames >= 0.65 * count, `mean placed ${(placedSum / frames).toFixed(1)}`);
});

// The city, and two by two copies of it with the camera in the first: as many cars, although it has four times the nodes.
test("the fleet round the camera does not depend on how big the city is", () => {
  const four = (f) => (c, r) => c >= 0 && r >= 0 && c < cols * 2 && r < rows * 2 && f(c % cols, r % rows), big = buildLanes(cols * 2, rows * 2, four(laneRoad(map)), [0, cols].flatMap((x) => [0, rows].flatMap((y) => busways(map).map((b) => ({ ...b, x: b.x + x, y: b.y + y })))));
  const cities = [{ lanes, signals }, { lanes: big, signals: buildSignals(big, cols * 2, rows * 2, four((c, r) => gid(c, r) === 3)) }], view = { x: 0, y: 0, w: 0, h: 0 };
  assert.ok(big.nodes.length > 3.9 * nodes.length);
  for (const [aspect, count] of [[1080 / 2400, 20], [2400 / 1080, 40]]) {
    const mean = cities.map((city) => {
      let sum = 0, frames = 0;
      for (let k = 0; k < 6; k++) {
        const { c, r } = signals.junctions[Math.floor((k + 0.5) * signals.junctions.length / 6)].cells[0];
        clampCamera(view, c * T + 16, r * T + 16, liveZ(Z_RUN), FOV, aspect, cols * T, rows * T);
        const half = Math.hypot(view.w, view.h) / 2, tr = createTraffic({ ...city, tile: T, vehicles: VEHICLES, count, seed: k + 1 });
        for (let t = 0; t < 45000; t += STEP) {
          tr.update(STEP, view.x, view.y, keepRadius(half), placeRadius(half), t);
          if (t >= 10000) { frames++; for (const car of tr.cars) if (car.placed) sum++; }
        }
      }
      return sum / frames;
    });
    if (FULL) console.log(`fleet of ${count}: ${mean.map((x) => x.toFixed(2))}`);
    assert.ok(Math.abs(mean[0] - mean[1]) <= 0.04 * count, `${count} cars: ${mean[0].toFixed(2)} placed, ${mean[1].toFixed(2)} in the big city`);
  }
});

// Kino stands in a lane for a minute (mid-block before a light, and inside a junction), then walks off: cars stop for him
// (none touches him), nothing overlaps, the breaker never fires, and traffic recovers once he is gone.
function kinoCaused(tr, c) {
  for (let g = 0; g <= tr.cars.length && c; g++) {
    if (c.blockedByKino) return true;
    const j = c.blk >= 0 ? c.blk : c.lead;
    c = j >= 0 ? tr.cars[j] : null;
  }
  return false;
}
const upstream = (n, k) => { for (let g = 0; g < k; g++) n = nodes[n].prev.find((p) => nodes[p].dir === nodes[n].dir) ?? n; return n; };
const standSpots = [
  { name: "mid-block", node: upstream(centreJ[8].approaches[0].stopNodes[0], 3), seed: 2 }, // one with which a car comes by
  { name: "junction", cell: centreJ[17].cells[0], seed: 1 },
];
for (const spot of standSpots) {
  test(`kino stands in a lane (${spot.name}) for a minute: cars stop for him, no overlap, no breaker, traffic recovers`, () => {
    const { c, r } = spot.cell ?? nodes[spot.node];
    if (spot.cell) assert.ok(inJ[r * cols + c], "Kino stands on a junction cell");
    else assert.ok(isLane(c, r) && !inJ[r * cols + c], "Kino stands on a plain lane cell");
    const kino = { x: c * T + 12, y: r * T + 12, w: 8, h: 8 }, count = 30;
    clampCamera(cam, c * T + 16, r * T + 16, liveZ(Z_RUN), FOV, 2400 / 1080, cols * T, rows * T);
    const tr = createTraffic({ lanes, tile: T, vehicles: VEHICLES, count, seed: spot.seed, signals });
    const wait = new Float64Array(count), m = { blocked: 0, touches: 0, hits: 0, overlaps: 0, stoppedInJunction: 0, kinoWaitsInJunction: 0, maxWaitAfter: 0, moving: 0, frames: 0, longestBlock: 0 };
    const ON = 20000, OFF = 80000, END = 200000;
    for (let t = 0; t < END; t += STEP) {
      const here = t >= ON && t < OFF;
      tr.setObstacle(here ? kino : null);
      tr.update(STEP, cam.x, cam.y, KEEP, PLACE, t + STEP);
      for (let i = 0; i < count; i++) {
        const a = tr.cars[i];
        if (!a.placed) { wait[i] = 0; continue; }
        if (a.blockedByKino) { m.blocked++; m.longestBlock = Math.max(m.longestBlock, a.kinoMs); }
        if (here && carOverlaps(a, kino)) { m.touches++; if (a.speed >= HIT_MIN_SPEED) m.hits++; }
        wait[i] = a.speed > 20 ? 0 : wait[i] + STEP;
        if (t >= OFF) { m.maxWaitAfter = Math.max(m.maxWaitAfter, t - OFF < wait[i] ? t - OFF : wait[i]); } // waits counted from when he leaves
        if (t >= END - 60000) { m.frames++; if (a.speed > 20) m.moving++; }
        const at = (k) => inJ[Math.floor((a.y + a.hy * k) / T) * cols + Math.floor((a.x + a.hx * k) / T)], h = a.vehicle.length / 2 - 2;
        if (a.speed <= 20 && (at(0) || at(h) || at(-h))) { if (kinoCaused(tr, a)) m.kinoWaitsInJunction++; else m.stoppedInJunction++; }
        for (let j = i + 1; j < count; j++) {
          const b = tr.cars[j];
          if (b.placed && Math.abs(a.x - b.x) < 90 && Math.abs(a.y - b.y) < 90 && depth(a, b) > 2) m.overlaps++;
        }
      }
    }
    m.breakerFires = tr.stats.breakerFires; m.movingFraction = +(m.moving / m.frames).toFixed(3);
    if (FULL) console.log("kino", spot.name, JSON.stringify(m));
    assert.ok(m.longestBlock >= 30000, `a car waited for him (longest ${m.longestBlock} ms)`);
    assert.equal(m.hits, 0, `hits (touches ${m.touches})`);
    assert.equal(m.overlaps, 0, "car overlap frames");
    assert.equal(m.breakerFires, 0, "breaker fires");
    assert.equal(m.stoppedInJunction, 0, "car-frames stopped in a junction not caused by Kino");
    assert.ok(m.maxWaitAfter < CYCLE + 10000, `longest wait after he left ${m.maxWaitAfter} ms`);
    // As much as if he had never stood there, over 20 seeds: in the junction 0.376 to 0.421 with him and 0.363 to 0.434 without, 0.404 on average
    // both; mid-block 0.433 to 0.483 and 0.419 to 0.485.
    assert.ok(m.movingFraction >= 0.35, `moving in the last minute ${m.movingFraction}`);
  });
}

// --- vehicles stopped in a lane (setParked) ---
// Where they stand comes from the lane graph, so the map may change. For a node on a straight street: the plain cells behind it
// and ahead of it up to the stop line, and whether the lane beside is the oncoming one or, on an avenue, the middle strip.
const mulberry = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const isPlain = (i) => i >= 0 && !inJ[nodes[i].r * cols + nodes[i].c] && nodes[i].next.length === 1 && nodes[i].prev.length === 1 && nodes[nodes[i].next[0]].dir === nodes[i].dir && nodes[nodes[i].prev[0]].dir === nodes[i].dir;
const along = nodes.map((n, i) => {
  if (!isPlain(i)) return null;
  const [dx, dy] = DIR[n.dir], [lx, ly] = DIR[(n.dir + 3) % 4], back = (n.dir + 2) % 4;
  let behind = 0, ahead = 0, bend = false;
  for (; behind < 14; behind++) { const m = lanes.at(n.c - dx * (behind + 1), n.r - dy * (behind + 1), n.dir); if (!isPlain(m)) { bend ||= m >= 0 && !inJ[nodes[m].r * cols + nodes[m].c]; break; } }
  for (; ahead < 14; ahead++) { const m = lanes.at(n.c + dx * (ahead + 1), n.r + dy * (ahead + 1), n.dir); if (signals.stopOf[i] >= 0) break; if (!isPlain(m)) { bend ||= m >= 0 && !inJ[nodes[m].r * cols + nodes[m].c]; break; } if (signals.stopOf[m] >= 0) { ahead++; break; } }
  return { behind, ahead, bend, beside: lanes.at(n.c + lx, n.r + ly, back) >= 0 ? "lane" : lanes.at(n.c + 2 * lx, n.r + 2 * ly, back) >= 0 ? "strip" : "" };
});
const KINDS = [
  (a) => a.beside === "lane" && a.behind >= 6 && a.ahead >= 6, // room to go round it
  (a) => a.beside === "strip",
  (a) => !a.bend && Math.min(a.behind, a.ahead) < 5 && a.behind >= 3 && a.ahead >= 1, // too near a junction
  (a) => a.bend && Math.min(a.behind, a.ahead) < 3,
];
const parkedAt = (i) => ({ x: nodes[i].c * T + 16, y: nodes[i].r * T + 16, w: 48, h: 26, angle: nodes[i].dir * Math.PI / 2, kind: "car" });
const asCar = (p) => ({ x: p.x, y: p.y, angle: p.angle, vehicle: { length: p.w, width: p.h } });
const apartBy = (i, j) => Math.hypot(nodes[i].c - nodes[j].c, nodes[i].r - nodes[j].r);
// 4 places for the camera, 3 parked cars round each: one with room, two of other kinds in turn (or with room, if there are none)
function parkedPlaces(seed) {
  const rnd = mulberry(seed * 977), list = [], places = [];
  const pick = (ok) => { const from = Math.floor(rnd() * nodes.length); for (let k = 0; k < nodes.length; k++) { const i = (from + k * 7919) % nodes.length; if (along[i] && ok(i) && list.every((j) => apartBy(i, j) > 12)) return i; } return -1; };
  for (let p = 0; p < 4; p++) {
    const a = pick((i) => KINDS[0](along[i]) && nodes[i].c > 20 && nodes[i].r > 12 && nodes[i].c < cols - 20 && nodes[i].r < rows - 12), near = (kind) => pick((i) => KINDS[kind](along[i]) && apartBy(i, a) < 20);
    list.push(a); places.push(nodes[a]);
    for (const k of [seed + p, seed + p + 1]) { const n = near(1 + k % 3), i = n >= 0 ? n : near(0); if (i >= 0) list.push(i); }
  }
  return { places, list, rnd };
}
// Can the thing at node i be passed at all? Not with another one near on the same street.
const passable = (i, list) => KINDS[0](along[i]) && list.every((j) => j === i || (nodes[j].dir - nodes[i].dir) % 2 || apartBy(i, j) > 12);
const thingAhead = (c, list) => list.find((i) => { const dx = nodes[i].c * T + 16 - c.tx, dy = nodes[i].r * T + 16 - c.ty, a = dx * c.ux + dy * c.uy; return Math.abs(dy * c.ux - dx * c.uy) < 8 && a > 0 && a < c.vehicle.length / 2 + 24 + 28; });
// is car c held up, through those before it, by one that cannot pass the thing in front of it (a bus, or no room there)?
function stuckFor(tr, c, list) {
  for (let g = 0; g <= tr.cars.length && c; g++) {
    if (c.behind && c.go < 0) { const i = thingAhead(c, list); return c.vehicle.kind === "heavy" || i === undefined || !passable(i, list); }
    const j = c.blk >= 0 ? c.blk : c.lead;
    c = j >= 0 ? tr.cars[j] : null;
  }
  return false;
}
function simulateParked(seed, { count = 30, ms = SIM_MS, changeMs = 0 }) {
  const { places, list: at, rnd } = parkedPlaces(seed), tr = createTraffic({ lanes, tile: T, vehicles: VEHICLES, count, seed, signals }), DT = 1000 / 60;
  let list = at, bodies = list.map((i) => asCar(parkedAt(i)));
  tr.setParked(list.map(parkedAt));
  const m = { things: list.length, rounds: 0, longest: 0, held: 0, overlaps: 0, onThing: 0, stoppedInJunction: 0, snaps: 0, turnRate: 0, speedOut: 0, offRoad: 0, moving: 0, frames: 0, leftHalfway: 0, came: 0 };
  const x = new Float64Array(count), y = new Float64Array(count), v = new Float64Array(count), a0 = new Float64Array(count), was = new Uint8Array(count), first = new Int32Array(count).fill(-1), since = new Float64Array(count), held = new Float64Array(count);
  for (let t = DT, next = changeMs || Infinity; t <= ms; t += DT) {
    const at = places[Math.min(3, Math.floor(t / ms * 4))];
    clampCamera(cam, at.c * T + 16, at.r * T + 16, liveZ(Z_RUN), FOV, 2400 / 1080, cols * T, rows * T);
    tr.update(DT, cam.x, cam.y, KEEP, PLACE, t);
    for (let i = 0; i < count; i++) {
      const c = tr.cars[i], same = c.placed && Math.hypot(c.x - x[i], c.y - y[i]) <= Math.max(v[i], c.speed) * DT / 1000 * 1.3 + 0.5;
      if (same) {
        if (v[i] - c.speed > 400 * DT / 1000 + 1e-6) m.snaps++;
        const d = c.angle - a0[i];
        m.turnRate = Math.max(m.turnRate, Math.abs(d - 2 * Math.PI * Math.round(d / (2 * Math.PI))) * 180 / Math.PI);
      }
      x[i] = c.x; y[i] = c.y; v[i] = c.speed; a0[i] = c.angle;
      if (!c.placed) { was[i] = 0; first[i] = -1; continue; }
      m.frames++; if (c.speed > 20) m.moving++;
      const out = !c.arc && Math.abs(c.x - c.tx) + Math.abs(c.y - c.ty) > 8;
      if (out) { if (!was[i]) m.rounds++; m.speedOut = Math.max(m.speedOut, c.speed); if (inJ[Math.floor(c.y / T) * cols + Math.floor(c.x / T)] || !isRoad(Math.floor(c.x / T), Math.floor(c.y / T))) m.offRoad++; }
      was[i] = out;
      m.held = Math.max(m.held, held[i] = c.go >= 0 ? held[i] + DT : 0); // the cells of both lanes
      // how long the first in line waits behind one it can pass, but for what keeps the way shut for good
      const ahead = c.speed < 20 && !out && c.vehicle.kind !== "heavy" ? thingAhead(c, list) ?? -1 : -1;
      if (!same || ahead !== first[i]) { first[i] = ahead; since[i] = 0; }
      if (ahead >= 0 && passable(ahead, list) && !tr.cars.some((o) => o !== c && o.placed && o.speed < 20 && Math.hypot(o.tx - c.tx, o.ty - c.ty) < 12 * T && stuckFor(tr, o, list))) m.longest = Math.max(m.longest, since[i] += DT);
      const on = (k) => inJ[Math.floor((c.y + c.hy * k) / T) * cols + Math.floor((c.x + c.hx * k) / T)], h = c.vehicle.length / 2 - 2;
      if (c.speed <= 20 && (on(0) || on(h) || on(-h))) m.stoppedInJunction++;
      for (const b of bodies) if (Math.abs(c.x - b.x) < 90 && Math.abs(c.y - b.y) < 90 && depth(c, b) > 0) m.onThing++;
      for (let j = i + 1; j < count; j++) { const b = tr.cars[j]; if (b.placed && Math.abs(c.x - b.x) < 90 && Math.abs(c.y - b.y) < 90 && depth(c, b) > 2) m.overlaps++; }
    }
    if (t < next) continue;
    // one leaves, if possible the one somebody is going round, and one comes where no car is near
    next += changeMs;
    const busy = list.findIndex((i) => tr.cars.some((c, k) => was[k] && Math.hypot(c.x - nodes[i].c * T - 16, c.y - nodes[i].r * T - 16) < 60)), gone = busy >= 0 ? busy : Math.floor(rnd() * list.length);
    if (busy >= 0) m.leftHalfway++;
    list = list.filter((_, k) => k !== gone);
    const free = nodes.flatMap((n, i) => (Math.hypot(n.c - at.c, n.r - at.r) <= 18 && along[i] && KINDS.some((ok) => ok(along[i])) && list.every((j) => apartBy(i, j) >= 4)
      // nor where one that is in a junction by now, or as good as, would have no room left behind it
      && !tr.cars.some((c) => c.placed && Math.hypot(c.x - n.c * T - 16, c.y - n.r * T - 16) < ([c.to, c.ahead[0], c.ahead[1]].some((n) => inJ[nodes[n].r * cols + nodes[n].c]) ? 230 : 130)) ? [i] : []));
    if (free.length) { list.push(free[Math.floor(rnd() * free.length)]); m.came++; }
    bodies = list.map((i) => asCar(parkedAt(i)));
    tr.setParked(list.map(parkedAt));
  }
  return { ...m, moving: m.moving / m.frames, redEntries: tr.stats.redEntries, breakerFires: tr.stats.breakerFires };
}
function checkParked(m) {
  assert.equal(m.overlaps, 0, "two cars overlap");
  assert.equal(m.onThing, 0, "a car on a parked one");
  assert.equal(m.redEntries, 0, "red entries");
  assert.equal(m.breakerFires, 0, "breaker fires");
  assert.equal(m.stoppedInJunction, 0, "car-frames stopped inside a junction");
  assert.equal(m.snaps, 0, "speed dropped faster than the brake");
  assert.equal(m.offRoad, 0, "went round over a junction or off the road");
  assert.ok(m.turnRate <= 8, `heading change ${m.turnRate.toFixed(1)} deg/frame`);
  assert.ok(m.speedOut <= 71, `speed on the way round ${m.speedOut.toFixed(1)}`);
  assert.ok(m.longest <= 60000, `the first in line waited ${m.longest} ms`);
  assert.ok(m.moving >= 0.35, `moving ${m.moving.toFixed(3)}`);
}
// Over seeds 1 to 50 none fails here.
for (const seed of [1, 2, 3, 4, 5]) {
  test(`real city, seed ${seed}, 12 parked in the lanes, 10 min: cars go round them, no overlap, no red entry, no jam`, () => {
    const m = simulateParked(seed, {});
    if (FULL) console.log(`parked, seed ${seed}`, JSON.stringify(m));
    checkParked(m);
    assert.ok(m.held > 2000 && m.held <= 4500, `both lanes held for ${m.held} ms`); // nobody stops on the way
    assert.ok(m.things >= 10 && m.rounds >= 15, `${m.rounds} went round ${m.things}`);
  });
}
function comeAndGo(seeds) {
  let halfway = 0, rounds = 0;
  for (const seed of seeds) {
    const m = simulateParked(seed, { ms: 5 * 60000, changeMs: 6000 });
    if (FULL) console.log(`come and go, seed ${seed}`, JSON.stringify(m));
    checkParked(m);
    assert.ok(m.came >= 25, `${m.came} came`);
    halfway += m.leftHalfway; rounds += m.rounds;
  }
  assert.ok(halfway >= 5 && rounds >= 15, `${halfway} left halfway, ${rounds} went round`);
}
test("real city: parked cars that come and go every 6 s, also while somebody goes round them", () => comeAndGo([6, 7, 9]));
// Of seeds 1 to 106 these five failed once, each with a car that stopped inside a junction.
test("the same with the seeds that once failed", () => comeAndGo([8, 42, 67, 81, 96]));

// --- cars told to stop (halt) at random, up to four at once, some with Kino in front of them, for 5 to 60 s; then they drive on
// (resume) or are taken off (remove). In the last minutes nobody is stopped any more: what they held up must have cleared. ---
function simulateHalts(seed, { count = 30, ms = 6 * 60000, stop = true, dt = 1000 / 60 }) {
  const rnd = mulberry(seed * 313), js = signals.junctions, tr = createTraffic({ lanes, tile: T, vehicles: VEHICLES, count, seed, signals }), { c: jc, r: jr } = js[Math.floor(rnd() * js.length)].cells[0];
  const m = { halts: 0, stood: 0, badly: 0, rounds: 0, removed: 0, overlaps: 0, worst: 0, snaps: 0, moved: 0, lateWait: 0, slowToStand: 0 };
  const x = new Float64Array(count), y = new Float64Array(count), v = new Float64Array(count), was = new Uint8Array(count), wait = new Float64Array(count), until = new Float64Array(count), asked = new Float64Array(count), kino = { x: 0, y: 0, w: 8, h: 8 };
  clampCamera(cam, jc * T + 16, jr * T + 16, liveZ(Z_RUN), FOV, 2400 / 1080, cols * T, rows * T);
  const QUIET = ms - 2 * 60000;
  let next = 5000, kinoUntil = 0;
  for (let t = dt; t <= ms; t += dt) {
    if (stop && t > next && t < QUIET && tr.cars.filter((c) => c.halted || c.halting).length < 4) {
      next = t + 2000 + rnd() * 8000;
      const all = tr.cars.filter((c) => c.placed && !c.halted && !c.halting), roomy = all.filter((c) => along[c.to] && KINDS[0](along[c.to])), near = rnd() < 0.5 && roomy.length ? roomy : all, c = near[Math.floor(rnd() * near.length)]; // half of them where there is room to go round
      if (c) { const i = tr.cars.indexOf(c); tr.halt(c); m.halts++; asked[i] = t; until[i] = Math.min(t + 5000 + rnd() * 55000, QUIET); if (rnd() < 0.4) { kino.x = c.x + c.hx * (c.vehicle.length / 2 + 30) - 4; kino.y = c.y + c.hy * (c.vehicle.length / 2 + 30) - 4; tr.setObstacle(kino); kinoUntil = t + 4000; } }
    }
    if (kinoUntil && t > kinoUntil) { tr.setObstacle(null); kinoUntil = 0; }
    tr.update(dt, cam.x, cam.y, KEEP, PLACE, t);
    for (let i = 0; i < count; i++) {
      const c = tr.cars[i], same = c.placed && Math.hypot(c.x - x[i], c.y - y[i]) <= Math.max(v[i], c.speed) * dt / 1000 * 1.3 + 0.5;
      if (same) { m.moved += Math.hypot(c.x - x[i], c.y - y[i]); if (v[i] - c.speed > 400 * dt / 1000 + 1e-6 && !(c.halted && v[i] < 5)) m.snaps++; }
      x[i] = c.x; y[i] = c.y; v[i] = c.speed;
      wait[i] = same && c.speed < 5 ? wait[i] + dt : 0;
      if (t > QUIET + 60000) { m.lateWait = Math.max(m.lateWait, wait[i]); }
      const out = c.placed && c.go >= 0; if (out && !was[i]) m.rounds++; was[i] = out;
      if (asked[i] && c.halted) { m.stood++; m.slowToStand = Math.max(m.slowToStand, t - asked[i]); asked[i] = 0; const l = c.vehicle.length / 2 - 2, at = (k) => inJ[Math.floor((c.y + c.hy * k) / T) * cols + Math.floor((c.x + c.hx * k) / T)]; if (at(0) || at(l) || at(-l)) m.badly++; }
      if (until[i] && t >= until[i]) { until[i] = asked[i] = 0; if (rnd() < 0.3 && c.halted) { tr.remove(c); m.removed++; } else tr.resume(c); }
      if (c.placed) for (let j = 0; j < i; j++) { const b = tr.cars[j]; if (b.placed && Math.abs(c.x - b.x) < 90 && Math.abs(c.y - b.y) < 90) { const d = depth(c, b); if (d > 2) { m.overlaps++; m.worst = Math.max(m.worst, d); } } }
    }
  }
  return { ...m, redEntries: tr.stats.redEntries, breakerFires: tr.stats.breakerFires, halted: tr.cars.filter((c) => c.halted || c.halting).length };
}
let rounds = 0;
for (const [seed, dt] of [[1, 1000 / 60], [2, 1000 / 60], [3, 33], [4, 1000 / 60], [5, 100]]) {
  test(`real city, seed ${seed}, cars told to stop at random (steps of ${Math.round(dt)} ms): no overlap, no red entry, and it clears`, () => {
    const m = simulateHalts(seed, { dt }), free = simulateHalts(seed, { dt, stop: false });
    if (FULL) console.log(`halts, seed ${seed}`, JSON.stringify(m), "moved without", Math.round(free.moved));
    assert.equal(m.overlaps, 0, `overlap frames, worst ${m.worst.toFixed(1)}`);
    assert.equal(m.redEntries, 0, "red entries");
    assert.equal(m.breakerFires, 0, "breaker fires");
    assert.equal(m.snaps, 0, "speed dropped faster than the brake");
    assert.equal(m.halted, 0, "somebody is still stopped");
    assert.ok(m.stood >= 10, `${m.stood} of ${m.halts} stood`);
    assert.ok(m.lateWait < CYCLE + 10000, `${m.lateWait} ms standing in the last minute`);
    rounds += m.rounds;
    assert.ok(m.moved > 0.5 * free.moved, `drove ${Math.round(m.moved)}, ${Math.round(free.moved)} without`);
  });
}
test("... and they were gone round", () => assert.ok(rounds >= 15, `${rounds} rounds`));
