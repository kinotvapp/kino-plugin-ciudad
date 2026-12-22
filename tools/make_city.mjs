// Generates our own 168x112 city (the 112x112 centre plus a barrio of houses east of it): game/assets/city.tmj + city.tsj. Run: node tools/make_city.mjs
// Ground ids: 0 asphalt, 1 sidewalk, 2 grass, 3 crosswalk, 5 plaza, 6 trees, 7 lot. Building gid = 8 + style * 8 + floors (tile id + 1, firstgid 1).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL, fileURLToPath } from "node:url";
import { buildLanes, laneCells } from "../game/lanes.mjs";

const N = 112, W = 168; // N rows, also the old centre's width; W columns
const CUT = 109; // the centre keeps columns 0..108 of its old axis (its east ring road is now a street)
const BARRIO = [15, 15, 14]; // block interior widths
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
  swing: prop(50, 36), goal: prop(56, 36),
};
const artBox = (type, x, y) => ({ x: x - PROP_BOX[type].w / 2, y: y - PROP_BOX[type].h / 2, w: PROP_BOX[type].w, h: PROP_BOX[type].h });
const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
const GATE = 24, CORRIDOR = 22; // wall gap, and the strip along the patio divider that solid props leave free for Kino

// The barrio east of the centre: house blocks and one park. Own random stream, so the centre stays as it was.
function barrioPass(seed, ground, bld, blocksX, blocksY, gidOf) {
  const rnd = mulberry32(seed + 2000), int_ = (n) => Math.floor(rnd() * n);
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = int_(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const houses = [], props = [], rows = []; // rows: each block side's houses, for the shop corners
  const rect = (type, { x, y, w, h }, properties) => object(props, type, x, y, w, h, properties);
  const put = (type, x, y, extra = []) => {
    const n = PROP_BOX[type].variants;
    object(props, type, x, y, 0, 0, n > 1 ? [int("variant", int_(n)), ...extra] : extra, { point: true });
  };
  // Places a ground prop if its art box is clear of `taken` (walls, earlier props).
  const tryPut = (taken, type, x, y) => {
    const box = artBox(type, x, y);
    if (taken.some((t) => hit(t, box))) return false;
    taken.push(box); put(type, x, y); return true;
  };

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

export function makeCity(seed = 7) {
  const rnd = mulberry32(seed);
  const X = axis(rnd, 6, 12, 16, 2), Y = axis(rnd, 8, 8, 12, 3);
  const ground = new Array(W * N).fill(SIDEWALK), bld = new Array(W * N).fill(0);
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

  for (let r = 0; r < N; r++) for (let c = 0; c < W; c++) {
    const a = cols[c], b = Y.cls[r];
    if (a === "R" || b === "R") bld[at(c, r)] = gidOf(2, 3);
    else if (a === "E" || b === "E") continue;
    else if (a === "A" || b === "A") ground[at(c, r)] = ASPHALT;
  }
  // Crosswalks: the 2 asphalt cells before each junction on every approach.
  // A ring-road cell next to the perpendicular ring road is a bend (no light, cars never stop): no crosswalk there.
  const ringOf = (len) => (i) => i === 3 || i === 4 || i === len - 5 || i === len - 4, ringC = ringOf(W), ringR = ringOf(N);
  const near = (cls, i, skip) => { for (const d of [1, 2]) for (const j of [i - d, i + d]) if (cls[j] === "A" && !skip?.(j)) return true; return false; };
  for (let r = 0; r < N; r++) for (let c = 0; c < W; c++) {
    if (ground[at(c, r)] !== ASPHALT) continue;
    if (cols[c] === "A" && Y.cls[r] !== "A" && near(Y.cls, r, ringC(c) ? ringR : null)) ground[at(c, r)] = CROSSWALK;
    else if (Y.cls[r] === "A" && cols[c] !== "A" && near(cols, c, ringR(r) ? ringC : null)) ground[at(c, r)] = CROSSWALK;
  }

  // Aprons: at the 4 ring-road bends, and where a street meets the ring (a T: its left turns use the outer lane), the inner
  // edge-sidewalk cells beside it become asphalt (drawn flipped, so buildLanes' laneRoad skips them): a long body turning in
  // the outermost lane overhangs the road edge by up to ~21 u. A T's apron runs one cell past the street on each side.
  const APRON = 0x80000000, span = (i, len) => (i >= 2 && i <= 5) || (i >= len - 6 && i <= len - 3), edgeIn = (i, len) => i === 2 || i === len - 3;
  const street = (cls, i, ring) => [i - 1, i, i + 1].some((j) => cls[j] === "A" && !ring(j));
  const apron = (c, r) => (edgeIn(c, W) && (span(r, N) || street(Y.cls, r, ringR))) || (edgeIn(r, N) && (span(c, W) || street(cols, c, ringC)));
  for (let r = 0; r < N; r++) for (let c = 0; c < W; c++) if (apron(c, r)) ground[at(c, r)] = ASPHALT;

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
  objects.push(...barrioObjects.shops);
  [...objects, ...barrioObjects.houses, ...barrioObjects.props].forEach((o, i) => { o.id = i + 1; });

  // Spawn: the sidewalk cell nearest the centre with no lane on it or its 4 neighbours.
  const road = (c, r) => c >= 0 && r >= 0 && c < W && r < N && !apron(c, r) && (ground[at(c, r)] === ASPHALT || ground[at(c, r)] === CROSSWALK) && !bld[at(c, r)];
  const lc = laneCells(buildLanes(W, N, road));
  let best = null;
  for (let r = 1; r < N - 1; r++) for (let c = 1; c < N - 1; c++) {
    if (ground[at(c, r)] !== SIDEWALK || bld[at(c, r)]) continue;
    if ([[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => lc[at(c + dc, r + dr)])) continue;
    const d = Math.hypot(c - N / 2, r - N / 2);
    if (!best || d < best.d) best = { c, r, d };
  }

  if (!best) throw new Error(`makeCity(${seed}): no sidewalk cell free of lanes for the spawn`);
  const layer = (id, name, data) => ({ id, name, type: "tilelayer", x: 0, y: 0, width: W, height: N, opacity: 1, visible: true, data });
  const group = (id, name, objects) => ({ id, name, type: "objectgroup", draworder: "topdown", x: 0, y: 0, opacity: 1, visible: true, objects });
  const tmj = {
    type: "map", version: "1.10", tiledversion: "1.10.2", orientation: "orthogonal", renderorder: "right-down", infinite: false,
    width: W, height: N, tilewidth: 32, tileheight: 32, nextlayerid: 6, nextobjectid: objects.length + barrioObjects.houses.length + barrioObjects.props.length + 1,
    properties: [{ name: "spawnCol", type: "int", value: best.c }, { name: "spawnRow", type: "int", value: best.r }, { name: "seed", type: "int", value: seed }],
    tilesets: [{ firstgid: 1, source: "city.tsj" }],
    layers: [layer(1, "ground", ground.map((t, i) => t + 1 + (apron(i % W, (i / W) | 0) ? APRON : 0))), layer(2, "buildings", bld), group(3, "shops", objects), group(4, "houses", barrioObjects.houses), group(5, "props", barrioObjects.props)],
  };
  // Same 40-tile set as the Bogotá map: tile ids and properties are copied verbatim.
  const base = JSON.parse(readFileSync(ROOT + "tools/maps/bogota_centro.tsj", "utf8"));
  const tsj = { ...base, name: "city", image: "city_tiles.png" };
  return { tmj, tsj, lots };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { tmj, tsj } = makeCity(7);
  mkdirSync(ROOT + "game/assets", { recursive: true });
  writeFileSync(ROOT + "game/assets/city.tmj", JSON.stringify(tmj));
  writeFileSync(ROOT + "game/assets/city.tsj", JSON.stringify(tsj));
}
