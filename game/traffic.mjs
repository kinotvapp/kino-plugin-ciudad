import { DIR } from "./lanes.mjs";
import { carOverlaps } from "./hit.mjs";
import { PACE } from "./driving.mjs";

const CRUISE = { car: 150 * PACE, moto: 170 * PACE, heavy: 110 * PACE };
const ACCEL = 120, BRAKE = 400, STOP_BRAKE = BRAKE / 2, GAP = 20, V_TURN = 60, TRIES = 3, MAX_DT = 100, BREAK_MS = 20000, SLOW = 20, AHEAD = 3;
// PLAN: route nodes known ahead (a stop line, its junction and the cells after it are held in one go);
// TAILS: cells behind the last node that a long body still covers
const PLAN = 24, TAILS = 4, QUEUE = 320;
// AREA: side, in cells, of the squares the nodes are listed by, to place cars near the camera
const AREA = 8;
// Going round a vehicle that stands in the lane (setParked). The rear axle, AXLE of the length behind the centre, follows two
// arcs out and two back: the first tight (ARC) up to a heading of OUT or BACK, the second as wide as the shift asks for. From
// GAP behind, that takes any car past anything as wide as a bus with some of CLEAR left, no corner more than 10 u over the kerb (57 long).
const V_ROUND = 70, ARC = 12, OUT = 59 * Math.PI / 180, BACK = 45 * Math.PI / 180, AXLE = 0.15, CLEAR = 1; // CLEAR: a car 31 wide past another is then in the middle of the lane beside
// It looks for LOOK_MS to LOOK_MS + LOOK_MORE before the first try, then tries every AGAIN_MS; after ASK_MS who comes lets it
// out (asked). WAY: cells of one lane held at most. The body is in the lane beside from SWEEP of its length behind where its
// centre starts to CLOSE before where it ends; it passes the far kerb by up to KERB until the way back, and the
// near one with its tail setting off and with its nose on the way back.
const LOOK_MS = 600, LOOK_MORE = 900, AGAIN_MS = 150, ASK_MS = 10000, WAY = 24, SWEEP = 0.24, CLOSE = 18, KERB = 10;
const HEAVY = 1, LIGHT = 2, LONG = 4; // who cannot get past (avoid); LONG: a heavy one of `extra`, which goes round what stands in its lane as the cars do
const BACK_SPEED = 15; // u/s
const EASE = 40, SWING = 1.5; // u/s and rad/s: what is left of where it was attached from dies away so fast, as lane-back.mjs's glide
const SEES = 540, SHORT = 6, STARTS_MS = 6000; // from how far it sees who waits at a crosswalk (crossing.mjs looks as far for cars); how far before it stops; the longest it waits for who does not start
const IN_LINE = 8; // cells: three cars waiting behind a parked thing
const NEARBY = 14 * 32; // u: further apart two things in the road are nothing to each other
const LOOP = 150; // lane cells: fewer than round two blocks; a truck that can only drive round those is seen to
// A halted car (halt) that stands in the way there stays if it could not roll on for GIVE_UP_MS. Told to drive on, it does after
// START_MS: people who set foot on a crosswalk ahead while it was sure to stand (crossing.safe) are across by then.
const GIVE_UP_MS = 1500, START_MS = 3500;
// the cells around a turn cell, as (a, b): a steps along the old heading, b along the new one. The 8 next to it come
// first; a long nose or tail reaches some of the 16 two cells out.
const AROUND = [1, 0, -1, 0, 0, 1, 0, -1, 1, 1, -1, -1, 1, -1, -1, 1];
for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (Math.abs(a) === 2 || Math.abs(b) === 2) AROUND.push(a, b);
const NEAR = AROUND.length / 2;

// A corner's 2r of track maps onto its quarter circle (pi r / 2 long): the body eases to 2/3 of the track speed at the
// apex and back, with no step at either end. Angle reached after s of the 2r.
const KA = Math.PI / 2 * (1 - Math.PI / 4);
const arcAngle = (s, r) => (s - KA * 2 * r / Math.PI * (1 - Math.cos(Math.PI * s / (2 * r)))) / r;

// Which of AROUND a turn sweeps (bit k = cell k) for a len x wid body on tile-sized cells. The body rides the curve
// pose() draws: its centre on a quarter circle of radius tile / 2 about the turn cell's inner corner, heading along the
// tangent (straight before and after, along the lanes). A cell counts if the body gets more than 1 u into it (a body
// there keeps 1 u inside its lane cell, the test allows 2).
function swingMask(len, wid, tile) {
  const h = tile / 2;
  let mask = 0;
  for (let s = 0; s <= tile; s += 0.5) {
    const t = arcAngle(s, h), hx = Math.sin(t), hy = Math.cos(t), qx = hy, qy = -hx, px = h - h * hy, py = h * hx - h;
    for (let k = 0; k < NEAR; k++) {
      if (mask & (1 << k)) continue;
      const dx = AROUND[k * 2 + 1] * tile - px, dy = AROUND[k * 2] * tile - py; // cell centre from the body centre (x along b, y along a)
      let apart = false;
      for (let ax = 0; ax < 4 && !apart; ax++) {
        const ux = ax === 0 ? 1 : ax === 1 ? 0 : ax === 2 ? hx : qx, uy = ax === 0 ? 0 : ax === 1 ? 1 : ax === 2 ? hy : qy;
        const body = len / 2 * Math.abs(hx * ux + hy * uy) + wid / 2 * Math.abs(qx * ux + qy * uy), cell = h * (Math.abs(ux) + Math.abs(uy));
        apart = Math.abs(dx * ux + dy * uy) > body + cell - 1;
      }
      if (!apart) mask |= 1 << k;
    }
  }
  return mask;
}

// The way round a parked thing. From the car's track point at the start (x, y): dx, dy the lane's heading, nx, ny toward the
// lane beside; off: how far the body moves over; the swings out and back, rOut and rBack the radius of their wide arc, lOut and
// lBack their length; back, end: where the way back starts and ends. cells: those held, by pairs (own lane, lane beside), a to
// n still ours (twice the own one where the lane beside is not needed); edge: where the first pair ends.
const newWay = () => ({ x: 0, y: 0, dx: 0, dy: 0, nx: 0, ny: 0, off: 0, rOut: 0, lOut: 0, rBack: 0, lBack: 0, back: 0, end: 0, edge: 0, a: 0, n: 0, cells: new Int32Array(WAY * 2) });

function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// signals (optional, from signals.mjs): cars stop at red and keep junctions clear; without it there are no lights.
export { swingMask }; // for tests

const TAU = Math.PI * 2;
// walkers (optional, () => crossing.mjs): where there are no lights a car gives way to who waits at a crosswalk or is on it.
// extra: vehicles with one car each at the end of `cars`, `reserved`: only enter() puts them on the street, and the caller takes them off. steer (emergency.mjs):
// null, or (node) => the move (0 on, 1 right, 3 left) from the first node of a junction, or where the lane forks before one; -1: any.
export function createTraffic({ lanes, tile = 32, vehicles, count = 20, seed = 1, signals = null, fits = null, walkers = null, extra = [] }) {
  const rng = mulberry32(seed);
  const nodes = lanes.nodes;
  const half = tile / 2;
  const cars = [];
  const stats = { breakerFires: 0, redEntries: 0 };
  let uids = 0, now = 0, step = 0, clock = 0; // the city's clock (ms), this frame's dt (s), and time as counted here (ms)
  let total = 0;
  for (const v of vehicles) total += v.weight ?? 1;
  const all = vehicles.concat(extra), swings = new Map(signals ? all.map((v) => [v, swingMask(v.length, v.width, tile)]) : []);
  for (let i = 0; i < count + extra.length; i++) {
    const reserved = i >= count;
    let vehicle = reserved ? extra[i - count] : vehicles[vehicles.length - 1];
    if (!reserved) { let roll = (i + rng()) / count * total; for (const v of vehicles) { roll -= v.weight ?? 1; if (roll < 0) { vehicle = v; break; } } }
    cars.push({
      reserved, steer: null,
      // x, y, angle, hx, hy: the body (pose()); tx, ty: its point on the track of node centres, which the rules use;
      // ux, uy: the leg being driven; ix, iy: the last leg finished; arc: on a corner's curve
      x: -1e9, y: -1e9, angle: 0, speed: 0, vehicle, hx: 0, hy: -1, tx: 0, ty: 0, ux: 0, uy: -1, ix: 0, iy: -1, arc: false,
      cruise: CRUISE[vehicle.kind] * (reserved ? 1 : 0.9 + 0.2 * rng()), placed: false, wait: 0,
      from: -1, to: -1, ahead: new Int32Array(PLAN), nres: 0, cf: -1, ct: -1,
      tailK: new Int32Array(TAILS), tailD: new Float64Array(TAILS), ntail: 0,
      boxS: -1, boxQ: 0, swC: -1, swK: new Int32Array(NEAR), nsw: 0, swing: swings.get(vehicle) ?? 0, lineS: -1, lineF: 0, held: false, blk: -1, lead: -1, move: 0, skip: -1,
      blockedByKino: false, kinoMs: 0, // stopping for Kino (setObstacle), and for how long (ms)
      // behind: held up by a parked thing, or going round one; look, goAt: ms stopped behind it, and when to try; shut: who
      // was in the way at the last try, -1 nobody; go: how far along the way round, -1 when not on one
      cls: vehicle.kind !== "heavy" ? LIGHT : reserved ? LONG : HEAVY, behind: false, look: 0, goAt: 0, shut: -1, go: -1, way: newWay(),
      // halting: told to stop, and looking for where; halted: it stands, and is a parked thing for the others; stuck: ms it has not
      // got on while halting; wake: ms until it drives on, -1 not told to; clear: it is
      // in nobody's way there; pace: its cruise, which is 0 while it stands
      yieldTo: -1, passes: -1, stoodMs: 0, // the crosswalk it gives way at, and the one it does not any more; for how long it has stood there
      short: false, // past its line, but held off the junction
      halting: false, halted: false, stuck: 0, wake: -1, clear: false, pace: 0,
      loose: false, // off its lane (detach): the caller moves it, and keeps tx, ty as x, y
      ox: 0, oy: 0, oa: 0, // how far the body still is from its line's place and heading (attach)
      uid: 0, // its name, a new one each time it is put on the street
    });
  }

  const cx = (n) => nodes[n].c * tile + half;
  const cy = (n) => nodes[n].r * tile + half;
  const seg = (a, b) => Math.hypot(cx(b) - cx(a), cy(b) - cy(a));

  // Reservation grid: 0 free, else car index + 1. Only junction-like cells (several nodes, or a node with several
  // links) are contested; a plain lane cell never needs one, which keeps queues on straight streets flowing.
  const cols = lanes.cols, size = cols * lanes.rows;
  const owner = new Int16Array(size);
  const contested = new Uint8Array(size);
  const seen = new Uint8Array(size);
  const cellOf = (n) => nodes[n].r * cols + nodes[n].c;
  for (let n = 0; n < nodes.length; n++) {
    const k = cellOf(n);
    if (seen[k] || nodes[n].next.length > 1 || nodes[n].prev.length > 1) contested[k] = 1;
    seen[k] = 1;
  }
  // With signals the junction cells, the crosswalk run before them and the cells after them (as many as the longest
  // body needs) are contested too. A car enters past a stop node only with that whole box held; nobody spawns in it.
  const inJ = new Uint8Array(size), noSpawn = new Uint8Array(size);
  const stopOf = signals ? signals.stopOf : null;
  const straightNext = (n) => { for (const m of nodes[n].next) if (nodes[m].dir === nodes[n].dir) return m; return -1; };
  // cells after a junction a box holds: a follower stops GAP behind whatever is beyond them, so the whole body (L + GAP) must fit
  const exitCells = (v) => Math.ceil((v.length + GAP) / tile);
  if (signals) {
    let most = 1;
    for (const v of all) most = Math.max(most, exitCells(v));
    signals.junctions.forEach((j) => { for (const x of j.cells) { const k = x.r * cols + x.c; inJ[k] = noSpawn[k] = contested[k] = 1; } });
    // a turn swings into the lane cells around a junction cell (swingMask): a body there must be visible as an owner,
    // even where a stop node touches the junction (no crosswalk between)
    for (const j of signals.junctions) for (const x of j.cells) for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const c = x.c + dc, r = x.r + dr;
      if (c >= 0 && r >= 0 && c < cols && r < lanes.rows && seen[r * cols + c]) contested[r * cols + c] = 1;
    }
    // a plain bend (no signal) swings bodies into its neighbours the same way
    for (let n = 0; n < nodes.length; n++) if (!inJ[cellOf(n)] && nodes[n].next.some((m) => cellOf(m) === cellOf(n))) for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const c = nodes[n].c + dc, r = nodes[n].r + dr;
      if (c >= 0 && r >= 0 && c < cols && r < lanes.rows && seen[r * cols + c]) contested[r * cols + c] = 1;
    }
    // ... and those a long body sweeps two cells out from a turn, so a car waiting there owns them too
    let sweep = 0;
    for (const m of swings.values()) sweep |= m;
    for (let n = 0; n < nodes.length; n++) for (const m of nodes[n].next) { // junction cells and plain bends
      if (cellOf(m) !== cellOf(n)) continue;
      for (let s2 = 8; s2 < NEAR; s2++) { const k = swept(n, m, s2); if (sweep & (1 << s2) && k >= 0 && seen[k]) contested[k] = 1; }
    }
    for (let n = 0; n < nodes.length; n++) {
      if (stopOf[n] >= 0) for (let m = straightNext(n), g = 0; m >= 0 && g < 8 && !inJ[cellOf(m)]; m = straightNext(m), g++) noSpawn[cellOf(m)] = contested[cellOf(m)] = 1;
      if (inJ[cellOf(n)]) for (const m0 of nodes[n].next) for (let m = m0, g = 0; m >= 0 && g < most && !inJ[cellOf(m)]; m = straightNext(m), g++) contested[cellOf(m)] = 1;
    }
  }

  // Heavy vehicles never turn left at a light, and the outer ring lane is entered and left only by a left at a T: a bus
  // placed there would circle it until taken off. They are placed only on the largest set of lanes they can drive from
  // any one to any other (straight and right moves through junctions; a bend's turn, then straight on).
  // Nor do they turn right off a 5-wide avenue or onto it: they would swing up to 17 u over the busway beside its lane. wideTurn: by entry node.
  const heavyOk = new Uint8Array(nodes.length).fill(1), wideTurn = nodes.map((n, e) => { const x = signals ? signals.exitOf(e, 1) : -1; return x >= 0 && !!(n.wide || nodes[x].wide); });
  const heavyOut = nodes.map(() => []); // where they can go on to from each node off the junctions
  if (signals) {
    const out = heavyOut, inn = nodes.map(() => []);
    const add = (n, x) => { out[n].push(x); inn[x].push(n); };
    for (let n = 0; n < nodes.length; n++) if (!inJ[cellOf(n)]) for (const m of nodes[n].next) {
      if (inJ[cellOf(m)]) { for (const k of [0, 1]) { const x = signals.exitOf(m, k); if (x >= 0 && !(k && wideTurn[m])) add(n, x); } }
      else if (cellOf(m) === cellOf(n)) { const x = straightNext(m); if (x >= 0) add(n, x); }
      else add(n, m);
    }
    const reach = (s0, adj) => { const seen = new Uint8Array(nodes.length), todo = [s0]; seen[s0] = 1; while (todo.length) for (const x of adj[todo.pop()]) if (!seen[x]) { seen[x] = 1; todo.push(x); } return seen; };
    const done = new Uint8Array(nodes.length);
    for (let s0 = 0, half = 0; s0 < nodes.length; s0++) {
      if (inJ[cellOf(s0)] || done[s0] || !inn[s0].length) continue;
      if (!half) for (let n = 0; n < nodes.length; n++) if (!inJ[cellOf(n)]) half += 0.5;
      const f = reach(s0, out), b = reach(s0, inn);
      let size = 0;
      for (let n = 0; n < nodes.length; n++) if (f[n] && b[n]) { size++; done[n] = 1; }
      if (size > half) { for (let n = 0; n < nodes.length; n++) heavyOk[n] = f[n] & b[n]; break; }
    }
  }

  // Vehicles standing in the road (setParked), as boxes along the axes. block: the lane cells they are on. avoid: per node,
  // who would end up behind one on this street and never get past it.
  const things = [], block = new Uint8Array(size), avoid = new Uint8Array(nodes.length);
  const lasting = new Uint8Array(nodes.length); // the same by the parked ones alone, without the cars that have halted
  // beside: the cells beside one that can be passed, kept clear (keepRoom); asked: nobody drives in until then (clock, ms),
  // because somebody has waited long to go round.
  const beside = new Uint8Array(size), asked = new Float64Array(size);
  const plain = nodes.map((n) => n.next.length === 1 && n.prev.length === 1 && nodes[n.next[0]].dir === n.dir && nodes[n.prev[0]].dir === n.dir);

  // cell AROUND[s2] of the turn from node b onto node n (same cell), -1 off the map
  function swept(b, n, s2) {
    const da = DIR[nodes[b].dir], db = DIR[nodes[n].dir], sa = AROUND[s2 * 2], sb = AROUND[s2 * 2 + 1];
    const c = nodes[n].c + sa * da[0] + sb * db[0], r = nodes[n].r + sa * da[1] + sb * db[1];
    return c < 0 || r < 0 || c >= cols || r >= lanes.rows ? -1 : r * cols + c;
  }
  // From the last node before each junction (end), where a bus or truck can go: straight on, and to the right; -1: it cannot.
  const heavyWays = [], heavyWay = []; // and by that node
  if (signals) for (let n = 0; n < nodes.length; n++) {
    const e = straightNext(n), ok = (x) => (x >= 0 && heavyOk[x] ? x : -1);
    if (!inJ[cellOf(n)] && e >= 0 && inJ[cellOf(e)]) heavyWays.push({ end: n, on: ok(signals.exitOf(e, 0)), right: wideTurn[e] ? -1 : ok(signals.exitOf(e, 1)) });
    if (heavyWays.at(-1)?.end === n) heavyWay[n] = heavyWays.at(-1);
  }
  const claim = (i, k) => { if (!contested[k] || owner[k] === i + 1) return true; if (owner[k] !== 0) return false; owner[k] = i + 1; return true; };
  function holds(car, k) {
    if (k === car.cf || k === car.ct) return true;
    for (let q = 0; q < car.nres; q++) if (cellOf(car.ahead[q]) === k) return true;
    for (let q = 0; q < car.ntail; q++) if (car.tailK[q] === k) return true;
    for (let q = 0; q < car.nsw; q++) if (car.swK[q] === k) return true;
    for (let q = car.way.a * 2; q < car.way.n * 2; q++) if (car.way.cells[q] === k) return true;
    return false;
  }
  const drop = (car, i, k) => { if (k >= 0 && owner[k] === i + 1 && !holds(car, k)) owner[k] = 0; };
  const free = (i, k) => { if (k >= 0 && owner[k] === i + 1) owner[k] = 0; };
  function releaseAll(car, i) {
    free(i, car.cf); free(i, car.ct);
    for (let q = 0; q < car.nres; q++) free(i, cellOf(car.ahead[q]));
    for (let q = 0; q < car.ntail; q++) free(i, car.tailK[q]);
    for (let q = 0; q < car.nsw; q++) free(i, car.swK[q]);
    for (let q = car.way.a * 2; q < car.way.n * 2; q++) free(i, car.way.cells[q]);
    car.short = false; car.cf = car.ct = -1; car.nres = car.ntail = car.nsw = car.way.a = car.way.n = 0; car.boxS = car.lineS = car.swC = car.go = -1;
  }
  // the cells a turn swings the body through go once the turn cell is behind us (only the tail may still be on it)
  function releaseSwing(car, i, force) {
    if (!force) {
      if (car.cf === car.swC || car.ct === car.swC) return;
      for (let q = 0; q < car.nres; q++) if (cellOf(car.ahead[q]) === car.swC) return;
    }
    const n = car.nsw;
    car.nsw = 0; car.swC = -1;
    for (let q = 0; q < n; q++) drop(car, i, car.swK[q]);
  }
  // a contested cell behind the car stays held until the tail has left it
  function addTail(car, i, k, d) {
    if (car.ntail === TAILS) removeTail(car, i, 0);
    car.tailK[car.ntail] = k; car.tailD[car.ntail++] = d;
  }
  function removeTail(car, i, q) {
    const k = car.tailK[q];
    car.tailK.copyWithin(q, q + 1, car.ntail); car.tailD.copyWithin(q, q + 1, car.ntail); car.ntail--;
    drop(car, i, k);
  }

  // index of a car holding one of plan nodes [a, b)'s cells (a contested one, or any for a car going round), -1 if none
  function conflict(car, i, a, b) {
    for (let q = a; q < b; q++) { const o = owner[cellOf(car.ahead[q])]; if (o !== 0 && o !== i + 1) return o - 1; }
    return -1;
  }
  // path distance from the car to plan node q (q = -1: `to`)
  function pathTo(car, q) {
    let d = Math.hypot(cx(car.to) - car.tx, cy(car.to) - car.ty), prev = car.to;
    for (let p = 0; p <= q; p++) { d += seg(prev, car.ahead[p]); prev = car.ahead[p]; }
    return d;
  }
  // the move (0 straight, 1 right, 3 left) of the route from plan node q (-1: `to`) through the junction past stop node s
  function moveOf(car, s, q) {
    const d = nodes[s].dir;
    let inside = false;
    for (let p = q; p < PLAN; p++) {
      const n = p < 0 ? car.to : car.ahead[p];
      if (inJ[cellOf(n)]) inside = true; else if (inside) return 0;
      if (nodes[n].dir !== d) return (nodes[n].dir - d + 4) % 4;
    }
    return 0;
  }
  // the light stop node s shows this car: the left arrow if it turns left there, else the straight-and-right lamp
  const light = (car, s, q) => (moveOf(car, s, q) === 3 ? signals.leftStateOf(s, now) : signals.stateOf(s, now));
  // red, or yellow while the nose can still stop by the line `room` ahead, says stop (the light for the route from plan
  // node q on). With the line one node ahead a car also stops by the centre of `to` at the latest (nothing past it is
  // held), which for a motorbike comes first: it must not get there in a frame it starts faster than one frame's brake
  // (speed is lowered by BRAKE * step, then moves).
  function mustStop(car, s, q, room) {
    const st = light(car, s, q), v = car.speed;
    if (st <= 0 || v * v / (2 * BRAKE) > room) return false;
    if (s !== car.to || step === 0) return true;
    const d = brakeDist(v);
    return d === 0 || d < pathTo(car, -1);
  }
  // distance covered braking at BRAKE from speed v, starting this frame (speed is lowered by BRAKE * step, then moves)
  function brakeDist(v) {
    if (step === 0) return 0;
    const b = BRAKE * step, m = Math.ceil(v / b) - 1; // frames that start faster than b
    return m <= 0 ? 0 : step * (m * v - b * m * (m + 1) / 2);
  }
  const stopBefore = (car, q) => signals !== null && stopOf[q === 0 ? car.to : car.ahead[q - 1]] >= 0;

  // Hold the cells of the next AHEAD nodes: braking from cruise speed with a long nose needs more than one cell of
  // notice. All missing cells are taken together or none (no hold-and-wait, so cars do not lock each other inside a
  // junction); a car that has waited too long takes them anyway (brief overlap accepted). Past a stop node only the
  // whole box goes (openBox).
  function tryReserve(car, i) {
    if (car.short && holdOff(car, i, afterLine(car))) car.short = false; // something else stopped it before its line: it asks the light again
    if (car.nres >= AHEAD) return;
    if (car.short) { // past its line, and held off the junction (elsewhere): on through it with all its cells at once, or not at all
      const q = entryOf(car), w = q > -2 ? through(car, i, q) : null;
      if (w && !w.open) { car.behind = true; return; }
      car.short = false;
      if (w) { takeBox(car, i, w); return; }
    }
    let e = car.nres;
    while (e < AHEAD && !stopBefore(car, e)) e++;
    if (signals && e > car.nres) {
      // never past the car ahead on our route: a follower holding the cell its leader needs next would lock them both
      leadRoom(car, i, pathTo(car, e - 1) + half);
      while (e > car.nres && pathTo(car, e - 1) + half > leadAt) e--;
      if (e < AHEAD && !stopBefore(car, e)) car.blk = leadCar;
      e = bendRoom(car, i, e);
      if (things.length && car.go < 0) e = keepRoom(car, i, car.nres, e);
    }
    if (e > car.nres) {
      const c = conflict(car, i, car.nres, e);
      if (c >= 0) { car.blk = c; if (car.wait <= BREAK_MS) return; stats.breakerFires++; }
      // a plain bend (no stop line) holds the cells its turn swings the body through, like a junction box does
      let tc = -1, nsw = 0;
      if (!car.nsw) for (let r = car.nres; r < e && tc < 0; r++) {
        const n = car.ahead[r], b = r > 0 ? car.ahead[r - 1] : car.to;
        if (inJ[cellOf(n)] || cellOf(n) !== cellOf(b) || nodes[n].dir === nodes[b].dir) continue;
        tc = cellOf(n);
        for (let s2 = 0; s2 < NEAR; s2++) {
          if (!(car.swing & (1 << s2))) continue;
          const k = swept(b, n, s2);
          if (k < 0) continue;
          if (block[k]) { car.behind = true; return; }
          if (owner[k] !== 0 && owner[k] !== i + 1) { car.blk = owner[k] - 1; if (car.wait <= BREAK_MS) return; stats.breakerFires++; nsw = 0; break; }
          if (contested[k]) car.swK[nsw++] = k;
        }
      }
      for (; car.nres < e; car.nres++) claim(i, cellOf(car.ahead[car.nres]));
      for (let r = 0; r < nsw; r++) claim(i, car.swK[r]);
      if (nsw) { car.nsw = nsw; car.swC = tc; }
    }
    if (car.nres < AHEAD && stopBefore(car, car.nres)) openBox(car, i, car.nres);
  }
  // A plain bend is kept clear like a junction: the run of contested cells around it is entered only with room for the
  // whole body after it, even if the car ahead stops now, so a queue that backs up into the bend never parks in the cells
  // the other lane's turn sweeps. Returns the window end, cut to where the run starts if there is no room.
  function bendRoom(car, i, e) {
    for (let r = car.nres; r < e; r++) {
      const k = cellOf(car.ahead[r]), back = r > 0 ? car.ahead[r - 1] : car.to;
      if (!contested[k] || inJ[k] || (contested[cellOf(back)] && !inJ[cellOf(back)])) continue; // not the start of a run
      let z = r, bend = false;
      for (; z + 1 < PLAN && contested[cellOf(car.ahead[z + 1])] && !inJ[cellOf(car.ahead[z + 1])]; z++) {
        const n = car.ahead[z + 1];
        if (cellOf(n) === cellOf(car.ahead[z]) && nodes[n].dir !== nodes[car.ahead[z]].dir) bend = true;
      }
      if (!bend) { r = z; continue; }
      const out = pathTo(car, z) + half + car.vehicle.length;
      leadRoom(car, i, out + GAP);
      if (leadAt - leadHalf - GAP < out) { car.blk = leadCar; if (leadThing) car.behind = true; return r; }
      return e;
    }
    return e;
  }

  // The cells beside a parked thing are kept clear the same way, or a queue there would keep in who wants to go round it, and
  // two queues each other: the plan up to b, cut to where such a run starts if there is no room after it (or it is asked for).
  function keepRoom(car, i, a, b) {
    for (let r = a; r < b; r++) {
      if (!beside[cellOf(car.ahead[r])] || beside[cellOf(r > 0 ? car.ahead[r - 1] : car.to)]) continue;
      let z = r, wanted = asked[cellOf(car.ahead[r])] > clock;
      for (; z + 1 < PLAN && beside[cellOf(car.ahead[z + 1])]; z++) wanted ||= asked[cellOf(car.ahead[z + 1])] > clock;
      if (wanted) { car.behind = true; leadCar = -1; return r; }
      const out = pathTo(car, z) + half + car.vehicle.length;
      leadRoom(car, i, out + GAP);
      if (leadAt - leadHalf - GAP < out) { car.blk = leadCar; if (leadThing) car.behind = true; return r; }
    }
    return b;
  }

  // Box rule: leaving stop node S (plan q - 1) needs every cell up to the junction, through it and enough after it for
  // the whole body, all at once; on red, or yellow with room to stop, the car waits at the line instead (and notes what
  // would block its box, so a gridlock through a car waiting at a light shows in the chain of blockers: inLine).
  function openBox(car, i, q) {
    const s = q === 0 ? car.to : car.ahead[q - 1], line = pathTo(car, q - 1) + half;
    const held = mustStop(car, s, q, line - car.vehicle.length / 2);
    if (held) {
      car.held = true;
      // a move whose green went by with its way out blocked is given up for another one, rather than waiting a whole cycle
      if (car.skip >= 0) { skip = car.skip; keep = car.skip; car.skip = -1; for (let r = q; r < PLAN; r++) extend(car, r); skip = keep = -1; }
    }
    if (queued(car, i, line)) return; // the box is for the first car in line, not one stuck behind it
    if (car.nsw || car.go >= 0) return; // the last turn still holds its swept cells (short block), or it is out of its lane: wait at the line
    if (things.length && thingAhead(car, line) < Infinity) { car.behind = true; return; }
    const need = exitCells(car.vehicle);
    let p = q, out = 0, last = -1;
    while (p < PLAN && !inJ[cellOf(car.ahead[p])] && p - q < 8) p++;
    while (p < PLAN && inJ[cellOf(car.ahead[p])]) p++;
    for (; p < PLAN && out < need; p++) {
      const k = cellOf(car.ahead[p]);
      if (k !== last) { out++; last = k; }
      if (stopOf[car.ahead[p]] >= 0) { out = need; p++; break; } // the next junction's line: its own box takes over
    }
    if (out < need) return; // shortcut: a box longer than the plan never opens; PLAN covers 3x3 junctions with one turn
    // A turn swings the body's ends (a bus's by up to ~20 u) into some of the cells around the turn cell (swingMask). A
    // turner holds those too.
    let c = conflict(car, i, q, p), tc = -1, nsw = 0;
    if (things.length && c === -1) { // a parked thing in the box, or no room past the cells beside one
      for (let r = q; r < p; r++) if (block[cellOf(car.ahead[r])]) c = -2;
      if (c === -1 && keepRoom(car, i, q, p) < p) c = leadCar < 0 ? -2 : leadCar;
    }
    for (let r = q + 1; r < p && c === -1 && tc < 0; r++) {
      const n = car.ahead[r], b = car.ahead[r - 1];
      if (!inJ[cellOf(n)] || nodes[n].dir === nodes[b].dir) continue;
      tc = cellOf(n);
      for (let s2 = 0; s2 < NEAR; s2++) {
        if (!(car.swing & (1 << s2))) continue;
        const k = swept(b, n, s2);
        if (k < 0) continue;
        const o = owner[k];
        if (block[k]) { c = -2; break; }
        if (o !== 0 && o !== i + 1) { c = o - 1; break; }
        if (contested[k]) car.swK[nsw++] = k;
      }
    }
    if (held) { if (c >= 0) car.blk = c; return; }
    if (c !== -1) {
      if (c >= 0) car.blk = c; else car.behind = true;
      car.skip = moveOf(car, s, q);
      // the route past the line is not held yet: draw it again, so a blocked turn or exit can give way to the other one
      if (c < 0 || car.wait <= BREAK_MS) { redraw = s; keep = car.skip; for (let r = q; r < PLAN; r++) extend(car, r); redraw = keep = -1; return; }
      stats.breakerFires++;
    }
    for (let r = q; r < p; r++) claim(i, cellOf(car.ahead[r]));
    for (let r = 0; r < nsw; r++) claim(i, car.swK[r]);
    car.nsw = nsw; car.swC = tc;
    car.nres = p; car.boxS = s; car.boxQ = q; car.skip = -1;
  }

  // follow: the nearest car ahead on our route (this lane and the ones it turns into within `look`) gives the room left
  // to stop behind it with GAP to spare; crossing cars are the reservations' job
  // set by leadRoom: route distance to the nearest car centre ahead, its index and half its length; or half a cell into the
  // parked thing ahead if that comes first
  let leadAt = Infinity, leadCar = -1, leadHalf = 0, leadThing = false;
  function leadRoom(car, i, look) {
    const len = car.vehicle.length;
    let best = Infinity;
    leadAt = Infinity; leadCar = -1; leadThing = false;
    for (let j = 0; j < cars.length; j++) {
      const o = cars[j];
      if (j === i || !o.placed || o.halted || o.loose) continue; // a halted one is among the things, a loose one is seen as Kino is
      const reach = look + o.vehicle.length / 2;
      if (Math.abs(o.tx - car.tx) > reach + half || Math.abs(o.ty - car.ty) > reach + half) continue;
      let x0 = car.tx, y0 = car.ty, s0 = 0, px = 0, py = 0, bend = 0;
      for (let q = -1; q < PLAN && s0 <= reach; q++) {
        const n = q < 0 ? car.to : car.ahead[q], x1 = cx(n), y1 = cy(n), L = Math.hypot(x1 - x0, y1 - y0);
        if (L > 1e-6) {
          const ux = (x1 - x0) / L, uy = (y1 - y0) / L, dx = o.tx - x0, dy = o.ty - y0, a = dx * ux + dy * uy;
          if ((px || py) && ux * px + uy * py < 0.99) bend = half; // past a corner the other body's side faces us
          if ((q < 0 ? a > 0 : a >= 0) && a <= L && s0 + a <= reach && Math.abs(dx * -uy + dy * ux) <= half && o.hx * ux + o.hy * uy >= 0.5) {
            best = Math.min(best, s0 + a - len / 2 - o.vehicle.length / 2 - GAP - bend);
            if (s0 + a < leadAt) { leadAt = s0 + a; leadCar = j; leadHalf = o.vehicle.length / 2; }
            break;
          }
          s0 += L; px = ux; py = uy;
        }
        x0 = x1; y0 = y1;
      }
    }
    if (things.length) {
      const e = thingAhead(car, look);
      if (e < leadAt) { best = Math.min(best, e - len / 2 - GAP); leadAt = e + half; leadHalf = half; leadCar = -1; leadThing = true; }
    }
    return best;
  }

  // a car ahead in our lane whose tail has not passed the line `line` ahead of us
  function queued(car, i, line) {
    for (let j = 0; j < cars.length; j++) {
      const o = cars[j];
      if (j === i || !o.placed || o.hx * car.ux + o.hy * car.uy < 0.5) continue;
      const dx = o.tx - car.tx, dy = o.ty - car.ty, along = dx * car.ux + dy * car.uy;
      if (along > 0 && along <= line + o.vehicle.length / 2 && Math.abs(dx * -car.uy + dy * car.ux) <= half) return true;
    }
    return false;
  }

  // Kino (setObstacle): his box, or null while he is off. obOn: some of his box is on a lane cell (never all on a sidewalk).
  let ob = null, obX = 0, obY = 0, obOn = false;
  // route distance from the track point to Kino's near edge when his box overlaps the corridor ahead of the nose (half a
  // lane each side of the route's centre line) within `look`; Infinity if not
  function kinoEdge(car, look) {
    const ex = ob.w / 2, ey = ob.h / 2, nose = car.vehicle.length / 2;
    let x0 = car.tx, y0 = car.ty, s0 = 0;
    for (let q = -1; q < PLAN && s0 <= look; q++) {
      const n = q < 0 ? car.to : car.ahead[q], x1 = cx(n), y1 = cy(n), L = Math.hypot(x1 - x0, y1 - y0);
      if (L > 1e-6) {
        const ux = (x1 - x0) / L, uy = (y1 - y0) / L, dx = obX - x0, dy = obY - y0, a = dx * ux + dy * uy;
        const ea = ex * Math.abs(ux) + ey * Math.abs(uy), ep = ex * Math.abs(uy) + ey * Math.abs(ux);
        let mid = 0, wide = half;
        const w = car.way, on = car.go + s0 + a - ea;
        if (car.go >= 0 && on < w.end + nose) { // both lanes (its nose is so far ahead as it comes back in), and the kerb it passes there
          const far = on < w.back ? tile + KERB : on < w.end ? tile : 0, near = on < w.back ? 0 : KERB;
          mid = (w.nx * -uy + w.ny * ux) * (far - near) / 2; wide = half + (far + near) / 2;
        }
        if (Math.abs(dx * -uy + dy * ux - mid) < wide + ep && a + ea >= 0 && a - ea <= L && s0 + a + ea > nose) return s0 + a - ea <= look ? s0 + a - ea : Infinity;
        s0 += L;
      }
      x0 = x1; y0 = y1;
    }
    return Infinity;
  }

  // --- going round a vehicle that stands in the lane ---
  // route distance to the near edge of the first parked thing ahead of the nose within `look`; Infinity if none. A car on its
  // way round has already dealt with those it passes.
  function thingAhead(car, look) {
    const nose = car.vehicle.length / 2, done = car.go < 0 ? 0 : car.way.end - car.go, last = Math.min(PLAN, look / tile + 3);
    let any = block[cellOf(car.to)];
    for (let q = 0; q < last && !any; q++) any = block[cellOf(car.ahead[q])];
    if (!any) return Infinity; // nearly always
    let x0 = car.tx, y0 = car.ty, s0 = 0, ux = car.ux, uy = car.uy;
    for (let q = -1; q < PLAN && s0 <= look + half; q++) {
      const n = q < 0 ? car.to : car.ahead[q], x1 = cx(n), y1 = cy(n), L = Math.hypot(x1 - x0, y1 - y0);
      if (L > 1e-6) { ux = (x1 - x0) / L; uy = (y1 - y0) / L; }
      if (block[cellOf(n)]) {
        let best = Infinity;
        for (let j = 0; j < things.length; j++) {
          const t = things[j], dx = t.x - x0, dy = t.y - y0, a = s0 + dx * ux + dy * uy, ea = t.ex * Math.abs(ux) + t.ey * Math.abs(uy);
          if (Math.abs(dx * -uy + dy * ux) < half - 1 + t.ex * Math.abs(uy) + t.ey * Math.abs(ux) && a + ea > Math.max(nose, s0 - half) && a - ea >= done && a - ea <= s0 + L + half) best = Math.min(best, a - ea);
        }
        if (best < Infinity) return best <= look ? best : Infinity;
      }
      s0 += L; x0 = x1; y0 = y1;
    }
    return Infinity;
  }

  // The way round what stands in front of a len x wid body at (x, y) in a lane heading d, into w; false if there is none,
  // whatever the traffic does. Beside it: a lane of the same direction, left or right, else the oncoming one.
  const wayRound = (w, x, y, d, len, wid) => wayBeside(w, x, y, d, len, wid, (d + 3) % 4, d) || wayBeside(w, x, y, d, len, wid, (d + 1) % 4, d) || wayBeside(w, x, y, d, len, wid, (d + 3) % 4, (d + 2) % 4);
  function wayBeside(w, x, y, d, len, wid, side, lane) {
    const dx = DIR[d][0], dy = DIR[d][1], nx = DIR[side][0], ny = DIR[side][1], c0 = Math.floor(x / tile), r0 = Math.floor(y / tile);
    if (lanes.at(c0 + nx, r0 + ny, lane) < 0) return false;
    // things with no room between them to come back to the lane are gone round together
    let far = 0, off = 0, back = 0, end = GAP + 8, rOut = 0, lOut = 0, rBack = 0, lBack = 0;
    for (let j = 0; j < things.length; j++) {
      const t = things[j], a = (t.x - x) * dx + (t.y - y) * dy, ea = t.ex * Math.abs(dx) + t.ey * Math.abs(dy), l = (t.x - x) * nx + (t.y - y) * ny, el = t.ex * Math.abs(nx) + t.ey * Math.abs(ny);
      if (Math.abs(l) >= half - 1 + el || a + ea <= far || a - ea > (far ? end + GAP : end) + len / 2) continue;
      far = a + ea; off = Math.max(off, l + el + wid / 2 + CLEAR);
      rOut = Math.max(ARC, off / (1 - Math.cos(OUT)) - ARC); lOut = Math.sqrt(off * (2 * (ARC + rOut) - off));
      rBack = Math.max(ARC, off / (1 - Math.cos(BACK)) - ARC); lBack = Math.sqrt(off * (2 * (ARC + rBack) - off));
      back = Math.max(far + AXLE * len + 7, lOut, far + len / 2 + 2 - lBack / 2); end = back + lBack; // the last: past something small with a small shift the way back is short, and its tail would come in on it
      j = -1; // again with the new end
    }
    if (!far || off > tile + 0.01) return false; // 0.01: two of 31 wide are 32 exactly, but for the rounding of the sines
    for (let j = 0; j < things.length; j++) { // nothing may stand in the lane beside
      const t = things[j], a = (t.x - x) * dx + (t.y - y) * dy, ea = t.ex * Math.abs(dx) + t.ey * Math.abs(dy);
      if (Math.abs((t.x - x) * nx + (t.y - y) * ny - tile) < half - 1 + t.ex * Math.abs(nx) + t.ey * Math.abs(ny) && a + ea > -SWEEP * len && a - ea < end + len / 2) return false;
    }
    // k: cells along the lane from the one we are in; p: how far into it we are
    const p = half + (x - c0 * tile - half) * dx + (y - r0 * tile - half) * dy, lo = Math.floor((p - SWEEP * len) / tile), hi = Math.floor((p + end + len / 2 + 8) / tile), last = Math.floor((p + end) / tile);
    if (hi - lo >= WAY) return false;
    // no bend within three cells of the tail: a car held up there waits before the bend (bendRoom)
    for (let k = Math.floor((p - len / 2) / tile) - 3; k < -2; k++) { const n = lanes.at(c0 + k * dx, r0 + k * dy, d); if (n >= 0 && !plain[n] && !inJ[cellOf(n)]) return false; }
    // plain lanes both, two cells further at each end; at the end the nose is behind the stop line, and before the cells round a
    // bend, where it might have to wait for room past it
    w.n = 0;
    for (let k = Math.min(-2, lo); k <= Math.max(last + 2, hi); k++) {
      const n = lanes.at(c0 + k * dx, r0 + k * dy, d), m = lanes.at(c0 + k * dx + nx, r0 + k * dy + ny, lane);
      if (n < 0 || m < 0 || !plain[n] || !plain[m] || inJ[cellOf(n)] || inJ[cellOf(m)]) { w.n = 0; return false; }
      if (k < lo || k > hi) continue;
      if (noSpawn[cellOf(n)] || noSpawn[cellOf(m)] || (k >= last && contested[cellOf(n)])) { w.n = 0; return false; }
      w.cells[w.n * 2] = cellOf(n); w.cells[w.n++ * 2 + 1] = cellOf(k <= Math.floor((p + end - CLOSE) / tile) ? m : n);
    }
    w.x = x; w.y = y; w.dx = dx; w.dy = dy; w.nx = nx; w.ny = ny; w.off = off; w.rOut = rOut; w.lOut = lOut; w.rBack = rBack; w.lBack = lBack;
    w.back = back; w.end = end; w.edge = (lo + 1) * tile - p; w.a = 0;
    return true;
  }

  // is car o in the lane beside w, does it hold a cell of it, or would it get there within `time` at its speed?
  function comes(o, w, time) {
    if (o.loose) return Math.hypot(o.x - w.x, o.y - w.y) < w.end + 2 * tile; // it goes by no lane
    const from = w.edge - tile, to = w.edge + Math.ceil((w.end - CLOSE - w.edge) / tile) * tile, len = o.vehicle.length, wid = o.vehicle.width, reach = o.speed * time + len / 2 + half;
    let x = o.x - w.x, y = o.y - w.y;
    const a = x * w.dx + y * w.dy, along = Math.abs(o.hx * w.dx + o.hy * w.dy), across = Math.abs(o.hx * w.nx + o.hy * w.ny), ea = (len * along + wid * across) / 2;
    if (Math.abs(x * w.nx + y * w.ny - tile) < half - 1 + (len * across + wid * along) / 2 && a + ea > from && a - ea < to) return true;
    let d = Math.hypot(cx(o.to) - o.tx, cy(o.to) - o.ty);
    for (let q = -1; q < PLAN; q++) {
      const n = q < 0 ? o.to : o.ahead[q];
      if (q >= 0) d += seg(q > 0 ? o.ahead[q - 1] : o.to, n);
      if (q >= o.nres && d > reach) return false;
      x = cx(n) - w.x; y = cy(n) - w.y;
      const s = x * w.dx + y * w.dy;
      if (Math.abs(x * w.nx + y * w.ny - tile) < half && s > from && s < to) return true;
    }
    return false;
  }

  // Set off round what stands ahead, if the way is free: every cell of it at once, or none. The way may lead over a crosswalk
  // without lights in mid-block, which is not known here: people are safe on it because crossing.safe sees the car coming.
  function goRound(car, i) {
    const w = car.way, len = car.vehicle.length;
    car.shut = -1;
    if (!wayRound(w, car.tx, car.ty, nodes[car.to].dir, len, car.vehicle.width)) return;
    const n = w.n, time = w.end / V_ROUND + 0.5; // with the time it takes to get up to speed
    w.n = 0; // not ours yet
    if (ob) { // Kino in either lane, or where the body passes a kerb
      const dx = obX - w.x, dy = obY - w.y, a = dx * w.dx + dy * w.dy, ea = ob.w / 2 * Math.abs(w.dx) + ob.h / 2 * Math.abs(w.dy), el = ob.w / 2 * Math.abs(w.nx) + ob.h / 2 * Math.abs(w.ny);
      const over = dx * w.nx + dy * w.ny, near = a - ea < len / 2 || (a + ea > w.back && a - ea < w.end + len / 2) ? KERB : 0, far = a - ea < w.back ? KERB : 0;
      if (over + el > -half - near && over - el < tile + half + far && a + ea > -len / 2 && a - ea < w.end + len / 2 + GAP) return;
    }
    // room to come back behind whoever is ahead (on its way round, leadRoom looks past the thing)
    car.go = 0;
    const room = leadRoom(car, i, w.end + len / 2 + GAP + 4);
    car.go = -1;
    if (room < w.end + 4) return;
    if (car.look > ASK_MS) for (let q = 0; q < n; q++) asked[w.cells[q * 2 + 1]] = clock + 3 * AGAIN_MS;
    for (let q = 0; q < n * 2; q++) { const o = owner[w.cells[q]]; if (o !== 0 && o !== i + 1) { car.shut = o - 1; return; } }
    w.n = n; // comes() reads it
    for (let j = 0; j < cars.length; j++) if (j !== i && cars[j].placed && comes(cars[j], w, time)) { w.n = 0; car.shut = j; return; }
    for (let q = 0; q < n * 2; q++) owner[w.cells[q]] = i + 1;
    car.go = car.look = 0;
  }

  // Something was left closer in front of it than it needs to turn out: back by `by`, if there is room behind it on a plain bit of street.
  function backUp(car, i, by) {
    const d = Math.min(BACK_SPEED * step, by), len = car.vehicle.length, x = car.x - car.hx * (len / 2 + d + 4), y = car.y - car.hy * (len / 2 + d + 4), k = Math.floor(y / tile) * cols + Math.floor(x / tile);
    const prev = nodes[car.from].prev[0], over = (car.tx - cx(car.from)) * car.ux + (car.ty - cy(car.from)) * car.uy < d; // past its last node
    if (car.arc || inJ[k] || (owner[k] !== 0 && owner[k] !== i + 1) || (over && !(plain[car.from] && plain[prev] && car.boxS < 0 && car.nres < PLAN - 1))) return;
    for (let j = 0; j < cars.length; j++) {
      const o = cars[j], a = (o.x - car.x) * car.hx + (o.y - car.y) * car.hy;
      if (j !== i && o.placed && a < 0 && a > -(len + o.vehicle.length) / 2 - 6 && Math.abs((o.y - car.y) * car.hx - (o.x - car.x) * car.hy) < half) return;
    }
    if (over) {
      car.ahead.copyWithin(1, 0); car.ahead[0] = car.to; car.to = car.from; car.from = prev; car.nres++;
      car.cf = cellOf(car.from); car.ct = cellOf(car.to);
    }
    car.tx -= car.ux * d; car.ty -= car.uy * d;
    pose(car);
  }

  // The first driver behind a parked thing (room: what is left to stop GAP behind it) has a look, then goes round it when the
  // way is free. Returns the speed allowed.
  const ghost = { x: 0, y: 0, hx: 0, hy: 0, vehicle: null };
  function pass(car, i, room) {
    if (car.go < 0) {
      if (!leadThing) { car.look = 0; car.shut = -1; return Infinity; }
      car.behind = true;
      const stop = Math.sqrt(2 * BRAKE * Math.max(0, room - car.speed * step)); // never closer than GAP, or the turn out would not clear it
      if (car.cls === HEAVY || car.halting || room > 4 || car.speed >= SLOW) return stop;
      if (room < -1.5) { backUp(car, i, -room); return stop; }
      if (car.look === 0) car.goAt = LOOK_MS + LOOK_MORE * rng();
      car.look += step * 1000;
      if (car.look >= car.goAt) { car.goAt = car.look + AGAIN_MS; goRound(car, i); }
      return stop;
    }
    car.behind = true;
    // short of a thing that has come onto the line since
    ghost.vehicle = car.vehicle;
    for (let s = 4, v = car.speed; s <= v * v / (2 * BRAKE) + 12; s += 4) {
      lay(car, s, ghost);
      for (let j = 0; j < things.length; j++) if (carOverlaps(ghost, things[j].box)) return Math.min(V_ROUND, Math.sqrt(2 * BRAKE * Math.max(0, s - 4 - v * step)));
    }
    return V_ROUND;
  }

  // the body of a car going round, `ahead` further on, into b
  function lay(car, ahead, b) {
    const w = car.way, s = car.go + ahead, isBack = s > w.back, q = isBack ? s - w.back : s, r = isBack ? w.rBack : w.rOut, l = isBack ? w.lBack : w.lOut;
    let f = w.off, t = 0;
    if (q < l * ARC / (ARC + r)) { t = Math.asin(q / ARC); f = ARC * (1 - Math.cos(t)); } else if (q < l) { t = Math.asin((l - q) / r); f -= r * (1 - Math.cos(t)); }
    if (isBack) { f = w.off - f; t = -t; }
    const c = Math.cos(t), sn = Math.sin(t), d = AXLE * car.vehicle.length, along = ahead + d * (c - 1), over = f + d * sn;
    b.x = car.tx + w.dx * along + w.nx * over; b.y = car.ty + w.dy * along + w.ny * over;
    b.hx = w.dx * c + w.nx * sn; b.hy = w.dy * c + w.ny * sn;
  }

  function pickNext(car, from, straightOnly) {
    const nx = nodes[from].next, dir = nodes[from].dir;
    if (nx.length === 1) return nx[0];
    if (car.steer && !straightOnly && !(signals && inJ[cellOf(from)])) { // a bend, or where the lane of those who turn off an avenue begins
      const k = car.steer(from);
      if (k >= 0) for (const m of nx) if (nodes[m].turns ? k > 0 : (nodes[m].dir - dir + 4) % 4 === k) return m;
    }
    let straight = -1;
    for (let k = 0; k < nx.length; k++) if (nodes[nx[k]].dir === dir) straight = nx[k];
    if (signals && inJ[cellOf(from)]) {
      // at a signal the car keeps the move it picked at the junction's first node: turn where that move turns, else on
      if (!straightOnly && car.move) { const t = signals.turnAt(from, car.move); if (t >= 0) return t; }
      return straight >= 0 ? straight : nx[0]; // shortcut: no straight way only where the picked move turns; a stale move (put()) takes the first link
    }
    if (straight < 0) return nx[(rng() * nx.length) | 0];
    if (straightOnly || rng() < 0.5) return straight;
    let k = (rng() * (nx.length - 1)) | 0;
    if (nx[k] === straight) k = nx.length - 1; // straight is skipped; the others share the rest evenly
    return nx[k];
  }
  // A move through a signalled junction, picked at its first node: straight 40 %, right 30 %, left 30 % among those the
  // junction has (signals.exitOf: never a U-turn; a left only at a T, on its own arrow: light()). A route drawn again at the line
  // (redraw: its stop node) only swaps to a move that is green now, a move given up (skip) is left out, and with nothing
  // else allowed the move it had (keep) stays: a swap to a red move would wait a whole cycle.
  let redraw = -1, skip = -1, keep = -1;
  const greenNow = (k) => redraw < 0 || (k === 3 ? signals.leftStateOf(redraw, now) : signals.stateOf(redraw, now)) === 0;
  const can = (e, k, who, marks) => { if (skip === k) return false; const x = signals.exitOf(e, k); return x >= 0 && greenNow(k) && !(marks[x] & who) && (who !== HEAVY || heavyOk[x]); };
  function pickMove(car, e) {
    if (car.steer) {
      const k = car.steer(e), x = k < 0 ? -1 : signals.exitOf(e, k);
      if (x >= 0 && !(avoid[x] & car.cls)) { redraw = skip = keep = -1; return k; } // else something stands in that street since: any other way
    }
    // not into a street where a parked thing would hold it up for good, unless there is no other; then rather behind one that only waits there
    let st = 0, rt = 0, lt = 0;
    for (let tier = 0; ; tier++) {
      const who = tier < 2 ? car.cls : 0, marks = tier ? lasting : avoid;
      st = can(e, 0, who, marks) ? 0.4 : 0; rt = can(e, 1, who, marks) && !(car.cls !== LIGHT && wideTurn[e]) ? 0.3 : 0;
      // shortcut: a bus or truck turning left (a one-cell quarter circle in the far junction cell) swings ~5 u over the sidewalk
      // corner, so heavy vehicles go straight or right; upgrade with a wider left-turn curve
      lt = car.vehicle.kind !== "heavy" && can(e, 3, who, marks) ? 0.3 : 0;
      if (st + rt + lt > 0 || tier === 2 || (keep >= 0 && !(marks[signals.exitOf(e, keep)] & who))) break;
    }
    const k = keep;
    redraw = skip = keep = -1; // only the junction right after the line
    if (st + rt + lt === 0) return k < 0 ? 0 : k; // nothing else allowed: the move it had (none: straight on)
    const x = rng() * (st + rt + lt);
    return x < st ? 0 : x < st + rt ? 1 : 3;
  }
  // one turn per junction crossing: no loops inside a box, so its route always fits the plan
  function turned(car, q) {
    for (let p = q; p >= 0; p--) {
      const a = car.ahead[p], b = p > 0 ? car.ahead[p - 1] : car.to;
      if (!inJ[cellOf(a)]) return false;
      if (nodes[a].dir !== nodes[b].dir) return true;
    }
    return false;
  }
  // a bend (outside junctions) gets one turn per cell too: the link back to the cell's other lane would make a 2-cycle
  const sameCell = (car, q) => cellOf(q === 0 ? car.to : car.ahead[q - 1]) === cellOf(q === 0 ? car.from : q === 1 ? car.to : car.ahead[q - 2]);
  const extend = (car, q) => {
    const from = q === 0 ? car.to : car.ahead[q - 1];
    if (signals && inJ[cellOf(from)] && !inJ[cellOf(q === 0 ? car.from : q === 1 ? car.to : car.ahead[q - 2])]) car.move = pickMove(car, from);
    car.ahead[q] = pickNext(car, from, signals !== null && (turned(car, q - 1) || sameCell(car, q)));
  };

  // The body: the track point, except within `half` of a corner, where it rides the quarter circle of radius `half`
  // that joins the two legs (inside the turn cell; a U-turn's two corners make a half loop), heading along its tangent.
  // shortcut: corners are right angles, as every link on this grid is; a bend of another angle needs its own fillet.
  function pose(car) {
    const tx = cx(car.to), ty = cy(car.to), dTo = Math.hypot(tx - car.tx, ty - car.ty);
    if (dTo > 1e-6) { car.ux = (tx - car.tx) / dTo; car.uy = (ty - car.ty) / dTo; } // the move loop may stop on a node
    let vx = 0, vy = 0, ax = car.ux, ay = car.uy, bx = 0, by = 0, s = -1;
    if (dTo < half) { // a corner at `to`: the next leg is toward the first plan node elsewhere
      for (let q = 0; q < PLAN; q++) {
        const n = car.ahead[q], L = Math.hypot(cx(n) - tx, cy(n) - ty);
        if (L > 1e-6) { bx = (cx(n) - tx) / L; by = (cy(n) - ty) / L; break; }
      }
      if (ax * bx + ay * by < 0.99) { vx = tx; vy = ty; s = half - dTo; }
    }
    if (s < 0) { // a corner at `from`: we came in along the last leg
      const fx = cx(car.from), fy = cy(car.from), dFrom = Math.hypot(car.tx - fx, car.ty - fy);
      if (dFrom < half && car.ux * car.ix + car.uy * car.iy < 0.99) { vx = fx; vy = fy; ax = car.ix; ay = car.iy; bx = car.ux; by = car.uy; s = half + dFrom; }
    }
    car.arc = s >= 0;
    if (car.arc) {
      const t = arcAngle(s, half), c = Math.cos(t), sn = Math.sin(t);
      car.x = vx + half * (bx - ax - bx * c + ax * sn); car.y = vy + half * (by - ay - by * c + ay * sn);
      car.hx = ax * c + bx * sn; car.hy = ay * c + by * sn;
    } else if (car.go >= 0) lay(car, 0, car);
    else { car.x = car.tx; car.y = car.ty; car.hx = car.ux; car.hy = car.uy; }
    if (car.ox || car.oy || car.oa) { // off its line yet
      const c = Math.cos(car.oa), s = Math.sin(car.oa), hx = car.hx;
      car.x += car.ox; car.y += car.oy; car.hx = hx * c - car.hy * s; car.hy = car.hy * c + hx * s;
    }
    car.angle = Math.atan2(car.hx, -car.hy);
    if (car.angle < 0) car.angle += TAU;
  }
  // As it drives, never standing; and under 1 u a frame, however long that is, or with what it drives it would be seen to jump.
  function ease(car) {
    const way = Math.min(EASE * step, car.speed * step, 0.9), far = Math.hypot(car.ox, car.oy), k = far > way ? 1 - way / far : 0;
    car.ox *= k; car.oy *= k;
    if (car.speed > 0) car.oa = Math.sign(car.oa) * Math.max(0, Math.abs(car.oa) - SWING * step);
  }
  // route distance from the track point to where the next corner's curve starts: 0 on a curve, Infinity past `look`
  function curveAhead(car, look) {
    if (car.arc) return 0;
    let x0 = car.tx, y0 = car.ty, ux = 0, uy = 0, d = 0;
    for (let q = -1; q < PLAN && d <= look + half; q++) {
      const n = q < 0 ? car.to : car.ahead[q], x1 = cx(n), y1 = cy(n), L = Math.hypot(x1 - x0, y1 - y0);
      if (L < 1e-6) continue;
      const vx = (x1 - x0) / L, vy = (y1 - y0) / L;
      if ((ux || uy) && ux * vx + uy * vy < 0.99) return Math.max(0, d - half);
      d += L; ux = vx; uy = vy; x0 = x1; y0 = y1;
    }
    return Infinity;
  }

  function start(car, i, n, to, after) {
    car.ox = car.oy = car.oa = 0;
    car.uid = ++uids; car.from = n; car.to = to; car.wait = car.look = 0; car.yieldTo = car.passes = -1; car.placed = true; car.skip = -1; car.behind = false;
    car.ahead[0] = after;
    for (let q = 1; q < PLAN; q++) extend(car, q);
    car.cf = cellOf(n); car.ct = cellOf(to); car.nres = car.ntail = 0; car.boxS = car.lineS = -1;
    claim(i, car.cf); claim(i, car.ct);
    car.speed = car.cruise;
    tryReserve(car, i);
    const d = DIR[nodes[n].dir], L = seg(n, to);
    car.ix = car.ux = d[0]; car.iy = car.uy = d[1];
    if (L > 1e-6) { car.ux = (cx(to) - cx(n)) / L; car.uy = (cy(to) - cy(n)) / L; }
    pose(car);
  }

  // The nodes listed square by square: those of square a are inArea[areaAt[a]] to inArea[areaAt[a + 1] - 1]. Cars are placed on
  // nodes drawn from the squares the ring round the camera touches (ring, nring; ringNodes in all), each as likely as any
  // other, so how soon the fleet is there does not depend on how big the city is.
  const across = Math.ceil(cols / AREA), down = Math.ceil(lanes.rows / AREA), areaAt = new Int32Array(across * down + 1), inArea = new Int32Array(nodes.length), ring = new Int32Array(across * down);
  const areaOf = (n) => Math.floor(nodes[n].r / AREA) * across + Math.floor(nodes[n].c / AREA);
  for (let n = 0; n < nodes.length; n++) areaAt[areaOf(n) + 1]++;
  for (let a = 0; a < ring.length; a++) areaAt[a + 1] += areaAt[a];
  for (let n = nodes.length - 1, left = areaAt.slice(1); n >= 0; n--) inArea[--left[areaOf(n)]] = n;
  let nring = 0, ringNodes = 0;
  function findRing(camX, camY, keepR, placeR) {
    const side = AREA * tile, c1 = Math.min(across - 1, Math.floor((camX + keepR) / side)), r1 = Math.min(down - 1, Math.floor((camY + keepR) / side));
    nring = ringNodes = 0;
    for (let r = Math.max(0, Math.floor((camY - keepR) / side)); r <= r1; r++) for (let c = Math.max(0, Math.floor((camX - keepR) / side)); c <= c1; c++) {
      const dx = Math.abs((c + 0.5) * side - camX), dy = Math.abs((r + 0.5) * side - camY), a = r * across + c, n = areaAt[a + 1] - areaAt[a];
      if (n === 0 || Math.hypot(Math.max(0, dx - side / 2), Math.max(0, dy - side / 2)) > keepR || Math.hypot(dx + side / 2, dy + side / 2) < placeR) continue;
      ring[nring++] = a; ringNodes += n;
    }
  }

  function place(car, i, camX, camY, keepR, placeR) {
    for (let t = 0; t < TRIES && ringNodes > 0; t++) {
      let k = (rng() * ringNodes) | 0, a = 0;
      for (let n; k >= (n = areaAt[ring[a] + 1] - areaAt[ring[a]]); a++) k -= n;
      const n = inArea[areaAt[ring[a]] + k];
      const d = Math.hypot(cx(n) - camX, cy(n) - camY);
      if (d >= placeR && d <= keepR && placeAt(car, i, n)) return;
    }
  }
  function placeAt(car, i, n) {
    if ((car.cls === HEAVY && !heavyOk[n]) || avoid[n] & car.cls) return false;
    const x = cx(n), y = cy(n);
    let ok = true;
    for (let j = 0; j < cars.length; j++) {
      const o = cars[j];
      if (o === car || !o.placed) continue;
      // room for either car to stop behind the other from its speed
      const v = Math.max(car.cruise, o.speed), need = (car.vehicle.length + o.vehicle.length) / 2 + GAP + (v * v) / (2 * BRAKE) + 2;
      if (Math.hypot(o.tx - x, o.ty - y) < need) { ok = false; break; }
    }
    for (let j = 0; j < things.length && ok; j++) {
      const t = things[j], need = car.vehicle.length / 2 + GAP + (car.cruise * car.cruise) / (2 * BRAKE) + 2;
      ok = Math.abs(t.x - x) >= t.ex + need || Math.abs(t.y - y) >= t.ey + need;
    }
    if (!ok) return false;
    const to = pickNext(car, n, false);
    const k0 = cellOf(n), k1 = cellOf(to);
    if (noSpawn[k0] || noSpawn[k1] || owner[k0] !== 0 || owner[k1] !== 0) return false;
    car.tx = x; car.ty = y;
    start(car, i, n, to, pickNext(car, to, signals !== null && cellOf(to) === cellOf(n)));
    // no popping in already committed to a light, nor at the back of a queue (a car within QUEUE ahead on the route),
    // nor too near a curve to slow down for it
    const v2 = car.speed * car.speed, curve = curveAhead(car, v2 / BRAKE);
    if (car.nres >= AHEAD && car.boxS < 0 && !(signals && leadRoom(car, i, QUEUE) < QUEUE) && 2 * BRAKE * curve >= v2 - V_TURN * V_TURN && (!fits || fits(car))) return true;
    releaseAll(car, i); car.placed = false; car.x = car.y = -1e9; // would pop in with no room to stop: try another spot
    return false;
  }

  function update(dtMs, camX, camY, keepR, placeR, tMs = 0) {
    const dt = Math.min(dtMs, MAX_DT) / 1000;
    now = tMs; step = dt; clock += dt * 1000;
    obOn = false;
    if (ob) {
      obX = ob.x + ob.w / 2; obY = ob.y + ob.h / 2;
      // the cells under his box (far edges exclusive: a box ending on a lane cell's edge is not on it)
      const c0 = Math.floor(ob.x / tile), c1 = Math.ceil((ob.x + ob.w) / tile) - 1, r0 = Math.floor(ob.y / tile), r1 = Math.ceil((ob.y + ob.h) / tile) - 1;
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) if (c >= 0 && r >= 0 && c < cols && r < lanes.rows && seen[r * cols + c] === 1) obOn = true;
    }
    findRing(camX, camY, keepR, placeR);
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      if (car.reserved) continue;
      if (car.placed && !car.halted && !car.halting && !car.loose && Math.hypot(car.x - camX, car.y - camY) > keepR) { // a halted or loose one is the caller's (remove)
        releaseAll(car, i); car.placed = false; car.x = car.y = -1e9;
      }
      if (!car.placed) place(car, i, camX, camY, keepR, placeR);
    }
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      if (!car.placed) { car.blockedByKino = false; car.kinoMs = 0; continue; }
      if (car.halted) { if (car.wake >= 0) wakeUp(car, i, dt * 1000); continue; }
      if (car.loose) continue;
      car.held = car.behind = false; car.blk = -1;
      const len = car.vehicle.length, hx = car.hx, hy = car.hy;
      const room = leadRoom(car, i, len + GAP + (car.speed * car.speed) / (2 * BRAKE));
      car.lead = leadCar;
      let target = car.cruise;
      if (room < Infinity) target = Math.min(target, room > 0 ? Math.sqrt(2 * BRAKE * room) : 0);
      if (things.length || car.go >= 0) target = Math.min(target, pass(car, i, room));
      // curves at V_TURN, braking for them with half the brake
      const curve = curveAhead(car, (car.speed * car.speed) / BRAKE);
      if (curve < Infinity) target = Math.min(target, Math.sqrt(V_TURN * V_TURN + BRAKE * curve));
      // a box taken before the line goes back if the light now says stop and we still can
      if (car.boxS >= 0) {
        const r = pathTo(car, car.boxQ - 1) + half - len / 2;
        if (r < 0) car.boxS = -1;
        else if (mustStop(car, car.boxS, car.boxQ, r) || (things.length && brakeDist(car.speed) < r && thingAhead(car, pathTo(car, car.nres - 1) + half) < Infinity)) {
          const a = car.boxQ, b = car.nres;
          car.nres = a; car.boxS = -1;
          for (let q = a; q < b; q++) drop(car, i, cellOf(car.ahead[q]));
          if (car.nsw) releaseSwing(car, i, true);
        }
      }
      // reservations: stop with the nose short of the first cell we do not hold (never past the centre of `to` without ahead[0])
      if (car.nres < AHEAD) {
        tryReserve(car, i);
        if (car.nres < AHEAD) {
          const dTo = Math.hypot(cx(car.to) - car.tx, cy(car.to) - car.ty);
          // one frame of anticipation: braking starts before the stop point is within reach, never after
          let r = Math.max(0, pathTo(car, car.nres) - len / 2 - half - 2 - car.speed * dt);
          if (car.nres === 0) r = Math.max(0, Math.min(r, dTo - car.speed * dt));
          target = Math.min(target, Math.sqrt(STOP_BRAKE * r)); // half the brake: the stop point can move up to a cell nearer when nres drops
        }
      }
      // Kino in the corridor: brake to stop GAP behind him. One that cannot stop in time brakes as hard as it can and
      // still hits him (the game's hit test), slower. Blocked: sure to stop short of him (one that stands is), and
      // so until he leaves the corridor; the honk clock (kinoMs) runs once it is slow.
      let kino = false;
      if (obOn || (ob && car.go >= 0)) {
        const v = car.speed, e = kinoEdge(car, len / 2 + v * v / (2 * BRAKE) + GAP + half);
        if (e < Infinity) {
          target = Math.min(target, Math.sqrt(2 * BRAKE * Math.max(0, e - len / 2 - GAP - v * dt)));
          kino = car.blockedByKino || v === 0 || brakeDist(v) < e - len / 2 - (v < SLOW ? 0 : 1); // a crawl may be a hair from him
        }
      }
      car.kinoMs = !kino ? 0 : car.speed < SLOW ? car.kinoMs + dt * 1000 : car.kinoMs;
      car.blockedByKino = kino;
      if (loose.length) target = Math.min(target, shortOfLoose(car));
      if (walkers) target = Math.min(target, giveWay(car, i, dt));
      if (car.halting) target = Math.min(target, car.stuck >= GIVE_UP_MS || clearAt(car, brakeDist(car.speed)) ? 0 : V_TURN);
      if (car.speed < target) car.speed = Math.min(target, car.speed + ACCEL * dt);
      else car.speed = Math.max(target, car.speed - BRAKE * dt);

      let rem = car.speed * dt, moved = 0;
      if (car.go >= 0) rem *= hx * car.ux + hy * car.uy; // the body's speed, along the lane
      for (let k = 0; k < 8; k++) {
        const tx = cx(car.to), ty = cy(car.to), dx = tx - car.tx, dy = ty - car.ty, d = Math.hypot(dx, dy);
        if (d > 1e-6) { car.ux = dx / d; car.uy = dy / d; }
        if (d > rem && d > 1e-6) { car.tx += car.ux * rem; car.ty += car.uy * rem; moved += rem; break; }
        if (car.nres === 0) { car.tx = tx; car.ty = ty; moved += d; car.speed = 0; break; } // wait at the centre until the next cell is ours
        car.tx = tx; car.ty = ty; rem -= d; moved += d; car.ix = car.ux; car.iy = car.uy;
        const old = car.cf, back = seg(car.from, car.to);
        car.from = car.to; car.cf = car.ct; car.to = car.ahead[0]; car.ct = cellOf(car.to);
        claim(i, car.ct); // already ours unless the gridlock breaker pushed us through
        car.ahead.copyWithin(0, 1); extend(car, PLAN - 1);
        car.nres--;
        if (car.boxS >= 0 && --car.boxQ < 0) car.boxS = -1;
        if (signals && old !== car.cf && contested[old]) addTail(car, i, old, back - moved); // tailD gets this frame's `moved` below
        else drop(car, i, old);
        tryReserve(car, i);
      }
      for (let q = 0; q < car.ntail;) {
        car.tailD[q] += moved;
        if (car.tailD[q] - half > len / 2 + 2) removeTail(car, i, q); else q++;
      }
      if (car.go >= 0) {
        car.go += moved;
        const w = car.way, done = car.go >= w.end;
        while (w.a < w.n && (done || car.go - len / 2 - 6 >= w.edge + w.a * tile)) { const q = w.a++ * 2; drop(car, i, w.cells[q]); drop(car, i, w.cells[q + 1]); }
        if (done) { car.go = -1; w.a = w.n = 0; }
      }
      // The breaker clock runs only while a crossing car's reservation holds us back, not a light or a queue ahead. It is
      // reset by moving or by following the car ahead in our lane; at a red, or while the cars holding us back end at a
      // light or a moving car, it pauses: a gridlock running through cars that wait at lights adds up over the cycles.
      // Waiting for Kino (or for a car that waits for him) is not a gridlock: it pauses too. Nor is a parked thing.
      const b = car.blk >= 0 ? cars[car.blk] : null;
      if (car.speed >= SLOW || car.nres >= AHEAD || car.behind || (signals && b && b.hx * hx + b.hy * hy >= 0.5)) car.wait = 0;
      else if (!car.held && !kino && !(signals && b && inLine(i))) car.wait += dt * 1000;
      if (car.nsw) releaseSwing(car, i, false);
      if (signals) countRedEntry(car, len);
      if (car.ox || car.oy || car.oa) ease(car);
      pose(car);
      if (car.halting) settle(car, i, dt * 1000);
    }
  }

  // --- giving way at a crosswalk without lights ---
  // The speed that leaves it before the first one ahead where somebody wants to cross: it says so (yieldTo) as soon as it sees them, unless it could not stop
  // at its ease, or would stand on another crosswalk or in a junction. It waits until they are across; not for ever for who does not start.
  // Nor does it go onto one, wanted or not, without room for all of it after that: a queue would stand on it.
  function giveWay(car, i, dt) {
    const w = walkers(), len = car.vehicle.length, v = car.speed;
    if (!w.near(car.tx, car.ty, SEES)) { car.yieldTo = car.passes = -1; return Infinity; }
    let edge = Math.hypot(cx(car.to) - car.tx, cy(car.to) - car.ty) - half, last = -1, passing = w.zoneOf(cellOf(car.from)) === car.passes; // edge: how far it is to the near edge
    for (let q = -1; q < PLAN && edge <= SEES; q++, edge += q < PLAN ? seg(planAt(car, q - 1), car.ahead[q]) : 0) {
      const z = w.zoneOf(cellOf(planAt(car, q)));
      if (z < 0 || z === last) continue;
      last = z;
      const room = edge - len / 2 - SHORT, stop = v * v / (2 * STOP_BRAKE), wanted = w.wanted(z);
      if (z === car.passes) passing = true;
      if (room < -SHORT) continue; // its nose is on it
      const full = car.go < 0 && room < stop + 2 * half && stop / 1.5 <= Math.max(2, room) && !roomAfter(car, i, q, edge, w) && standsClear(car, edge - SHORT, w);
      if (full) { if (z === car.passes) car.passes = -1; } // it stands anyway: it gives way anew
      else if (!wanted || z === car.passes) continue;
      if (car.yieldTo !== z) {
        // on its way round something: only if it is back in its lane by then
        if (!full && ((car.go >= 0 && car.way.end - car.go > room) || stop + v * dt > room || !standsClear(car, edge - SHORT, w))) continue;
        car.yieldTo = z; car.stoodMs = 0;
      }
      if (full) car.stoodMs = 0;
      else if (v < SLOW && room < 8) car.stoodMs += dt * 1000; // the first in line; those behind wait for it
      if (wanted === 1 && car.stoodMs > STARTS_MS) { car.passes = z; passing = true; continue; }
      return Math.sqrt(2 * STOP_BRAKE * Math.max(0, room - v * dt)); // a frame ahead
    }
    car.yieldTo = -1;
    if (!passing) car.passes = -1;
    return Infinity;
  }
  // Is there room for it after the crosswalk that begins with node q of its plan, `edge` ahead: behind the car in front, even if that one stops hard, and before
  // cells it has to keep clear for who goes round something parked (keepRoom)? What stands in its own lane it goes round, unless nobody can.
  function roomAfter(car, i, q, edge, w) {
    const z = w.zoneOf(cellOf(planAt(car, q))), { behind, blk } = car;
    for (; q < PLAN && w.zoneOf(cellOf(planAt(car, q))) === z; q++) edge += q + 1 < PLAN ? seg(planAt(car, q), car.ahead[q + 1]) : tile;
    const need = edge + car.vehicle.length + GAP, end = Math.min(PLAN, q + exitCells(car.vehicle));
    if (things.length && q >= 0 && keepRoom(car, i, q, end) < end) { car.behind = behind; car.blk = blk; return false; }
    leadRoom(car, i, need);
    if (leadCar >= 0) return leadAt - leadHalf + cars[leadCar].speed ** 2 / (2 * BRAKE) >= need;
    if (!leadThing || leadAt - leadHalf >= need || q >= PLAN || !(avoid[planAt(car, q)] & car.cls)) return true;
    car.behind = true;
    return false;
  }
  // Would it stand on no crosswalk and in no junction with its nose that much further along its way?
  function standsClear(car, nose, w) {
    for (let s = nose - car.vehicle.length; ; s = Math.min(nose, s + half)) {
      let x = car.tx + car.ux * s, y = car.ty + car.uy * s;
      for (let q = -1, left = s; q < PLAN && left > 0; q++) { // along its plan
        const n = planAt(car, q), px = q < 0 ? car.tx : cx(planAt(car, q - 1)), py = q < 0 ? car.ty : cy(planAt(car, q - 1)), L = Math.hypot(cx(n) - px, cy(n) - py);
        if (L < 1e-6) continue;
        x = px + (cx(n) - px) * Math.min(1, left / L); y = py + (cy(n) - py) * Math.min(1, left / L);
        left -= L;
      }
      const k = Math.floor(y / tile) * cols + Math.floor(x / tile);
      if (inJ[k] || w.isCross(k)) return false;
      if (s === nose) return true;
    }
  }

  // --- a car told to stop where it is (halt) ---
  // where nobody should stand: junctions, crosswalks at a light, and the cells a bend swings bodies through
  const bad = new Uint8Array(size);
  for (let n = 0; n < nodes.length; n++) {
    if (noSpawn[cellOf(n)]) bad[cellOf(n)] = 1;
    if (!inJ[cellOf(n)]) for (const m of nodes[n].next) if (cellOf(m) === cellOf(n)) {
      bad[cellOf(n)] = 1;
      for (const mask of swings.values()) for (let s2 = 0; s2 < NEAR; s2++) { const k = mask & (1 << s2) ? swept(n, m, s2) : -1; if (k >= 0) bad[k] = 1; }
    }
  }
  // a crosswalk goes on over the lanes that leave the junction
  if (signals) for (const j of signals.junctions) for (const { dir, stopNodes: [stop] } of j.approaches) {
    let deep = -1;
    for (let m = stop; m >= 0 && !inJ[cellOf(m)]; m = straightNext(m)) deep++;
    for (const x of j.cells) {
      let m = lanes.at(x.c, x.r, (dir + 2) % 4);
      while (m >= 0 && inJ[cellOf(m)]) m = straightNext(m);
      for (let k = 0; k < deep && m >= 0; k++, m = straightNext(m)) bad[cellOf(m)] = 1;
    }
  }
  // would the body stand clear of those if it stopped d further on?
  // The crosswalks without lights too, and on a one-way street the one beyond a junction, which `bad` does not have: walkers knows them all.
  const clearAt = (car, d) => clearOfBad(car, d) && (walkers === null || standsClear(car, d + car.vehicle.length / 2, walkers()));
  function clearOfBad(car, d) {
    if (car.go >= 0 || car.arc || (stopOf && stopOf[car.from] >= 0)) return false; // off its line, or past a stop line
    const tail = d - car.vehicle.length / 2 - 2, nose = d + car.vehicle.length / 2 + 2; // cell edges along the route, from the track point
    let s = Math.hypot(cx(car.to) - car.tx, cy(car.to) - car.ty);
    if (bad[car.cf] && s - seg(car.from, car.to) + half > tail) return false;
    for (let q = 0; q < car.ntail; q++) if (bad[car.tailK[q]] && half - car.tailD[q] > tail) return false;
    for (let q = -1; q < PLAN; q++) {
      const n = q < 0 ? car.to : car.ahead[q];
      if (q >= 0) s += seg(q > 0 ? car.ahead[q - 1] : car.to, n);
      if (s - half >= nose) return true;
      if (bad[cellOf(n)] && s + half > tail) return false;
    }
    return true;
  }
  // It stands: from now on a parked thing. In a good place it gives back all it held; where it could not roll on it keeps its
  // way out, or whoever took it would shut it in there.
  function settle(car, i, ms) {
    car.stuck = car.speed < 5 || car.stuck >= GIVE_UP_MS ? car.stuck + ms : 0;
    if (car.speed > 0) return;
    car.clear = clearAt(car, 0);
    if (!car.clear && car.stuck < GIVE_UP_MS) return;
    if (car.clear) {
      const n = car.nres;
      car.nres = 0; car.boxS = -1;
      for (let q = 0; q < n; q++) drop(car, i, cellOf(car.ahead[q]));
      if (car.nsw) releaseSwing(car, i, true);
      letGo(car, i);
    }
    car.halting = false; car.halted = true; car.wake = -1;
    car.pace = car.cruise; car.cruise = 0; // sure to stand, for who wants to cross ahead of it
    car.held = car.behind = car.blockedByKino = false; car.blk = car.lead = car.shut = -1; car.wait = car.look = car.kinoMs = 0;
    renew();
  }
  const under = (car, q) => (q === -2 ? car.cf : q === -1 ? car.ct : car.tailK[q]); // the cells it stands on, q from -2
  const letGo = (car, i) => { for (let q = -2; q < car.ntail; q++) free(i, under(car, q)); };
  // Told to drive on: it takes the cells it stands on, so that nobody else sets off round it; who is on their way round holds them
  // until they have passed. The one waiting, or halted, behind it may have some of those under its tail: that one waits for it, not the
  // other way round. Then it is back among the cars.
  function wakeUp(car, i, ms) {
    let mine = true;
    for (let q = -2; q < car.ntail; q++) {
      const k = under(car, q), o = owner[k];
      if (o === 0) owner[k] = i + 1; else if (o !== i + 1 && !((cars[o - 1].behind || cars[o - 1].halted) && cars[o - 1].go < 0)) mine = false;
    }
    car.wake = Math.max(0, car.wake - ms);
    if (car.wake > 0 || !mine) return;
    stand(car);
    renew();
  }
  function stand(car) { // no more halted, or going to be
    if (car.halted) car.cruise = car.pace;
    car.halting = car.halted = false; car.stuck = 0; car.wake = -1;
  }

  // The cars holding car i back (each one's blocker, else the car it follows; behind a parked thing, who shuts the way round it)
  // end at one that moves, or at one first at a red with its way through free: a queue that drains, not a gridlock. A chain
  // back to i, or into a stopped car nothing holds and no light stops, is one.
  function inLine(i) {
    let j = cars[i].blk;
    for (let g = 0; g < cars.length && j >= 0 && j !== i; g++) {
      const o = cars[j];
      if (o.speed >= SLOW || o.blockedByKino || o.halted || (o.behind && o.shut < 0)) return true;
      const next = o.behind ? o.shut : o.blk >= 0 ? o.blk : o.lead;
      if (next < 0) return o.held;
      j = next;
    }
    return false;
  }

  // a red entry: the nose crosses a stop node's line (its cell edge toward the junction) while the car's light is red
  function countRedEntry(car, len) {
    const dTo = Math.hypot(cx(car.to) - car.tx, cy(car.to) - car.ty);
    let s = -1, dist = 0, q = 0;
    if (stopOf[car.from] >= 0) { s = car.from; dist = dTo - seg(car.from, car.to); q = -1; }
    else if (stopOf[car.to] >= 0) { s = car.to; dist = dTo; }
    if (s < 0) return;
    const f = len / 2 - dist - half;
    if (s === car.lineS && car.lineF <= 0 && f > 0 && light(car, s, q) === 2) stats.redEntries++;
    car.lineS = s; car.lineF = f;
  }

  // snap car i to node n heading for `to`, then `after` (tests and scripted scenes)
  function put(i, x, y, n, to, after) {
    const car = cars[i];
    remove(car);
    car.tx = x; car.ty = y;
    start(car, i, n, to, after);
  }

  // everybody on the street up to node n, back to the junctions it is entered from, will be held up there
  function spread(n, who) {
    const todo = [n];
    while (todo.length) {
      const m = todo.pop();
      if (inJ[cellOf(m)] || (avoid[m] & who) === who) continue;
      avoid[m] |= who; todo.push(...nodes[m].prev);
    }
  }
  // Where the line behind a thing in cell c, r of a lane heading d would reach back to a junction: the last node of the lane beside, which leads
  // into it; -1 if it does not.
  function lineEnds(c, r, d) {
    const [dx, dy] = DIR[d], [lx, ly] = DIR[(d + 3) % 4];
    for (let q = 1; q <= IN_LINE; q++) {
      const x = c - dx * q, y = r - dy * q;
      if (!inMap(x, y) || lanes.at(x, y, d) < 0) return -1;
      if (inJ[y * cols + x]) return lanes.at(x + dx + lx, y + dy + ly, (d + 2) % 4);
    }
    return -1;
  }
  const probe = newWay(), most = (k) => Math.max(0, ...all.filter((v) => v.kind !== "heavy").map((v) => v[k])), longest = most("length"), widest = most("width");
  const guided = extra.filter((v) => v.kind === "heavy"), long = Math.max(0, ...guided.map((v) => v.length)), broad = Math.max(0, ...guided.map((v) => v.width));
  const inMap = (c, r) => c >= 0 && r >= 0 && c < cols && r < lanes.rows;
  /** Vehicles standing in the road: [{ x, y, w, h, angle, kind }], centre, length (w), width (h), angle as in pose(). Cars stop
   * behind them and go round them. Replaces the last list (copied); call it when something comes or goes. Those on no lane
   * are ignored; one askew takes up the box around it. Put them exactly in the middle of their lane, along it; not on a car, nor
   * where one going round would come back, nor closer in front of a moving one than it can brake; more than 3 cells past a
   * junction, or a bus stops with its tail in it; and 12 cells or more from one on the other side of the street: nearer, the two
   * may close it both ways while they stand. */
  function setParked(list) {
    kept = list.map(thingOf).filter((t) => t.cells.length); closed = [];
    renew(true);
    if (!signals) return;
    // Trucks are kept out of the loops of a block or two that the parked things leave them. Shutting one may make another: until there is none.
    for (;;) {
      const trapped = [];
      roam.fill(0);
      for (let n = 0; n < nodes.length; n++) if (!inJ[cellOf(n)] && heavyOk[n] && !(avoid[n] & HEAVY) && !roams(n)) trapped.push(n);
      if (!trapped.length) return;
      closed.push(...trapped);
      renew(true);
    }
  }
  // Can a bus or truck get from there to LOOP cells or more? roam: 1 where it can, else who asked last.
  const roam = new Int32Array(nodes.length), todo = new Int32Array(LOOP + 2);
  function roams(n) {
    let end = 1;
    todo[0] = n; roam[n] = n + 2;
    for (let k = 0; k < end; k++) {
      const m = todo[k], w = heavyWay[m], out = heavyOut[m];
      for (let q = 0; q < (w ? 2 : out.length); q++) {
        const x = !w ? out[q] : q === 0 ? w.on : lineEnd.has(m) ? -1 : w.right;
        if (x < 0 || avoid[x] & HEAVY || roam[x] === n + 2) continue;
        if (roam[x] === 1 || end >= LOOP) { roam[n] = 1; return true; }
        roam[x] = n + 2; todo[end++] = x;
      }
    }
    return false;
  }
  const nearby = (t, u) => Math.abs(u.x - t.x) < NEARBY && Math.abs(u.y - t.y) < NEARBY;
  let kept = [], closed = []; // the things of setParked, and the lanes shut to trucks because of them
  const lineEnd = new Set(); // see effect
  function thingOf(of) {
    const { x, y, w, h, angle } = of;
    const hx = Math.abs(Math.sin(angle)), hy = Math.abs(Math.cos(angle)), ex = (w * hx + h * hy) / 2, ey = (w * hy + h * hx) / 2;
    const t = { of, x, y, ex, ey, box: { x: x - ex, y: y - ey, w: ex * 2, h: ey * 2 }, cells: [], first: null, then: null };
    // more than 1 u into a cell, as thingAhead and wayBeside measure it
    for (let r = Math.floor((y - ey + 1) / tile); r * tile < y + ey - 1; r++) for (let c = Math.floor((x - ex + 1) / tile); c * tile < x + ex - 1; c++) if (inMap(c, r) && seen[r * cols + c]) t.cells.push([c, r]);
    return t;
  }
  // What a thing does to the streets, given those near it. marks: up to which node who is held up (node, who, ...); clear: the cells beside it to
  // keep clear; ends: where the line behind it reaches back to a junction.
  function effect(t) {
    const marks = [], clear = [], ends = [];
    for (const [c, r] of t.cells) for (let d = 0; d < 4; d++) {
      const n = lanes.at(c, r, d), [dx, dy] = DIR[d];
      if (n < 0) continue;
      ends.push(lineEnds(c, r, d));
      // where the first in line would stand; if another thing stands there, that one decides
      const x = (l) => (dx ? t.x - dx * (t.ex + GAP + l / 2) : cx(n)), y = (l) => (dy ? t.y - dy * (t.ey + GAP + l / 2) : cy(n));
      const isTaken = (l) => things.some((u) => u !== t && Math.abs(u.x - x(l)) < u.ex + (dx ? l / 2 : half - 1) && Math.abs(u.y - y(l)) < u.ey + (dy ? l / 2 : half - 1));
      if (long && !isTaken(long) && !wayRound(probe, x(long), y(long), d, long, broad)) marks.push(n, LONG);
      const taken = isTaken(longest), can = !taken && wayRound(probe, x(longest), y(longest), d, longest, widest);
      if (can) for (let q = 0; q < probe.n; q++) if (probe.cells[q * 2 + 1] !== probe.cells[q * 2]) clear.push(probe.cells[q * 2 + 1]);
      marks.push(n, taken || can ? HEAVY : HEAVY | LIGHT);
    }
    // and whoever would sweep over it in a bend beside it (tryReserve waits before that bend)
    for (const [c, r] of t.cells) for (let k = 0; k < 100; k++) {
      const n = lanes.at(c - 2 + k % 5, r - 2 + (k / 5 | 0) % 5, k / 25 | 0);
      if (n < 0 || inJ[cellOf(n)]) continue;
      for (const m of nodes[n].next) if (cellOf(m) === cellOf(n)) for (const [v, mask] of swings) for (let s2 = 0; s2 < NEAR; s2++) if (mask & (1 << s2) && swept(n, m, s2) === r * cols + c) marks.push(n, v.kind === "heavy" ? HEAVY | LONG : LIGHT);
    }
    return { marks, clear, ends };
  }
  // The nodes from which the first in line would stand beside another one: nobody is let in there (keepRoom), so nobody would get that far.
  function shutBeside(t) {
    const out = [];
    for (const [c, r] of t.cells) for (let d = 0; d < 4; d++) {
      const n = lanes.at(c, r, d), [dx, dy] = DIR[d];
      if (n >= 0) for (const s of [0, longest / 2, longest]) {
        const q = dx ? Math.floor((t.x - dx * (t.ex + GAP + s)) / tile) : c, p = dy ? Math.floor((t.y - dy * (t.ey + GAP + s)) / tile) : r;
        if (inMap(q, p) && beside[p * cols + q]) out.push(n);
      }
    }
    return out;
  }
  // The things in the road: those of setParked and the halted cars. What a kept one does is worked out once, and again only with a halted one near it.
  function renew(anew = false) { // anew: the kept ones have changed
    const stood = [];
    for (const c of cars) if (c.halted) { const t = thingOf({ x: c.x, y: c.y, w: c.vehicle.length, h: c.vehicle.width, angle: c.angle }); if (t.cells.length) stood.push(t); }
    if (anew || !stood.length) { workOut([]); lasting.set(avoid); }
    if (stood.length) workOut(stood);
    if (!signals) return;
    // routes drawn before: again from the first stop line not passed yet
    for (const car of cars) {
      if (!car.placed || car.loose) continue;
      let q = afterStop(car);
      while (q < PLAN && !(avoid[car.ahead[q]] & car.cls)) q++;
      if (q < PLAN) reroute(car);
      if (!car.halted && car.go < 0 && car.nres) { elsewhere(car, cars.indexOf(car)); beforeBend(car, cars.indexOf(car)); }
    }
  }
  const afterStop = (car) => { let r = car.nres; while (r < PLAN && !stopBefore(car, r)) r++; return r; };
  /** Draws its way again from the first stop line on that it has not been let past. */
  function reroute(car) { for (let r = afterStop(car); r < PLAN; r++) extend(car, r); }
  /** Puts it on the street at that node, as update() does with the others but wherever that is; false: no room there. */
  const enter = (car, n) => !car.placed && placeAt(car, cars.indexOf(car), n);
  /** Would nothing that stands on that street hold it up there for good? */
  const open = (car, n) => !(avoid[n] & car.cls);
  function workOut(stood) {
    things.length = 0; things.push(...kept, ...stood);
    block.fill(0); avoid.fill(0); beside.fill(0); lineEnd.clear();
    for (const t of things) for (const [c, r] of t.cells) block[r * cols + c] = 1;
    if (!signals) return;
    const alone = kept.map((t) => !stood.some((u) => nearby(t, u)));
    things.forEach((t, i) => {
      const { marks, clear, ends } = alone[i] ? t.first ??= effect(t) : effect(t);
      for (let k = 0; k < marks.length; k += 2) spread(marks[k], marks[k + 1]);
      for (const k of clear) beside[k] = 1;
      for (const n of ends) lineEnd.add(n);
    });
    things.forEach((t, i) => { for (const n of alone[i] ? t.then ??= shutBeside(t) : shutBeside(t)) spread(n, LIGHT | LONG); });
    for (const n of closed) avoid[n] |= HEAVY;
    // Nor a bus or truck into a street from whose end it has no way on. Its right turn there is none where the line behind a parked thing ends at
    // that corner: it swings over the last one, who waits for the lane that it is in. Shutting one street may leave another without: until none is.
    const free = (n) => n >= 0 && !(avoid[n] & HEAVY);
    for (let more = true; more;) {
      more = false;
      for (const { end, on, right } of heavyWays) if (free(end) && !free(on) && (!free(right) || lineEnd.has(end))) { spread(end, HEAVY); more = true; }
    }
  }
  const planAt = (car, p) => (p < 0 ? car.to : car.ahead[p]);
  // The plan index of the first node of the junction it is coming to (-1: `to`), as far as its plan goes; -2: it is in one, or there is none.
  function entryOf(car) {
    if (inJ[cellOf(car.from)]) return -2;
    let q = -1;
    while (q < PLAN && !inJ[cellOf(planAt(car, q))]) q++;
    return q < PLAN ? q : -2;
  }
  // Its way through the junction entered at plan index q. good: there is room for all of it after that before the next thing that stands, and none
  // where it swings; open: that, and nobody has a cell of it; end: the plan up to there; turn, cells: the turn's cell, and those it swings over.
  function through(car, i, q) {
    let last = q, turn = -1, good = true, open = true;
    while (last + 1 < PLAN && inJ[cellOf(planAt(car, last + 1))]) last++;
    const end = Math.min(PLAN, last + 1 + exitCells(car.vehicle)), cells = [];
    if (thingAhead(car, pathTo(car, PLAN - 1)) - car.vehicle.length - GAP < pathTo(car, last) + half) good = false;
    for (let r = q + 1; r <= last && turn < 0; r++) {
      const n = car.ahead[r], b = planAt(car, r - 1);
      if (nodes[n].dir === nodes[b].dir) continue;
      turn = cellOf(n);
      for (let s2 = 0; s2 < NEAR; s2++) {
        const c = car.swing & (1 << s2) ? swept(b, n, s2) : -1;
        if (c < 0) continue;
        if (block[c]) good = false;
        if (owner[c] !== 0 && owner[c] !== i + 1) open = false;
        if (contested[c]) cells.push(c);
      }
    }
    return { good, open: good && open && conflict(car, i, 0, end) < 0, end, turn, cells };
  }
  // The plan index of the first node past the line of the junction ahead, or -1.
  function afterLine(car) {
    for (let p = -1; p < PLAN && !inJ[cellOf(planAt(car, p))]; p++) if (stopOf[planAt(car, p)] >= 0) return p + 1;
    return -1;
  }
  function takeBox(car, i, { end, turn, cells }) {
    car.nres = end;
    for (let r = 0; r < end; r++) claim(i, cellOf(car.ahead[r]));
    cells.forEach((c, r) => { claim(i, c); car.swK[r] = c; });
    car.nsw = cells.length; car.swC = turn;
  }
  // Something has come to stand where a car that is past its line would wait with its tail in the junction, for good if it cannot go round it: it
  // takes another way out, if there is one that it can have now, or stops short of the junction.
  function elsewhere(car, i) {
    const q = entryOf(car);
    if (q < -1 || q >= car.nres || through(car, i, q).good) return;
    const entry = planAt(car, q), old = car.ahead.slice(), had = car.nres, move = car.move, turn = old.find((n, p) => p > q && inJ[cellOf(n)] && nodes[n].dir !== nodes[entry].dir);
    for (const k of [0, 1, 3]) {
      const x = signals.exitOf(entry, k);
      if (k === (turn === undefined ? 0 : (nodes[turn].dir - nodes[entry].dir + 4) % 4) || x < 0 || avoid[x] & car.cls || (car.cls !== LIGHT && (k === 3 || !heavyOk[x] || (k === 1 && wideTurn[entry])))) continue;
      car.move = k;
      for (let p = q + 1; p < PLAN; p++) if (p === q + 1) car.ahead[p] = pickNext(car, entry, false); else extend(car, p);
      const w = through(car, i, q);
      if (!w.open) { car.ahead.set(old); continue; }
      car.nres = w.end;
      releaseSwing(car, i, true);
      for (let r = 0; r < had; r++) drop(car, i, cellOf(old[r]));
      takeBox(car, i, w);
      return;
    }
    car.move = move;
    if (car.boxS >= 0 && holdOff(car, i, car.boxQ)) car.boxS = -1; // at its line, as if it had never had leave
    else if (holdOff(car, i, q)) { car.boxS = -1; car.short = true; }
  }
  // The cells of the plan from node q on are given back, if the car can still stop before them.
  function holdOff(car, i, q) {
    if (q < 0 || pathTo(car, q) - half - car.vehicle.length / 2 < brakeDist(car.speed) + 1) return false;
    const had = car.nres;
    car.nres = q;
    for (let r = q; r < had; r++) drop(car, i, cellOf(car.ahead[r]));
    releaseSwing(car, i, true);
    return true;
  }
  // Nor does it go on into a bend where it would swing over what stands there now (tryReserve would not have let it).
  function beforeBend(car, i) {
    for (let r = 0; r < car.nres; r++) {
      const n = car.ahead[r], b = r > 0 ? car.ahead[r - 1] : car.to;
      if (inJ[cellOf(n)] || cellOf(n) !== cellOf(b) || nodes[n].dir === nodes[b].dir) continue;
      for (let s2 = 0; s2 < NEAR; s2++) { const c = car.swing & (1 << s2) ? swept(b, n, s2) : -1; if (c >= 0 && block[c]) { holdOff(car, i, r - 1); return; } }
    }
  }

  /** The car brakes and stays (car.halted) until resume() or remove(); the others go round it as round one of setParked. In a
   * junction, on a crosswalk at a light, in a bend or out of its lane it first rolls on to where it is out of the way, unless it
   * gets nowhere for GIVE_UP_MS: then it stands there. Far from the camera it is not taken off: that is up to the caller.
   * here: it brakes where it is, whatever it is in the way of: somebody has a hand on its door.
   * False if it is not on the street. Telling it again changes nothing. */
  function halt(car, here = false) {
    if (car.placed && !car.halted && !car.halting) { car.halting = true; car.stuck = 0; }
    if (here && car.halting) car.stuck = GIVE_UP_MS;
    if (car.halted && car.wake >= 0) { // it was about to drive on
      car.wake = -1; car.cruise = 0;
      if (car.clear) letGo(car, cars.indexOf(car));
    }
    return car.placed;
  }
  /** It drives on: at once if it had not come to stand, else in START_MS and when nobody is on their way round it. If one was
   * halted on its way round it (car.go >= 0), free that one first: this one waits for it. */
  function resume(car, now = false) {
    if (now && car.halted) { stand(car); renew(); } // at once: a patrol car that goes after somebody
    else if (car.halted) { if (car.wake < 0) { car.wake = START_MS; car.cruise = car.pace; } } else stand(car);
  }
  // One of those that stand comes or goes: what it is to the others near it is worked out anew.
  function change(t, list) {
    for (const o of kept) if (nearby(o, t)) o.first = o.then = null;
    kept = list;
    renew(true);
  }
  /** Somebody else drives it from here. what: a car of the fleet, whose place is taken by another out of sight; or one that stands, as given to
   * setParked or giveBack. */
  function take(what) {
    if (cars.includes(what)) return remove(what);
    const t = kept.find((o) => o.of === what);
    if (t) change(t, kept.filter((o) => o !== t));
  }
  /** It stands there now, { x, y, w, h, angle } as in setParked, wherever that is: the others go round it where they can. Whether it is in
   * anybody's way. */
  function giveBack(what) {
    const t = thingOf(what);
    if (t.cells.length) change(t, [...kept, t]);
    return t.cells.length > 0;
  }
  /** Off the street, to be placed again elsewhere out of sight, like any other car. */
  function remove(car) {
    const was = car.halted;
    stand(car); releaseAll(car, cars.indexOf(car));
    unlist(car);
    car.placed = false; car.x = car.y = -1e9; car.speed = 0; car.ox = car.oy = car.oa = 0;
    if (was) renew();
  }

  // Those off their lanes. To the others each is as Kino in the way: they stop short of it, and wait as they would for him.
  const loose = [], body = { x: 0, y: 0, w: 0, h: 0 };
  function unlist(car) { const k = loose.indexOf(car); if (k >= 0) loose.splice(k, 1); car.loose = false; }
  function shortOfLoose(car) {
    const was = ob, wasX = obX, wasY = obY, len = car.vehicle.length, v = car.speed;
    let most = Infinity;
    for (let j = 0; j < loose.length; j++) {
      const l = loose[j], hx = Math.abs(l.hx), hy = Math.abs(l.hy);
      if (l === car) continue;
      body.w = l.vehicle.length * hx + l.vehicle.width * hy; body.h = l.vehicle.length * hy + l.vehicle.width * hx;
      body.x = l.x - body.w / 2; body.y = l.y - body.h / 2;
      if (Math.abs(l.x - car.tx) > QUEUE || Math.abs(l.y - car.ty) > QUEUE) continue;
      ob = body; obX = l.x; obY = l.y;
      const e = kinoEdge(car, len / 2 + v * v / (2 * BRAKE) + GAP + half);
      if (e === Infinity) continue;
      most = Math.min(most, Math.sqrt(2 * BRAKE * Math.max(0, e - len / 2 - GAP - v * step)));
      car.behind = true; // no gridlock: the breaker does not push it through
    }
    ob = was; obX = wasX; obY = wasY;
    return most;
  }
  /** It leaves its lane where it is: it holds nothing, and the caller moves it (x, y, hx, hy, angle, speed, and tx, ty as x, y) until attach() or remove(). */
  function detach(car) {
    if (!car.placed || car.loose) return car.loose;
    const was = car.halted;
    stand(car); releaseAll(car, cars.indexOf(car));
    car.loose = true; loose.push(car); car.ox = car.oy = car.oa = 0; // it is where it is
    if (was) renew(); // or the others would go on round where it stood
    return true;
  }
  // The node of the lane under a loose car, or -1. near: any lane within a cell and a half, whatever way it looks.
  function laneUnder(car, near) {
    const c0 = Math.floor(car.x / tile), r0 = Math.floor(car.y / tile), reach = near ? 1 : 0;
    let n = -1, best = near ? 1.5 * tile : 8;
    for (let r = r0 - reach; r <= r0 + reach; r++) for (let c = c0 - reach; c <= c0 + reach; c++) for (let d = 0; d < 4; d++) {
      const m = lanes.at(c, r, d), [dx, dy] = DIR[d];
      if (m < 0 || (!near && car.hx * dx + car.hy * dy < 0.96)) continue;
      const off = dx ? Math.abs(car.y - cy(m)) : Math.abs(car.x - cx(m)), away = near ? Math.hypot(car.x - cx(m), car.y - cy(m)) : off;
      if (away >= best || inJ[cellOf(m)] || straightNext(m) < 0 || block[cellOf(m)]) continue;
      best = away; n = m;
    }
    return n;
  }
  /** Where the lane nearest to a loose car runs beside it, into out ({ x, y, hx, hy }); false: none within a cell and a half. */
  function lane(car, out) {
    const n = laneUnder(car, true);
    if (n < 0) return false;
    const [dx, dy] = DIR[nodes[n].dir];
    out.x = dx ? car.x : cx(n); out.y = dx ? cy(n) : car.y; out.hx = dx; out.hy = dy;
    return true;
  }
  /** Back onto the lane under it, heading as it does, if it is on one and nothing is in the way there. The rules take it for on the lane's line at once;
   * its body stays where it is and eases onto it as it drives. still: nobody is at the wheel, so it stands at once (halted). */
  function attach(car, still = false) {
    if (!car.loose) return false;
    const i = cars.indexOf(car), n = laneUnder(car, false);
    if (n < 0) return false;
    const to = straightNext(n), [dx, dy] = DIR[nodes[n].dir], along = Math.max(0, Math.min(tile - 1, (car.x - cx(n)) * dx + (car.y - cy(n)) * dy)), x = cx(n) + dx * along, y = cy(n) + dy * along;
    if (noSpawn[cellOf(n)] || noSpawn[cellOf(to)] || owner[cellOf(n)] !== 0 || owner[cellOf(to)] !== 0) return false;
    for (let j = 0; j < cars.length; j++) {
      const o = cars[j];
      if (o !== car && o.placed && Math.hypot(o.x - x, o.y - y) < (car.vehicle.length + o.vehicle.length) / 2 + 6) return false;
    }
    const { uid, x: atX, y: atY, angle } = car;
    unlist(car);
    car.tx = x; car.ty = y;
    start(car, i, n, to, pickNext(car, to, signals !== null && cellOf(to) === cellOf(n)));
    car.uid = uid; car.speed = 0; // the same one, with its dents
    car.ox = atX - car.x; car.oy = atY - car.y; car.oa = Math.atan2(Math.sin(angle - car.angle), Math.cos(angle - car.angle));
    pose(car);
    if (still) { halt(car); car.stuck = GIVE_UP_MS; settle(car, i, 0); }
    return true;
  }
  /** It stands, the others can go round it, and no bus or truck is shut in behind any of those that stand: it may stay for good. */
  const passable = (car) => car.halted && !(cars.includes(car) ? (avoid[car.from] | avoid[car.to]) & LIGHT : kept.some((t) => t.of === car && t.cells.some(([c, r]) => inJ[r * cols + c] || [0, 1, 2, 3].some((d) => { const n = lanes.at(c, r, d); return n >= 0 && avoid[n] & LIGHT; })))) && !cars.some((o) => o !== car && o.placed && o.cls === HEAVY && avoid[o.to] & HEAVY);

  /** Does a car stand waiting for that one, of setParked, giveBack or halt: is it the first thing on its way, however far off the car is held up (before a bend,
   *  a junction or a crosswalk that it keeps clear)? */
  function waitsFor(what) {
    const { cells } = kept.find((o) => o.of === what) ?? thingOf({ x: what.x, y: what.y, w: what.vehicle.length, h: what.vehicle.width, angle: what.angle });
    return cars.some((c) => {
      if (c === what || !c.placed || c.halted || !c.behind || c.speed >= SLOW) return false;
      for (let q = -1; q < PLAN; q++) { const k = cellOf(planAt(c, q)); if (block[k]) return cells.some(([x, y]) => y * cols + x === k); }
      return false;
    });
  }

  /** Kino's box { x, y, w, h } (read each update, kept by reference), or null while he is off. */
  const setObstacle = (box) => { ob = box; };

  return { cars, update, put, stats, setObstacle, setParked, halt, resume, remove, take, giveBack, passable, waitsFor, enter, reroute, open, detach, attach, lane };
}
