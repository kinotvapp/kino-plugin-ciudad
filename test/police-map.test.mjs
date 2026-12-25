// The chase where it is played: the real map, its cars, walker.mjs and a full street.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { KIND, createCitizens } from "../game/citizens.mjs";
import { carOverlaps, hitDamage } from "../game/hit.mjs";
import { createCrossing } from "../game/crossing.mjs";
import { buildLanes, laneRoad } from "../game/lanes.mjs";
import { buildSignals } from "../game/signals.mjs";
import { createTraffic } from "../game/traffic.mjs";
import { VEHICLES } from "../game/vehicles.mjs";
import { createWalker } from "../game/walker.mjs";
import { createPolice, RUN_SPEED } from "../game/police.mjs";
import { loadMap, walkKindsOf } from "../tools/settle_people.mjs";

const T = 32, DT = 50, D = [[1, 0], [0, 1], [-1, 0], [0, -1]];
const map = await loadMap(), { cols, rows } = map, kinds = walkKindsOf(map);
const homes = JSON.parse(readFileSync(new URL("../game/assets/homes.json", import.meta.url)));
const officerIds = Object.keys(homes.officers).map(Number);
const built = Uint8Array.from({ length: cols * rows }, (_, i) => map.tileAt("buildings", i % cols, Math.floor(i / cols)) ? 1 : 0);
const see = (a, b) => {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 16);
  for (let i = 1; i < n; i++) if (built[Math.floor((a.y + (b.y - a.y) * i / n) / T) * cols + Math.floor((a.x + (b.x - a.x) * i / n) / T)]) return false;
  return true;
};
const free = (c, r) => { const k = kinds[r * cols + c]; return k === KIND.WALK || k === KIND.CROSS || k === KIND.ROAD; };
const run = (c, r, [dc, dr], most = 14) => { let n = 0; while (n < most && free(c + dc * (n + 1), r + dr * (n + 1))) n++; return n; };

// One chase from an officer 3 to 8 cells off who saw him. who: "walks", "runs" (away, a corner now and then) or "zigzags".
function chase(seed, who, four = false) {
  let s = seed * 2654435761 >>> 0 || 1;
  const R = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  let c0, r0;
  do { c0 = 20 + Math.floor(R() * (cols - 40)); r0 = 20 + Math.floor(R() * (rows - 40)); } while (kinds[r0 * cols + c0] !== KIND.WALK || !D.some((d) => run(c0, r0, d) >= 10));
  const k = { x: c0 * T + 16, y: r0 * T + 16, vx: 0, vy: 0, running: false, alive: true, hurt: false };
  // What main.js gives on a phone held sideways while he runs.
  const view = { x: 0, y: 0, w: 1070, h: 536 }, area = { x: 0, y: 0, w: 1554, h: 840 };
  const look = () => { view.x = k.x - 535; view.y = k.y - 268; area.x = k.x - 777; area.y = k.y - 420; };
  look();
  let ms = 0;
  const lanes = buildLanes(cols, rows, laneRoad(map)), signals = buildSignals(lanes, cols, rows, (c, r) => map.tileAt("ground", c, r)?.id === 3);
  const crossing = createCrossing({ lanes, signals, cols, rows, isCross: (c, r) => map.tileAt("ground", c, r)?.id === 3 });
  const traffic = createTraffic({ lanes, tile: T, vehicles: VEHICLES, seed, signals });
  const citizens = createCitizens({ cols, rows, kinds, seed, mayCross: (c, r) => crossing.safe(c, r, traffic.cars, ms) });
  citizens.limit = 32;
  const box = { x: 0, y: 0, w: 8, h: 8 };
  let knocked = 0;
  const drive = () => { box.x = k.x - 4; box.y = k.y - 4; traffic.setObstacle(box); traffic.update(DT, k.x, k.y, 950, 750, ms); };
  for (; ms < 2000; ms += DT) drive();
  citizens.fill(area);
  const spots = [];
  for (let r = r0 - 8; r <= r0 + 8; r++) for (let c = c0 - 8; c <= c0 + 8; c++) {
    const d = Math.hypot(c - c0, r - r0);
    if (d >= 3 && d <= 8 && kinds[r * cols + c] === KIND.WALK && see(k, { x: c * T + 16, y: r * T + 16 })) spots.push([c, r]);
  }
  if (!spots.length) return null;
  const [c, r] = spots[Math.floor(R() * spots.length)], id = officerIds[Math.floor(R() * officerIds.length)], mate = homes.officers[id][2];
  citizens.arrive(id, c * T + 16, r * T + 16);
  citizens.arrive(mate, c * T + 16, r * T + 16);
  const extra = four ? officerIds.filter((o) => o !== id && o !== mate).slice(0, 2) : [];
  for (const o of extra) citizens.arrive(o, c * T + 16, r * T + 16);
  const find = (who) => { for (let i = 0; i < citizens.count; i++) if (citizens.at(i).id === who) return citizens.at(i); return null; };
  const officers = () => [id, mate].map((o, i) => ({ id: o, x: find(o)?.x ?? k.x, y: find(o)?.y ?? k.y, partner: i ? id : mate })).concat(extra.map((o, i) => ({ id: o, x: find(o)?.x ?? k.x, y: find(o)?.y ?? k.y, partner: extra[i ^ 1] })));
  const police = createPolice({ officers, citizens, see, seed, money: { wallet: { balance: 0, has: () => false }, giveBack: () => [] }, station: { x: 0, y: 0 }, tell: () => {} });
  if (four) police.restore(4);
  police.report({ what: "robbed", p: { id: -2, x: k.x, y: k.y } }); // seen, so the chase starts at once (a fight would have to go on)
  if (police.state !== "chase") return null;
  const walker = createWalker({ walkSpeed: 60, runSpeed: RUN_SPEED });
  let dir = -1, next = 0;
  const cops = () => { const out = []; for (let i = 0; i < citizens.count; i++) if (citizens.at(i).by === "police") out.push(citizens.at(i)); return out; };
  let fought = 0;
  for (let t = 0; t < 100000; t += DT) {
    const kc = Math.floor(k.x / T), kr = Math.floor(k.y / T), cs = cops();
    const toward = (d) => cs.some((p) => { const dx = p.x - k.x, dy = p.y - k.y, l = Math.hypot(dx, dy); return l < 260 && (dx * D[d][0] + dy * D[d][1]) / l > 0.6; });
    const side = () => [(dir + 1) % 4, (dir + 3) % 4].filter((d) => run(kc, kr, D[d]) >= 8 && !toward(d));
    if (t >= 300 && t % 100 === 0) {
      if (who === "zigzags") {
        if (t >= next) {
          next = t + 400 + R() * 1000;
          const open = [0, 1, 2, 3].filter((d) => run(kc, kr, D[d], 2)), away = open.filter((d) => !toward(d)), from = R() < 0.7 && away.length ? away : open;
          if (from.length) dir = from[Math.floor(R() * from.length)];
        }
      } else if (dir < 0 || run(kc, kr, D[dir], 2) < 1 || toward(dir)) {
        let best = -1e9;
        for (let d = 0; d < 4; d++) {
          const len = run(kc, kr, D[d]), score = Math.min(len, 12) - (toward(d) ? 14 : 0) - (dir >= 0 && d === (dir + 2) % 4 ? 5 : 0) + R() * 3;
          if (len && score > best) { best = score; dir = d; }
        }
      } else if (t >= next && Math.min(999, ...cs.map((p) => Math.hypot(p.x - k.x, p.y - k.y))) > 150) {
        const to = side();
        if (to.length && R() < 0.5) { dir = to[Math.floor(R() * to.length)]; next = t + 4000; }
      }
    }
    let dx = 0, dy = 0;
    if (dir >= 0) { [dx, dy] = D[dir]; dx ||= ((kc + 0.5) * T - k.x) / 60; dy ||= ((kr + 0.5) * T - k.y) / 60; }
    // A car that runs into him stops him for a moment, as in the game.
    if (knocked <= 0 && traffic.cars.some((car) => car.placed && hitDamage(car.speed, car.vehicle.kind) > 0 && carOverlaps(car, box))) knocked = 1000;
    knocked -= DT;
    k.hurt = knocked > 0;
    const v = walker.update(dx, dy, dir < 0 || knocked > 700 ? 0 : who === "walks" ? 0.4 : 1, DT, who !== "walks" && police.state === "chase");
    const nx = k.x + v.vx * DT / 1000, ny = k.y + v.vy * DT / 1000;
    if (free(Math.floor(nx / T), Math.floor(k.y / T))) k.x = nx;
    if (free(Math.floor(k.x / T), Math.floor(ny / T))) k.y = ny;
    k.vx = v.vx; k.vy = v.vy; k.running = v.running;
    look(); ms += DT;
    drive();
    citizens.update(DT, k, area, view);
    police.update(DT, { kino: k, clock: { ms }, view, cars: traffic.cars });
    // "caught": reached, somebody has fought him for 400 ms (cops.mjs is not here to put him down).
    if (police.crew.some((m) => m.fights)) fought += DT;
    if (fought >= 400 || police.drags) return "caught";
    if (police.state === "calm") return "away";
  }
  return "no end";
}

function tally(who, chases, four) {
  const out = { caught: 0, away: 0 };
  for (let seed = 1, n = 0; n < chases && seed < chases * 4; seed++) {
    const end = chase(seed, who, four);
    if (!end) continue;
    assert.notEqual(end, "no end", `seed ${seed}`);
    out[end]++; n++;
  }
  return out;
}

test("on the real streets: who walks is caught, who runs mostly gets away, who zigzags mostly does not", () => {
  // The shares played through main.js are in the report of task 9b; this player gets away more often than there.
  const walks = tally("walks", 6), runs = tally("runs", 16), zigzags = tally("zigzags", 10);
  console.log(JSON.stringify({ walks, runs, zigzags }));
  const share = (o) => o.away / (o.away + o.caught);
  assert.equal(walks.away, 0);
  assert.ok(share(runs) >= 0.6, `runs ${share(runs)}`);
  assert.ok(share(zigzags) <= 0.4, `zigzags ${share(zigzags)}`);
});

test("on the real streets: with the officers made up for, four catch a runner more often than two", () => {
  // Of 60 chases, over three blocks of 60 seeds: 8, 6 and 8 with two officers, 12, 11 and 21 with four. Unseen they go by where he was last seen heading.
  const two = tally("runs", 60), four = tally("runs", 60, true);
  console.log(JSON.stringify({ two, four }));
  assert.ok(two.caught >= 2 && two.caught <= 18, `two: ${two.caught} of 60`);
  assert.ok(four.caught >= 6 && four.caught > two.caught && four.caught <= 30, `four: ${four.caught} of 60, two: ${two.caught}`);
});
