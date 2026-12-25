// What lies on the city's ground beyond its surfaces: kerbs, crosswalks, wear by place, and the soft light and dark of it all.
// Pure, all static: marks out of the last block of sprites/ground.png (tools/ground_marks.py), blended over the ground by the
// renderer's soft pass (`soft` decals of kit/td-mesh.mjs).
import { isVerticalStreet } from "./city-art.mjs";
import { PROPS } from "./props.mjs";
import { drain } from "./loading.mjs";

// As in the tool: x, y, w, h in the block, whose corner is at (1536, 512) of the 2048x1024 picture.
export const MARKS = {
  ripple0: [124, 442, 112, 14], ripple1: [124, 464, 112, 14], shore: [244, 456, 256, 16], pebbles: [244, 480, 56, 30],
  zebra: [4, 4, 224, 112], patch0: [236, 4, 104, 72], patch1: [348, 4, 104, 72], drain: [460, 4, 44, 24],
  dash0: [236, 84, 56, 11], dash1: [300, 84, 56, 11], line0: [236, 103, 224, 7],
  kerbLit: [4, 124, 224, 16], kerbShade: [236, 124, 224, 16],
  edge: [4, 148, 224, 11], line1: [236, 148, 224, 7],
  foot: [4, 167, 224, 24], tyres: [236, 163, 224, 44],
  crack0: [4, 199, 224, 40], crack1: [236, 215, 224, 40],
  oil0: [4, 263, 64, 64], oil1: [76, 263, 64, 64], oil2: [148, 263, 64, 64], manhole0: [220, 263, 64, 64], manhole1: [292, 263, 64, 64],
  damp0: [364, 263, 64, 64], damp1: [436, 263, 64, 64],
  worn0: [4, 335, 112, 80], worn1: [124, 335, 112, 80], leaves0: [244, 335, 112, 112], leaves1: [364, 335, 112, 112],
  crumbs: [4, 423, 112, 80], seam: [124, 423, 112, 11],
};
const PX = 3.5, MARK_Z = 0.8; // px a unit; over patios and covers, under a bridge's deck
const LONG = 64; // units of the longest marks
const TOP = 11 / PX, GUTTER = 5 / PX; // of a kerb: how far it goes into the pavement and into the road
const FOOT = 24 / PX, FADE = 9, DOOR = 10, GARAGE = 18; // FOOT: how far the dirt reaches from a wall, and along how much it fades beside a door; half the gap left for a door and a garage
const AXIS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // which way a mark's own x points: right, down, left, up

/** 0..1 from integers: scattered, but always the same. */
export const chance = (a, b, k) => {
  let h = Math.imul(a + 1, 374761393) ^ Math.imul(b + 1, 668265263) ^ Math.imul(k + 1, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

// Smooth noise by place, -1 to 1: chance() at the corners of a grid of `size` units.
const smooth = (x, y, size, k) => {
  const c = Math.floor(x / size), r = Math.floor(y / size), ease = (t) => t * t * (3 - 2 * t), u = ease(x / size - c), v = ease(y / size - r);
  const at = (i, j) => chance(c + i, r + j, k) * 2 - 1, mix = (a, b, t) => a + (b - a) * t;
  return mix(mix(at(0, 0), at(1, 0), u), mix(at(0, 1), at(1, 1), u), v);
};
/** How bright the ground is at (x, y): 0.94 to 1.06, by place alone, so cells and chunks agree on their borders. */
export const groundShade = (x, y) => 1 + 0.036 * smooth(x, y, 288, 1) + 0.024 * smooth(x, y, 112, 2);

/** A decal of the mark, centred on (x, y), `long` along its own x and `wide` across, turned `turn` quarters clockwise. from, to: the
 *  part of its length that is taken; flip: mirrored across; alpha: how much of it shows, at its start and at its end if they are two. */
export function mark(name, x, y, long, wide, { turn = 0, z = MARK_Z, alpha = 1, flip = false, from = 0, to = 1 } = {}) {
  const [ax, ay] = AXIS[turn], a = long / 2, b = wide / 2, sx = ax * a, sy = ay * a, qx = -ay * b, qy = ax * b, v = flip ? 1 : 0;
  return strip(name, x - sx - qx, y - sy - qy, from, v, x + sx - qx, y + sy - qy, to, v, x + sx + qx, y + sy + qy, to, 1 - v, x - sx + qx, y - sy + qy, from, 1 - v, z, alpha);
}
// Four corners x, y, u, v in the order of a flat quad, u and v 0 to 1 over the mark. Thousands are made while the city loads: no lists on the way.
function strip(name, xa, ya, ua, va, xb, yb, ub, vb, xc, yc, uc, vc, xd, yd, ud, vd, z = MARK_Z, alpha = 1) {
  const m = MARKS[name], two = typeof alpha !== "number", a0 = two ? alpha[0] : alpha, a1 = two ? alpha[1] : alpha;
  const U = 1 + (1536 + m[0]) / 2048, V = (512 + m[1]) / 1024, du = m[2] / 2048, dv = m[3] / 1024;
  return { x0: Math.min(xa, xb, xc, xd), y0: Math.min(ya, yb, yc, yd), x1: Math.max(xa, xb, xc, xd), y1: Math.max(ya, yb, yc, yd), z, soft: true, wear: false, mark: name,
    quad: [[xa, ya, z, U + ua * du, V + va * dv, a0], [xb, yb, z, U + ub * du, V + vb * dv, a1], [xc, yc, z, U + uc * du, V + vc * dv, a1], [xd, yd, z, U + ud * du, V + vd * dv, a0]] };
}

/** A line of paint over the rect, along its longer side, in pieces no longer than the mark. */
export function paintLine(kind, x0, y0, x1, y1, more = {}) {
  const across = x1 - x0 < y1 - y0, long = across ? y1 - y0 : x1 - x0, wide = across ? x1 - x0 : y1 - y0, n = Math.ceil(long / LONG - 1e-6), piece = long / n, out = [];
  for (let i = 0; i < n; i++) {
    const at = (i + 0.5) * piece, x = across ? (x0 + x1) / 2 : x0 + at, y = across ? y0 + at : (y0 + y1) / 2;
    out.push(mark(kind === "line" ? `line${chance(x | 0, y | 0, 3) * 2 | 0}` : kind, x, y, piece, wide, { turn: across ? 1 : 0, to: piece / LONG, ...more }));
  }
  return out;
}

// [from, to] without the gaps ([a, b] each).
const without = (from, to, gaps) => {
  let left = [[from, to]];
  for (const [a, b] of gaps) left = left.flatMap(([p, q]) => (b <= p || a >= q ? [[p, q]] : [[p, a], [b, q]].filter(([c, d]) => d - c > 1)));
  return left;
};

// What the ground of each id sounds like underfoot, and each surface laid over it (patios and covers).
const UNDERFOOT = ["road", "tile", "grass", "road", "grass", "tile", "grass", "earth"];
const LAID = { asphalt: "road", sidewalk: "tile", slab: "tile", cement: "tile", cobble: "tile", stairs: "tile", tile: "tile", grass: "grass", soil: "earth", earth: "earth" };
const PARK_REACH = 4, PARK_FROM = 0.38, PARK_FULL = 0.62; // cells round him; the share of green where a park begins and where it is one

/** Made once with the city: at(x, y) is what is under a foot there, "tile", "road", "grass" or "earth"; park(x, y), 0..1, how much
 *  of a park is round it, by the share of open green. */
export function footingOf({ cols, rows, tile, idAt, builtAt, objects }) {
  const under = Array.from({ length: cols * rows }, (_, k) => UNDERFOOT[idAt(k % cols, k / cols | 0)] ?? "road");
  // the cells whose middle the piece covers; has(x, y): is that middle in it
  const lay = (x0, y0, x1, y1, what, has) => {
    for (let r = Math.max(0, Math.floor(y0 / tile)); r < rows && r * tile < y1; r++) for (let c = Math.max(0, Math.floor(x0 / tile)); c < cols && c * tile < x1; c++) if (has((c + 0.5) * tile, (r + 0.5) * tile)) under[r * cols + c] = what;
  };
  for (const { type, x, y, w, h, properties: p = {}, polyline } of objects) {
    const what = type === "cover" || type === "patio" ? LAID[p.surface] : type === "court" ? (p.dirt ? "earth" : "grass") : type === "jetty" || type === "bridge" ? "tile" : type === "path" ? "earth" : null;
    if (!what) continue;
    if (type !== "path") { lay(x, y, x + w, y + h, what, (cx, cy) => cx >= x && cx < x + w && cy >= y && cy < y + h); continue; }
    for (let i = 1; i < polyline.length; i++) {
      const ax = x + polyline[i - 1].x, ay = y + polyline[i - 1].y, dx = x + polyline[i].x - ax, dy = y + polyline[i].y - ay, half = p.width / 2;
      lay(Math.min(ax, ax + dx) - half, Math.min(ay, ay + dy) - half, Math.max(ax, ax + dx) + half, Math.max(ay, ay + dy) + half, what, (cx, cy) => {
        const at = Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / (dx * dx + dy * dy || 1)));
        return Math.hypot(cx - ax - at * dx, cy - ay - at * dy) <= half;
      });
    }
  }
  // sum[r][c]: the green cells above and left of (c, r); what is built over is not green
  const W = cols + 1, sum = new Int32Array(W * (rows + 1));
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) sum[(r + 1) * W + c + 1] = sum[r * W + c + 1] + sum[(r + 1) * W + c] - sum[r * W + c] + (under[r * cols + c] === "grass" && !builtAt(c, r) ? 1 : 0);
  const park = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const c0 = Math.max(0, c - PARK_REACH), c1 = Math.min(cols, c + PARK_REACH + 1), r0 = Math.max(0, r - PARK_REACH), r1 = Math.min(rows, r + PARK_REACH + 1);
    const green = (sum[r1 * W + c1] - sum[r0 * W + c1] - sum[r1 * W + c0] + sum[r0 * W + c0]) / ((c1 - c0) * (r1 - r0));
    park[r * cols + c] = Math.max(0, Math.min(1, (green - PARK_FROM) / (PARK_FULL - PARK_FROM)));
  }
  const cell = (x, y) => Math.max(0, Math.min(rows - 1, Math.floor(y / tile))) * cols + Math.max(0, Math.min(cols - 1, Math.floor(x / tile)));
  return { at: (x, y) => under[cell(x, y)], park: (x, y) => park[cell(x, y)] };
}

/** idAt(c, r): of the ground, undefined off the map; builtAt(c, r): is there a building. objects: loadTiled's. stops: { c, r, dir } of the lane cells where cars
 *  wait at a light (dir: 0 up, 1 right, 2 down, 3 left). Returns the marks as decals. */
export const groundScene = (input) => drain(groundSteps(input));
// groundScene in steps, for the loading (loading.mjs).
// Each loop is in a function of its own: V8 runs a generator's own loops several times slower.
export function* groundSteps({ cols, rows, tile, idAt, builtAt, objects, stops = [] }) {
  const out = [], T = tile, key = (c, r) => r * cols + c, inside = (c, r) => c >= 0 && r >= 0 && c < cols && r < rows;
  // What covers the ground's own surface, by cell: 1 what a road may have on it, 2 what a pavement may, 3 anything else, 0 nothing.
  const over = new Uint8Array(cols * rows), bays = new Uint8Array(cols * rows), KIND = { asphalt: 1, cobble: 1, sidewalk: 2, slab: 2, cement: 2, grass: 2 }, cover = (o, what, pad = 0) => {
    for (let r = Math.floor((o.y - pad) / T); r * T < o.y + o.h + pad; r++) for (let c = Math.floor((o.x - pad) / T); c * T < o.x + o.w + pad; c++) if (inside(c, r)) { over[key(c, r)] = KIND[what] ?? 3; bays[key(c, r)] = what === "asphalt" ? 1 : 0; }
  };
  const doors = new Map(); // "side,line" of a wall -> gaps along it; side: 0 the wall is above the ground before it, 1 to its right, 2 below, 3 to its left
  const gap = (side, line, at, half) => { const k = `${side},${line}`; (doors.get(k) ?? doors.set(k, []).get(k)).push([at - half, at + half]); };
  const before = new Uint8Array(cols * rows), garages = []; // before: the cells in front of the doors
  (() => {
  for (const { type, x, y, w, h, properties: p = {}, polyline, exit } of objects) {
    if (type === "cover" || type === "patio") cover({ x, y, w, h }, p.surface);
    else if (["court", "station", "portal", "lake", "jetty", "bridge", "kiosk"].includes(type)) cover({ x, y, w, h }, type);
    else if (type === "pool") cover({ x: x - PROPS.pool.w / 2, y: y - PROPS.pool.h / 2, w: PROPS.pool.w, h: PROPS.pool.h }, type);
    else if (type === "path" || type === "stream") for (let i = 1; i < polyline.length; i++) {
      const a = polyline[i - 1], b = polyline[i], n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 16) || 1;
      for (let k = 0; k <= n; k++) cover({ x: x + a.x + (b.x - a.x) * k / n, y: y + a.y + (b.y - a.y) * k / n, w: 0.1, h: 0.1 }, type, p.width / 2 + 6);
    }
    if (type === "door" || type === "entrance") {
      const side = { s: 0, w: 1, n: 2, e: 3 }[p.face], flat = side % 2 === 0;
      if (side === undefined) continue;
      gap(side, Math.round((flat ? y : x) / T), flat ? x : y, DOOR);
      const [dx, dy] = [[0, 1], [-1, 0], [0, -1], [1, 0]][side];
      before[key(Math.floor((x + dx * 4) / T), Math.floor((y + dy * 4) / T))] = 1;
    } else if (type === "house") {
      const side = p.front === "n" ? 2 : 0, line = (p.front === "n" ? y : y + h) / T, at = exit?.moved ? exit.x : x + (p.garage ? w / 4 : w / 2);
      gap(side, line, at, DOOR);
      before[key(Math.floor(at / T), side ? line - 1 : line)] = 1;
      if (exit) { gap(0, exit.r, exit.x, DOOR); before[key(exit.c, exit.r)] = 1; } // entrances.mjs
      if (p.garage) { gap(side, line, x + w * 0.68, GARAGE); garages.push({ x: x + w * 0.68, r: side ? line - 1 : line, step: side ? -1 : 1 }); }
    }
  }
  })();
  yield;
  // The map is asked once a cell: its own answer is slow. way: the roads, and the parking bays laid beside them over the pavement; not a car park behind it.
  const ids = new Int8Array(cols * rows).fill(-1), walled = new Uint8Array(cols * rows), way = new Uint8Array(cols * rows), next = [];
  (() => {
  for (let r = 0, k = 0; r < rows; r++) for (let c = 0; c < cols; c++, k++) {
    const g = idAt(c, r) ?? -1;
    ids[k] = g; walled[k] = builtAt(c, r) ? 1 : 0;
    if ((g === 0 || g === 3) && over[k] < 2) { way[k] = 1; if (g === 0) next.push(c, r); }
  }
  })();
  yield;
  const id = (c, r) => (inside(c, r) ? ids[key(c, r)] : undefined), built = (c, r) => inside(c, r) && walled[key(c, r)] === 1;
  (() => {
  while (next.length) {
    const r = next.pop(), c = next.pop();
    for (const [dc, dr] of AXIS) { const k = key(c + dc, r + dr); if (inside(c + dc, r + dr) && !way[k] && bays[k] && !built(c + dc, r + dr)) { way[k] = 1; next.push(c + dc, r + dr); } }
  }
  })();
  const road = (c, r) => inside(c, r) && way[key(c, r)] === 1;
  // What each cell is, all in one walk. bare: 0 road, 1 pavement, 2 grass, 5 plaza, -1 where nothing else may be laid. edges, a bit a side (0 above, 1 to the right,
  // 2 below, 3 to the left): there a pavement's kerb goes (and a crosswalk's side is not one), and 4 bits on the wall of a building.
  const paved = new Uint8Array(cols * rows), bare = new Int8Array(cols * rows).fill(-1), edges = new Uint8Array(cols * rows);
  (() => {
  for (let r = 0, k = 0; r < rows; r++) for (let c = 0; c < cols; c++, k++) {
    if (walled[k]) continue;
    const g = ids[k], pave = (g === 1 || g === 5) && over[k] % 2 === 0;
    if (pave) paved[k] = 1;
    if (!over[k] && !before[k]) bare[k] = g === 6 ? 2 : g === 0 || g === 1 || g === 2 || g === 5 ? g : -1;
    const open = !over[k] && g !== 4;
    if (!pave && !open) continue;
    for (let side = 0; side < 4; side++) {
      if (side === 0 ? r === 0 : side === 1 ? c === cols - 1 : side === 2 ? r === rows - 1 : c === 0) continue;
      const b = k + (side === 0 ? -cols : side === 1 ? 1 : side === 2 ? cols : -1);
      if (pave && way[b] && ids[b] !== 3) edges[k] |= 1 << side;
      if (open && walled[b]) edges[k] |= 16 << side;
    }
  }
  })();
  const pavement = (c, r) => inside(c, r) && paved[key(c, r)] === 1, plain = (c, r) => (inside(c, r) ? bare[key(c, r)] : -1);
  // Each run of cells with this bit, along the side it means: the row (or the column), the first cell and the one past the last.
  const runs = (bit, flat, at) => {
    const n = flat ? rows : cols, m = flat ? cols : rows, down = flat ? cols : 1, along = flat ? 1 : cols;
    for (let i = 0; i < n; i++) for (let j = 0, k = i * down; j < m; j++, k += along) if (edges[k] & bit) {
      const from = j;
      while (j < m && edges[k] & bit) { j++; k += along; }
      at(i, from, j);
    }
  };
  const room = (m, kind) => {
    for (let r = Math.floor(m.y0 / T); r * T < m.y1; r++) for (let c = Math.floor(m.x0 / T); c * T < m.x1; c++) if (plain(c, r) !== kind) return false;
    return true;
  };
  const busy = new Set(); // cells that have a mark already
  const put = (m, kind) => {
    if (!room(m, kind)) return;
    const on = [];
    for (let r = Math.floor(m.y0 / T); r * T < m.y1; r++) for (let c = Math.floor(m.x0 / T); c * T < m.x1; c++) on.push(key(c, r));
    if (on.some((k) => busy.has(k))) return;
    for (const k of on) busy.add(k);
    out.push(m);
  };

  yield;
  // The foot of the walls, where the ground is bare. Runs of cells whose wall is on the same side.
  (() => {
  for (let side = 0; side < 4; side++) {
    const flat = side % 2 === 0;
    runs(16 << side, flat, (i, from, j) => {
      const line = side === 0 || side === 3 ? i : i + 1, at = line * T + (side === 0 || side === 3 ? FOOT / 2 : -FOOT / 2);
      for (const [a, b] of without(from * T, j * T, doors.get(`${side},${line}`) ?? [])) for (let p = a, q, last = b < j * T ? Math.max(a, b - FADE) : b; p < b; p = q) {
        const start = p === a && a > from * T && last > a, end = p >= last;
        q = start ? Math.min(last, p + FADE) : end ? b : Math.min(last, p + 2 * LONG);
        // each piece takes the dirt up where the last one left it
        const mid = (p + q) / 2, part = (q - p) / (2 * LONG), base = a > from * T ? a + FADE : a, u = start ? 1 - part : Math.min(1 - part, ((p - base) / (2 * LONG)) % 1);
        const back = side === 2 || side === 3, more = { turn: side, from: back ? 1 - u - part : u, to: back ? 1 - u : u + part, alpha: start !== end ? (start !== back ? [0, 1] : [1, 0]) : 1 };
        out.push(flat ? mark("foot", mid, at, q - p, FOOT, more) : mark("foot", at, mid, q - p, FOOT, more));
      }
    });
  }
  })();

  yield;
  // Tyres darken a lane before its light.
  const waits = new Set();
  (() => {
  for (const { c, r, dir } of stops) {
    const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][dir], x = (c + 0.5) * T + dx * (T / 2 - 5), y = (r + 0.5) * T + dy * (T / 2 - 5);
    waits.add(key(c, r));
    const long = plain(c - dx, r - dy) === 0 ? LONG - 6 : T - 6;
    put(mark("tyres", x - dx * long / 2, y - dy * long / 2, long, 44 / PX * 1.15, { turn: [3, 0, 1, 2][dir], from: 1 - long / LONG }), 0);
  }
  })();

  yield;
  // One thing a cell at most, by chance.
  (() => {
  for (let r = 0, k = 0; r < rows; r++) for (let c = 0; c < cols; c++, k++) {
    const g = bare[k], luck = g < 0 ? 1 : chance(c, r, 11);
    if (luck > (waits.has(k) ? 0.3 : 0.105)) continue;
    const n = chance(c, r, 12), size = 0.8 + 0.5 * chance(c, r, 13), turn = chance(c, r, 14) * 4 | 0, flip = chance(c, r, 15) < 0.5;
    const x = (c + 0.3 + 0.4 * chance(c, r, 16)) * T, y = (r + 0.3 + 0.4 * chance(c, r, 17)) * T, more = { turn, flip };
    if (g === 0) {
      if (waits.has(k)) { if (luck < 0.3) out.push(mark(`oil${n * 3 | 0}`, (c + 0.5) * T, (r + 0.5) * T, 11 * size, 11 * size, { ...more, alpha: 0.6 })); }
      else if (luck < 0.022) put(mark(`patch${n * 2 | 0}`, x, y, 104 / PX * size, 72 / PX * size, more), 0);
      else if (luck < 0.05) put(mark(`crack${n * 2 | 0}`, x, y, LONG * size * 0.9, 40 / PX, more), 0);
      else if (luck < 0.085) put(mark(`oil${n * 3 | 0}`, x, y, 15 * size, 15 * size, { ...more, alpha: 0.75 }), 0);
      else if (luck < 0.105) put(mark(`manhole${n * 2 | 0}`, (c + 0.5) * T, (r + 0.5) * T, 13.5, 13.5), 0);
    } else if (g === 1 || g === 5) {
      if (luck < 0.035) put(mark(`damp${n * 2 | 0}`, x, y, 22 * size, 18 * size, more), g);
      else if (luck < 0.055) put(mark(`crack${n * 2 | 0}`, x, y, 30 * size, 7, { ...more, alpha: 0.7 }), g);
      else if (luck < 0.085) put(mark("crumbs", x, y, 32, 23, more), g);
    } else if (luck < 0.035) put(mark(`worn${n * 2 | 0}`, x, y, 34 * size, 24 * size, more), 2);
  }
  })();

  yield;
  // Kerbs. Runs of pavement with a road on one side, broken where a crosswalk or a garage's way out is; `side` of the pavement the road is on: 0 above,
  // 1 to the right, 2 below, 3 to the left.
  const drives = new Map(); // the line of a kerb -> gaps
  (() => {
  for (const g of garages) for (let k = 0, r = g.r, c = Math.floor(g.x / T); k < 5 && inside(c, r); k++, r += g.step) if (road(c, r)) {
    const line = `${g.step > 0 ? 2 : 0},${g.step > 0 ? r : r + 1}`;
    (drives.get(line) ?? drives.set(line, []).get(line)).push([g.x - GARAGE, g.x + GARAGE]);
    break;
  }
  })();
  (() => {
  for (let side = 0; side < 4; side++) {
    const flat = side % 2 === 0, [dc, dr] = [[0, -1], [1, 0], [0, 1], [-1, 0]][side], cell = (i, j) => (flat ? [j, i] : [i, j]);
    // How the kerb ends at one end of a run, whose last cell is j: 1 it turns away round the pavement's corner, -1 it turns towards the road round the road's, 0 it just stops
    const turnAt = (i, j, s) => {
      const [c, r] = cell(i, j), [c2, r2] = cell(i, j + s);
      if (road(c2, r2) && id(c2, r2) !== 3) return 1;
      return pavement(c2, r2) && pavement(c2 + dc, r2 + dr) ? -1 : 0;
    };
    runs(1 << side, flat, (i, first, j) => {
      const near = side === 0 || side === 3, line = near ? i : i + 1, out_ = near ? -1 : 1; // out_: the way to the road
      const a0 = turnAt(i, first, -1), b0 = turnAt(i, j - 1, 1), lit = near ? "kerbLit" : "kerbShade";
      for (const [a, b] of without(first * T, j * T, drives.get(`${side},${line}`) ?? [])) {
        const ta = a === first * T ? a0 : 0, tb = b === j * T ? b0 : 0;
        // where it starts and ends, `d` units into the road (negative: into the pavement)
        const start = (d) => a - ta * d, end = (d) => b + tb * d, lo = Math.min(start(-TOP), start(GUTTER)), hi = Math.max(end(-TOP), end(GUTTER)), k = Math.max(1, Math.ceil((hi - lo - 6) / LONG)), piece = (hi - lo) / k; // 6: a corner more than two cells is one piece still, a little stretched
        for (let q = 0; q < k; q++) {
          const p0 = lo + q * piece, p1 = p0 + piece, at = (s, d, v) => { const across = line * T + out_ * d; return [...(flat ? [s, across] : [across, s]), (s - p0) / Math.max(LONG, piece), v]; };
          const pts = [at(q ? p0 : start(-TOP), -TOP, 0), at(q === k - 1 ? end(-TOP) : p1, -TOP, 0), at(q === k - 1 ? end(GUTTER) : p1, GUTTER, 1), at(q ? p0 : start(GUTTER), GUTTER, 1)];
          out.push(strip(lit, ...(flat === out_ > 0 ? pts : pts.reverse()).flat())); // the same winding whichever way it lies
        }
      }
      for (let q = first, last = -9; q < j; q++) { // a drain at the gutter, away from corners
        const [c, r] = cell(i, q), x = (c + 0.5) * T, y = (r + 0.5) * T, d = T / 2 + GUTTER + 2.6;
        if (q === first || q === j - 1 || q - last < 9 || chance(c, r, 21 + side) > 0.1) continue;
        last = q;
        put(mark("drain", x + dc * d, y + dr * d, 12, 6.4, { turn: flat ? 0 : 1 }), 0);
      }
    });
  }
  })();

  yield;
  // Crosswalks: stripes two cells long, or one where the crossing is no deeper.
  const taken = new Set();
  (() => {
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (id(c, r) === 3 && !taken.has(key(c, r))) {
    const up = isVerticalStreet(id, c, r), c2 = up ? c : c + 1, r2 = up ? r + 1 : r, two = id(c2, r2) === 3 && isVerticalStreet(id, c2, r2) === up;
    if (two) taken.add(key(c2, r2));
    const long = two ? 2 * T : T, far = chance(c, r, 31) < 0.5 ? 2 : 0;
    out.push(mark("zebra", c * T + (up ? T : long) / 2, r * T + (up ? long : T) / 2, long, T, { turn: (up ? 1 : 0) + far, flip: chance(c, r, 32) < 0.5, to: long / LONG }));
  }
  })();

  // Leaves about the foot of the trees.
  (() => {
  for (const { type, x, y, properties: p } of objects) if ((type === "tree" || type === "tree-small") && p?.z === undefined && chance(x | 0, y | 0, 41) < 0.65) {
    const n = chance(x | 0, y | 0, 42), size = (type === "tree" ? 34 : 24) * (0.85 + 0.3 * n), m = mark(`leaves${n * 2 | 0}`, x + 5 * n, y + PROPS[type].h * 0.36, size, size, { turn: n * 40 & 3 });
    const c = Math.floor(x / T), r = Math.floor((m.y0 + m.y1) / 2 / T);
    if (plain(c, r) >= 1 && room(m, plain(c, r))) out.push(m);
  }
  })();
  (() => {
  for (let i = 0; i < out.length; i++) out[i].wear = out[i].mark !== "zebra";
  })();
  return out;
}
