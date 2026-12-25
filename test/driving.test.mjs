import test from "node:test";
import assert from "node:assert/strict";
import { solidGrid } from "../game/collide.mjs";
import { createDriving, PACE, straighten } from "../game/driving.mjs";
import { impulse, massOf } from "../game/impact.mjs";
import { createParked } from "../game/parked.mjs";
import { loadMap } from "../tools/settle_people.mjs";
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
function among(id, others, o = {}) { const w = drive(id, o), d = createDriving({ grids: [o.grid ?? open], cars: [others], weigh: o.weigh, least: o.least }); d.enter(vehicle(id), w.d.x, w.d.y, w.d.angle, 5); w.d = d; w.crashes = []; const { step } = w; w.step = (stick = [0, 0], strength = 1) => { d.update(w.dt, stick[0] * strength, stick[1] * strength, stick[0] || stick[1] ? strength : 0); w.ms += w.dt; for (let k = 0; k < d.crashes.count; k++) w.crashes.push({ ...d.crashes[k] }); }; w.run = (ms, stick, strength, until) => { for (const end = w.ms + ms; w.ms < end;) { w.step(stick, strength); if (until?.()) return true; } return false; }; return w; }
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

test("pushed while it stands it slides and stops in about a second, 30 to 70 units at 125 u/s", () => {
  for (const dt of [DT, 50]) {
    const w = drive("taxi", { dt }), { x, y } = w.d;
    assert.equal(w.d.sliding, false);
    w.d.shove(125, 0, 0);
    assert.equal(w.d.sliding, true);
    w.run(3000, undefined, 0, () => !w.d.sliding);
    assert.ok(w.ms > 600 && w.ms < 1100, `${w.ms} ms`);
    assert.ok(w.d.x - x > 30 && w.d.x - x < 70 && w.d.y === y && w.d.speed === 0, `${w.d.x - x}`);
    w.d.shove(60, 0, 1); w.d.shove(65, 0, 1); const at = w.d.x; w.run(3000); assert.ok(w.d.x - at > 30, "the second adds to the first");
    w.d.shove(125, 0, 1); w.d.leave(); assert.equal(w.d.sliding, false);
    w.d.shove(125, 0, 1); w.d.enter(vehicle("taxi"), x, y, 0); assert.equal(w.d.sliding, false);
  }
});

test("pushed into a wall: never in it, and neither a crash nor a blow", () => {
  const grid = room(["##########", ...Array(6).fill("#........#"), "##########"]);
  for (const dt of [16, 50]) for (const id of ["taxi", "motorbike", "delivery-truck"]) {
    const w = drive(id, { grid, at: [6, 3] });
    w.d.shove(300, 60, 4);
    let deep = 0;
    w.run(2000, undefined, 0, () => { deep = Math.max(deep, depth(w.d, grid)); assert.equal(w.d.crashes.count, 0); });
    assert.ok(deep < 1.5 && !w.d.sliding && w.hits.length === 0, `${id}, step ${dt}: ${deep} deep, ${w.hits}`);
  }
  const other = car("sedan-red", 103 * T, 100.5 * T, E), w = among("taxi", [other]);
  let most = 0;
  w.d.shove(300, 0, 0); w.run(2000, undefined, 0, () => { most = Math.max(most, overlap(w.d, other)); });
  assert.ok(most < 1.5 && w.crashes.length === 0 && !w.d.sliding, `${most}`);
});

test("pushed and turned: angle, hx and hy agree", () => {
  const w = drive("taxi");
  w.d.shove(40, -30, 3);
  w.run(200);
  assert.ok(w.d.angle > angleOf(E) + 0.2, "a positive spin turns it clockwise");
  w.run(2000);
  assert.ok(!w.d.sliding && Math.abs(w.d.hx - Math.sin(w.d.angle)) < 1e-9 && Math.abs(w.d.hy + Math.cos(w.d.angle)) < 1e-9);
});

test("into one that moves it keeps some of its speed; into one that stays it bounces as before", () => {
  for (const dt of [DT, 50]) {
    const other = car("sedan-red", 130 * T, 100.5 * T, E), w = among("taxi", [other], { dt, weigh: () => 1 }), push = {};
    let before = 0, after = null, deep = 0, vx = 0;
    w.run(8000, E, 1, () => {
      deep = Math.max(deep, overlap(w.d, other));
      if (w.crashes.length && after === null) { after = w.d.speed; vx = impulse(other, w.crashes[0], 1, push).vx; }
      else if (after === null) before = w.d.speed;
      other.x += vx * dt / 1000; vx = Math.max(0, vx - 150 * dt / 1000);
      return after !== null && vx === 0;
    });
    assert.ok(after > 0.3 * before && after < 0.45 * before, `step ${dt}: ${after} of ${before}`);
    assert.ok(deep < 1.5 && w.crashes.slice(1).every((c) => c.blow < 102), `${deep} deep, ${w.crashes.map((c) => c.blow)}`); // it catches it up again, more softly
  }
  const other = car("sedan-red", 130 * T, 100.5 * T, E), w = among("taxi", [other], { weigh: () => Infinity });
  w.run(8000, E, 1, () => w.crashes.length);
  assert.ok(w.d.speed < 0, `${w.d.speed}`);
});

test("struck by one that moves, its own speed is left to the shove", () => {
  const truck = car("delivery-truck", 95 * T, 100.5 * T, E, 90), w = among("taxi", [truck], { weigh: () => 4 });
  w.run(3000, undefined, 1, () => { truck.x += truck.speed * DT / 1000; return w.crashes.length; });
  assert.equal(w.d.speed, 0);
});

test("a crash says from which side", () => {
  const other = car("sedan-red", 103 * T, 100.5 * T, E), w = among("taxi", [other]);
  w.run(8000, E, 1, () => w.crashes.length);
  assert.ok(Math.abs(w.crashes[0].nx + 1) < 1e-6 && Math.abs(w.crashes[0].ny) < 1e-6, JSON.stringify([w.crashes[0].nx, w.crashes[0].ny]));
});

test("least: a touch of 10 u/s counts for one made with least 8", () => {
  for (const [least, n] of [[8, 1], [undefined, 0]]) {
    const other = car("sedan-red", 100.5 * T - 60, 100.5 * T, E, 10), w = among("taxi", [other], { least });
    w.run(1500, undefined, 1, () => { other.x += other.speed * DT / 1000; });
    assert.equal(w.crashes.length, n, `least ${least}`);
  }
});

// The stick held forward into one of weigh finite, which goes off as impulse() says and, once stopped or hit three times, stays there. still: how long he has been at it since; rest: his
// most speed from half a second on; fall: the most his speed fell in a frame without a new crash.
function pushBehind(id, off, dt) {
  const other = car(id, 130 * T, 100.5 * T + off, E), w = among("taxi", [other], { dt, weigh: massOf }), push = {}, s = dt / 1000;
  let vx = 0, vy = 0, spin = 0, last = null, fall = 0, deep = 0, seen = 0, still = 0, rest = 0, rolled = false, reached = false;
  w.run(15000, E, 1, () => {
    const crashed = w.crashes.length > seen;
    deep = Math.max(deep, overlap(w.d, other));
    if (crashed) { const c = w.crashes[seen++]; if (!rolled && seen <= 3) { impulse(other, c, massOf(w.d), push); vx += push.vx; vy += push.vy; spin += push.spin; } still = 0; }
    else if (last !== null) fall = Math.max(fall, last - w.d.speed);
    if (seen) last = w.d.speed;
    other.x += vx * s; other.y += vy * s; other.angle += spin * s; other.hx = Math.sin(other.angle); other.hy = -Math.cos(other.angle);
    const v = Math.hypot(vx, vy), left = v > 150 * s ? 1 - 150 * s / v : 0;
    vx *= left; vy *= left; spin = Math.sign(spin) * Math.max(0, Math.abs(spin) - 6 * s);
    if (seen && !vx && !vy) { rolled = true; reached ||= overlap(w.d, other) > -1; }
    if (reached && !crashed) still += dt;
    if (still > 500) rest = Math.max(rest, Math.abs(w.d.speed));
    return still > 2500;
  });
  return { w, fall, rest, still, deep, seen };
}

test("after a crash he pushes on behind the car he hit, never stopped dead; once it stands, so does he; and he can steer away", () => {
  for (const dt of [DT, 50]) for (const off of [0, 14]) for (const id of ["sedan-red", "motorbike", "delivery-truck"]) for (const away of off ? [N] : [N, S, W]) {
    const { w, fall, rest, still, deep, seen } = pushBehind(id, off, dt), at = `${id}, off ${off}, step ${dt}`;
    assert.ok(seen && fall <= 40, `${at}: it fell ${fall} in a frame, ${seen} crashes`);
    assert.ok(deep < 1.5, `${at}: ${deep} deep`);
    if (off) continue; // off its middle he slides round it and is gone
    assert.ok(still > 2500 && rest < 5, `${at}: ${rest} u/s against one that stands, ${still} ms`);
    assert.ok(w.run(2000, away, 1, () => w.d.speed > 60 || w.d.speed < -40), `${at}, stick ${away}: held at ${w.d.speed}`);
  }
});

test("a car that stays and one that moves touched at once, in either order: the one that stays still counts", () => {
  for (const moving of ["sedan-red", "sedan-blue"]) {
    const others = [car("sedan-red", 103 * T, 100.5 * T - 20, E), car("sedan-blue", 103 * T, 100.5 * T + 20, E)];
    const w = among("taxi", others, { weigh: (c) => (c.vehicle.id === moving ? 1 : Infinity) });
    w.run(8000, E, 1, () => w.crashes.length);
    assert.equal(w.crashes.length, 2);
    assert.ok(w.d.speed <= 0, `${moving} moves: ${w.d.speed}`);
  }
});

test("into a parked car of the real map, its own solid in the grid too: always that car, never a wall", async () => {
  const map = await loadMap(), parked = createParked(map.objects, VEHICLES);
  let rams = 0;
  const walls = [];
  parked.list.forEach((p, i) => {
    const grid = solidGrid(map.cols, map.rows, T, () => false, [parked.solids[i]]), hx = Math.sin(p.angle), hy = -Math.cos(p.angle);
    const car = { vehicle: p.vehicle, x: p.x, y: p.y, angle: p.angle, hx, hy, placed: true, speed: 0 };
    for (const way of [1, -1]) for (const k of [-1, 0, 1]) {
      const d = createDriving({ grids: [grid], cars: [[car]], weigh: () => 1 }), off = k * p.vehicle.width / 3, fx = hx * way, fy = hy * way;
      d.enter(vehicle("taxi"), p.x - fx * 100 - fy * off, p.y - fy * 100 + fx * off, angleOf([fx, fy]));
      for (let n = 0; n < 200 && !d.crashes.count && !d.hit; n++) d.update(DT, fx, fy, 1);
      rams++;
      if (d.hit || d.crashes[0]?.car !== car) walls.push(`${p.id} ${way} ${k}`);
    }
  });
  assert.ok(rams >= 500, `${rams}`);
  assert.equal(walls.length, 0, `${walls.length} of ${rams} taken for a wall: ${walls.slice(0, 4)}`);
});
