// The barrio's `houses` and `props` object layers turned into mesh input and collision rects. Pure.
import { civicScene } from "./civic.mjs";
import { colonialScene } from "./colonial.mjs";
import { paintLine } from "./ground.mjs";
import { pathScene, waterScene } from "./banks.mjs";
import { drain } from "./loading.mjs";
const RISE = 14, ZINC_RISE = 5, COLUMN = 3, COLUMN_H = 12, WALL_H = 14, BOOTH_H = 24, DOOR_W = 12, DOOR_H = 24, GARAGE_W = 30, GARAGE_H = 27;
const STEP_W = 14, STEP_H = 1.5, COLONIAL_W = 11, COLONIAL_H = 19; // the step before a door on bare ground; colonial.mjs's door
const SLAB_Z = 0.42, COVER_Z = 0.3, PATIO_Z = 0.5, COURT_Z = 0.5, LINE_Z = 0.75, LINE = 2;
const PROPS_Y = 1024, ATLAS_W = 2048, ATLAS_H = 2048; // main.js draws props.png at y = PROPS_Y of the 2048x2048 atlas
// Below the shadows (1); 0.1 or more apart, which 16 bit depth still resolves.
const PATH_Z = 0.35, JETTY_Z = 0.85, DUCK_Z = 0.9;
// The street names' post (the map's `sign`): where its foot stands, that of the plate's old post, but never out of the cell of
// its point, which is pavement; beyond it is often the road. Or the `foot` that posts.mjs gave one an awning would hide. Its base stops Kino alone (main.js): the neighbours' routes are frozen.
const POST_DROP = 18, CELL = 32, HALF = 6, BASE = { dx: -4, dy: -5, w: 8, h: 5 }; // BASE: from the foot
export const postFoot = ({ x, y, foot }) => {
  if (foot) return foot;
  const c = Math.floor(x / CELL) * CELL, r = Math.floor(y / CELL) * CELL;
  return { x: Math.min(c + CELL - HALF, Math.max(c + HALF, x)), y: Math.min(y + POST_DROP, r + CELL) };
};
export const postBases = (objects) => objects.filter((o) => o.type === "sign").map((o) => {
  const at = postFoot(o);
  return { x: at.x + BASE.dx, y: at.y + BASE.dy, w: BASE.w, h: BASE.h };
});
// The kerb's lamp posts: the foot of each, for Kino and for what he drives alone, as the signs'.
const POST = { w: 6, h: 5 }, POST_AT = [0.79, 0.21]; // where the post stands across the drawing, by its variant
const lampFoot = (type, x0, w, variant) => x0 + w * (type === "streetlamp" ? POST_AT[variant ? 1 : 0] : 0.5);
export const lampBases = (objects, PROPS) => objects.filter((o) => o.type === "streetlamp" || o.type === "streetlantern").map((o) => {
  const d = PROPS[o.type], x = lampFoot(o.type, o.x - d.w / 2, d.w, o.properties?.variant);
  return { x: x - POST.w / 2, y: o.y + d.h / 2 - POST.h, w: POST.w, h: POST.h };
});
/** What the trunks and posts that stop everybody have on the ground, as in houseScene's solids. */
export const trunkBases = (objects, PROPS) => objects.filter((o) => SHEER.has(o.type) && PROPS[o.type]?.solid && o.properties?.z === undefined)
  .map((o) => { const s = PROPS[o.type].solid; return { x: o.x + s.dx, y: o.y + s.dy, w: s.w, h: s.h }; });
// What stands up leans back as people do: the foot is lower than whoever stands before it, the top over the cars, and
// whoever stands behind the foot is hidden.
// SHEER: trunks and posts, whose crowns let him show through when he is behind; the rest of what stands covers him.
const SHEER = new Set(["streetlamp", "streetlantern", "lamp", "pole", "flag", "tree", "tree-small", "pine", "palm"]);
export const LEANING = new Set([...SHEER, "statue", "stall", "cart", "parasol", "crafts", "shelter", "shelter-wood", "taxi-booth", "route-map",
  "stop-sign", "taxi-sign", "sign", "pump", "mailbox", "lantern", "bell", "well", "easel", "clothesline", "slide", "swing", "gym", "mixer", "grill", "tank", "goal"]);
// Low things cover him too while he is behind them. They lean as well, or what is flat high up would hide the legs of
// whoever stands before it; not the fountains, drawn in turns, nor the pots, which are under the people already.
const LOW = new Set(["bush", "pot", "table", "cafe-table", "bench", "rock", "sofa", "bin", "tyres", "basin", "recycler", "stew", "doghouse",
  "geraniums", "bike", "goal-back", "fountain", "fountain-stone", "stairs", "dish"]);
// The shadow of what is as wide as a wall keeps its foot where it is; the others turn theirs to the sun, being as wide from every side.
const PANEL = new Set(["stall", "cart", "crafts", "shelter", "shelter-wood", "taxi-booth", "route-map", "easel", "clothesline", "slide", "swing", "gym", "grill", "goal"]);
const TALL = 0.9, LOW_H = 7; // how high a thing is for each unit of its drawing; of the low things
export const leanZ = (up) => 1.5 + up / 2; // the height of the art `up` units above its foot
/** How far a drawing reaches out of its box to the left and to the right (props.mjs's `wide`, swapped when mirrored). */
export const reachOf = (d, mirrored) => { const [a, b] = d.wide ?? [0, 0]; return mirrored ? [b, a] : [a, b]; };
const LOBBY_W = 22, LOBBY_H = 24, TANK_H = 14, ROOF_Z = 15; // ROOF_Z: over a roof, as the roof props
const GROUND_ID = { asphalt: 0, sidewalk: 1, grass: 2 }; // the surfaces of patios and covers that are the ground itself
const PATH_STEP = 8, STRIP = 4;
const TREES = new Set(["tree", "tree-small", "pine", "palm"]);

// 0..1 from integers: what looks scattered stays put.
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
/** The photographs of the roof details for the mesher's `props`: `plain` is one point of the painted metal, for their sides. */
export function roofDetails(PROPS, { u0, v0, u1, v1 }) {
  const u = u0 + (u1 - u0) * 0.02, v = v0 + (v1 - v0) * 0.02;
  return { ...Object.fromEntries(["aircon", "skylight", "yagi"].map((k) => [k, propUv(PROPS[k].cells[0])])), plain: { u0: u, v0: v, u1: u, v1: v } };
}
// A bike is wider than its place on the pavement was: it keeps inside the cell of its point, its wheels BIKE_FOOT under it
// but short of the cell's south edge, where a wall may stand.
const BIKE_FOOT = 10, BIKE_WALL = 4;
// The flag's three phases by drawing: main.js shows them 0, 2, 1, 2, so the cloth goes to and fro.
const FLAG_FRAMES = [0, 0, 1];
/** The centre of the art box of what is not centred on its point. */
function seat({ type, x, y, w, h }, d) {
  if (type === "pump") return [x + w / 2, y + h / 2]; // a rectangle
  if (type === "flag") return [x, y - d.h / 2]; // the point is the foot of its mast
  if (type !== "bike") return [x, y];
  const c = Math.floor(x / CELL) * CELL, r = Math.floor(y / CELL) * CELL;
  return [Math.min(c + CELL - d.w / 2, Math.max(c + d.w / 2, x)), Math.min(y + BIKE_FOOT, r + CELL - BIKE_WALL) - d.h / 2];
}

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

/** The boxes of the doors the houses that turn their back have on this side (entrances.mjs): as those of the houses that face south,
 *  none where the facade's picture has its own (facades.mjs: a house with a facade colour); and the step before it in a bare yard. */
export function backDoors(objects, atlas) {
  const out = [];
  for (const { y, h, properties: p, exit } of objects) {
    if (!exit) continue;
    const wall = y + h, box = (w, y0, y1, z1, side, top = side) => out.push({ x0: exit.x - w / 2, y0, x1: exit.x + w / 2, y1, z0: 0, z1, top, side });
    if (p.style === "colonial") { const wood = atlas.colonial.ink.wood[(p.color ?? 1) % 8]; box(COLONIAL_W, wall, wall + 1, COLONIAL_H, wood); }
    else if (!(p.color < 8)) box(DOOR_W, wall, wall + 1, DOOR_H, atlas.door, atlas.doorTop);
    if (exit.step) box(STEP_W, wall + 1, wall + 5, STEP_H, atlas.slab);
  }
  return out;
}

/** wooden(o): whether that house's front door is drawn on its wall (facades.mjs), so that no door is put before it. live(o): for
 *  what comes and goes (stalls.mjs), the object that its drawing, its shadow and its solid carry as `live`. */
export const houseScene = (...args) => drain(houseSteps(...args));
// houseScene in steps, for the loading (loading.mjs).
export function* houseSteps(objects, atlas, PROPS, { tile, floorH, wooden = () => false, facade, live = () => undefined }) {
  const cells = new Map(), boxes = [], decals = [], gables = [], solids = [], circles = [], jetties = [], veils = [], casts = [], lakes = [], streams = [], paths = [];
  const { disc = {}, covers = {}, props = {} } = atlas;
  const box = (x0, y0, x1, y1, z1, uv, top = uv) => boxes.push({ x0, y0, x1, y1, z0: 0, z1, top, side: uv });
  const flat = (x0, y0, x1, y1, z, uv) => decals.push({ x0, y0, x1, y1, z, uv });
  const dot = (cx, cy, r, z, uv) => flat(cx - r, cy - r, cx + r, cy + r, z, uv);
  // one decal per cell, so a texture keeps its size
  const tiled = (x, y, w, h, z, uv) => { for (let j = y; j < y + h; j += tile) for (let i = x; i < x + w; i += tile) flat(i, j, i + tile, j + tile, z, uv); };
  // A patio, or a cover of the ground's photographs, is cut along the grid, or it would be stretched; uvAt(c, r) is the cell's.
  const cut = (x, y, w, h, z, uvAt) => {
    for (let j = y, q; j < y + h; j = q) for (let i = x, p, r = Math.floor(j / tile); i < x + w; i = p) {
      const c = Math.floor(i / tile), uv = uvAt(c, r);
      p = Math.min(x + w, (c + 1) * tile); q = Math.min(y + h, (r + 1) * tile);
      const u = (at) => uv.u0 + (uv.u1 - uv.u0) * (at / tile - c), v = (at) => uv.v0 + (uv.v1 - uv.v0) * (at / tile - r);
      flat(i, j, p, q, z, p - i === tile && q - j === tile ? uv : { u0: u(i), v0: v(j), u1: u(p), v1: v(q) });
    }
  };
  // One decal a cell too, of a surface that has a photograph; the painted cell for whoever has none.
  const shot = (surface, x, y, w, h, z, painted) => { for (let j = y; j < y + h; j += tile) for (let i = x; i < x + w; i += tile) flat(i, j, i + tile, j + tile, z, atlas.surfaceAt?.(surface, Math.floor(i / tile), Math.floor(j / tile)) ?? painted); };
  const lines = (a, b, c, d, painted, alpha = 1) => { if (atlas.surfaceAt) decals.push(...paintLine("line", a, b, c, d, { alpha })); else flat(a, b, c, d, LINE_Z, painted); };
  const real = (surface) => atlas.groundAt && Object.hasOwn(GROUND_ID, surface);
  // bare columns waiting for the next floor: corners and every 2 cells along the edges, inside the walls
  const columns = (x, y, w, h, z) => {
    const marks = (len) => [...Array(Math.ceil(len / (2 * tile))).keys()].map((i) => i * 2 * tile).concat(len);
    const inside = (at, len) => Math.min(Math.max(at - COLUMN / 2, 0), len - COLUMN);
    for (const i of marks(w)) for (const j of marks(h)) if (i === 0 || i === w || j === 0 || j === h) {
      const x0 = x + inside(i, w), y0 = y + inside(j, h);
      boxes.push({ x0, y0, x1: x0 + COLUMN, y1: y0 + COLUMN, z0: z, z1: z + COLUMN_H, top: props.dark, side: atlas.slab });
    }
  };
  // A tower has walls of glass, over its tile's: the lobby door and the roof terrace are added.
  const tower = (x, y, w, h, p) => {
    for (let r = y / tile; r < (y + h) / tile; r++) for (let c = x / tile; c < (x + w) / tile; c++) cells.set(`${c},${r}`, { roof: atlas.roof[0], wall: atlas.curtain });
    const cx = x + w / 2, cy = p.front === "n" ? y - 1 : y + h;
    box(cx - LOBBY_W / 2, cy, cx + LOBBY_W / 2, cy + 1, LOBBY_H, atlas.door, atlas.doorTop);
    const top = p.floors * floorH;
    boxes.push({ x0: x + 10, y0: y + 10, x1: x + 42, y1: y + 36, z0: top, z1: top + TANK_H, top: atlas.slab, side: atlas.slab });
    const on = (type, px, py, k) => {
      const d = PROPS[type];
      if (d) flat(px - d.w / 2, py - d.h / 2, px + d.w / 2, py + d.h / 2, top + ROOF_Z, propUv(d.cells[k % d.cells.length]));
    };
    for (let i = 0; 24 + i * 40 < w - 12; i++) on("bush", x + 24 + i * 40, y + h - 20, i);
    for (let i = 0; i < 2 && hash(x, y, 0) < 0.5; i++) on("parasol", x + w - 36 - i * 52, y + 36, i);
  };
  const built = objects.filter((o) => o.w > 0 && o.properties?.floors);
  // A tree just south of a building is drawn smaller, from its foot, so that its crown ends at the wall: under the roof it was cut.
  const fitOf = (cx, w, top, foot) => {
    let wall = top;
    for (const b of built) if (b.y + b.h > wall && b.y + b.h < foot && b.x < cx + w / 2 && b.x + b.w > cx - w / 2) wall = b.y + b.h;
    return wall > top ? (foot - wall - 1) / (foot - top) : 1;
  };
  const civic = civicScene(objects, atlas, { tile, floorH, facade }); // the public buildings' layer
  const place = (o) => { // (a plain function: V8 runs a generator's own loops several times slower)
    const { type, x, y, w, h, properties: p, polyline } = o;
    if (colonialScene(o, atlas, { tile, floorH, facade }, { cells, boxes, decals, gables, solids })) return;
    if (type === "house" && p.style === "tower") {
      tower(x, y, w, h, p);
    } else if (type === "house") {
      const wall = atlas.houseWalls[p.color];
      let over = { wall, trim: wall }; // a flat house keeps its tile's roof
      if (p.roof === "gable" || p.roof === "zinc") {
        const zinc = p.roof === "zinc", roof = zinc ? atlas.zinc : atlas.houseRoofs[p.tiles];
        over = { wall, trim: wall, roof, gable: true };
        gables.push({ x0: x, y0: y, x1: x + w, y1: y + h, z: p.floors * floorH, h: zinc ? ZINC_RISE : RISE, ridge: p.ridge, roof, wall });
      } else if (p.unfinished) {
        over.gable = true; // the mesher then builds walls only: no parapet, and the slab here is the roof
        tiled(x, y, w, h, p.floors * floorH, atlas.slab);
        columns(x, y, w, h, p.floors * floorH);
      }
      for (let r = y / tile; r < (y + h) / tile; r++) for (let c = x / tile; c < (x + w) / tile; c++) cells.set(`${c},${r}`, over);
      const y0 = p.front === "n" ? y - 1 : y + h;
      const front = (at, fw, fh, uv, top) => box(x + at - fw / 2, y0, x + at + fw / 2, y0 + 1, fh, uv, top);
      if (!wooden(o)) front(p.garage ? w / 4 : w / 2, DOOR_W, DOOR_H, atlas.door, atlas.doorTop);
      if (p.garage) front(w * 0.68, GARAGE_W, GARAGE_H, atlas.garage, atlas.garageTop);
    } else if (type === "wall") {
      box(x, y, x + w, y + h, WALL_H, atlas.fence, atlas.coping);
      boxes.at(-1).every = tile; // the brick keeps its size along the wall
      solids.push({ x, y, w, h });
    } else if (type === "patio") {
      cut(x, y, w, h, PATIO_Z, real(p.surface) ? (c, r) => atlas.groundAt(GROUND_ID[p.surface], c, r) : (c, r) => atlas.surfaceAt?.(p.surface, c, r) ?? atlas.patios[p.surface]);
    } else if (type === "stripe") {
      lines(x, y, x + w, y + h, atlas.line);
    } else if (type === "path") {
      if (atlas.surfaceAt) paths.push(o);
      else chain(x, y, polyline, (cx, cy) => dot(cx, cy, p.width / 2, PATH_Z, disc.path)); // painted, for whoever has no photograph
    } else if (type === "stream") {
      streams.push(o);
      chain(x, y, polyline, (cx, cy) => circles.push([cx, cy, p.width / 2]));
    } else if (type === "bridge") { // before the props: its id is one too, but this is a rectangle, not a point
      const d = PROPS.bridge, cx = x + w / 2, cy = y + h / 2;
      jetties.push({ x, y, w, h });
      flat(cx - d.w / 2, cy - d.h / 2, cx + d.w / 2, cy + d.h / 2, JETTY_Z, propUv(d.cells[0]));
    } else if (type === "lake") {
      const r = w / 2, cx = x + r, cy = y + r;
      circles.push([cx, cy, r]);
      lakes.push(o);
    } else if (type === "jetty" || type === "cover") {
      const jetty = type === "jetty", deck = jetty || p.deck;
      if (deck) jetties.push({ x, y, w, h });
      const uv = jetty ? (w > h ? atlas.planksV : atlas.planks) : covers[p.surface];
      // Painted flags turn a quarter at a time by a hash of the cell: never mirrored, which would draw butterflies. Not the cobbles,
      // a photograph whose stones join only the way they lie. A slab band may cross a cobbled square, so it lies a step higher.
      if (p.surface === "cobble" || p.surface === "slab") for (let j = y; j < y + h; j += tile) for (let i = x; i < x + w; i += tile) {
        const photo = atlas.surfaceAt?.(p.surface, Math.floor(i / tile), Math.floor(j / tile)), uv = photo ?? covers[p.surface];
        const turn = p.surface === "slab" ? hash(i / tile | 0, j / tile | 0, 7) * 4 | 0 : 0, z = p.surface === "slab" ? SLAB_Z : COVER_Z;
        const at = [[i, j], [i + tile, j], [i + tile, j + tile], [i, j + tile]], uvs = [[uv.u0, uv.v0], [uv.u1, uv.v0], [uv.u1, uv.v1], [uv.u0, uv.v1]];
        decals.push({ x0: i, y0: j, x1: i + tile, y1: j + tile, z, uv, ...(!photo && { quad: at.map((q, k) => [...q, z, ...uvs[(k + turn) % 4]]), shade: 1 }) });
      }
      else if (!jetty && real(p.surface)) cut(x, y, w, h, deck ? JETTY_Z : COVER_Z, (c, r) => atlas.groundAt(GROUND_ID[p.surface], c, r));
      else shot(jetty ? "" : p.surface, x, y, w, h, deck ? JETTY_Z : COVER_Z, uv);
    } else if (type === "booth") {
      boxes.push({ x0: x, y0: y, x1: x + w, y1: y + h, z0: 0, z1: BOOTH_H, top: atlas.roof[3], side: atlas.houseWalls[0] });
      solids.push({ x, y, w, h });
    } else if (type === "court") {
      const x1 = x + w, y1 = y + h, line = (a, b, c, d) => (p.dirt ? lines(a, b, c, d, atlas.chalk, 0.7) : lines(a, b, c, d, atlas.line));
      if (p.dirt) shot("earth", x, y, w, h, COURT_Z, covers.earth);
      else shot("court", x, y, w, h, COURT_Z, atlas.court);
      line(x, y, x1, y + LINE); line(x, y1 - LINE, x1, y1);
      line(x, y + LINE, x + LINE, y1 - LINE); line(x1 - LINE, y + LINE, x1, y1 - LINE);
      if (w >= h) line(x + (w - LINE) / 2, y + LINE, x + (w + LINE) / 2, y1 - LINE);
      else line(x + LINE, y + (h - LINE) / 2, x1 - LINE, y + (h + LINE) / 2);
    } else if (type !== "pigeons" && type !== "ball" && Object.hasOwn(PROPS, type)) { // those are alive: pigeons.mjs, football.mjs
      // The map knows four bushes: the place says which of the sheet's three rows of them, always the same one.
      const k = (p.variant ?? 0) + (type === "bush" ? 4 * (hash(x | 0, y | 0, 9) * 3 | 0) : 0);
      const d = PROPS[type], px = d.cells[k % d.cells.length];
      const post = type === "sign" ? postFoot(o) : null, [cx, cy] = post ? [post.x, post.y - d.h / 2] : seat(o, d), x0 = cx - d.w / 2, y0 = cy - d.h / 2;
      // Ground props share one height above the walls: their art never overlaps, and one low height keeps the art over
      // its footprint. Pots stand on sidewalks: under the people (z 4 up). Roof props clear the roof details (14).
      const z = p.z !== undefined ? p.z + 15 : type === "pot" ? 3 : type === "duck" ? DUCK_Z : 16;
      const grounded = p.z === undefined, alive = live(o); // grounded: not up on a roof
      // What canopy.mjs draws again over Kino when he is behind it. back, sx0, sx1: its footprint's far edge and sides.
      const veil = (q) => {
        const s = post ? { ...BASE, dy: d.h / 2 + BASE.dy } : d.solid;
        veils.push(Object.assign(q, { sheer: SHEER.has(type) }, s && { back: cy + s.dy, sx0: cx + s.dx, sx1: cx + s.dx + s.w }));
      };
      const short = ({ x0, y0, x1, y1, uv: { u0, v0, u1, v1 } }) => casts.push({ x: cx, y: cy, r: 0, quad: [[x0, y0, u0, v0], [x1, y0, u1, v0], [x1, y1, u1, v1], [x0, y1, u0, v1]].map(([i, j, u, v]) => [i, j, LOW_H, u, v, 0]) });
      if ((LEANING.has(type) || LOW.has(type) && type !== "fountain" && type !== "pot") && grounded) {
        const uv = propUv(px), { u0, v0, u1, v1 } = uv, y1 = y0 + d.h, full = y0 - (d.rise ?? 0), fit = TREES.has(type) ? fitOf(cx, d.w, full, y1) : 1;
        const [l, r] = reachOf(d, p.variant), t = y1 - (y1 - full) * fit, x0 = cx - d.w / 2 * fit - l, x1 = cx + d.w / 2 * fit + r, top = leanZ(y1 - t), foot = leanZ(0);
        const stand = (uv) => ({ x0, y0: t, x1, y1, quad: [[x0, t, top, uv.u0, uv.v0], [x1, t, top, uv.u1, uv.v0], [x1, y1, foot, uv.u1, uv.v1], [x0, y1, foot, uv.u0, uv.v1]], shade: 1, uv, ...(alive && { live: alive }) });
        // a flag is a drawing a phase, the others one that stays
        const drawn = type === "flag" ? FLAG_FRAMES.map((i, phase) => Object.assign(stand(propUv(d.cells[i])), { phase })) : [stand(uv)];
        for (const q of drawn) { decals.push(q); veil(q); }
        const q = drawn[0];
        if (LOW.has(type)) short(q);
        else {
          const fx = d.solid ? x + d.solid.dx + d.solid.w / 2 : type === "streetlamp" ? lampFoot(type, cx - d.w / 2, d.w, p.variant) : cx, fy = y1 - 2, high = (y1 - t) * TALL, panel = PANEL.has(type);
          const at = (px, h, u, v) => (panel ? [px, fy, h, u, v, 0] : [fx, fy, h, u, v, px - fx]);
          casts.push({ x: fx, y: fy, ...(alive && { live: alive }), r: d.w + Math.max(l, 0) + Math.max(r, 0), quad: [at(x0, high, u0, v0), at(x1, high, u1, v0), at(x1, 0, u1, v1), at(x0, 0, u0, v1)] });
        }
      } else if (type === "fountain") { // its three drawings, one atop the other: the renderer draws the one of the moment
        d.cells.forEach((c, phase) => {
          const q = { x0, y0: y0 - (d.rise ?? 0), x1: x0 + d.w, y1: y0 + d.h, z, uv: propUv(c), phase };
          decals.push(q);
          veil(q);
          if (!phase) short(q);
        });
      } else {
        flat(x0, y0 - (d.rise ?? 0), x0 + d.w, y0 + d.h, z, propUv(px));
        if (LOW.has(type) && grounded) {
          veil(decals.at(-1));
          short(decals.at(-1));
        }
      }
      if (p.z === undefined && d.solid) solids.push({ x: x + d.solid.dx, y: y + d.solid.dy, w: d.solid.w, h: d.solid.h, ...(alive && { live: alive }) });
    }
  }
  for (const o of [...objects, ...civic.flags]) {
    place(o);
    yield;
  }
  yield;
  for (const d of paths.length ? pathScene(paths, atlas.surfaceAt) : []) decals.push(d);
  yield;
  if (lakes.length || streams.length) for (const d of waterScene(lakes, streams)) decals.push(d);
  civic.cells.forEach((over, key) => cells.set(key, over));
  boxes.push(...civic.boxes);
  decals.push(...civic.decals);
  gables.push(...civic.gables);
  return { houseAt: (c, r) => cells.get(`${c},${r}`) ?? null, boxes, decals, gables, casts, solids, water: shore(circles, jetties), veils };
}
