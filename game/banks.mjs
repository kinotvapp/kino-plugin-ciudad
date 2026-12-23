// Lakes, streams and park paths as one layer each over the ground, blended by the renderer (`soft` decals of kit/td-mesh.mjs):
// a grid laid where they are, each corner told by how far in from the edge it is. Overlapping shapes are one shape that way,
// with no seam where a stream comes into a lake and nothing drawn twice. Pure.
import { MARKS, mark } from "./ground.mjs";

export const STEP = 8, OUT = 14, IN = 40; // of the grid; how far out on land and how far in the water's picture goes (tools/ground_marks.py)
const TILE = 32, SPAN = 512; // SPAN: of the renderer's chunks of soft marks: one that lay across two could be drawn over by the next
const JOIN = 10; // two waters this near in depth run into each other
const WATER_Z = 0.55, PATH_Z = 0.35, RIPPLE_Z = 0.7;

const chance = (a, b, k) => {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(k + 1, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
// -1 to 1, smooth, by place alone.
const noise = (x, y, size, k) => {
  const c = Math.floor(x / size), r = Math.floor(y / size), u = x / size - c, v = y / size - r;
  const a = chance(c, r, k) * (1 - u) + chance(c + 1, r, k) * u, b = chance(c, r + 1, k) * (1 - u) + chance(c + 1, r + 1, k) * u;
  return (a * (1 - v) + b * v) * 2 - 1;
};
const within = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const away = (x, y, [ax, ay, bx, by]) => {
  const dx = bx - ax, dy = by - ay, k = within(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(ax + k * dx - x, ay + k * dy - y);
};

// Shapes are { body, r, line: [ax, ay, bx, by] } (a lake: a line of no length). The tiles they may show in, each with its shapes.
function tiles(shapes, margin) {
  const out = new Map();
  for (const s of shapes) {
    const [ax, ay, bx, by] = s.line, m = s.r + margin;
    for (let r = Math.floor((Math.min(ay, by) - m) / TILE); r * TILE < Math.max(ay, by) + m; r++) {
      for (let c = Math.floor((Math.min(ax, bx) - m) / TILE); c * TILE < Math.max(ax, bx) + m; c++) {
        if (away((c + 0.5) * TILE, (r + 0.5) * TILE, s.line) > m + TILE * 0.71) continue;
        const key = `${c},${r}`;
        (out.get(key) ?? out.set(key, { c, r, near: [] }).get(key)).near.push(s);
      }
    }
  }
  return out.values();
}
const lines = (x, y, pts, r, body) => pts.slice(1).map((b, i) => ({ body, r, line: [x + pts[i].x, y + pts[i].y, x + b.x, y + b.y] }));

/** A grid over the shapes. at(x, y, near) tells a corner [u, v, alpha, deep]; a tile `deep` all over is one quad, one with nothing to show none. */
function sheet(shapes, margin, z, at) {
  const out = [], n = TILE / STEP;
  for (const { c, r, near } of tiles(shapes, margin)) {
    const corners = [];
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) corners.push(at(c * TILE + i * STEP, r * TILE + j * STEP, near, c, r));
    const whole = corners.every((q) => q[3]), size = whole ? n : 1;
    for (let j = 0; j < n; j += size) for (let i = 0; i < n; i += size) {
      const four = [[i, j], [i + size, j], [i + size, j + size], [i, j + size]];
      if (four.every(([a, b]) => corners[b * (n + 1) + a][2] === 0)) continue;
      const quad = four.map(([a, b]) => { const [u, v, alpha] = corners[b * (n + 1) + a]; return [c * TILE + a * STEP, r * TILE + b * STEP, z, u, v, 10 + alpha]; });
      out.push({ x0: quad[0][0], y0: quad[0][1], x1: quad[2][0], y1: quad[2][1], z, soft: true, quad });
    }
  }
  return out;
}

// A mark, unless it would lie across two of the renderer's chunks.
function sprinkle(out, name, x, y, long, wide, more) {
  const m = mark(name, x, y, long, wide, more);
  if (Math.floor(m.x0 / SPAN) === Math.floor(m.x1 / SPAN) && Math.floor(m.y0 / SPAN) === Math.floor(m.y1 / SPAN)) out.push(m);
}

/** lakes: the map's objects of type "lake"; streams: of type "stream". Returns the decals. */
export function waterScene(lakes, streams) {
  const shapes = [];
  lakes.forEach((o, body) => { const x = o.x + o.w / 2, y = o.y + o.w / 2; shapes.push({ body, r: o.w / 2, line: [x, y, x, y] }); });
  streams.forEach((o, i) => shapes.push(...lines(o.x, o.y, o.polyline, o.properties.width / 2, lakes.length + i)));
  const [mx, my, mw, mh] = MARKS.shore, v = (512 + my + mh / 2) / 1024;
  const out = sheet(shapes, OUT + JOIN, WATER_Z, (x, y, near) => {
    let deep = -Infinity, body = -1, own = -Infinity;
    const join = () => { if (body >= 0) deep = deep === -Infinity ? own : Math.max(deep, own) + Math.max(0, JOIN - Math.abs(deep - own)) ** 2 / (4 * JOIN); };
    for (const s of near) {
      if (s.body !== body) { join(); body = s.body; own = -Infinity; }
      const d = s.r - away(x, y, s.line);
      // a stream is as deep in its middle as a lake far from its shore
      own = Math.max(own, d > 0 && s.body >= lakes.length ? d * IN / s.r : d);
    }
    join();
    if (deep < 0) deep += 3 * noise(x, y, 14, 1) * within(-deep / 4, 0, 1); // the grass comes down unevenly, the water's edge stays
    const t = within(deep, -OUT, IN);
    return [1 + (1536 + mx + (t + OUT) / (OUT + IN) * mw) / 2048, v, t > -OUT ? 1 : 0, t === IN];
  });
  // a few soft glints, no two alike
  const glint = (x, y, k) => sprinkle(out, `ripple${chance(x, y, k) * 2 | 0}`, x, y, 22 + 18 * chance(x, y, k + 1), 3 + 2 * chance(x, y, k + 2), { z: RIPPLE_Z, alpha: 0.6 + 0.4 * chance(x, y, k + 3), flip: chance(x, y, k + 4) < 0.5 });
  for (const s of shapes) if (s.body < lakes.length) for (let i = 0; i < 4; i++) {
    const turn = chance(s.line[0], s.line[1], 2 * i + 20) * 2 * Math.PI, from = Math.sqrt(chance(s.line[0], s.line[1], 2 * i + 21)) * (s.r - 30);
    glint(Math.round(s.line[0] + Math.cos(turn) * from), Math.round(s.line[1] + Math.sin(turn) * from), 30);
  }
  let run = 0;
  for (const s of shapes) if (s.body >= lakes.length) {
    const [ax, ay, bx, by] = s.line;
    if ((run += Math.hypot(bx - ax, by - ay)) < 110) continue;
    run = 0;
    glint(Math.round(bx + (chance(bx, by, 40) - 0.5) * s.r * 0.8), Math.round(by + (chance(bx, by, 41) - 0.5) * s.r * 0.8), 42);
  }
  return out;
}

/** paths: the map's objects of type "path", of the ground's earth: its edge uneven and fading into the grass, small stones on it. */
export function pathScene(paths, surfaceAt) {
  const shapes = paths.flatMap((o, i) => lines(o.x, o.y, o.polyline, o.properties.width / 2, i));
  const out = sheet(shapes, 6, PATH_Z, (x, y, near, c, r) => {
    let d = -Infinity;
    for (const s of near) d = Math.max(d, s.r - away(x, y, s.line));
    const k = within((d + 2.4 * noise(x, y, 13, 2) + 1.2 * noise(x, y, 6, 3) + 3) / 6, 0, 1), alpha = k * k * (3 - 2 * k);
    const uv = surfaceAt("earth", c, r);
    return [uv.u0 + (uv.u1 - uv.u0) * (x / TILE - c), uv.v0 + (uv.v1 - uv.v0) * (y / TILE - r), alpha, alpha === 1];
  });
  let run = 0;
  for (const s of shapes) {
    const [ax, ay, bx, by] = s.line;
    if ((run += Math.hypot(bx - ax, by - ay)) < 26) continue;
    run = 0;
    const x = Math.round(bx + (chance(bx, by, 50) - 0.5) * (s.r - 6) * 2), y = Math.round(by + (chance(bx, by, 51) - 0.5) * (s.r - 6) * 2), long = 11 + 8 * chance(x, y, 52);
    sprinkle(out, "pebbles", x, y, long, long * 0.54, { z: PATH_Z, turn: chance(x, y, 53) * 4 | 0, flip: chance(x, y, 54) < 0.5 });
  }
  return out;
}
