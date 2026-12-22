// Generates our own 112x112 city: game/assets/city.tmj + city.tsj. Run: node tools/make_city.mjs
// Ground ids: 0 asphalt, 1 sidewalk, 2 grass, 3 crosswalk, 5 plaza, 6 trees, 7 lot. Building gid = 8 + style * 8 + floors (tile id + 1, firstgid 1).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";
import { buildLanes, laneCells } from "../game/lanes.mjs";

const N = 112;
const ASPHALT = 0, SIDEWALK = 1, GRASS = 2, CROSSWALK = 3, PLAZA = 5, TREES = 6, LOT = 7;
const ROOT = fileURLToPath(new URL("../", import.meta.url));

function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// One axis as a list of per-cell classes: R building ring, E edge sidewalk (2 deep), A asphalt (ring road + streets), S block sidewalk, I block interior.
// `n` blocks with interior sizes in [lo, hi] that fill the axis; the avenue sits after block `avenueAfter`.
function axis(rnd, n, lo, hi, avenueAfter) {
  const fixed = 5 + 5 + (n - 2) * 2 + 3 + 2 * n * 1 + 2; // building ring + 2 edge sidewalks + ring road (5 per side), 2-wide streets, avenue asphalt, block sidewalks, avenue extra sidewalk
  const total = N - fixed;
  const w = new Array(n).fill(Math.floor(total / n));
  for (let i = 0, extra = total - w[0] * n; i < extra; i++) w[i]++;
  for (let k = 0; k < 60; k++) { // jitter: move one cell between two blocks
    const a = Math.floor(rnd() * n), b = Math.floor(rnd() * n);
    if (a !== b && w[a] < hi && w[b] > lo) { w[a]++; w[b]--; }
  }
  const cls = ["R", "E", "E", "A", "A"];
  const blocks = [];
  w.forEach((size, i) => {
    const before = i === avenueAfter + 1 ? 2 : 1, after = i === avenueAfter ? 2 : 1;
    cls.push(...Array(before).fill("S"));
    blocks.push({ start: cls.length, size });
    cls.push(...Array(size).fill("I"), ...Array(after).fill("S"));
    if (i < n - 1) cls.push(...Array(i === avenueAfter ? 3 : 2).fill("A"));
  });
  cls.push("A", "A", "E", "E", "R");
  if (cls.length !== N) throw new Error(`axis length ${cls.length}`);
  return { cls, blocks };
}

export function makeCity(seed = 7) {
  const rnd = mulberry32(seed);
  const X = axis(rnd, 6, 12, 16, 2), Y = axis(rnd, 8, 8, 12, 3);
  const ground = new Array(N * N).fill(SIDEWALK), bld = new Array(N * N).fill(0);
  const at = (c, r) => r * N + c;
  const gidOf = (floors, style) => 8 + style * 8 + floors;

  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const a = X.cls[c], b = Y.cls[r];
    if (a === "R" || b === "R") bld[at(c, r)] = gidOf(2, 3);
    else if (a === "E" || b === "E") continue;
    else if (a === "A" || b === "A") ground[at(c, r)] = ASPHALT;
  }
  // Crosswalks: the 2 asphalt cells before each junction on every approach.
  // A ring-road cell next to the perpendicular ring road is a bend (no light, cars never stop): no crosswalk there.
  const ringIdx = (i) => i === 3 || i === 4 || i === N - 5 || i === N - 4;
  const near = (cls, i, noRing) => { for (const d of [1, 2]) for (const j of [i - d, i + d]) if (cls[j] === "A" && !(noRing && ringIdx(j))) return true; return false; };
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    if (ground[at(c, r)] !== ASPHALT) continue;
    if (X.cls[c] === "A" && Y.cls[r] !== "A" && near(Y.cls, r, ringIdx(c))) ground[at(c, r)] = CROSSWALK;
    else if (Y.cls[r] === "A" && X.cls[c] !== "A" && near(X.cls, c, ringIdx(r))) ground[at(c, r)] = CROSSWALK;
  }

  // Aprons: at the 4 ring-road bends, and where a street meets the ring (a T: its left turns use the outer lane), the inner
  // edge-sidewalk cells beside it become asphalt (drawn flipped, so buildLanes' laneRoad skips them): a long body turning in
  // the outermost lane overhangs the road edge by up to ~21 u. A T's apron runs one cell past the street on each side.
  const APRON = 0x80000000, span = (i) => (i >= 2 && i <= 5) || (i >= N - 6 && i <= N - 3), edgeIn = (i) => i === 2 || i === N - 3;
  const street = (cls, i) => [i - 1, i, i + 1].some((j) => cls[j] === "A" && !ringIdx(j));
  const apron = (c, r) => (edgeIn(c) && (span(r) || street(Y.cls, r))) || (edgeIn(r) && (span(c) || street(X.cls, c)));
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (apron(c, r)) ground[at(c, r)] = ASPHALT;

  // Park and plaza blocks: inside the grid, never on the outer row or column of blocks.
  const inner = [];
  for (let j = 1; j < Y.blocks.length - 1; j++) for (let i = 1; i < X.blocks.length - 1; i++) inner.push([i, j]);
  const park = inner.splice(Math.floor(rnd() * inner.length), 1)[0], plaza = inner.splice(Math.floor(rnd() * inner.length), 1)[0];
  const key = (i, j) => `${i},${j}`;

  const fill = (x0, y0, w, h, id) => { for (let r = y0; r < y0 + h; r++) for (let c = x0; c < x0 + w; c++) ground[at(c, r)] = id; };
  const floorsAt = (cx, cy) => {
    const d = Math.hypot(cx - N / 2, cy - N / 2) / (N / 2); // 0 centre .. ~1 edge
    const t = Math.max(0, 1 - d * 1.25);
    return Math.max(2, Math.min(8, Math.round(2 + 6 * t ** 1.3 + (rnd() * 2 - 0.6))));
  };
  const lot = (x0, y0, w, h) => {
    if (rnd() < 1 / 6) { fill(x0, y0, w, h, rnd() < 0.5 ? LOT : GRASS); return; }
    const floors = floorsAt(x0 + w / 2, y0 + h / 2);
    const style = floors <= 3 && rnd() < 0.6 ? 1 : floors <= 3 ? [0, 2, 3][Math.floor(rnd() * 3)] : Math.floor(rnd() * 4);
    for (let r = y0; r < y0 + h; r++) for (let c = x0; c < x0 + w; c++) bld[at(c, r)] = gidOf(floors, style);
  };
  const split = (x0, y0, w, h) => {
    const canV = w >= 6, canH = h >= 6; // both halves keep a side of at least 3
    if ((!canV && !canH) || (w <= 7 && h <= 7 && rnd() < 0.5)) return lot(x0, y0, w, h);
    const vertical = canV && (!canH || w / h * (0.7 + rnd() * 0.6) >= 1);
    if (vertical) { const s = 3 + Math.floor(rnd() * (w - 5)); split(x0, y0, s, h); split(x0 + s, y0, w - s, h); }
    else { const s = 3 + Math.floor(rnd() * (h - 5)); split(x0, y0, w, s); split(x0, y0 + s, w, h - s); }
  };

  Y.blocks.forEach((by, j) => X.blocks.forEach((bx, i) => {
    const { start: x0, size: w } = bx, { start: y0, size: h } = by;
    if (key(i, j) === key(...plaza)) fill(x0, y0, w, h, PLAZA);
    else if (key(i, j) === key(...park)) {
      fill(x0, y0, w, h, GRASS);
      for (let r = y0 + 1; r < y0 + h - 1; r++) for (let c = x0 + 1; c < x0 + w - 1; c++) if (rnd() < 0.35) ground[at(c, r)] = TREES;
      const mx = x0 + (w >> 1), my = y0 + (h >> 1); // plaza-path cross
      fill(mx, y0, 1, h, PLAZA); fill(x0, my, w, 1, PLAZA);
    } else split(x0, y0, w, h);
  }));

  // Spawn: the sidewalk cell nearest the centre with no lane on it or its 4 neighbours.
  const road = (c, r) => c >= 0 && r >= 0 && c < N && r < N && !apron(c, r) && (ground[at(c, r)] === ASPHALT || ground[at(c, r)] === CROSSWALK) && !bld[at(c, r)];
  const lc = laneCells(buildLanes(N, N, road));
  let best = null;
  for (let r = 1; r < N - 1; r++) for (let c = 1; c < N - 1; c++) {
    if (ground[at(c, r)] !== SIDEWALK || bld[at(c, r)]) continue;
    if ([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => lc[at(c + dc, r + dr)])) continue;
    const d = Math.hypot(c - N / 2, r - N / 2);
    if (!best || d < best.d) best = { c, r, d };
  }

  if (!best) throw new Error(`makeCity(${seed}): no sidewalk cell free of lanes for the spawn`);
  const layer = (id, name, data) => ({ id, name, type: "tilelayer", x: 0, y: 0, width: N, height: N, opacity: 1, visible: true, data });
  const tmj = {
    type: "map", version: "1.10", tiledversion: "1.10.2", orientation: "orthogonal", renderorder: "right-down", infinite: false,
    width: N, height: N, tilewidth: 32, tileheight: 32, nextlayerid: 3, nextobjectid: 1,
    properties: [{ name: "spawnCol", type: "int", value: best.c }, { name: "spawnRow", type: "int", value: best.r }, { name: "seed", type: "int", value: seed }],
    tilesets: [{ firstgid: 1, source: "city.tsj" }],
    layers: [layer(1, "ground", ground.map((t, i) => t + 1 + (apron(i % N, (i / N) | 0) ? APRON : 0))), layer(2, "buildings", bld)],
  };
  // Same 40-tile set as the Bogotá map: tile ids and properties are copied verbatim.
  const base = JSON.parse(readFileSync(ROOT + "tools/maps/bogota_centro.tsj", "utf8"));
  const tsj = { ...base, name: "city", image: "city_tiles.png" };
  return { tmj, tsj };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { tmj, tsj } = makeCity(7);
  mkdirSync(ROOT + "game/assets", { recursive: true });
  writeFileSync(ROOT + "game/assets/city.tmj", JSON.stringify(tmj));
  writeFileSync(ROOT + "game/assets/city.tsj", JSON.stringify(tsj));
}
