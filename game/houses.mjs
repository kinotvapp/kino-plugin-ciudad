// The barrio's `houses` and `props` object layers turned into mesh input and collision rects. Pure.
const RISE = 14, WALL_H = 14, BOOTH_H = 24, DOOR_W = 12, DOOR_H = 18, GARAGE_W = 30, GARAGE_H = 20;
const PATIO_Z = 0.5, COURT_Z = 0.5, LINE_Z = 0.75, LINE = 2;
const PROPS_Y = 1024, ATLAS_W = 2048, ATLAS_H = 2048; // main.js draws props.png at y = PROPS_Y of the 2048x2048 atlas
// Below the shadows (1); 0.1 or more apart, which 16 bit depth still resolves. Water covers sand and path.
const SAND_Z = 0.2, PATH_Z = 0.35, WATER_Z = 0.55, RIPPLE_Z = 0.7, JETTY_Z = 0.85, DUCK_Z = 0.9;
const PATH_STEP = 8, BEACH = 10, BANK = 6, RIPPLES = 3, RIPPLE = 48, STRIP = 4;

// 0..1 from integers: ripples look scattered but stay put.
const hash = (a, b, c) => {
  let h = Math.imul(a, 374761393) ^ Math.imul(b, 668265263) ^ Math.imul(c + 1, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// Points at most PATH_STEP apart along a polyline, both ends included.
function chain(x, y, polyline, at) {
  at(x + polyline[0].x, y + polyline[0].y);
  for (let i = 1; i < polyline.length; i++) {
    const a = polyline[i - 1], b = polyline[i], n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / PATH_STEP);
    for (let k = 1; k <= n; k++) at(x + a.x + (b.x - a.x) * k / n, y + a.y + (b.y - a.y) * k / n);
  }
}

const propUv = (px) => ({ u0: px.u0 / ATLAS_W, v0: (PROPS_Y + px.v0) / ATLAS_H, u1: px.u1 / ATLAS_W, v1: (PROPS_Y + px.v1) / ATLAS_H });

// The union of the circles as strips, with the jetties and bridges cut out. Each width is taken 1 unit into the strip from its side
// nearest the centre, so the rects stray from the drawn shore by 1.5 units into the water and 3.5 onto the sand at most.
function shore(circles, jetties) {
  const rows = new Map(), out = [];
  for (const [cx, cy, r] of circles) for (let y = Math.floor((cy - r) / STRIP) * STRIP; y < cy + r; y += STRIP) {
    const dy = Math.max(y - cy, cy - y - STRIP, 0) + 1;
    if (dy >= r) continue;
    const w = Math.sqrt(r * r - dy * dy);
    (rows.get(y) ?? rows.set(y, []).get(y)).push([Math.round(cx - w), Math.round(cx + w)]); // whole units: a cut edge never creeps into the next cell
  }
  const above = new Map(); // "x,w" -> the last rect with those sides, to grow it downwards
  for (const [y, spans] of [...rows].sort((a, b) => a[0] - b[0])) {
    let merged = [];
    for (const [a, b] of spans.sort((p, q) => p[0] - q[0])) {
      const last = merged.at(-1);
      if (last && a <= last[1]) last[1] = Math.max(last[1], b);
      else merged.push([a, b]);
    }
    for (const j of jetties) if (y + STRIP > j.y && y < j.y + j.h)
      merged = merged.flatMap(([a, b]) => [[a, Math.min(b, j.x)], [Math.max(a, j.x + j.w), b]].filter(([c, d]) => d > c));
    for (const [a, b] of merged) {
      const key = `${a},${b - a}`, up = above.get(key);
      if (up && up.y + up.h === y) up.h += STRIP;
      else { const q = { x: a, y, w: b - a, h: STRIP }; out.push(q); above.set(key, q); }
    }
  }
  return out;
}

export function houseScene(objects, atlas, PROPS, { tile, floorH }) {
  const cells = new Map(), boxes = [], decals = [], gables = [], solids = [], circles = [], jetties = [];
  const { disc = {}, ripple } = atlas;
  const box = (x0, y0, x1, y1, z1, uv) => boxes.push({ x0, y0, x1, y1, z0: 0, z1, top: uv, side: uv });
  const flat = (x0, y0, x1, y1, z, uv) => decals.push({ x0, y0, x1, y1, z, uv });
  const dot = (cx, cy, r, z, uv) => flat(cx - r, cy - r, cx + r, cy + r, z, uv);
  for (const { type, x, y, w, h, properties: p, polyline } of objects) {
    if (type === "house") {
      const wall = atlas.houseWalls[p.color];
      let over = { wall, trim: wall }; // a flat house keeps its tile's roof
      if (p.roof === "gable") {
        const roof = atlas.houseRoofs[p.tiles];
        over = { wall, trim: wall, roof, gable: true };
        gables.push({ x0: x, y0: y, x1: x + w, y1: y + h, z: p.floors * floorH, h: RISE, ridge: p.ridge, roof, wall });
      }
      for (let r = y / tile; r < (y + h) / tile; r++) for (let c = x / tile; c < (x + w) / tile; c++) cells.set(`${c},${r}`, over);
      const y0 = p.front === "n" ? y - 1 : y + h;
      const front = (at, fw, fh, uv) => box(x + at - fw / 2, y0, x + at + fw / 2, y0 + 1, fh, uv);
      front(p.garage ? w / 4 : w / 2, DOOR_W, DOOR_H, atlas.door);
      if (p.garage) front(w * 0.68, GARAGE_W, GARAGE_H, atlas.garage);
    } else if (type === "wall") {
      box(x, y, x + w, y + h, WALL_H, atlas.fence);
      solids.push({ x, y, w, h });
    } else if (type === "patio") {
      flat(x, y, x + w, y + h, PATIO_Z, atlas.patios[p.surface]);
    } else if (type === "stripe") {
      flat(x, y, x + w, y + h, LINE_Z, atlas.line);
    } else if (type === "path") {
      chain(x, y, polyline, (cx, cy) => dot(cx, cy, p.width / 2, PATH_Z, disc.path));
    } else if (type === "stream") {
      chain(x, y, polyline, (cx, cy) => {
        circles.push([cx, cy, p.width / 2]);
        dot(cx, cy, p.width / 2 + BANK, SAND_Z, disc.sand);
        dot(cx, cy, p.width / 2, WATER_Z, disc.water);
      });
    } else if (type === "bridge") { // before the props: its id is one too, but this is a rectangle, not a point
      const d = PROPS.bridge, cx = x + w / 2, cy = y + h / 2;
      jetties.push({ x, y, w, h });
      flat(cx - d.w / 2, cy - d.h / 2, cx + d.w / 2, cy + d.h / 2, JETTY_Z, propUv(d.cells[0]));
    } else if (type === "lake") {
      const r = w / 2, cx = x + r, cy = y + r;
      circles.push([cx, cy, r]);
      dot(cx, cy, r + BEACH, SAND_Z, disc.sand);
      dot(cx, cy, r, WATER_Z, disc.water);
      for (let i = 0; i < RIPPLES; i++) {
        const turn = hash(x | 0, y | 0, 2 * i) * 2 * Math.PI, out = Math.sqrt(hash(x | 0, y | 0, 2 * i + 1)) * (r - RIPPLE);
        dot(cx + Math.cos(turn) * out, cy + Math.sin(turn) * out, RIPPLE / 2, RIPPLE_Z, ripple);
      }
    } else if (type === "jetty") {
      jetties.push({ x, y, w, h });
      for (let j = y; j < y + h; j += tile) for (let i = x; i < x + w; i += tile) flat(i, j, i + tile, j + tile, JETTY_Z, w > h ? atlas.planksV : atlas.planks);
    } else if (type === "booth") {
      boxes.push({ x0: x, y0: y, x1: x + w, y1: y + h, z0: 0, z1: BOOTH_H, top: atlas.roof[3], side: atlas.houseWalls[0] });
      solids.push({ x, y, w, h });
    } else if (type === "court") {
      const x1 = x + w, y1 = y + h, line = (a, b, c, d) => flat(a, b, c, d, LINE_Z, atlas.line);
      flat(x, y, x1, y1, COURT_Z, atlas.court);
      line(x, y, x1, y + LINE); line(x, y1 - LINE, x1, y1);
      line(x, y + LINE, x + LINE, y1 - LINE); line(x1 - LINE, y + LINE, x1, y1 - LINE);
      if (w >= h) line(x + (w - LINE) / 2, y + LINE, x + (w + LINE) / 2, y1 - LINE);
      else line(x + LINE, y + (h - LINE) / 2, x1 - LINE, y + (h + LINE) / 2);
    } else if (type !== "pigeons" && Object.hasOwn(PROPS, type)) { // the pigeons are alive: pigeons.mjs
      const d = PROPS[type], px = d.cells[(p.variant ?? 0) % d.cells.length], x0 = x - d.w / 2, y0 = y - d.h / 2;
      // Ground props share one height above the walls: their art never overlaps, and one low height keeps the art over
      // its footprint. Pots and bikes stand on sidewalks: under the people (z 4 up). Roof props clear the roof details (14).
      const z = p.z !== undefined ? p.z + 15 : type === "pot" || type === "bike" ? 3 : type === "duck" ? DUCK_Z : 16;
      flat(x0, y0, x0 + d.w, y0 + d.h, z, propUv(px));
      if (p.z === undefined && d.solid) solids.push({ x: x + d.solid.dx, y: y + d.solid.dy, w: d.solid.w, h: d.solid.h });
    }
  }
  return { houseAt: (c, r) => cells.get(`${c},${r}`) ?? null, boxes, decals, gables, solids, water: shore(circles, jetties) };
}
