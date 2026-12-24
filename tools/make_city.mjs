// Generates our own 400x272 city (the 112x112 centre, a barrio of houses beside it, a green suburb, a hillside barrio and woods between them): game/assets/city.tmj + city.tsj. Run: node tools/make_city.mjs
// Ground ids: 0 asphalt, 1 sidewalk, 2 grass, 3 crosswalk, 5 plaza, 6 trees, 7 lot. Building gid = 8 + style * 8 + floors (tile id + 1, firstgid 1).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";
import { buildLanes, laneCells } from "../game/lanes.mjs";
import { clear, pave, plant } from "./avenues.mjs";
import { civic } from "./civic.mjs";
import { candelaria, QUARTER } from "./candelaria.mjs";
import { callesOf, CANVAS, compose } from "./layout.mjs";
import { fontibon } from "./fontibon.mjs";
import { barrioPark } from "./park.mjs";
import { parked } from "./parked.mjs";
import { sancris } from "./sancris.mjs";
import { transit } from "./transit.mjs";
import { stalls } from "./stalls.mjs";
import { streetLamps } from "./street-lamps.mjs";
import { nameCity } from "./street-names.mjs";
import { towers } from "./towers.mjs";

const N = 112, W = 168; // N rows of the old centre (and its width); W columns
const H = 168, ZONE = 109; // H rows; the green suburb starts below the old south ring road, now an ordinary street
const LW = 224; // the map's width; everything but the hillside barrio is built W columns wide and then copied into it
// The suburb's winding street as [col, row, w, h]; its junctions and bends as their 2x2 cells (bends with the outer direction).
const WINDING = [[5, 138, 59, 2], [62, 124, 2, 16], [62, 124, 45, 2], [105, 124, 2, 22], [105, 144, 58, 2]];
const WINDING_JUNCTIONS = [[3, 138], [38, 138], [126, 144], [163, 144]];
const BENDS = [[62, 124, -1, -1], [105, 124, 1, -1], [62, 138, 1, 1], [105, 144, -1, 1]];
const CONNECTORS = [38, 39, 126, 127]; // streets of the committed seed that run on to the new south ring road; for another seed the west one may only start there
const LAKE_C = [84 * 32, 137 * 32]; // lake centre, px
const CUT = 109; // the centre keeps columns 0..108 of its old axis (its east ring road is now a street)
const BARRIO = [15, 15, 14]; // block interior widths
const ASPHALT = 0, SIDEWALK = 1, GRASS = 2, CROSSWALK = 3, WATER = 4, PLAZA = 5, TREES = 6, LOT = 7;
const APRON = 0x80000000; // the flip bit that marks an apron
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

const LOW = ["tienda", "panaderia", "drogueria", "corrientazo", "taller"], HIGH = ["banco", "drogueria", "panaderia", "corrientazo"];
const SIDES = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
const dist = (a, b) => Math.hypot(a.x + a.w / 2 - b.x - b.w / 2, a.y + a.h / 2 - b.y - b.h / 2);
const farthestPair = (list) => list.flatMap((a, i) => list.slice(i + 1).map((b) => [a, b])).sort((p, q) => dist(...q) - dist(...p))[0];

const facesOf = (ground, bld, { x, y, w, h }) => {
  const open = (c, r) => ground[r * W + c] === SIDEWALK && !bld[r * W + c];
  return [..."nsew"].filter((f) => {
    const [dx, dy] = SIDES[f];
    return Array.from({ length: dx ? h : w }, (_, i) => dx ? open(dx < 0 ? x - 1 : x + w, y + i) : open(x + i, dy < 0 ? y - 1 : y + h)).every(Boolean);
  }).join("");
};
const object = (objects, type, x, y, width, height, properties = [], extra = {}) =>
  objects.push({ id: 0, name: "", type, x, y, width, height, rotation: 0, visible: true, ...extra, properties });
const int = (name, value) => ({ name, type: "int", value });
const str = (name, value) => ({ name, type: "string", value });
const shopProps = (faces, floors) => [str("faces", faces), int("floors", floors)];

// Art box of each prop in world units (tools/cut_props.py), how many colour variants it has, and the solid part as
// [dx, dy, w, h] from the centre. Solid boxes are the whole art unless it is a trunk, so they never understate a footprint.
const prop = (w, h, variants = 1, solid = null) => ({ w, h, variants, solid: solid === true ? [-w / 2, -h / 2, w, h] : solid });
export const PROP_BOX = {
  tree: prop(64, 64, 3, [-5, 24, 10, 8]), "tree-small": prop(44, 46, 3, [-4, 16.5, 8, 7]), bush: prop(26, 23, 4), pot: prop(14, 16),
  clothesline: prop(46, 27, 3), tank: prop(22, 28, 2, true), doghouse: prop(22, 28, 3, true), table: prop(34, 35, 2, true),
  bin: prop(14, 18, 2, true), bench: prop(30, 20, 1, true), bike: prop(13, 20, 3), slide: prop(24, 48, 1, true),
  swing: prop(50, 36), goal: prop(56, 36), "goal-back": prop(56, 36), ball: prop(8, 8),
  fountain: prop(72, 74, 1, [-36, -23, 72, 60]), statue: prop(44, 70, 2, [-22, 0, 44, 35]), cart: prop(34, 44, 3, [-17, 0, 34, 22]),
  parasol: prop(46, 51, 3, [-13, 0, 26, 22]), pigeons: prop(24, 20), gym: prop(24, 30, 2, [-12, 0, 24, 15]), mixer: prop(42, 42, 1, true),
  lettuce: prop(11, 11, 2), dog: prop(18, 11, 3), cat: prop(11, 12, 3), moto: prop(16, 25, 3, true), car: prop(26, 48, 5, true),
  lamp: prop(28, 44, 1, [2, 14, 12, 8]), pine: prop(50, 64, 2, [-4, 24.9, 8, 7.1]), palm: prop(52, 54, 1, [-4.5, 19.9, 9, 7.1]),
  mailbox: prop(14, 18, 3, [-2, 4.9, 4, 4.1]), grill: prop(18, 21, 1, [-9, 0, 18, 10.5]), pool: prop(92, 64, 1, true),
  bridge: prop(96, 64), duck: prop(18, 12, 3), rock: prop(30, 26, 2, [-15, -4.4, 30, 17.5]),
  pole: prop(30, 40, 1, [-4, 14.4, 5.3, 5.2]), tyres: prop(16, 19, 1, [-8, 0, 16, 9.5]), dish: prop(16, 20), hen: prop(15, 15, 3),
  recycler: prop(32, 27, 1, [-16, 0, 25.6, 13.4]), stew: prop(22, 26, 1, [-11, 0, 22, 12.5]),
  sofa: prop(30, 21, 3, [-15, -3.5, 30, 13.7]), basin: prop(28, 22, 1, [-14, -3.7, 28, 14.5]),
  shelter: prop(72, 41), "stop-sign": prop(15, 27, 3, [-2.5, 9, 5, 4.1]), "taxi-sign": prop(15, 26, 1, [-2.5, 8.6, 5, 4.1]), "shelter-wood": prop(60, 49),
  "route-map": prop(28, 28, 1, [-14, 4.5, 28, 9.2]), "taxi-booth": prop(44, 44, 1, [-22, 0, 44, 22]),
  "fountain-stone": prop(60, 52, 1, [-30, -19.6, 60, 45.4]), lantern: prop(13, 22, 1, [-2.5, 6.5, 5, 4.1]), well: prop(30, 38, 1, [-15, 0, 30, 19]),
  "cafe-table": prop(32, 22, 1, [-8, -7, 16, 18]), crafts: prop(38, 36, 1, [-19, -5.9, 38, 23.5]), geraniums: prop(20, 20, 3), bell: prop(34, 34, 1, [-17, 8.3, 34, 8.5]), easel: prop(28, 31, 1, [-14, 5, 28, 10.3]),
  patrol: prop(26, 48, 1, true), "patrol-moto": prop(16, 25, 1, true),
  airliner: prop(203, 250, 2, [-24.4, -125, 48.8, 250]), "airliner-mid": prop(162, 200, 1, [-19.4, -100, 38.8, 200]), "light-plane": prop(78, 73, 2, [-9.4, -36.5, 18.8, 73]),
  "fire-engine": prop(28, 66, 1, true), luggage: prop(23, 74, 1, true), stairs: prop(21, 48, 1, true),
  stall: prop(37, 43.2, 8, [-15.6, 3.4, 29, 18.2]), streetlamp: prop(28, 44, 2), streetlantern: prop(13, 22), sign: prop(11, 36),
  // nothing lays these out: the pump and the flag come from the map's own objects, the rest only from the mesher's roofs
  pump: prop(14, 16), flag: prop(62, 60, 2), aircon: prop(9, 10), skylight: prop(12, 8), yagi: prop(17, 13),
};
const artBox = (type, x, y) => ({ x: x - PROP_BOX[type].w / 2, y: y - PROP_BOX[type].h / 2, w: PROP_BOX[type].w, h: PROP_BOX[type].h });
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
const GATE = 24, CORRIDOR = 22; // wall gap, and the strip along the patio divider that solid props leave free for Kino

// Props and rects of one pass, drawing variants from that pass's stream.
function placer(rnd, props) {
  const rect = (type, { x, y, w, h }, properties) => object(props, type, x, y, w, h, properties);
  const put = (type, x, y, extra = [], variant) => {
    const n = PROP_BOX[type].variants;
    object(props, type, x, y, 0, 0, n > 1 ? [int("variant", variant ?? Math.floor(rnd() * n)), ...extra] : extra, { point: true });
  };
  // Places a ground prop if its art box is clear of `taken` (walls, earlier props).
  const tryPut = (taken, type, x, y, variant) => {
    const box = artBox(type, x, y);
    if (taken.some((t) => hit(t, box))) return false;
    taken.push(box); put(type, x, y, [], variant); return true;
  };
  return { rect, put, tryPut };
}

// The barrio east of the centre: house blocks and one park. Own random stream, so the centre stays as it was.
function barrioPass(seed, ground, bld, blocksX, blocksY, gidOf) {
  const rnd = mulberry32(seed + 2000), int_ = (n) => Math.floor(rnd() * n);
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = int_(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const houses = [], props = [], rows = []; // rows: each block side's houses, for the shop corners
  const { rect, put, tryPut } = placer(rnd, props);

  const park = [1, 3 + int_(2)];
  blocksY.forEach(({ start: y0, size: h }, j) => blocksX.forEach(({ start: x0, size: w }, i) => {
    const fill = (c0, r0, cw, rh, id) => { for (let r = r0; r < r0 + rh; r++) for (let c = c0; c < c0 + cw; c++) ground[r * W + c] = id; };
    if (i === park[0] && j === park[1]) return parkBlock(x0, y0, w, h, fill);
    fill(x0, y0, w, h, LOT);
    const d1 = h >= 11 && rnd() < 0.5 ? 4 : 3, d2 = h >= 12 && rnd() < 0.5 ? 4 : 3;
    const mid = (y0 + d1 + Math.ceil((h - d1 - d2) / 2)) * 32; // patio divider
    const taken = [{ x: x0 * 32, y: mid - 2, w: w * 32, h: 4 }];
    rect("wall", taken[0]);
    for (const front of ["n", "s"]) {
      const depth = front === "n" ? d1 : d2, top = front === "n" ? y0 : y0 + h - depth;
      const py = front === "n" ? (y0 + d1) * 32 : mid, ph = front === "n" ? mid - py : top * 32 - mid;
      const wall = (x) => {
        const t = { x, y: front === "n" ? py : mid + GATE, w: 4, h: (front === "n" ? mid - GATE : top * 32) - (front === "n" ? py : mid + GATE) };
        taken.push(t); rect("wall", t);
      };
      const row = [];
      for (let c = x0; c < x0 + w;) {
        const rem = x0 + w - c, sizes = [3, 4].filter((k) => k <= rem && ![1, 2, 5].includes(rem - k)), cw = sizes[int_(sizes.length)];
        const gable = rnd() < 0.65;
        row.push({ x: c, y: top, w: cw, h: depth, front, floors: rnd() < 0.4 ? 1 : 2, color: int_(8), roof: gable ? "gable" : "flat", tiles: int_(3), garage: rnd() < 0.25, patio: { x: c * 32, y: py, w: cw * 32, h: ph } });
        c += cw;
      }
      row.forEach((o, k) => {
        if (k && o.color === row[k - 1].color) o.color = (o.color + 1) % 8;
        wall(k ? o.x * 32 - 2 : x0 * 32);
        rect("patio", o.patio, [str("surface", ["grass", "tile", "earth"][int_(3)])]);
      });
      wall((x0 + w) * 32 - 4);
      rows.push(row);
      houses.push(...row);

      for (const { patio } of row) {
        let want = 2 + int_(3);
        for (const type of [...shuffle(["clothesline", "table", "doghouse", "tree-small"]), ...shuffle(["pot", "bush", "bush"])]) {
          if (!want) break;
          const { w: pw, h: hh, solid } = PROP_BOX[type];
          if (pw > patio.w || hh > patio.h) continue;
          for (let n = 0; n < 24; n++) {
            const x = patio.x + Math.ceil(pw / 2) + int_(patio.w - pw), y = patio.y + Math.ceil(hh / 2) + int_(patio.h - hh + 1);
            if (!inside(artBox(type, x, y), patio)) continue;
            if (solid && (front === "n" ? y + solid[1] + solid[3] > mid - CORRIDOR : y + solid[1] < mid + CORRIDOR)) continue;
            if (tryPut(taken, type, x, y)) { want--; break; }
          }
        }
      }
    }
  }));

  function parkBlock(x0, y0, w, h, fill) {
    const cy = y0 + 1 + ((h - 8) >> 1), path = x0 + 10;
    fill(x0, y0, w, h, GRASS);
    fill(path, y0, 1, h, PLAZA);
    fill(x0, y0 + h - 1, w, 1, PLAZA);
    const court = { x: (x0 + 1) * 32, y: cy * 32, w: 9 * 32, h: 6 * 32 };
    fill(x0 + 1, cy, 9, 6, PLAZA);
    rect("court", court);
    const taken = [], left = (path + 1) * 32, right = (x0 + w) * 32, top = y0 * 32, bottom = (y0 + h - 1) * 32;
    tryPut(taken, "goal", court.x + court.w / 2, court.y + 20);
    tryPut(taken, "slide", left + 30, top + 72);
    tryPut(taken, "swing", left + 80, top + 150);
    for (const y of [court.y + 40, court.y + 152]) tryPut(taken, "bench", path * 32 + 16, y);
    for (const x of [court.x + 60, court.x + 228]) tryPut(taken, "bench", x, bottom + 16);
    tryPut(taken, "bin", path * 32 + 16, court.y + 96);
    tryPut(taken, "bin", court.x + 144, bottom + 16);
    // trees round the edge; a canopy may hang over the sidewalk, the trunk stays inside
    for (let x = x0 * 32 + 34; x < right - 30; x += 68) tryPut(taken, rnd() < 0.5 ? "tree" : "tree-small", x, top + 8);
    for (let y = top + 76; y < bottom - 24; y += 64) for (const x of [x0 * 32 + 14, right - 24]) tryPut(taken, "tree-small", x, y);
    for (let n = 0, want = 8; n < 80 && want; n++) if (tryPut(taken, "bush", left + 13 + int_(right - left - 26), top + 11 + int_(bottom - top - 22))) want--;
  }

  // 6-8 corner shops, spread out: each next one is the corner farthest from those already picked.
  const corners = shuffle(rows.flatMap((row) => [row[0], row[row.length - 1]]));
  const picked = [corners[0]];
  for (const n = 6 + int_(3); picked.length < n;) {
    const gap = (l) => Math.min(...picked.map((p) => dist(p, l)));
    picked.push(corners.reduce((a, b) => (gap(b) > gap(a) ? b : a)));
  }
  for (const [i, o] of picked.entries()) Object.assign(o, { shop: ["tienda", "panaderia", "drogueria"][i % 3], floors: 2, roof: "flat", garage: false });

  const houseObjects = [], shops = [];
  for (const o of houses) {
    const { x, y, w, h } = o;
    for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) bld[r * W + c] = gidOf(o.floors, o.color % 4);
    object(houseObjects, "house", x * 32, y * 32, w * 32, h * 32, [int("floors", o.floors), int("color", o.color), str("roof", o.roof), int("tiles", o.tiles), str("ridge", "x"), str("front", o.front), { name: "garage", type: "bool", value: o.garage }]);
  }
  for (const o of houses) { // after every house is built, so faces only counts real sidewalk
    const { x, y, w, h } = o, wall = o.front === "n" ? y * 32 : (y + h) * 32, out = o.front === "n" ? -1 : 1;
    if (o.shop) { object(shops, o.shop, x * 32, y * 32, w * 32, h * 32, shopProps(facesOf(ground, bld, o), o.floors)); continue; }
    const door = rnd();
    if (door < 0.15) put("bike", x * 32 + 12, wall + out * PROP_BOX.bike.h / 2);
    else if (door < 0.4) for (const px of [x * 32 + 9, (x + w) * 32 - 9].slice(0, 1 + int_(2))) put("pot", px, wall + out * PROP_BOX.pot.h / 2);
    if (o.roof === "flat" && rnd() < 0.7) put("tank", x * 32 + 13 + int_(w * 32 - 26), y * 32 + 16 + int_(h * 32 - 32), [int("z", o.floors * 32)]);
  }
  return { houses: houseObjects, props, shops };
}

// Its own random stream, so adding shops leaves streets and buildings as they were.
function shopPass(seed, ground, bld, lots, empty, gidOf) {
  const rnd = mulberry32(seed + 1000);
  const faces = (l) => facesOf(ground, bld, l);
  const objects = [];
  const add = (type, { x, y, w, h }, properties) => object(objects, type, x * 32, y * 32, w * 32, h * 32, properties);
  const shop = (kind, rect, f, floors) => add(kind, rect, shopProps(f, floors));

  // Gas stations take unbuilt lots; the minimum size relaxes only if a seed has fewer than two that fit.
  const fronted = empty.map((l) => ({ ...l, faces: faces(l) }));
  let fit = [];
  for (const [a, b] of [[5, 4], [4, 4], [4, 3], [3, 3]]) {
    fit = fronted.filter((l) => l.faces && ((l.w >= a && l.h >= b) || (l.w >= b && l.h >= a)));
    if (fit.length >= 2) break;
  }
  if (fit.length < 2) throw new Error(`makeCity(${seed}): no room for two gas stations`);
  for (const l of farthestPair(fit)) {
    const depth = (f) => SIDES[f][0] ? l.w : l.h;
    const front = [...l.faces].sort((a, b) => depth(b) - depth(a))[0], [dx, dy] = SIDES[front];
    const len = dx ? l.h : l.w, deep = depth(front);
    // u runs along the kiosk, v from the back of the lot towards the entrance
    const rect = (u, v, uw, vh) => {
      const t = dx + dy > 0 ? v : deep - v - vh;
      return dx ? { x: l.x + t, y: l.y + u, w: vh, h: uw } : { x: l.x + u, y: l.y + t, w: uw, h: vh };
    };
    for (let r = l.y; r < l.y + l.h; r++) for (let c = l.x; c < l.x + l.w; c++) ground[r * W + c] = LOT;
    const kiosk = rect(0, 0, len, 2);
    for (let r = kiosk.y; r < kiosk.y + kiosk.h; r++) for (let c = kiosk.x; c < kiosk.x + kiosk.w; c++) bld[r * W + c] = gidOf(2, 2);
    shop("gasolinera", kiosk, front, 2);
    for (const u of len >= 5 ? [1, len - 2] : [0, len - 1]) add("pump", rect(u, 2 + Math.floor((deep - 2) / 2), 1, 1));
  }

  const eligible = lots.map((l) => ({ ...l, faces: faces(l), floors: (bld[l.y * W + l.x] - 9) % 8 + 1 })).filter((l) => l.faces);
  const cines = farthestPair(eligible.filter((l) => l.floors >= 3).sort((a, b) => b.w * b.h - a.w * a.h).slice(0, 8));
  // Weighted sample without replacement: corners count double.
  const picked = eligible.filter((l) => !cines.includes(l)).map((l) => ({ l, key: rnd() ** (l.faces.length > 1 ? 0.5 : 1) }))
    .sort((a, b) => b.key - a.key).slice(0, Math.round(eligible.length / 3) - 2).map((p) => p.l);
  const placed = [];
  for (const l of cines) shop("cine", l, l.faces, l.floors);
  for (const l of picked) {
    // the kind whose nearest twin is farthest; a kind not yet in the city wins outright
    const best = (l.floors <= 3 ? LOW : HIGH).map((kind) => ({ kind, d: Math.min(Infinity, ...placed.filter((p) => p.kind === kind).map((p) => dist(p, l))), tie: rnd() }))
      .sort((a, b) => (a.d === b.d ? a.tie - b.tie : b.d - a.d))[0];
    placed.push({ ...l, kind: best.kind });
    shop(best.kind, l, l.faces, l.floors);
  }
  return objects;
}

// Footpaths as control points in cells; each end is on a sidewalk or on another path.
const PATHS = [
  [[79, 126.7], [79.5, 127.6], [81.5, 128.4], [84, 128.8]], // the lake loop from north, west, east
  [[64.7, 133], [67, 133.5], [68.8, 136.5], [71, 137]],
  [[104.3, 138], [102, 138.5], [100, 136], [97, 137]],
  [[84, 145.2], [80, 148.5], [85, 153], [82, 157], [83, 162.3]],
  [[70, 109.7], [72, 113], [68.5, 117], [73, 120.5], [78, 123.3]],
  [[5.7, 122], [13, 120.5], [21, 124], [29, 121], [37.3, 124]],
  [[24, 109.7], [20, 116], [26, 121], [23, 130], [25, 137.3]],
  [[40.7, 121], [47, 123.5], [52, 119.5], [57, 126], [61.3, 128]],
  [[5.7, 151], [12, 149.5], [20, 152.5], [29, 149.5], [37.3, 151]],
  [[40.7, 151], [48, 149.5], [55, 151.5], [59, 146], [58, 140.7]],
  [[107.6, 128.6], [112, 124], [117, 127], [121, 121], [125.3, 120]],
  [[128.7, 125], [136, 121], [143, 127], [152, 122], [162.3, 128]],
  [[149.5, 109.7], [144, 117], [151, 126], [146, 134], [152, 143.3]],
  [[128.7, 154], [137, 151], [145, 154.5], [154, 150.5], [162.3, 153]],
];
const MEADOWS = [[23, 122, 7, 4], [86, 151, 10, 4.5]]; // [col, row, rx, ry] in cells; a path crosses each
const LOOP = { rx: 13 * 32, ry: 8.2 * 32 };
// Jetties run from the loop path into the lake: the step towards the water, and the lane [col or row] to try first.
const JETTIES = [{ dx: 1, dy: 0, lane: 136 }, { dx: 0, dy: -1, lane: 87 }];
// lake circles as [dx, dy, diameter] from the centre
const LAKE = [[0, 0, 384], [-170, -20, 270], [-255, 35, 190], [160, 25, 310], [250, -25, 200], [60, -55, 230], [-70, 40, 260]];
// The stream in cells, from the lake to its pond: straight north-south where the loop path crosses it, east of the south jetty and path.
const STREAM = { width: 40, pts: [[87.5, 141.2], [87.5, 142.8], [87.5, 144.2], [87.5, 145.8], [87.8, 147.6], [89.2, 148.9], [91.5, 149.4], [93.5, 151]] };
const POND = [[93.5, 151, 170], [95.2, 150.4, 120]]; // [col, row, diameter]

// Catmull-Rom through the points, sampled every `step` units or a little less.
function smooth(pts, closed, step = 32) {
  const n = pts.length, at = (i) => closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))];
  const fine = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) for (let k = 0; k < 40; k++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], t = k / 40;
    fine.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)));
  }
  fine.push(closed ? pts[0] : pts[n - 1]);
  const lens = fine.map(() => 0);
  for (let i = 1; i < fine.length; i++) lens[i] = lens[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]);
  const total = lens.at(-1), parts = Math.ceil(total / step), out = [];
  for (let p = 0, i = 1; p <= parts; p++) {
    const d = total * p / parts;
    while (i < fine.length - 1 && lens[i] < d) i++;
    const t = (d - lens[i - 1]) / (lens[i] - lens[i - 1] || 1);
    out.push([0, 1].map((j) => Math.round(fine[i - 1][j] + (fine[i][j] - fine[i - 1][j]) * t)));
  }
  return out;
}
const nearRect = (x, y, r) => Math.hypot(x - Math.max(r.x, Math.min(x, r.x + r.w)), y - Math.max(r.y, Math.min(y, r.y + r.h)));

// The green suburb south of the city: footpaths, a lake, detached houses with gardens, woods. Own random stream.
function zonePass(seed, ground, bld, gidOf) {
  const rnd = mulberry32(seed + 4000), int_ = (n) => Math.floor(rnd() * n), jit = (n) => (rnd() * 2 - 1) * n;
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = int_(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const houses = [], props = [];
  const { rect, put } = placer(rnd, props);
  const at = (c, r) => r * W + c, cellsOf = (b) => {
    const out = [];
    for (let r = Math.floor(b.y / 32); r * 32 < b.y + b.h; r++) for (let c = Math.floor(b.x / 32); c * 32 < b.x + b.w; c++) out.push([c, r]);
    return out;
  };
  const lawn = (c, r) => r >= ZONE && r < H - 5 && c >= 5 && c < W - 5 && ground[at(c, r)] === TREES && !bld[at(c, r)];

  const lake = LAKE.map(([dx, dy, d], i) => ({ x: LAKE_C[0] + dx + (i ? Math.round(jit(14)) : 0), y: LAKE_C[1] + dy + (i ? Math.round(jit(10)) : 0), r: d / 2 }));
  const inLake = (b, pad) => lake.some((l) => nearRect(l.x, l.y, b) < l.r + pad);
  for (const l of lake) object(props, "lake", l.x - l.r, l.y - l.r, l.r * 2, l.r * 2, [], { ellipse: true });

  const loop = Array.from({ length: 14 }, (_, i) => {
    const a = i / 14 * Math.PI * 2, k = 1 + (i % 7 ? jit(0.035) : 0);
    return [LAKE_C[0] + Math.cos(a) * LOOP.rx * k, LAKE_C[1] + Math.sin(a) * LOOP.ry * k];
  });
  // the centre's streets move with the seed, and their T aprons with them: slide an end on the north sidewalk clear
  const clear = (c) => [-1, 0, 1].every((k) => ground[at(Math.floor(c) + k, ZONE)] === SIDEWALK);
  const free = ([c, r]) => [r < ZONE + 1 ? [0, 1, -1, 2, -2, 3, -3, 4, -4].map((k) => c + k).find(clear) : c, r];
  const trails = [{ pts: smooth(loop, true), width: 36 }, ...PATHS.map(([a, ...p]) => [free(a), ...p]).map((p) => ({
    pts: smooth(p.map(([c, r], i) => [c * 32 + (i && i < p.length - 1 ? jit(16) : 0), r * 32 + (i && i < p.length - 1 ? jit(16) : 0)])), width: 28 + 4 * int_(3),
  }))];
  const dots = []; // [x, y, radius] every few units, for every clearance test
  for (const { pts, width } of trails) {
    const [x, y] = pts[0];
    object(props, "path", x, y, 0, 0, [int("width", width)], { polyline: pts.map(([px, py]) => ({ x: px - x, y: py - y })) });
    for (let i = 1; i < pts.length; i++) for (let k = 0; k < 8; k++) dots.push([0, 1].map((j) => pts[i - 1][j] + (pts[i][j] - pts[i - 1][j]) * k / 8).concat(width / 2));
    dots.push([...pts.at(-1), width / 2]);
  }
  const onPath = (b, pad = 0) => dots.some(([x, y, r]) => nearRect(x, y, b) < r + pad);
  for (const [x, y, r] of dots) {
    for (const [c, row] of cellsOf({ x: x - r, y: y - r, w: r * 2, h: r * 2 })) {
      if (nearRect(x, y, { x: c * 32, y: row * 32, w: 32, h: 32 }) >= r) continue;
      const id = ground[at(c, row)];
      if (id === ASPHALT || id === CROSSWALK) throw new Error(`path on the road at ${c},${row}`);
      if (id === TREES) ground[at(c, row)] = GRASS;
    }
    if (inLake({ x, y, w: 0, h: 0 }, r + 5)) throw new Error(`path in the lake at ${x},${y}`);
  }
  for (const [mc, mr, rx, ry] of MEADOWS) for (let r = Math.floor(mr - ry); r <= mr + ry; r++) for (let c = Math.floor(mc - rx); c <= mc + rx; c++) {
    if (((c - mc) / rx) ** 2 + ((r - mr) / ry) ** 2 <= 1 && lawn(c, r)) ground[at(c, r)] = GRASS;
  }

  // path ends are round: the sidewalk is painted back over whatever reaches onto it
  const covers = new Set();
  for (const [x, y, r] of dots) for (const [c, row] of cellsOf({ x: x - r, y: y - r, w: r * 2, h: r * 2 })) {
    if (ground[at(c, row)] === SIDEWALK && nearRect(x, y, { x: c * 32, y: row * 32, w: 32, h: 32 }) < r) covers.add(at(c, row));
  }
  for (const i of covers) rect("patio", { x: (i % W) * 32, y: Math.floor(i / W) * 32, w: 32, h: 32 }, [str("surface", "sidewalk")]);

  for (let r = ZONE; r < H - 5; r++) for (let c = 5; c < W - 5; c++) if (lake.some((l) => Math.hypot(c * 32 + 16 - l.x, r * 32 + 16 - l.y) < l.r)) {
    if (ground[at(c, r)] !== TREES) throw new Error(`lake over a path or street at ${c},${r}`);
    ground[at(c, r)] = WATER;
  }
  // a jetty: 2 cells wide, from the last path cell, 4-5 long, with water along both sides for 2 cells or more
  const taken = []; // rects nothing else may cover: jetties, drives and terraces
  const jetties = JETTIES.map(({ dx, dy, lane }) => {
    for (const k of [0, -1, 1, -2, 2, -3, 3, -4, 4]) {
      // cell i along the jetty, j across it (-1 and 2 are the water beside it), counted from outside the loop inwards
      const cell = (i, j) => (dx ? [Math.floor(LAKE_C[0] / 32) - dx * 16 + dx * i, lane + k + j] : [lane + k + j, Math.floor(LAKE_C[1] / 32) - dy * 12 + dy * i]);
      const is = (i, j, id) => ground[at(...cell(i, j))] === id;
      let i = 0;
      while (i < 14 && !is(i, 0, GRASS) && !is(i, 1, GRASS)) i++;
      while (i < 14 && (is(i, 0, GRASS) || is(i, 1, GRASS))) i++;
      for (const len of [4, 5]) {
        const along = [...Array(len).keys()].map((n) => i + n);
        if (!along.every((n) => [0, 1].every((j) => is(n, j, TREES) || is(n, j, WATER)))) continue;
        if ([-1, 2].some((j) => along.filter((n) => is(n, j, WATER)).length < 2) || ![0, 1].some((j) => is(i - 1, j, GRASS))) continue;
        const cells = along.flatMap((n) => [cell(n, 0), cell(n, 1)]), cs = cells.map((c) => c[0]), rs = cells.map((c) => c[1]);
        for (const [c, r] of cells) ground[at(c, r)] = PLAZA;
        const box = { x: Math.min(...cs) * 32, y: Math.min(...rs) * 32, w: (Math.max(...cs) - Math.min(...cs) + 1) * 32, h: (Math.max(...rs) - Math.min(...rs) + 1) * 32 };
        taken.push(box); rect("jetty", box);
        return box;
      }
    }
    throw new Error(`no room for the jetty at lane ${lane}`);
  });

  // Houses along the east-west sidewalks: [sidewalk row, side the house faces, first col, last col].
  const lines = shuffle([[109, "n", 6, 162], [162, "s", 6, 162], [137, "s", 6, 61], [140, "n", 6, 61], [123, "s", 65, 104], [143, "s", 108, 162], [146, "n", 108, 162]]);
  const near = (a, b, gap) => a.x - gap < b.x + b.w && b.x < a.x + a.w + gap && a.y - gap < b.y + b.h && b.y < a.y + a.h + gap; // cells
  for (const [sr, front, from, to] of [...lines, ...lines]) { // the second round fills gaps the first one left
    let s = 1 + int_(3);
    for (let c = from + int_(4); c + 4 <= to && houses.length < 66;) {
      const w = 4 + [0, 0, 1, 1, 2][int_(5)], d = 4 + int_(2);
      s = 1 + (s + int_(2)) % 3; // never the neighbour's setback
      const h = { x: c, y: front === "n" ? sr + 1 + s : sr - s - d, w, h: d, front, s, sr };
      const yard = { x: c, y: front === "n" ? sr + 1 : sr - s, w, h: s };
      const free = c + w <= to && [...Array(w).keys()].every((i) => ground[at(c + i, sr)] === SIDEWALK)
        && !houses.some((o) => near(h, o, 2)) && [h, yard].every((a) => cellsOf({ x: a.x * 32, y: a.y * 32, w: a.w * 32, h: a.h * 32 }).every(([x, y]) => lawn(x, y)))
        && !onPath({ x: c * 32, y: h.y * 32, w: w * 32, h: d * 32 }, 6) && !onPath({ x: c * 32, y: yard.y * 32, w: w * 32, h: s * 32 }) && !inLake({ x: c * 32, y: h.y * 32, w: w * 32, h: d * 32 }, 64);
      if (!free) { c++; continue; }
      houses.push(Object.assign(h, { floors: rnd() < 0.4 ? 1 : 2, color: int_(8), roof: rnd() < 0.85 ? "gable" : "flat", tiles: int_(3), ridge: rnd() < 0.7 ? "x" : "y", garage: rnd() < 0.8 }));
      c += w + 2 + (rnd() < 0.25 ? 1 : 0);
    }
  }

  const houseObjects = [], art = []; // art: boxes of the props placed so far
  for (const o of houses) {
    for (let r = o.y; r < o.y + o.h; r++) for (let c = o.x; c < o.x + o.w; c++) bld[at(c, r)] = gidOf(o.floors, o.color % 4);
    object(houseObjects, "house", o.x * 32, o.y * 32, o.w * 32, o.h * 32, [int("floors", o.floors), int("color", o.color), str("roof", o.roof), int("tiles", o.tiles), str("ridge", o.ridge), str("front", o.front), { name: "garage", type: "bool", value: o.garage }]);
  }
  for (const o of houses) {
    if (o.garage) {
      const drive = { x: o.x * 32 + Math.round(o.w * 32 * 0.68) - 16, y: (o.front === "n" ? o.sr + 1 : o.sr - o.s) * 32, w: 32, h: o.s * 32 };
      taken.push(drive); rect("patio", drive, [str("surface", rnd() < 0.5 ? "tile" : "asphalt")]);
      if (rnd() < 0.55) {
        const type = o.s > 1 && rnd() < 0.8 ? "car" : "moto";
        put(type, drive.x + 16, drive.y + drive.h / 2); art.push(artBox(type, drive.x + 16, drive.y + drive.h / 2));
      }
    }
    if (rnd() < 0.45) {
      const len = 2 + int_(o.w - 2), terrace = { x: (o.x + int_(o.w - len + 1)) * 32, y: (o.front === "n" ? o.y + o.h : o.y - 1) * 32, w: len * 32, h: 32 };
      if (cellsOf(terrace).every(([c, r]) => lawn(c, r)) && !onPath(terrace)) { o.terrace = terrace; taken.push(terrace); rect("patio", terrace, [str("surface", "tile")]); }
    }
  }

  // The stream, its pond and the bridge come after the houses, so those stay where they were.
  const course = smooth(STREAM.pts.map(([c, r]) => [c * 32, r * 32]), false), half = STREAM.width / 2;
  object(props, "stream", course[0][0], course[0][1], 0, 0, [int("width", STREAM.width)], { polyline: course.map(([x, y]) => ({ x: x - course[0][0], y: y - course[0][1] })) });
  const bx = STREAM.pts[0][0] * 32;
  const over = dots.filter(([x, y]) => Math.abs(x - bx) < 16 && y > LAKE_C[1] && y < LAKE_C[1] + LOOP.ry + 64);
  const by = (Math.round(over.reduce((a, d) => a + d[1], 0) / over.length / 32) - 1) * 32;
  const bridge = { x: bx - 48, y: by, w: 96, h: 64 };
  for (const [c, r] of cellsOf(bridge)) ground[at(c, r)] = PLAZA; // keeps the water off it, below
  taken.push(bridge); rect("bridge", bridge);
  const pond = POND.map(([c, r, d]) => ({ x: Math.round(c * 32), y: Math.round(r * 32), r: d / 2 }));
  for (const l of pond) object(props, "lake", l.x - l.r, l.y - l.r, l.r * 2, l.r * 2, [], { ellipse: true });
  const added = [...pond];
  for (let i = 1; i < course.length; i++) for (let k = 0; k <= 8; k++) {
    const [x, y] = [0, 1].map((j) => course[i - 1][j] + (course[i][j] - course[i - 1][j]) * k / 8);
    added.push({ x, y, r: half });
  }
  for (const l of added) for (const [c, r] of cellsOf({ x: l.x - l.r, y: l.y - l.r, w: l.r * 2, h: l.r * 2 })) {
    const id = ground[at(c, r)];
    if (Math.hypot(c * 32 + 16 - l.x, r * 32 + 16 - l.y) >= l.r || id === PLAZA || id === WATER) continue;
    if ((id !== TREES && id !== GRASS) || bld[at(c, r)]) throw new Error(`stream over a street or house at ${c},${r}`);
    ground[at(c, r)] = WATER;
  }
  for (const [c, r] of cellsOf(bridge)) ground[at(c, r)] = GRASS; // the corners show round the art
  if (added.some((l) => taken.some((t) => t !== bridge && nearRect(l.x, l.y, t) < l.r) || dots.some(([x, y, r]) => Math.hypot(x - l.x, y - l.y) < l.r + r && nearRect(x, y, bridge) > r))) throw new Error("stream over a drive, jetty or path");
  // the stream cuts the meadow's north-east corner off from the south: two cells of grass join it to the loop path
  for (const c of [(bridge.x + bridge.w) / 32, (bridge.x + bridge.w) / 32 + 1]) if (ground[at(c, by / 32 + 2)] === TREES) ground[at(c, by / 32 + 2)] = GRASS;
  // and a tip of meadow the pond leaves on its own goes back to woods
  for (let r = ZONE; r < H - 5; r++) for (let c = 5; c < W - 5; c++) {
    if (ground[at(c, r)] === GRASS && ![at(c - 1, r), at(c + 1, r), at(c, r - 1), at(c, r + 1)].some((i) => [SIDEWALK, GRASS, PLAZA].includes(ground[i]))) ground[at(c, r)] = TREES;
  }
  lake.push(...added); // from here on every clearance test sees them

  // A ground prop: off the road, buildings, lake, drives and other art; its solid part off sidewalks and paths.
  // `over`: a canopy may hang over a path; `onto`: a terrace it may stand on.
  function add(type, x, y, { over = false, onto } = {}) {
    x = Math.round(x); y = Math.round(y);
    const b = artBox(type, x, y), sb = PROP_BOX[type].solid, foot = sb && { x: x + sb[0], y: y + sb[1], w: sb[2], h: sb[3] };
    if (type === "tree-small") b.h += 1; // its trunk reaches half a unit past its art
    if (art.some((a) => hit(a, b)) || taken.some((t) => t !== onto && hit(t, b))) return false;
    if (cellsOf(b).some(([c, r]) => r < ZONE || r >= H - 3 || c < 3 || c >= W - 3 || bld[at(c, r)] || [ASPHALT, CROSSWALK, WATER].includes(ground[at(c, r)]) || (ground[at(c, r)] === SIDEWALK && !type.startsWith("tree")))) return false;
    if (foot && cellsOf(foot).some(([c, r]) => ground[at(c, r)] === SIDEWALK || bld[at(c, r)])) return false;
    if (inLake(b, 4) || (over ? foot && onPath(foot, 6) : onPath(b, 2))) return false;
    art.push(b); put(type, x, y); return true;
  }

  // a mailbox by the sidewalk, beside the drive or the door
  for (const o of houses) {
    if (rnd() >= 0.9) continue;
    const y = o.front === "n" ? (o.sr + 1) * 32 + 10 : o.sr * 32 - 10, x = (o.x + o.w * (o.garage ? 0.68 : 0.5)) * 32;
    shuffle([-26, 26]).some((dx) => add("mailbox", x + dx, y));
  }
  // pools in the back gardens with room for one, some with a palm or a table by them
  let pools = 0, palms = 0;
  for (const o of shuffle([...houses])) {
    if (pools === 10) break;
    const back = o.front === "n" ? (o.y + o.h) * 32 : o.y * 32, out = o.front === "n" ? 1 : -1;
    let x, y, found = false;
    for (let n = 0; n < 40 && !found; n++) {
      x = o.x * 32 + 46 + rnd() * (o.w * 32 - 92); y = back + out * (36 + rnd() * 52);
      found = add("pool", x, y);
    }
    if (!found) continue;
    pools++;
    if (rnd() < 0.6) {
      const type = palms < 3 ? "palm" : "table";
      if ([-76, 76, -92, 92].some((dx) => add(type, x + dx, y)) && type === "palm") palms++;
    }
  }

  // gardens: a few things round each house
  for (const [i, o] of houses.entries()) {
    const x0 = o.x * 32, y0 = o.y * 32, w = o.w * 32, h = o.h * 32;
    const t = o.terrace;
    if (t) {
      add("table", t.x + t.w / 2, t.y + 14, { onto: t });
      if (rnd() < 0.75) [t.w - 9, 9, t.w + 11, -11].some((dx) => add("grill", t.x + dx, t.y + 14, { onto: t }));
    }
    let want = 1 + int_(3);
    for (const type of [...(i % 7 === 3 ? [rnd() < 0.5 ? "slide" : "swing"] : []), ...shuffle(["clothesline", "doghouse", "tree-small", "bush", "bush", "pot", "tree"])]) {
      if (!want) break;
      for (let n = 0; n < 16; n++) if (add(type, x0 - 56 + rnd() * (w + 112), y0 - 40 + rnd() * (h + 80))) { want--; break; }
    }
  }

  // a lamp or a bench by the landward end of each jetty
  for (const [i, j] of jetties.entries()) {
    const type = i ? "bench" : "lamp", end = JETTIES[i].dx ? [j.x, j.y + j.h / 2] : [j.x + j.w / 2, j.y + j.h];
    [40, 56, 72, 90].some((d) => [-1, 1].some((s) => [0, 16, -16, 32, -32, 48, -56, -72, -88].some((b) => (JETTIES[i].dx ? add(type, end[0] + b, end[1] + s * d) : add(type, end[0] + s * d, end[1] + b)))));
  }

  // benches, lamps and bins beside the paths; benches round the lake stand on its north side, so they face it
  trails.forEach(({ pts, width }, t) => {
    let side = 1, since = 0, k = 0;
    for (let i = 1; i < pts.length - 1; i++) {
      if ((since += 32) < (t ? 190 : 130)) continue;
      const dx = pts[i + 1][0] - pts[i - 1][0], dy = pts[i + 1][1] - pts[i - 1][1], len = Math.hypot(dx, dy) || 1;
      const type = ["lamp", "bench", "lamp", "bench", "bin"][k % 5];
      // the loop runs clockwise, so +1 is its outer side; on the south half a bench would turn its back to the water
      const sides = t || (type === "bench" && pts[i][1] > LAKE_C[1]) ? [side, -side] : [1];
      const box = PROP_BOX[type], off = width / 2 + 6 + (Math.abs(dy) * box.w + Math.abs(dx) * box.h) / len / 2;
      if (t === 0 && type === "bench" && pts[i][1] > LAKE_C[1]) { k++; continue; }
      if (sides.some((s) => add(type, pts[i][0] + s * dy / len * off, pts[i][1] - s * dx / len * off))) { since = 0; side = -side; k++; }
    }
  });

  // palms on the lake shore, rocks in twos and threes on the shores and in the woods
  const shore = (circles, pad) => { const l = circles[int_(circles.length)], a = rnd() * Math.PI * 2; return [l.x + Math.cos(a) * (l.r + pad), l.y + Math.sin(a) * (l.r + pad)]; };
  const main = lake.slice(0, LAKE.length);
  for (let n = 0; n < 600 && palms < 8; n++) {
    const [x, y] = shore(main, 30 + rnd() * 30);
    if (add("palm", x, y, { over: true })) palms++;
  }
  const rocks = (next, clumps) => {
    for (let n = 0; n < 400 && clumps; n++) {
      const [x, y] = next();
      if (!add("rock", x, y)) continue;
      let want = 1 + int_(2);
      for (let k = 0; k < 40 && want; k++) if (add("rock", x + jit(46), y + jit(36))) want--;
      clumps--;
    }
  };
  rocks(() => shore(main, 24 + rnd() * 14), 2);
  rocks(() => shore(pond, 24 + rnd() * 14), 1);

  // woods in clumps, then flowers in little groups and a few animals
  const spot = (pad) => {
    for (;;) {
      const c = 5 + int_(W - 10), r = ZONE + int_(H - 5 - ZONE);
      if (lawn(c, r) && !houses.some((o) => near({ x: c, y: r, w: 1, h: 1 }, o, pad)) && !inLake({ x: c * 32, y: r * 32, w: 32, h: 32 }, pad * 32)) return [c * 32 + 16, r * 32 + 16];
    }
  };
  rocks(() => spot(3), 3);
  for (let clump = 0; clump < 44; clump++) {
    const [cx, cy] = spot(3), big = rnd() < 0.5;
    for (let n = 0, want = 5 + int_(9); n < 60 && want; n++) if (add(rnd() < 0.4 ? "pine" : rnd() < (big ? 0.6 : 0.2) ? "tree" : "tree-small", cx + jit(130), cy + jit(100), { over: true })) want--;
  }
  const flowers = (cx, cy) => { for (let n = 0, want = 3 + int_(3); n < 20 && want; n++) if (add("bush", cx + jit(52), cy + jit(36))) want--; };
  for (let i = 0; i < 26; i++) flowers(...spot(2));
  for (let i = 0; i < 12; i++) flowers(LAKE_C[0] + Math.cos(i / 12 * 6.283) * (LOOP.rx - 58), LAKE_C[1] + Math.sin(i / 12 * 6.283) * (LOOP.ry - 50));
  for (const [type, n] of [["dog", 6], ["cat", 6], ["pigeons", 8]]) for (let i = 0; i < n;) {
    const [x, y] = dots[int_(dots.length)];
    if (add(type, x + jit(60), y + jit(60))) i++;
  }
  // ducks: well inside the water and clear of the decks; the first two by the jetties
  const afloat = (circles, n, next) => {
    for (let tries = 0; tries < 4000 && n; tries++) {
      const [x, y] = next(n).map(Math.round), b = artBox("duck", x, y);
      const wet = [-16, 0, 16].every((dx) => [-16, 0, 16].every((dy) => circles.some((l) => Math.hypot(x + dx - l.x, y + dy - l.y) < l.r)));
      if (!wet || art.some((a) => hit(a, b)) || taken.some((t) => nearRect(x, y, t) < 30)) continue;
      art.push({ x: x - 24, y: y - 20, w: 48, h: 40 }); put("duck", x, y); n--;
    }
  };
  const within = (circles) => () => { const l = circles[int_(circles.length)]; return [l.x + jit(l.r), l.y + jit(l.r)]; };
  afloat(main, 2, (n) => { const j = jetties[n - 1]; return [j.x + j.w / 2 + jit(110), j.y + j.h / 2 + jit(110)]; });
  afloat(main, 5, within(main));
  afloat(pond, 3, within(pond));
  return { houses: houseObjects, props };
}

// What fills the unbuilt lots: relative share and the ground it looks best on.
const USES = { pocket: [10, GRASS], parking: [9, LOT], food: [5], site: [5, LOT], gym: [3, GRASS], garden: [3] };

// Own random stream, run after the others: fills the centre's empty lots, park and plaza and adds to the barrio's props.
function lotPass(seed, ground, bld, lots, park, plaza, props) {
  const rnd = mulberry32(seed + 3000), int_ = (n) => Math.floor(rnd() * n);
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = int_(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const { rect, tryPut } = placer(rnd, props);
  const barrio = [...props];

  // Quotas by largest remainder, at least one of each; lots without a sidewalk side only get trees.
  const open = shuffle(lots.filter((l) => l.faces)), names = Object.keys(USES), total = names.reduce((a, n) => a + USES[n][0], 0);
  const want = (n) => open.length * USES[n][0] / total;
  const quota = Object.fromEntries(names.map((n) => [n, Math.max(1, Math.floor(want(n)))]));
  const left = () => open.length - names.reduce((a, n) => a + quota[n], 0);
  for (const n of [...names].sort((a, b) => want(b) % 1 - want(a) % 1)) if (left() > 0) quota[n]++;
  while (left() < 0) quota[names.reduce((a, b) => (quota[b] > quota[a] ? b : a))]--;
  const uses = lots.filter((l) => !l.faces).map((lot) => ({ lot, use: "trees" })), free = { ...quota };
  const near = (a, b) => hit({ x: a.x - 1, y: a.y - 1, w: a.w + 2, h: a.h + 2 }, b);
  for (const lot of open) {
    const score = (n) => free[n] / quota[n] + (USES[n][1] === undefined ? 0 : USES[n][1] === lot.ground ? 2 : -2) - (uses.some((u) => u.use === n && near(u.lot, lot)) ? 10 : 0) + rnd() / 2;
    const use = names.filter((n) => free[n] > 0).map((n) => [score(n), n]).sort((a, b) => b[0] - a[0])[0][1];
    free[use]--;
    uses.push({ lot, use });
  }
  for (const { lot, use } of uses) fillLot(lot, use);

  function fillLot(lot, use) {
    const x0 = lot.x * 32, y0 = lot.y * 32, w = lot.w * 32, h = lot.h * 32, area = { x: x0, y: y0, w, h };
    // d runs from the back (away from the sidewalk) to the front, u from the left or, mirrored, the right
    const flip = lot.faces.includes("n") && !lot.faces.includes("s"), mirror = rnd() < 0.5;
    const X = (u) => mirror ? x0 + w - u : x0 + u, Y = (d) => flip ? y0 + h - d : y0 + d;
    const taken = [];
    const add = (type, x, y, variant) => inside(artBox(type, x, y), area) && tryPut(taken, type, x, y, variant);
    const floor = (surface, r = area) => rect("patio", r, [str("surface", surface)]);
    const solid = (type, r) => { taken.push(r); rect(type, r, []); };
    const roomy = lot.w >= 4 && lot.h >= 4;

    if (use === "parking") {
      floor("asphalt");
      for (let k = 0; k <= lot.w; k++) rect("stripe", { x: x0 + Math.min(k * 32, w - 2), y: flip ? y0 + h - 52 : y0, w: 2, h: 52 }, []);
      if (lot.w >= 4 || lot.h >= 4) solid("booth", { x: mirror ? x0 + 2 : x0 + w - 30, y: flip ? y0 + 2 : y0 + h - 30, w: 28, h: 28 });
      const least = Math.ceil(lot.w * 0.6), most = Math.floor(lot.w * 0.8); // always leaves a free bay
      for (const k of shuffle([...Array(lot.w).keys()]).slice(0, least + int_(most - least + 1))) {
        const moto = rnd() < 0.15;
        add(moto ? "moto" : "car", x0 + k * 32 + 16, Y(moto ? 14 : 26));
      }
    } else if (use === "food") {
      floor("tile");
      add("cart", X(19), Y(24));
      add("bin", X(w - 9), Y(11));
      if (roomy) add(rnd() < 0.5 ? "table" : "cart", X(w / 2), Y(h / 2));
      let n = 1 + int_(3);
      for (const d of [h - 28, h - 84]) for (let u = w - 25; u >= 25 && n; u -= 52) if (add("parasol", X(u), Y(d))) n--;
    } else if (use === "site") {
      floor("earth");
      const run = (len) => Math.round((len - 8) * (0.45 + rnd() * 0.3));
      for (const side of "nsew") {
        if (lot.faces.includes(side)) continue;
        const flat = side === "n" || side === "s", len = run(flat ? w : h - 12);
        solid("wall", flat ? { x: mirror ? x0 + w - 4 - len : x0 + 4, y: side === "n" ? y0 + 4 : y0 + h - 8, w: len, h: 4 }
          : { x: side === "w" ? x0 + 4 : x0 + w - 8, y: y0 + 10, w: 4, h: len });
      }
      if (lot.w >= 5 && lot.h >= 5) {
        // half a floor plan: [u, d, along u, along d], fractions of the lot
        for (const [u, d, lu, ld] of [[0.38, 0, 0, 0.42], [0.68, 0, 0, 0.3], [0, 0.55, 0.3, 0], [0.52, 0.55, 0.26, 0], [0.52, 0.55, 0, 0.22]]) {
          const a = Math.max(8, Math.round(u * w)), b = Math.max(8, Math.round(d * h)) + (ld && d ? 4 : 0);
          const sw = lu ? Math.round(lu * w) : 4, sh = ld ? Math.round(ld * h) : 4;
          solid("wall", { x: mirror ? x0 + w - a - sw : x0 + a, y: flip ? y0 + h - b - sh : y0 + b, w: sw, h: sh });
        }
      } else if (!lot.faces.includes("n")) solid("wall", { x: x0 + (w >> 1), y: y0 + 10, w: 4, h: Math.round(h * 0.3) });
      [[w - 24, h - 24], [24, h - 24], [w - 30, 34], [24, 34], [w / 2, h / 2]].some(([u, d]) => add("mixer", X(u), Y(d)));
    } else if (use === "gym") {
      add("lamp", X(w - 14), Y(22));
      add("bench", X(w / 2), Y(h - 10));
      let n = 2 + int_(3);
      const cols = Math.min(n, lot.w);
      for (const d of [Math.max(60, h / 2), Math.max(60, h / 2) + 34]) for (let i = 0; i < cols && n; i++) if (add("gym", x0 + w / 2 + (i - (cols - 1) / 2) * 32, Y(d))) n--;
    } else if (use === "garden") {
      add(rnd() < 0.5 ? "tank" : "doghouse", X(13), Y(16));
      for (let i = 0; i < Math.min(5, Math.floor((h - 48) / 22) + 1); i++) {
        const bed = { x: x0 + 8, y: flip ? y0 + h - 48 - i * 22 : y0 + 32 + i * 22, w: w - 16, h: 16 }, kind = int_(2);
        floor("soil", bed);
        for (let x = bed.x + 8; x <= bed.x + bed.w - 7; x += 14) add("lettuce", x, bed.y + 8, kind);
      }
    } else if (use === "pocket") {
      const tree = roomy ? "tree" : "tree-small", { w: tw, h: th } = PROP_BOX[tree];
      for (const u of [tw / 2, w - tw / 2]) add(tree, X(u), Y(th / 2 + 1)); // a px spare: the trunk box reaches past the art box
      add("lamp", X(14), Y(h - 22));
      add("bench", X(w / 2), Y(h - 10));
      add("bin", X(w / 2 + 24), Y(h - 10));
      if (roomy && rnd() < 0.7) add(rnd() < 0.5 ? "slide" : "swing", x0 + w / 2, Y(h / 2 + 8));
      let n = 2 + int_(3);
      for (const [u, d] of shuffle([[13, h / 2], [w - 13, h / 2], [w / 2, 12], [w - 13, h - 12]])) if (n && add("bush", X(u), Y(d))) n--;
      if (rnd() < 0.4) shuffle([[w / 2 - 16, h / 2], [w / 2 + 16, h / 2 + 12], [w / 2, h - 30]]).some(([u, d]) => add(rnd() < 0.5 ? "dog" : "cat", X(u), Y(d)));
    } else {
      for (let y = y0 + 24, j = 0; y <= y0 + h - 24; y += 44, j++) for (let x = x0 + 24, i = 0; x <= x0 + w - 12; x += 44, i++) add((i + j) % 2 ? "bush" : "tree-small", x, y);
    }
  }

  cityPark();
  function cityPark() {
    const x0 = park.x * 32, y0 = park.y * 32, w = park.w * 32, h = park.h * 32, area = { x: x0, y: y0, w, h };
    const px = (park.x + (park.w >> 1)) * 32, py = (park.y + (park.h >> 1)) * 32; // where the paths cross
    const taken = [];
    // never on a tree tile
    const add = (type, x, y) => {
      const b = artBox(type, x, y);
      if (!inside(b, area)) return false;
      for (let r = Math.floor(b.y / 32); r * 32 < b.y + b.h; r++) for (let c = Math.floor(b.x / 32); c * 32 < b.x + b.w; c++) if (ground[r * W + c] === TREES) return false;
      return tryPut(taken, type, x, y);
    };
    for (const x of [px - 80, px + 112, x0 + 48, x0 + w - 48]) add("bench", x, py + 10);
    for (const [x, y] of [[px - 14, py - 22], [px + 46, py + 54], [x0 + 16, y0 + 24], [x0 + w - 16, y0 + h - 24]]) add("lamp", x, y);
    const spots = [];
    for (let y = y0 + 16; y < y0 + h; y += 16) for (let x = x0 + 16; x < x0 + w; x += 16) spots.push([x, y]);
    // trunk inside a tree cell, so the paths stay free; only canopies hang over them
    let trees = 16;
    for (const [c, r] of shuffle([...Array(park.w * park.h).keys()].map((i) => [park.x + i % park.w, park.y + Math.floor(i / park.w)]))) {
      if (!trees || ground[r * W + c] !== TREES) continue;
      (rnd() < 0.3 ? ["tree", "tree-small"] : ["tree-small"]).some((type) => {
        const [, dy, , th] = PROP_BOX[type].solid;
        const at = []; // every position that keeps the trunk in the cell
        for (let x = c * 32 + 6; x <= c * 32 + 26; x += 4) for (let y = Math.ceil(r * 32 - dy); y <= r * 32 + 32 - dy - th; y += 4) at.push([x, y]);
        if (!shuffle(at).some(([x, y]) => inside(artBox(type, x, y), area) && tryPut(taken, type, x, y))) return false;
        trees--; return true;
      });
    }
    for (const type of ["slide", "swing"]) shuffle(spots).some(([x, y]) => Math.abs(y - py - 16) > 40 && add(type, x, y));
    let n = 12;
    for (const [x, y] of shuffle(spots)) if (n && Math.abs(y - py - 16) > 24 && Math.abs(x - px - 16) > 24 && add("bush", x, y)) n--;
  }

  cityPlaza();
  function cityPlaza() {
    const x0 = plaza.x * 32, y0 = plaza.y * 32, x1 = x0 + plaza.w * 32, y1 = y0 + plaza.h * 32, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const taken = [], add = (type, x, y) => tryPut(taken, type, x, y);
    add("statue", cx, cy);
    for (const s of [-1, 1]) add("fountain", cx + s * 108, cy);
    for (const x of [x0 + 18, x1 - 18]) for (const y of [y0 + 26, y1 - 26]) add("lamp", x, y);
    for (const y of [y0 + 12, y1 - 12]) for (const d of [-132, -68, 68, 132]) add("bench", cx + d, y);
    for (const x of [x0 + 18, x1 - 18]) for (const y of [cy - 30, cy + 30]) add("bench", x, y);
    for (const x of [x0 + 56, x1 - 56]) add("cart", x, y1 - 48);
    for (const [dx, dy] of [[-38, 24], [42, 34], [-16, 56], [22, 64], [-48, -30], [34, -48]]) add("pigeons", cx + dx, cy + dy);
  }

  // Barrio: the court's second goal and a ball, and a pet in some patios.
  const court = barrio.find((o) => o.type === "court");
  const taken = barrio.filter((o) => o.type === "wall" || (o.point && !o.properties.some((p) => p.name === "z"))).map((o) => (o.point ? artBox(o.type, o.x, o.y) : { x: o.x, y: o.y, w: o.width, h: o.height }));
  tryPut(taken, "goal-back", court.x + court.width / 2, court.y + court.height - 20);
  tryPut(taken, "ball", court.x + court.width / 2 + 24, court.y + court.height / 2 + 12);
  for (const o of barrio.filter((p) => p.type === "patio")) {
    if (rnd() >= 0.12) continue;
    const type = rnd() < 0.5 ? "dog" : "cat", { w, h } = PROP_BOX[type];
    for (let n = 0; n < 24; n++) if (tryPut(taken, type, o.x + 10 + int_(o.width - w - 2), o.y + 6 + int_(o.height - h))) break;
  }
  return uses;
}

// The hillside barrio east of everything: a green strip with a creek, one dirt street looping out of the ring road and back, and
// small houses grown in bands between crooked alleys. Own random stream; works on the full-width arrays, only from column 163 on.
const BOXES = { court: [200, 80, 8, 5], squares: [[190, 30], [192, 112], [204, 134]] };
const BLOBS = [[196, 18], [206, 34], [190, 56], [206, 74], [193, 90], [208, 116], [192, 132], [206, 146]]; // where the clusters gather
function laderaPass(seed, ground, bld, aprons, blocksY, gidOf) {
  const rnd = mulberry32(seed + 5000), int_ = (n) => Math.floor(rnd() * n), jit = (n) => (rnd() * 2 - 1) * n;
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = int_(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const houses = [], props = [], shops = [];
  const { rect, put } = placer(rnd, props);
  const at = (c, r) => r * LW + c, cellsOf = (b) => {
    const out = [];
    for (let r = Math.floor(b.y / 32); r * 32 < b.y + b.h; r++) for (let c = Math.floor(b.x / 32); c * 32 < b.x + b.w; c++) out.push([c, r]);
    return out;
  };
  const is = (c, r, id) => ground[at(c, r)] === id && !bld[at(c, r)];
  const free = (c, r) => is(c, r, TREES);
  const cover = new Map(); // cell -> surface

  // the east building ring gives way to lawn; the new edges close as the old ones do
  for (let r = 1; r < H - 1; r++) for (let c = W - 2; c < LW - 1; c++) { ground[at(c, r)] = TREES; bld[at(c, r)] = 0; }
  for (let c = W - 1; c < LW; c++) for (const r of [0, H - 1]) bld[at(c, r)] = gidOf(2, 3);
  for (let r = 0; r < H; r++) bld[at(LW - 1, r)] = gidOf(2, 3);

  // two connectors run on from streets that already end at the ring road, so those junctions are now 4-ways
  const [a, b] = [1, 5].map((i) => blocksY[i].start + blocksY[i].size + 1);
  const way = [[165, a], [186, a], [186, 10], [212, 10], [212, 44], [194, 44], [194, 62], [214, 62], [214, 104], [198, 104], [198, 124], [212, 124], [212, 152], [186, 152], [186, b], [165, b]];
  const road = new Set();
  for (let i = 1; i < way.length; i++) {
    const [x0, y0] = way[i - 1], [x1, y1] = way[i];
    for (let r = Math.min(y0, y1); r < Math.max(y0, y1) + 2; r++) for (let c = Math.min(x0, x1); c < Math.max(x0, x1) + 2; c++) { road.add(at(c, r)); ground[at(c, r)] = ASPHALT; }
  }
  const bends = new Set();
  for (let i = 1; i < way.length - 1; i++) {
    const [x, y] = way[i], out = (j) => Math.sign(way[i][j] - way[i - 1][j]) - Math.sign(way[i + 1][j] - way[i][j]), sx = out(0), sy = out(1);
    for (let k = -1; k <= 2; k++) for (const [c, r] of [[sx < 0 ? x - 1 : x + 2, y + k], [x + k, sy < 0 ? y - 1 : y + 2]]) if (!road.has(at(c, r))) bends.add(at(c, r));
  }
  for (const i of bends) { aprons.add(i); ground[i] = ASPHALT; }
  for (const s of [a, b]) for (let k = -1; k <= 2; k++) { // a 4-way has no left turns, so no apron opposite the new street
    aprons.delete(at(W - 3, s + k));
    ground[at(W - 3, s + k)] = k < 0 || k > 1 ? SIDEWALK : CROSSWALK;
    if (k === 0 || k === 1) ground[at(W - 2, s + k)] = CROSSWALK;
  }
  const paved = (i) => road.has(i) || aprons.has(i);
  for (let r = 1; r < H - 1; r++) for (let c = W - 2; c < LW - 1; c++) {
    if (free(c, r) && [-1, 0, 1].some((dr) => [-1, 0, 1].some((dc) => paved(at(c + dc, r + dr))))) ground[at(c, r)] = SIDEWALK;
  }
  for (let r = 1; r < H - 1; r++) for (let c = 180; c < LW - 1; c++) if (paved(at(c, r))) cover.set(at(c, r), "earth");

  // vertical alleys, wandering a cell now and then; some stretches are stairs
  const alleyCells = new Set(); // alley cells, the only sidewalk that may go back to lawn
  const open = (c, r) => { if (free(c, r)) { ground[at(c, r)] = SIDEWALK; alleyCells.add(at(c, r)); return true; } return false; };
  const alleys = [180, 191, 204, 219].map((base, i) => {
    const xs = [];
    for (let r = 3, x = base, hold = 6 + int_(10), climb = 0, rest = 4 + int_(10); r < H - 3; r++) {
      xs[r] = [x];
      if (!--hold) { const to = base + (x === base ? (i ? int_(3) - 1 : int_(2)) : 0); if (to !== x) xs[r].push(to); x = to; hold = 7 + int_(12); }
      if (!climb && !--rest) climb = 3 + int_(4);
      for (const v of xs[r]) if (open(v, r) && climb) cover.set(at(v, r), "stairs");
      if (climb && !--climb) rest = 6 + int_(12);
    }
    return xs;
  });
  // a path westwards from a cell to the first alley or sidewalk
  const link = (c, r) => { for (; c > 180 && !is(c, r, SIDEWALK) && !is(c, r, PLAZA); c--) open(c, r); };
  const yard = (c, r) => { if (free(c, r)) ground[at(c, r)] = LOT; };

  // the dirt pitch with room round it, and small cement squares with a yard below each
  const [kc, kr, kw, kh] = BOXES.court;
  for (let r = kr - 1; r <= kr + kh; r++) for (let c = kc - 1; c <= kc + kw; c++) {
    if (r >= kr && r < kr + kh && c >= kc && c < kc + kw) { ground[at(c, r)] = PLAZA; cover.delete(at(c, r)); } else open(c, r);
  }
  for (let c = kc - 1; c <= kc + kw; c++) yard(c, kr + kh + 1);
  link(kc - 2, kr + 2);
  const court = { x: kc * 32, y: kr * 32, w: kw * 32, h: kh * 32 };
  rect("court", court, [{ name: "dirt", type: "bool", value: true }]);
  for (const [sc, sr] of BOXES.squares) {
    for (let r = sr; r < sr + 3; r++) for (let c = sc; c < sc + 4; c++) { open(c, r); if (is(c, r, SIDEWALK)) cover.set(at(c, r), "cement"); }
    for (let c = sc; c < sc + 4; c++) { yard(c, sr + 3); yard(c, sr + 4); }
    link(sc - 1, sr + 1);
  }

  // bands between alleys, each column of the barrio with its own rows so nothing lines up
  const bands = [];
  for (let i = 0; i + 1 < alleys.length; i++) for (let r = 4 + int_(3); r < H - 8;) {
    const h = [2, 3, 3, 3, 4, 4, 5, 5, 6][int_(9)], rows = Array.from({ length: h }, (_, k) => r + k).filter((k) => k < H - 3);
    const L = Math.max(...rows.flatMap((k) => alleys[i][k])) + 1, R = Math.min(...rows.flatMap((k) => alleys[i + 1][k]));
    const near = Math.min(...BLOBS.map(([x, y]) => Math.hypot((L + R) / 2 - x, r + h / 2 - y)));
    bands.push({ i, r, h: rows.length, L, R, score: near + rnd() * 9 });
    r += h + (rnd() < 0.15 ? 2 : 1);
  }
  bands.sort((p, q) => p.score - q.score);
  const row = (y, i) => { if (y >= 3 && y < H - 3) for (let c = Math.min(...alleys[i][y]); c <= Math.max(...alleys[i + 1][y]); c++) open(c, y); };
  const fronted = (x, y, w, d, f) => Array.from({ length: f === "n" || f === "s" ? w : d }, (_, k) => f === "n" ? [x + k, y - 1] : f === "s" ? [x + k, y + d] : f === "w" ? [x - 1, y + k] : [x + w, y + k]).every(([c, r]) => is(c, r, SIDEWALK));
  for (const { i, r, h, L, R } of bands) {
    if (houses.length >= 156) break;
    row(r - 1, i); row(r + h, i);
    if (rnd() < 0.35) for (let c = L; c < R; c++) if (is(c, r + h, SIDEWALK)) cover.set(at(c, r + h), "cement");
    const top = h < 4 ? h : h === 4 ? 2 : h === 6 ? 3 : 2 + int_(2);
    const strips = h < 4 ? [[r, h, rnd() < 0.5 ? "n" : "s"]] : [[r, top, "n"], [r + top, h - top, "s"]];
    for (const [y0, depth, side] of strips) {
      if (depth < 2) continue;
      for (let x = L + (rnd() < 0.2 ? 1 : 0); x + 2 <= R;) {
        const w = Math.min(R - x, [2, 2, 3, 3, 3, 4][int_(6)]), d = depth === 3 && rnd() < 0.3 ? 2 : depth, y = side === "s" ? y0 + depth - d : y0;
        const clear = cellsOf({ x: x * 32, y: y * 32, w: w * 32, h: d * 32 }).every(([c, k]) => free(c, k));
        const front = clear && [side, side === "n" ? "s" : "n", "w", "e"].find((f) => fronted(x, y, w, d, f));
        if (rnd() < 0.14 || !front) { x++; continue; }
        houses.push({ x, y, w, h: d, front: front === "w" || front === "e" ? side : front });
        for (let k = y; k < y + d; k++) for (let c = x; c < x + w; c++) bld[at(c, k)] = gidOf(1, 0);
        x += w + (rnd() < 0.2 ? 1 : 0);
      }
    }
    for (let y = r; y < r + h; y++) for (let c = L; c < R; c++) yard(c, y);
  }

  // the shops are picked among the first houses
  const faces = (o) => [..."nsew"].filter((f) => fronted(o.x, o.y, o.w, o.h, f)).join("");
  const shopAt = farthestPair(houses.filter((o) => o.w >= 3 && o.h >= 3 && faces(o)));
  const first = houses.length, paths = [Math.round((a + b) / 2), 124];

  // then the lawns fill up: houses on whatever alley or sidewalk still has room, and crooked side alleys into the rest.
  // Its own stream, so the creek below keeps its course.
  const more = mulberry32(seed + 6000), pick = (n) => Math.floor(more() * n);
  const mix = (l) => { for (let i = l.length - 1; i > 0; i--) { const j = pick(i + 1); [l[i], l[j]] = [l[j], l[i]]; } return l; };
  const room = (c, r) => c > 180 && c < LW - 2 && r > 1 && r < H - 2 && (free(c, r) || is(c, r, LOT));
  const walkway = (c, r) => is(c, r, SIDEWALK);
  const DIRS = { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] };
  // a house with side `side` (of the house) on the walkway cell c,r
  const settle = (c, r, side) => {
    const w = [2, 2, 2, 3, 3, 4][pick(6)], d = 2 + pick(2), [dx, dy] = DIRS[side];
    const x = dx ? (dx > 0 ? c - w : c + 1) : c - pick(w), y = dy ? (dy > 0 ? r - d : r + 1) : r - pick(d);
    // thinner towards the creek and the map's edge
    if (houses.length >= 248 || more() < (x >= 216 || x <= 182 || y < 9 || y + d > 158 ? 0.75 : 0)) return false;
    if (!cellsOf({ x: x * 32, y: y * 32, w: w * 32, h: d * 32 }).every(([i, j]) => room(i, j)) || !fronted(x, y, w, d, side)) return false;
    houses.push({ x, y, w, h: d, front: dy ? side : more() < 0.5 ? "n" : "s" });
    for (let k = y; k < y + d; k++) for (let i = x; i < x + w; i++) bld[at(i, k)] = gidOf(1, 0);
    return true;
  };
  const along = (c, r) => mix(Object.keys(DIRS)).forEach((side) => settle(c, r, side));
  const walkways = () => { const out = []; for (let r = 2; r < H - 2; r++) for (let c = 180; c < LW - 1; c++) if (walkway(c, r)) out.push([c, r]); return out; };
  for (const [c, r] of mix(walkways())) if (more() < 0.8) along(c, r);
  const heads = walkways();
  for (let n = 0; n < 6000 && houses.length < 240; n++) {
    let [c, r] = heads[pick(heads.length)];
    const [dx, dy] = DIRS["nswwee"[pick(6)]];
    const cut = [];
    for (let k = 3 + pick(7); k && room(c + dx, r + dy) && !walkway(c + dx + dy, r + dy + dx) && !walkway(c + dx - dy, r + dy - dx); k--) {
      c += dx; r += dy; cut.push([c, r]);
    }
    if (cut.length < 3) continue;
    const was = cut.map(([i, j]) => ground[at(i, j)]), before = houses.length;
    for (const [i, j] of cut) { ground[at(i, j)] = SIDEWALK; alleyCells.add(at(i, j)); }
    for (const [i, j] of cut) along(i, j);
    if (houses.length === before) cut.forEach(([i, j], k) => { ground[at(i, j)] = was[k]; alleyCells.delete(at(i, j)); });
    else heads.push(...cut);
  }

  // an alley with no house beside it is dropped, unless something else needs it to reach a street
  const keep = (i) => {
    const c = i % LW, r = Math.floor(i / LW);
    if ([-1, 0, 1].some((dr) => [-1, 0, 1].some((dc) => bld[at(c + dc, r + dr)]))) return true;
    const by = ([x, y, w, h]) => c >= x - 1 && c <= x + w && r >= y - 1 && r <= y + h;
    return by(BOXES.court) || BOXES.squares.some(([x, y]) => by([x, y, 4, 3])) || (c <= 182 && paths.some((p) => r === p || r === p + 1));
  };
  const joined = () => {
    const seen = new Set(), todo = [];
    const go = (i) => { if (!seen.has(i) && !bld[i] && (ground[i] === SIDEWALK || ground[i] === PLAZA)) { seen.add(i); todo.push(i); } };
    for (let i = 0; i < ground.length; i++) if (i % LW >= W - 3 && ground[i] === SIDEWALK && !alleyCells.has(i)) go(i);
    for (const i of todo) for (const j of [i - 1, i + 1, i - LW, i + LW]) go(j);
    return seen;
  };
  let reached = joined();
  for (const i of mix([...alleyCells])) {
    if (ground[i] !== SIDEWALK || keep(i)) continue;
    ground[i] = TREES;
    const after = joined();
    if ([...reached].some((j) => j !== i && !after.has(j))) ground[i] = SIDEWALK;
    else { reached = after; cover.delete(i); }
  }
  // the lawn left among the houses is trodden into yards
  for (const odds of [0.95, 0.7]) {
    const next = [];
    for (let r = 2; r < H - 2; r++) for (let c = 182; c < 217; c++) {
      if (free(c, r) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => bld[at(c + dc, r + dr)] || is(c + dc, r + dr, LOT)) && more() < odds) next.push([c, r]);
    }
    for (const [c, r] of next) yard(c, r);
  }
  // vegetable patches
  const plots = [];
  for (const [c, r] of mix(Array.from({ length: (H - 8) * 36 }, (_, i) => [182 + (i % 36), 4 + Math.floor(i / 36)]))) {
    if (plots.length >= 9) break;
    const cells = cellsOf({ x: c * 32, y: r * 32, w: 96, h: 64 });
    if (!cells.every(([i, j]) => room(i, j)) || plots.some((p) => Math.hypot(p.x / 32 - c, p.y / 32 - r) < 14)) continue;
    for (const [i, j] of cells) ground[at(i, j)] = LOT;
    plots.push({ x: c * 32, y: r * 32, w: 96, h: 64 });
  }
  for (const p of plots) {
    rect("patio", p, [str("surface", "soil")]);
    const kind = pick(2);
    for (const y of [p.y + 18, p.y + 46]) for (let x = p.x + 8; x <= p.x + p.w - 7; x += 14) put("lettuce", x, y, [], kind);
  }
  // a front is on the north or south walkway whenever there is one
  for (const o of houses) {
    const fronts = ["n", "s"].filter((f) => fronted(o.x, o.y, o.w, o.h, f));
    if (fronts.length && !fronts.includes(o.front)) o.front = fronts[0];
  }

  // colours and roofs; two floors mostly where no alley is right north or south, so nothing hides one
  for (const [i, o] of houses.entries()) {
    const roll = i < first ? rnd : more, n = (k) => Math.floor(roll() * k);
    const alley = fronted(o.x, o.y, o.w, o.h, "n") || fronted(o.x, o.y, o.w, o.h, "s");
    const roof = roll() < 0.5 ? "zinc" : roll() < 0.7 ? "flat" : "gable";
    Object.assign(o, { floors: roll() < (alley ? 0.22 : 0.65) ? 2 : 1, color: roll() < 0.5 ? (roll() < 0.7 ? 8 : 9) : n(8), roof, unfinished: roof === "flat" && roll() < 0.25, tiles: n(3), ridge: roll() < 0.6 ? "x" : "y", garage: roll() < 0.03 });
  }
  for (const [i, o] of shopAt.entries()) {
    Object.assign(o, { floors: 2, roof: "flat", unfinished: false, garage: false, shop: true });
    object(shops, ["tienda", "panaderia"][i], o.x * 32, o.y * 32, o.w * 32, o.h * 32, shopProps(faces(o), 2));
  }
  const houseObjects = [];
  for (const o of houses) {
    for (let r = o.y; r < o.y + o.h; r++) for (let c = o.x; c < o.x + o.w; c++) bld[at(c, r)] = gidOf(o.floors, o.color % 4);
    object(houseObjects, "house", o.x * 32, o.y * 32, o.w * 32, o.h * 32, [int("floors", o.floors), int("color", o.color), str("roof", o.roof), int("tiles", o.tiles), str("ridge", o.ridge), str("front", o.front), { name: "garage", type: "bool", value: o.garage }, { name: "unfinished", type: "bool", value: o.unfinished }]);
  }

  // the creek: straight north-south under the streets (on a cell edge) and under the two footbridges (on a cell's middle)
  const keys = [[1, 170 + jit(2)], [13, 170.5 + jit(2)]];
  const flat = (y, x) => keys.push([y - 4, x], [y + 6, x]);
  flat(a, 172); keys.push([(a + paths[0]) / 2 + 1, 170 + jit(2)]); flat(paths[0], 172.5); flat(b, 172); keys.push([(b + paths[1]) / 2, 172 + jit(3)]); flat(paths[1], 172.5); keys.push([147, 171 + jit(3)], [H - 1, 173 + jit(2)]);
  const course = Array.from({ length: H - 1 }, (_, k) => {
    const y = k + 1, j = Math.max(1, keys.findIndex((q) => q[0] >= y)), [y0, x0] = keys[j - 1], [y1, x1] = keys[j];
    const t = Math.max(0, Math.min(1, (y - y0) / (y1 - y0 || 1)));
    return [Math.round((x0 + (x1 - x0) * t * t * (3 - 2 * t)) * 32), y * 32];
  });
  const lay = (type, pts, width) => object(props, type, pts[0][0], pts[0][1], 0, 0, [int("width", width)], { polyline: pts.map(([x, y]) => ({ x: x - pts[0][0], y: y - pts[0][1] })) });
  const dense = (pts) => pts.slice(1).flatMap((p, i) => Array.from({ length: 16 }, (_, k) => [0, 1].map((j) => pts[i][j] + (p[j] - pts[i][j]) * (k + 1) / 16)));
  lay("stream", course, 40);
  const flow = dense([course[0], ...course]);
  const bridges = [], covers = new Set(), trod = [];
  for (const p of paths) {
    // the ring street is a cell wider beside some junctions: start on the sidewalk, wherever it is
    const y = (p + 1) * 32, from = [p, p + 1].some((r) => paved(at(165, r))) ? 166.7 : 165.7, pts = smooth([[from, 0], [168.2, 0.6], [171, 0], [174, 0], [177, -0.6], [180.5, 0]].map(([x, d]) => [x * 32, y + d * 32]), false);
    lay("path", pts, 32);
    for (const [x, py] of dense([pts[0], ...pts])) {
      trod.push({ x, y: py, r: 16 });
      for (const [c, r] of cellsOf({ x: x - 16, y: py - 16, w: 32, h: 32 })) {
        if (nearRect(x, py, { x: c * 32, y: r * 32, w: 32, h: 32 }) >= 16) continue;
        if (ground[at(c, r)] === SIDEWALK) covers.add(at(c, r)); else if (free(c, r)) ground[at(c, r)] = GRASS;
      }
    }
    const bridge = { x: 171 * 32, y: p * 32, w: 96, h: 64 };
    bridges.push(bridge); rect("bridge", bridge);
  }
  for (const i of covers) rect("patio", { x: (i % LW) * 32, y: Math.floor(i / LW) * 32, w: 32, h: 32 }, [str("surface", "sidewalk")]);
  const under = (c, r) => bridges.some((q) => inside({ x: c * 32, y: r * 32, w: 32, h: 32 }, q));
  const deck = new Map();
  for (const [x, y] of flow) for (const [c, r] of cellsOf({ x: x - 20, y: y - 20, w: 40, h: 40 })) {
    if (bld[at(c, r)] || nearRect(x, y, { x: c * 32, y: r * 32, w: 32, h: 32 }) >= 20) continue;
    const id = ground[at(c, r)];
    if (id === ASPHALT || id === CROSSWALK || (id === SIDEWALK && !covers.has(at(c, r)))) deck.set(at(c, r), id === SIDEWALK ? "sidewalk" : "asphalt");
    else if ((id === TREES || id === GRASS) && !under(c, r) && Math.hypot(c * 32 + 16 - x, r * 32 + 16 - y) < 20) ground[at(c, r)] = WATER;
  }

  // equal cells run into rects, row by row
  for (const [cells, extra] of [[cover, []], [deck, [{ name: "deck", type: "bool", value: true }]]]) {
    const last_ = new Map();
    for (let r = 0; r < H; r++) for (let c = 0; c < LW;) {
      const s = cells.get(at(c, r));
      if (!s) { c++; continue; }
      let e = c + 1; while (e < LW && cells.get(at(e, r)) === s) e++;
      const key = `${c},${e},${s}`, last = last_.get(key);
      if (last && last.y + last.height === r * 32) last.height += 32;
      else { rect("cover", { x: c * 32, y: r * 32, w: (e - c) * 32, h: 32 }, [str("surface", s), ...extra]); last_.set(key, props.at(-1)); }
      c = e;
    }
  }

  // things on the ground: art clear of walls, houses, streets, water and other art; solid parts off every walkable cell
  const art = [court, ...bridges, ...plots];
  const walk = (c, r) => !bld[at(c, r)] && [SIDEWALK, GRASS, PLAZA].includes(ground[at(c, r)]);
  function add(type, x, y) {
    x = Math.round(x); y = Math.round(y);
    const p = PROP_BOX[type], box = artBox(type, x, y), foot = p.solid && { x: x + p.solid[0], y: y + p.solid[1], w: p.solid[2], h: p.solid[3] };
    if (type === "tree-small") box.h += 1; // its trunk reaches half a unit past its art
    if (art.some((q) => hit(q, box))) return false;
    if (cellsOf(box).some(([c, r]) => c < W - 2 || c >= LW - 1 || r < 1 || r >= H - 1 || bld[at(c, r)] || [ASPHALT, CROSSWALK, WATER].includes(ground[at(c, r)]))) return false;
    if (foot && cellsOf(foot).some(([c, r]) => walk(c, r))) return false;
    if (trod.some((t) => nearRect(t.x, t.y, box) < t.r + 2) || flow.some(([fx, fy]) => nearRect(fx, fy, box) < 24)) return false;
    art.push(box); put(type, x, y); return true;
  }
  const where = (test) => { const out = []; for (let r = 2; r < H - 2; r++) for (let c = 180; c < LW - 1; c++) if (test(c, r)) out.push([c, r]); return shuffle(out); };
  const sides = (c, r, test) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => test(c + dc, r + dr));
  const soft = (c, r) => !bld[at(c, r)] && (ground[at(c, r)] === LOT || ground[at(c, r)] === TREES);
  // puts up to `n` of a type, trying a few spots in each cell of the list
  const sow = (type, n, list, gap = 0) => {
    const mine = [];
    for (const [c, r] of list) {
      if (mine.length >= n) break;
      if (mine.some(([x, y]) => Math.hypot(c - x, r - y) < gap)) continue;
      for (let k = 0; k < 10; k++) if (add(type, c * 32 + 16 + jit(14), r * 32 + 16 + jit(14))) { mine.push([c, r]); break; }
    }
    return mine;
  };
  // pitch: a goal at each end and a ball
  put("goal", court.x + court.w / 2, court.y + 20); put("goal-back", court.x + court.w / 2, court.y + court.h - 20); put("ball", court.x + court.w / 2 + 22, court.y + court.h / 2);
  const beside = (rx, ry, rw, rh) => shuffle(where((c, r) => soft(c, r) && c >= rx - 2 && c < rx + rw + 2 && r >= ry - 2 && r < ry + rh + 2));
  const plazas = BOXES.squares.flatMap(([c, r]) => beside(c, r, 4, 5));
  sow("stew", 3, BOXES.squares.flatMap(([c, r]) => beside(c, r, 4, 5).slice(0, 8)), 8);
  sow("table", 7, plazas, 2);
  sow("tyres", 3, beside(kc, kr, kw, kh));
  const street = where((c, r) => soft(c, r) && sides(c, r, (x, y) => is(x, y, SIDEWALK) && sides(x, y, (u, v) => paved(at(u, v)))));
  sow("recycler", 3, street, 30);
  const edges = where((c, r) => soft(c, r) && sides(c, r, (x, y) => is(x, y, SIDEWALK)));
  sow("pole", 16, edges, 12);
  const yards = where((c, r) => is(c, r, LOT)), byHouse = where((c, r) => soft(c, r) && sides(c, r, (x, y) => !!bld[at(x, y)]));
  sow("sofa", 5, byHouse, 14);
  for (const [c, r] of sow("basin", 12, yards, 4)) [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => add("clothesline", (c + dc) * 32 + 16, (r + dr) * 32 + 16));
  sow("tyres", 5, byHouse, 6);
  sow("hen", 10, yards, 5);
  for (const [type, n, gap] of [["doghouse", 8, 8], ["clothesline", 14, 4], ["bin", 8, 9], ["moto", 8, 9], ["bike", 10, 6], ["pot", 36, 2], ["dog", 9, 9], ["cat", 9, 9], ["pigeons", 5, 14], ["bush", 30, 3]]) sow(type, n, byHouse, gap);
  // the hillside and the strip: trees, bushes and rocks
  const green = shuffle([...where((c, r) => free(c, r)), ...Array.from({ length: 900 }, () => [167 + int_(12), 2 + int_(H - 4)])]);
  sow("rock", 34, green, 5); sow("pine", 40, green, 3); sow("tree", 30, green, 3); sow("tree-small", 90, green, 2); sow("bush", 60, green, 2);

  // thickets in the strip east of the creek
  for (let n = 0; n < 34; n++) {
    const cx = 168 + int_(11), cy = 3 + int_(H - 6);
    for (let k = 0, want = 4 + int_(5); k < 30 && want; k++) if (add(["pine", "tree", "tree-small", "tree-small", "bush", "bush", "rock"][int_(7)], (cx + jit(2.2)) * 32, (cy + jit(2.2)) * 32)) want--;
  }

  // low retaining walls along some terraces, inside yard cells
  for (const [c, r] of where((c, r) => is(c, r, LOT))) {
    if (rnd() >= 0.05) continue;
    const wall = { x: c * 32, y: r * 32 + 28, w: 32, h: 4 };
    if (!art.some((q) => hit(q, wall))) { art.push(wall); rect("wall", wall); }
  }

  // tanks and dishes on the roofs
  for (const o of houses) {
    if (o.shop) continue;
    const mine = [];
    const roof = (type) => {
      const { w, h } = PROP_BOX[type];
      for (let k = 0; k < 8; k++) {
        const x = Math.round(o.x * 32 + w / 2 + 2 + rnd() * (o.w * 32 - w - 4)), y = Math.round(o.y * 32 + h / 2 + 2 + rnd() * (o.h * 32 - h - 4)), box = artBox(type, x, y);
        if (mine.some((q) => hit(q, box))) continue;
        mine.push(box); put(type, x, y); props.at(-1).properties.push(int("z", o.floors * 32));
        return;
      }
    };
    if (o.roof === "flat" && rnd() < 0.7) roof("tank");
    if (rnd() < 0.07) roof("dish");
  }
  return { shops, houses: houseObjects, props, way, alleyCells };
}

// Every pass on the canvas it was written for (224x168, Chicó below the city); tools/layout.mjs then moves the pieces.
export function drawPieces(seed) {
  const rnd = mulberry32(seed);
  const X = axis(rnd, 6, 12, 16, 2), Y = axis(rnd, 8, 8, 12, 3);
  const ground = new Array(W * H).fill(SIDEWALK), bld = new Array(W * H).fill(0);
  const at = (c, r) => r * W + c;
  const gidOf = (floors, style) => 8 + style * 8 + floors;

  // Columns: the centre up to its old ring road, then the barrio's blocks, then the new ring road, edge and buildings.
  const cols = X.cls.slice(0, CUT), barrio = [];
  BARRIO.forEach((size, i) => {
    if (i) cols.push("A", "A");
    cols.push("S");
    barrio.push({ start: cols.length, size });
    cols.push(...Array(size).fill("I"), "S");
  });
  cols.push("A", "A", "E", "E", "R");
  if (cols.length !== W) throw new Error(`axis length ${cols.length}`);

  // Below the old south ring road only the connectors, the side ring roads and the edges keep their column class.
  const zcols = cols.map((a, c) => (CONNECTORS.includes(c) ? "A" : c <= 4 || c >= W - 5 ? a : "I"));
  const rows = [...Y.cls.slice(0, ZONE), "S", ...Array(H - ZONE - 7).fill("I"), "S", "A", "A", "E", "E", "R"];
  const colsAt = (r) => (r < ZONE ? cols : zcols);
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const a = colsAt(r)[c], b = rows[r];
    if (a === "R" || b === "R") bld[at(c, r)] = gidOf(2, 3);
    else if (a === "E" || b === "E") continue;
    else if (a === "A" || b === "A") ground[at(c, r)] = ASPHALT;
  }
  for (const [x, y, w, h] of WINDING) for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) ground[at(c, r)] = ASPHALT;
  const paved = (c, r) => ground[at(c, r)] === ASPHALT || ground[at(c, r)] === CROSSWALK;
  const beside = (c, r, test) => [-1, 0, 1].some((dr) => [-1, 0, 1].some((dc) => test(c + dc, r + dr)));
  // the suburb: lawn everywhere, one cell of sidewalk along every street
  for (let r = ZONE; r < H - 5; r++) for (let c = 5; c < W - 5; c++) if (!paved(c, r)) ground[at(c, r)] = beside(c, r, paved) ? SIDEWALK : TREES;
  // Crosswalks: the 2 asphalt cells before each junction on every approach.
  // A ring-road cell next to the perpendicular ring road is a bend (no light, cars never stop): no crosswalk there.
  const ringOf = (len) => (i) => i === 3 || i === 4 || i === len - 5 || i === len - 4, ringC = ringOf(W), ringR = ringOf(H);
  const near = (cls, i, skip) => { for (const d of [1, 2]) for (const j of [i - d, i + d]) if (cls[j] === "A" && !skip?.(j)) return true; return false; };
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const xs = colsAt(r);
    if (ground[at(c, r)] !== ASPHALT) continue;
    if (xs[c] === "A" && rows[r] !== "A" && near(rows, r, ringC(c) ? ringR : null)) ground[at(c, r)] = CROSSWALK;
    else if (rows[r] === "A" && xs[c] !== "A" && near(xs, c, ringR(r) ? ringC : null)) ground[at(c, r)] = CROSSWALK;
  }
  for (const [x, y] of WINDING_JUNCTIONS) for (const k of [-2, -1, 2, 3]) for (const [c, r] of [[x, y + k], [x + 1, y + k], [x + k, y], [x + k, y + 1]]) if (ground[at(c, r)] === ASPHALT) ground[at(c, r)] = CROSSWALK;

  // Aprons: at the 4 ring-road bends, and where a street meets another as a T (its left turns use the outer lane), the outer
  // sidewalk cells beside it become asphalt (drawn flipped, so buildLanes' laneRoad skips them): a long body turning in
  // the outermost lane overhangs the road edge by up to ~21 u. A T's apron runs one cell past the street on each side.
  // The suburb's own bends and Ts get the same.
  const span = (i, len) => (i >= 2 && i <= 5) || (i >= len - 6 && i <= len - 3), edgeIn = (i, len) => i === 2 || i === len - 3;
  const street = (cls, i, ring) => [i - 1, i, i + 1].some((j) => cls[j] === "A" && !ring(j));
  const aprons = new Set();
  const flag = (c, r) => { if (!paved(c, r)) aprons.add(at(c, r)); };
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    if ((edgeIn(c, W) && (span(r, H) || street(rows, r, ringR))) || (edgeIn(r, H) && (span(c, W) || street(colsAt(r), c, ringC)))) flag(c, r);
    if (r === ZONE && !CONNECTORS.some((k) => Math.abs(k - c) <= 1) && street(cols, c, ringC)) flag(c, r);
  }
  for (const [x, y, sx, sy] of BENDS) for (let k = -1; k <= 2; k++) { flag(sx < 0 ? x - 1 : x + 2, y + k); flag(x + k, sy < 0 ? y - 1 : y + 2); }
  for (const c of [2, W - 3]) for (let k = -1; k <= 2; k++) flag(c, (c === 2 ? 138 : 144) + k);
  for (const i of aprons) ground[i] = ASPHALT;
  const apron = (c, r) => aprons.has(at(c, r));
  // where an apron took the only sidewalk, the lawn behind it takes over
  for (let r = ZONE; r < H - 5; r++) for (let c = 5; c < W - 5; c++) if (ground[at(c, r)] === TREES && beside(c, r, apron)) ground[at(c, r)] = SIDEWALK;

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
  const lots = [], empty = []; // built and unbuilt rectangles, for the shop pass
  const lot = (x0, y0, w, h) => {
    if (rnd() < 1 / 6) { empty.push({ x: x0, y: y0, w, h }); fill(x0, y0, w, h, rnd() < 0.5 ? LOT : GRASS); return; }
    lots.push({ x: x0, y: y0, w, h });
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

  const objects = shopPass(seed, ground, bld, lots, empty, gidOf);
  const barrioObjects = barrioPass(seed, ground, bld, barrio, Y.blocks, gidOf);
  const unbuilt = empty.filter((l) => { for (let r = l.y; r < l.y + l.h; r++) for (let c = l.x; c < l.x + l.w; c++) if (bld[at(c, r)]) return false; return true; }) // gas stations have a kiosk
    .map((l) => ({ ...l, faces: facesOf(ground, bld, l), ground: ground[at(l.x, l.y)] }));
  const block = ([i, j]) => ({ x: X.blocks[i].start, y: Y.blocks[j].start, w: X.blocks[i].size, h: Y.blocks[j].size });
  const uses = lotPass(seed, ground, bld, unbuilt, block(park), block(plaza), barrioObjects.props);
  objects.push(...barrioObjects.shops);
  const zone = zonePass(seed, ground, bld, gidOf);
  // Spawn: the sidewalk cell nearest the centre with no lane on it or its 4 neighbours.
  const road = (c, r) => c >= 0 && r >= 0 && c < W && r < H && !apron(c, r) && (ground[at(c, r)] === ASPHALT || ground[at(c, r)] === CROSSWALK) && !bld[at(c, r)];
  const lc = laneCells(buildLanes(W, H, road));
  let best = null;
  for (let r = 1; r < N - 1; r++) for (let c = 1; c < N - 1; c++) {
    if (ground[at(c, r)] !== SIDEWALK || bld[at(c, r)]) continue;
    if ([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => lc[at(c + dc, r + dr)])) continue;
    const d = Math.hypot(c - N / 2, r - N / 2);
    if (!best || d < best.d) best = { c, r, d };
  }

  if (!best) throw new Error(`makeCity(${seed}): no sidewalk cell free of lanes for the spawn`);
  const widen = (a, fill) => Array.from({ length: LW * H }, (_, i) => (i % LW < W ? a[Math.floor(i / LW) * W + (i % LW)] : fill));
  const land = widen(ground, TREES), built = widen(bld, 0), flipped = new Set([...aprons].map((i) => Math.floor(i / W) * LW + (i % W)));
  const hill = laderaPass(seed, land, built, flipped, Y.blocks, gidOf);
  return { ground: land, bld: built, flipped, cols, zcols, city: { shops: objects, houses: barrioObjects.houses, props: barrioObjects.props }, zone, hill,
    calles: Y.blocks.slice(0, -1).map((b, j) => ({ y: b.start + b.size + (j === 3 ? 2 : 1), h: j === 3 ? 3 : 2 })), lots, uses, park: block(park), plaza: block(plaza), spawn: best };
}

// The pieces on the canvas of today's map, before names.
export function composed(seed) {
  const pieces = drawPieces(seed);
  return { pieces, ...compose(pieces, seed, { mulberry32, object, int, str, placer, artBox, hit, smooth, nearRect, propBox: PROP_BOX, edge: 8 + 3 * 8 + 2 }) };
}

// the towers' pass over a composed city: changes ground, bld and woods in place
export const towersOn = (seed, ground, bld, chico, woods) => towers(seed, { ground, bld, cols: CANVAS.W, chico, woods }, { mulberry32, object, int, str, placer, artBox, hit, PROP_BOX });

// the avenues over a composed city, then the public buildings beside them; what stood in their way goes. Changes the grids in place;
// `more`: props of other passes that stay
export function avenuesOn(seed, { ground, bld, flipped, props: added, pieces, chico, uses }, more = []) {
  const { city, zone, hill } = pieces, width = CANVAS.W, before = ground.slice(), builtBefore = bld.slice(), works = [], { rect, put } = placer(() => 0, works);
  const tools = { width, object, int, str, rect, put, artBox, hit, nearRect, mulberry32, gidOf: (floors, style) => 8 + style * 8 + floors };
  const roads = pave({ ground, bld, flipped, props: added, pieces, chico }, tools), { gone } = roads;
  const publics = civic({ ground, bld, pieces, uses, ...roads }, { ...tools, gone });
  for (const list of [city.props, zone.props, hill.props, added]) clear(list, before, builtBefore, { ground, bld, width, artBox, hit }, works, gone);
  plant({ ground, bld, flipped, ...roads }, [...[...city.props, ...zone.props, ...hill.props, ...added].filter((o) => !gone.has(o)), ...more, ...works], seed, tools);
  return { roads, publics, works, gone };
}

// The numbers La Candelaria's own objects had with seed 7 before it was redrawn, but for the trees of the hills, its stalls and its barrio, which stayed.
const HELD = [[6559, 7791], [8177, 8184], [8212, 8219], [8225, 8480], [8992, 9005], [9062, 9062], [9075, 9075], [9078, 9078], [9080, 9081], [9083, 9083]];
const inQuarter = ({ type, x, y }) => { const [c, r, w, h] = QUARTER; return type !== "stall" && type !== "barrio" && x >= c * 32 && x < (c + w) * 32 && y >= r * 32 && y < (r + h) * 32; };

export function makeCity(seed = 7) {
  const laid = composed(seed), { pieces, chico, joins, ground: land, bld: built, flipped, props: added, lots, uses, park, plaza, spawn, way, alleyCells } = laid;
  const { city, zone, hill } = pieces, { W: width, H: height } = CANVAS;
  const quarter = candelaria({ ground: land, bld: built, flipped, props: added }, seed, { width, height, calles: callesOf(pieces.cols), mulberry32, object, int, str, placer, artBox, hit, propBox: PROP_BOX, gidOf: (floors, style) => 8 + style * 8 + floors });
  // before the avenues: a calle that comes down out of Chicó would leave a tower fewer places to choose from, and move it
  const high = towersOn(seed, land, built, chico, added);
  const { roads, publics, works, gone } = avenuesOn(seed, laid, high.props);
  // each new area's objects are numbered last; what made room for a later one leaves gaps
  const all = [...city.shops, ...city.houses, ...city.props, ...zone.houses, ...zone.props, ...hill.shops, ...hill.houses, ...hill.props, ...added, ...high.houses, ...high.props];
  const stays = (o) => !gone.has(o) && !quarter.gone.has(o);
  const shops = [...city.shops, ...hill.shops], houses = [...city.houses, ...zone.houses, ...hill.houses, ...high.houses], props = [...[...city.props, ...zone.props, ...hill.props, ...added].filter(stays), ...works, ...quarter.props, ...high.props];
  const winding = WINDING.map(([c, r, w, h]) => [c + chico[0], r + chico[1], w, h]), civics = [...quarter.civic, ...publics.objects];
  const named = nameCity({ width, height, ground: land, bld: built, flipped, shops, houses, props, lots, way, winding, alleyCells, chico, joins, quarter, avenues: roads, publics: publics.doors, propBox: PROP_BOX });
  shops.push(...quarter.shops); houses.push(...quarter.houses);
  const labels = [...named.signs, ...named.streets, ...named.doors], held_ = (o) => named.late.has(o);
  all.push(...labels.filter((o) => !held_(o)));
  all.forEach((o, i) => { o.id = i + 1; });
  // La Candelaria was redrawn when all had their numbers: whatever is outside it, and what stayed in it, keeps its own. Its new objects
  // take those of the old ones, then the next free ones, last of all.
  const held = HELD.flatMap(([a, b]) => Array.from({ length: b - a + 1 }, (_, i) => a + i)), taken = new Set(held), waiting = [];
  let next = all.length + 1;
  const number = (list) => { for (const o of list) if (inQuarter(o)) waiting.push(o); else { while (taken.has(next)) next++; o.id = next++; } };
  number([...quarter.shops, ...quarter.houses, ...quarter.props, ...works, ...civics, ...labels.filter(held_), ...named.barrios]);
  const layer = (id, name, data) => ({ id, name, type: "tilelayer", x: 0, y: 0, width, height, opacity: 1, visible: true, data });
  const group = (id, name, objects) => ({ id, name, type: "objectgroup", draworder: "topdown", x: 0, y: 0, opacity: 1, visible: true, objects });
  const tmj = {
    type: "map", version: "1.10", tiledversion: "1.10.2", orientation: "orthogonal", renderorder: "right-down", infinite: false,
    width, height, tilewidth: 32, tileheight: 32, nextlayerid: 10, nextobjectid: 0,
    properties: [{ name: "spawnCol", type: "int", value: spawn.c }, { name: "spawnRow", type: "int", value: spawn.r }, { name: "seed", type: "int", value: seed }, { name: "north", type: "string", value: "left" }],
    tilesets: [{ firstgid: 1, source: "city.tsj" }],
    layers: [layer(1, "ground", land.map((t, i) => t + 1 + (flipped.has(i) ? APRON : 0))), layer(2, "buildings", built), group(3, "shops", shops), group(4, "houses", houses), group(5, "props", [...props, ...named.signs]), group(6, "streets", named.streets), group(7, "doors", named.doors), group(9, "civic", civics), group(8, "barrios", named.barrios)],
  };
  // Same 40-tile set as the Bogotá map: tile ids and properties are copied verbatim.
  const base = JSON.parse(readFileSync(ROOT + "tools/maps/bogota_centro.tsj", "utf8"));
  const tsj = { ...base, name: "city", image: "city_tiles.png" };
  const [[x, y], [x1, y1]] = [0, -1].map((i) => quarter.squares[0].cells.at(i)).map((i) => [i % width, Math.floor(i / width)]); // the Plaza de Bolívar's frame
  const tools = { mulberry32, str, placer, artBox, hit, nearRect, propBox: PROP_BOX };
  const carts = stalls(seed, tmj, base.tiles, { heads: named.heads, park, plaza, uses, bolivar: { x, y, w: x1 - x + 1, h: y1 - y + 1 }, avenues: [roads.dorado, roads.trunk.y] }, tools);
  const add = (objects) => { number(objects); tmj.layers.find((l) => l.name === "props").objects.push(...objects); };
  add(carts);
  add(streetLamps(seed, tmj, base.tiles, named.heads, tools));
  add(parked(seed, tmj, base.tiles, { mulberry32, object, int, str }));
  const buses = transit(tmj, base.tiles, { ...roads, heads: named.heads }, { object, int, str, artBox, hit, propBox: PROP_BOX });
  for (const i of buses.cells) tmj.layers[0].data[i] = buses.id + 1;
  number(buses.objects);
  for (const o of waiting) o.id = held.shift() ?? next++;
  // last of all, San Cristóbal's crosswalks, stops and park: their numbers come after everybody's
  // `late` tells what was there before: the raw ground of the cells they changed, and what they took out of the props with its place there
  const passes = [], late = { cells: new Map(), gone: [] }, kit = { ...tools, object, int }, things = tmj.layers.find((l) => l.name === "props");
  for (const pass of [() => sancris(tmj, base.tiles, { heads: named.heads }, kit), () => barrioPark(seed, tmj, base.tiles, { heads: named.heads, mayo: roads.mayo }, kit)]) {
    const done = pass();
    for (const [i, id] of done.cells) { late.cells.set(i, tmj.layers[0].data[i]); tmj.layers[0].data[i] = id + 1; }
    if (done.gone) things.objects = things.objects.filter((o, i) => !done.gone.has(o.id) || !late.gone.push([i, o]));
    passes.push(done);
  }
  const [ring, green] = passes, grounds = [...ring.objects, ...green.objects];
  number(ring.stops); number(grounds);
  tmj.layers.push(group(tmj.nextlayerid++, "park", grounds), group(tmj.nextlayerid++, "transit", [...buses.objects, ...ring.stops]));
  // and Fontibón, after all of it. `west` tells what was there before, as `late` does
  const area = fontibon(seed, tmj, base.tiles, { roads }, { ...kit, gidOf: (floors, style) => 8 + style * 8 + floors }), west = { cells: new Map(), built: new Map(), gone: [], fresh: new Set(), cut: area.cut, area: area.area, junction: area.junction };
  const here = (name) => tmj.layers.find((l) => l.name === name), join = (list, name, first) => { number(list); for (const o of list) west.fresh.add(o); if (name) here(name).objects[first ? "unshift" : "push"](...list); };
  for (const [data, cells, was] of [[here("ground").data, area.cells, west.cells], [here("buildings").data, area.built, west.built]]) for (const [i, v] of cells) { was.set(i, data[i]); data[i] = v; }
  here("props").objects.find((o) => o.id === area.cut.id).height = area.cut.height;
  here("props").objects = here("props").objects.filter((o, i) => !area.gone.has(o.id) || !west.gone.push([i, o]));
  for (const name of ["houses", "doors", "shops", "civic", "streets"]) join(area.out[name], name);
  join(area.out.barrios, "barrios", true); // the first rect with a cell is its neighbourhood
  const own = group(tmj.nextlayerid++, "fontibon", []), more = (list) => { join(list); own.objects.push(...list); };
  tmj.layers.push(own);
  more(area.out.things);
  more(streetLamps(seed, tmj, base.tiles, area.heads, tools, area.area));
  more(parked(seed, tmj, base.tiles, { mulberry32, object, int, str }, { ...area.area, most: 6 }));
  // the very last: lamps where the finished city is still dark, in a layer of their own and with the numbers after all
  const lamps = streetLamps(seed, tmj, base.tiles, [...named.heads, ...area.heads], tools, "dark");
  for (const o of lamps) { while (taken.has(next)) next++; o.id = next++; }
  tmj.layers.push(group(tmj.nextlayerid++, "lamps", lamps));
  tmj.nextobjectid = next;
  return { tmj, tsj, lots, uses, park, plaza, moved: named.moved, chico, joins, quarter, avenues: roads, towers: high.sites, late, fontibon: west };
}

// "x,y" -> plate of every house and door, the content of tools/plates.json.
export const platesOf = (tmj) => Object.fromEntries(tmj.layers.filter((l) => l.name === "houses" || l.name === "doors")
  .flatMap((l) => l.objects).map((o) => [`${o.x},${o.y}`, o.properties.find((p) => p.name === "plate").value]));

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { tmj, tsj } = makeCity(7);
  // a plate already handed out never changes: people live there
  const platesFile = ROOT + "tools/plates.json", plates = platesOf(tmj);
  const old = existsSync(platesFile) ? JSON.parse(readFileSync(platesFile, "utf8")) : {};
  // La Candelaria was redrawn once, streets and all, and its people moved: only then, with this flag, were the plates inside it
  // handed out anew. Without it they are as frozen as the rest.
  const redrawn = (at) => { const [x, y] = at.split(",").map(Number); return process.argv.includes("--redraw-candelaria") && inQuarter({ x, y }); };
  for (const [at, plate] of Object.entries(old)) if (plates[at] !== plate && !redrawn(at)) throw new Error(`plate at ${at} would change: ${plate} -> ${plates[at]}`);
  writeFileSync(platesFile, JSON.stringify(plates, null, 1) + "\n");
  mkdirSync(ROOT + "game/assets", { recursive: true });
  writeFileSync(ROOT + "game/assets/city.tmj", JSON.stringify(tmj));
  writeFileSync(ROOT + "game/assets/city.tsj", JSON.stringify(tsj));
}
