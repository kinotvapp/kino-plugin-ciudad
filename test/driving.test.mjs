import test from "node:test";
import assert from "node:assert/strict";
import { solidGrid } from "../game/collide.mjs";
import { createDriving, PACE, straighten } from "../game/driving.mjs";
import { VEHICLES } from "../game/vehicles.mjs";

const T = 32, DT = 1000 / 60, FULL = !!process.env.KINO_SIM_FULL, deg = Math.PI / 180, vehicle = (id) => VEHICLES.find((v) => v.id === id);
const [N, E, S, W] = [[0, -1], [1, 0], [0, 1], [-1, 0]], angleOf = ([x, y]) => Math.atan2(x, -y), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const open = solidGrid(200, 200, T, () => false);
// Cells drawn as text: # is solid. The car starts in the middle of the cell (c, r).
const room = (lines, rects) => solidGrid(lines[0].length, lines.length, T, (c, r) => lines[r][c] === "#", rects);
function drive(id, { grid = open, at = [100, 100], face = E, dt = DT, grids = [grid] } = {}) {
  const d = createDriving({ grids });
  d.enter(vehicle(id), (at[0] + 0.5) * T, (at[1] + 0.5) * T, angleOf(face));
  const w = { d, dt, ms: 0, hits: [] };
  w.step = ([x, y] = [0, 0], strength = 1) => { d.update(dt, x * strength, y * strength, x || y ? strength : 0); w.ms += dt; if (d.hit) w.hits.push(d.hit); };
  w.run = (ms, stick, strength, until) => { for (const end = w.ms + ms; w.ms < end;) { w.step(stick, strength); if (until?.()) return true; } return false; };
  return w;
}
// How deep the body is in something solid: its circles, as the walls feel them, against every cell.
function depth(d, grid) {
  let most = 0;
  for (const [x, y, r] of d.circles()) for (let q = Math.floor((y - r) / T); q <= Math.floor((y + r) / T); q++) for (let c = Math.floor((x - r) / T); c <= Math.floor((x + r) / T); c++) {
    if (c >= 0 && q >= 0 && c < grid.cols && q < grid.rows && !grid.cells[q * grid.cols + c]) continue;
    const px = Math.max(c * T, Math.min((c + 1) * T, x)), py = Math.max(q * T, Math.min((q + 1) * T, y));
    most = Math.max(most, r - Math.hypot(x - px, y - py));
  }
  return most;
}

test("from standing to full speed, by the strength of the stick, and each kind its own", () => {
  const top = {}, to = {};
  for (const id of ["taxi", "suv-black", "buseta", "delivery-truck", "motorbike", "police"]) {
    const w = drive(id);
    w.run(8000, E);
    top[id] = w.d.speed;
    const again = drive(id); again.run(8000, E, 1, () => again.d.speed > 0.95 * top[id]); to[id] = again.ms;
    const half = drive(id); half.run(8000, E, 0.5);
    assert.ok(half.d.speed > 0.35 * top[id] && half.d.speed < 0.65 * top[id], `${id}: ${half.d.speed} at half`);
    assert.ok(Math.abs(w.d.y - 100.5 * T) < 1e-6, "it does not go straight");
  }
  if (FULL) console.log("full speed", top, "ms to 95 %", to);
  assert.ok(Math.abs(top.taxi - 204 * PACE) < 3, "1.7 of his run");
  assert.ok(top.motorbike > top.taxi && top.buseta < top.taxi && top["delivery-truck"] < top.taxi);
  assert.ok(to.taxi > 900 && to.taxi < 2500 && to.motorbike < to.taxi && to.buseta > to.taxi);
});

test("let go it rolls out; pointing back it brakes harder; then it is still", () => {
  for (const id of ["taxi", "motorbike", "buseta"]) {
    const way = (stick) => { const w = drive(id); w.run(6000, E); const x = w.d.x; w.run(4000, stick, 1, () => w.d.speed <= 0); return w.d.x - x; };
    const rolls = way([0, 0]), brakes = way(W);
    if (FULL) console.log(id, "lets go", rolls.toFixed(0), "u, brakes", brakes.toFixed(0), "u");
    assert.ok(brakes < 0.7 * rolls && brakes > 20 && rolls < 220, `${id}: ${rolls} ${brakes}`);
    const w = drive(id); w.run(3000, E); w.run(4000); const { x, y, angle } = w.d; w.run(500);
    assert.deepEqual([w.d.speed, w.d.x, w.d.y, w.d.angle], [0, x, y, angle]);
  }
});

test("it turns on an arc of its own, never on the spot, and no wider than a street allows", () => {
  const radius = {};
  for (const id of ["taxi", "motorbike", "delivery-truck", "buseta"]) {
    const w = drive(id); w.run(4000, E);
    // The stick a quarter ahead of the nose all the time: round and round.
    const xs = [], ys = [];
    for (let k = 0; k < 900; k++) { const a = w.d.angle + Math.PI / 2; w.step([Math.sin(a), -Math.cos(a)]); if (k > 300) { xs.push(w.d.x); ys.push(w.d.y); } }
    radius[id] = (Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys)) / 4;
  }
  if (FULL) console.log("radius in a circle", radius);
  assert.ok(radius.motorbike < radius.taxi && radius.taxi < radius["delivery-truck"] && radius["delivery-truck"] <= radius.buseta && radius.taxi > 25 && radius.taxi < 60);
  const still = drive("taxi");
  still.step(S, 0.05);
  assert.ok(Math.abs(still.d.angle - angleOf(E)) < 0.02, "turned on the spot");
});

test("a D-pad: from east to south at full speed it ends exactly south, without swaying, within the width of a street", () => {
  for (const id of ["taxi", "motorbike", "delivery-truck"]) for (const dt of [1000 / 60, 1000 / 30, 50]) {
    const w = drive(id, { dt }); w.run(5000, E);
    const { x } = w.d; let over = 0;
    w.run(3000 / PACE, S, 1, () => { over = Math.max(over, wrap(w.d.angle - angleOf(S))); return false; });
    assert.ok(Math.abs(wrap(w.d.angle - angleOf(S))) < 1e-5);
    assert.ok(over < 6 * deg, `${id}, step ${dt}: ${over / deg} degrees too far`);
    assert.ok(w.d.x - x < (id === "delivery-truck" ? 110 : 85), `${id}, step ${dt}: ${w.d.x - x} u to turn`);
    const y = w.d.x; w.run(500, S); assert.ok(Math.abs(w.d.x - y) < 1e-3);
  }
});

test("a thumb that is a little off goes along the street; further off it counts, with no jump", () => {
  assert.equal(straighten(angleOf(E) + 9 * deg), angleOf(E));
  assert.equal(straighten(angleOf(N) - 9 * deg), 0);
  assert.ok(Math.abs(straighten(45 * deg) - 45 * deg) < 1e-9);
  let last = straighten(-Math.PI + 1e-6);
  for (let a = -180; a <= 180; a += 0.5) { const v = straighten(a * deg); assert.ok(Math.abs(wrap(v - last)) < 1.2 * deg, `at ${a}`); assert.ok(Math.abs(wrap(v - a * deg)) <= 12.01 * deg); last = v; }
});

test("a wall at a slant: it lines up, slides along and keeps most of its speed; head on it stops, and says how hard", () => {
  const grid = room(["#".repeat(120), ...Array(30).fill(`#${".".repeat(118)}#`), "#".repeat(120)]);
  for (const dt of [1000 / 60, 1000 / 30, 50]) for (const id of ["taxi", "buseta", "motorbike"]) {
    const w = drive(id, { grid, at: [6, 8], face: E, dt }); w.run(3000, E);
    const top = w.d.speed, stick = [Math.sin(60 * deg), -Math.cos(60 * deg)];
    let worst = 0;
    w.run(5000, stick, 1, () => { worst = Math.max(worst, depth(w.d, grid)); return w.d.x > 100 * T; });
    assert.ok(worst < 1.5, `${id}, step ${dt}: ${worst} u in the wall`);
    assert.ok(Math.abs(wrap(w.d.angle - angleOf(E))) < 12 * deg, `${id}: at ${w.d.angle / deg}`);
    assert.ok(w.d.speed > 0.6 * top && w.hits.length < 6, `${id}: ${w.d.speed} of ${top}, ${w.hits.length} blows`);
    const h = drive(id, { grid, at: [80, 15], face: E, dt }); h.run(9000 / PACE, E);
    assert.equal(h.d.speed, 0);
    assert.ok(h.hits.length === 1 && h.hits[0] > 0.9 * top, `${id}: ${h.hits}`);
    assert.ok(Math.abs(h.d.x + h.d.vehicle.length / 2 - 119 * T) < 2, "its nose at the wall");
  }
});

test("a trunk or a parked car in the way: round its corner, never into it, at any step", () => {
  const parked = { x: 60 * T, y: 99 * T + 8, w: 48, h: 26 }, grid = solidGrid(200, 200, T, () => false, [parked, { x: 40 * T, y: 101 * T, w: 6, h: 6 }]);
  for (const dt of [1000 / 60, 50]) {
    const w = drive("taxi", { grid, at: [30, 100], dt });
    w.d.y = 99 * T + 44; // its left side is over the parked one's corner
    w.run(9000, E, 1, () => { for (const [x, y, r] of w.d.circles()) assert.ok(Math.hypot(x - Math.max(parked.x, Math.min(parked.x + parked.w, x)), y - Math.max(parked.y, Math.min(parked.y + parked.h, y))) > r - 1.5, "in it"); return w.d.x > 70 * T; });
    assert.ok(w.d.x > 70 * T, `it hangs at ${w.d.x / T}`);
  }
});

test("held back in a street two cells wide: it brakes, backs up turning, and drives off the other way", () => {
  const lines = ["#".repeat(60), "#".repeat(60), `#${".".repeat(58)}#`, `#${".".repeat(58)}#`, `#${".".repeat(58)}#`, `#${".".repeat(58)}#`, "#".repeat(60)], grid = room(lines); // with its pavements: four
  for (const [id, most] of [["taxi", 4500], ["motorbike", 3500], ["delivery-truck", 9000]]) for (const r of [3, 4]) {
    const w = drive(id, { grid, at: [20, r] }); w.run(1500, E);
    const from = w.ms;
    assert.ok(w.run(15000, W, 1, () => w.d.speed > 60 && Math.abs(wrap(w.d.angle - angleOf(W))) < 5 * deg), `${id} at ${w.d.x / T},${w.d.y / T}`);
    if (FULL) console.log(id, "row", r, "turned round in", Math.round(w.ms - from), "ms");
    assert.ok(w.ms - from < most, `${id}: ${w.ms - from} ms`);
  }
});

test("with its nose in a corner it comes out, whichever way the stick is held", () => {
  const grid = room(["##########", "#........#", "#........#", "#........#", "#........#", "#........#", "#........#", "##########"]);
  for (const id of ["taxi", "motorbike", "suv-black", "delivery-truck"]) for (const stick of [S, W, [-0.7071, 0.7071]]) {
    const w = drive(id, { grid, at: [5, 3], face: [0.7071, -0.7071] }); w.run(2500, [0.7071, -0.7071]);
    const { x, y } = w.d;
    assert.ok(w.run(6000, stick, 1, () => (w.d.x - x) * stick[0] + (w.d.y - y) * stick[1] > 60), `${id}, ${stick}: from ${x / T},${y / T} to ${w.d.x / T},${w.d.y / T} at ${w.d.angle / deg}`);
  }
});

test("any stick, any wall, any step: never inside anything solid, never faster than it can", () => {
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  const lines = Array.from({ length: 40 }, (_, r) => Array.from({ length: 40 }, (_, c) => (r < 1 || c < 1 || r > 38 || c > 38 || (Math.abs(r - 20) + Math.abs(c - 20) > 6 && rnd() < 0.12) ? "#" : ".")).join("")), grid = room(lines);
  for (const id of ["taxi", "motorbike", "buseta"]) for (const dt of [1000 / 60, 50]) {
    const w = drive(id, { grid, at: [20, 20], dt });
    let stick = E, deep = 0, moved = 0;
    for (let k = 0; k < 4000; k++) {
      if (rnd() < 0.03) { const a = rnd() * 7; stick = [Math.sin(a), -Math.cos(a)]; }
      const { x, y } = w.d;
      w.step(stick, rnd() < 0.9 ? 1 : 0.4);
      const step = Math.hypot(w.d.x - x, w.d.y - y);
      moved += step; deep = Math.max(deep, depth(w.d, grid));
      assert.ok(step < 260 * dt / 1000 + 8, `it jumped ${step}`);
    }
    assert.ok(deep < 3, `${id}, step ${dt}: ${deep} u deep`);
    assert.ok(moved > (id === "buseta" ? 1500 : 3000), `${id}, step ${dt}: it only moved ${moved}`);
  }
});

test("leaving: nobody at the wheel, no body in the street", () => {
  const w = drive("taxi"); w.run(500, E);
  assert.ok(w.d.on && w.d.placed);
  w.d.leave();
  assert.deepEqual([w.d.on, w.d.placed, w.d.speed], [false, false, 0]);
  const { x } = w.d; w.step(E); assert.equal(w.d.x, x);
});

// Other vehicles, as traffic.mjs has them.
const car = (id, x, y, face, speed = 0) => ({ vehicle: vehicle(id), x, y, hx: face[0], hy: face[1], angle: angleOf(face), speed, placed: true });
function among(id, others, o = {}) { const w = drive(id, o), d = createDriving({ grids: [o.grid ?? open], cars: [others] }); d.enter(vehicle(id), w.d.x, w.d.y, w.d.angle, 5); w.d = d; w.crashes = []; const { step } = w; w.step = (stick = [0, 0], strength = 1) => { d.update(w.dt, stick[0] * strength, stick[1] * strength, stick[0] || stick[1] ? strength : 0); w.ms += w.dt; for (let k = 0; k < d.crashes.count; k++) w.crashes.push({ ...d.crashes[k] }); }; w.run = (ms, stick, strength, until) => { for (const end = w.ms + ms; w.ms < end;) { w.step(stick, strength); if (until?.()) return true; } return false; }; return w; }
const overlap = (d, c) => Math.max(...d.circles().map(([x, y, r]) => { const rx = x - c.x, ry = y - c.y, a = Math.max(-c.vehicle.length / 2, Math.min(c.vehicle.length / 2, rx * c.hx + ry * c.hy)), b = Math.max(-c.vehicle.width / 2, Math.min(c.vehicle.width / 2, ry * c.hx - rx * c.hy)); return r - Math.hypot(rx * c.hx + ry * c.hy - a, ry * c.hx - rx * c.hy - b); }));

test("into the back of a standing car: it bounces off and stops there, and says whom it hit and how hard", () => {
  for (const dt of [1000 / 60, 50]) {
    const other = car("sedan-red", 130 * T, 100.5 * T, E), w = among("taxi", [other], { dt });
    let deep = 0, back = 0, far = 0;
    w.run(8000, E, 1, () => { deep = Math.max(deep, overlap(w.d, other)); far = Math.max(far, w.d.x); if (w.crashes.length) back = Math.max(back, far - w.d.x); return false; });
    assert.ok(back > 3 && back < 30, `it bounced ${back}`);
    assert.ok(w.d.speed < 1 && w.d.x < 130 * T - w.d.vehicle.length + 3 && deep < 1.5, `${w.d.speed}, ${deep} deep`);
    assert.ok(w.crashes.slice(1).every((c) => c.blow < 60), "it bounces off, and noses up to it again");
    assert.ok(w.crashes[0].car === other && Math.abs(w.crashes[0].blow - 204 * PACE) < 6 && Math.abs(w.crashes[0].x - (other.x - other.vehicle.length / 2)) < 3);
    assert.equal(w.d.hit, 0, "not a wall");
  }
});

test("head on, the speeds of both count; a brush along its side costs little and it slides past; an old touch is no new crash", () => {
  const coming = car("suv-black", 140 * T, 100.5 * T, W, 150 * PACE), w = among("taxi", [coming]);
  w.run(6000, E, 1, () => { coming.x -= coming.speed * DT / 1000; return w.crashes.length; });
  assert.ok(w.crashes[0].blow > 320 * PACE, `${w.crashes[0].blow}`);
  const beside = car("delivery-truck", 125 * T, 100.5 * T + (vehicle("taxi").width + vehicle("delivery-truck").width) / 2 - 2, E), s = among("taxi", [beside]);
  s.run(9000, E, 1, () => s.d.x > 130 * T);
  assert.ok(s.d.x > 130 * T && s.d.speed > 120 * PACE, `at ${s.d.x / T}, ${s.d.speed}`);
  assert.ok(s.crashes.length <= 2 && s.crashes.every((c) => c.blow < 120), JSON.stringify(s.crashes.map((c) => Math.round(c.blow))));
});

test("standing, and somebody drives into it: pushed out of the way, never through", () => {
  const truck = car("delivery-truck", 95 * T, 100.5 * T, E, 90), w = among("taxi", [truck]);
  let deep = 0;
  const { x } = w.d;
  w.run(3000, undefined, 1, () => { truck.x += truck.speed * DT / 1000; deep = Math.max(deep, overlap(w.d, truck)); return false; });
  assert.ok(w.d.x > x + 60 && deep < 3, `${w.d.x - x}, ${deep} deep`);
  assert.ok(w.crashes.length >= 1 && Math.abs(w.crashes[0].blow - 90) < 5);
});

test("told to stop it brakes, whatever the stick says; broken down it rolls out and does not go again", () => {
  const w = drive("taxi"); w.run(4000, E);
  const { x } = w.d;
  w.d.stopping = true; w.run(3000, E, 1, () => w.d.speed === 0);
  assert.ok(w.d.speed === 0 && w.d.x - x < 70, `${w.d.x - x}`);
  w.d.stopping = false; w.run(1000, E); assert.ok(w.d.speed > 50);
  w.d.dead = true; w.run(3000, E); const at = w.d.x; w.run(1000, S);
  assert.deepEqual([w.d.speed, w.d.x], [0, at]);
  w.d.leave(); w.d.enter(vehicle("taxi"), 3000, 3000, 0, 9);
  assert.deepEqual([w.d.dead, w.d.stopping, w.d.uid], [false, false, 9]);
});
