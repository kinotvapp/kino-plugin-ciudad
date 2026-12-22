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
  swing: prop(50, 36), goal: prop(56, 36), "goal-back": prop(56, 36), ball: prop(8, 8),
  fountain: prop(72, 74, 1, [-36, -23, 72, 60]), statue: prop(44, 70, 2, [-22, 0, 44, 35]), cart: prop(34, 44, 3, [-17, 0, 34, 22]),
  parasol: prop(46, 51, 3, [-13, 0, 26, 22]), pigeons: prop(24, 20), gym: prop(24, 30, 2, [-12, 0, 24, 15]), mixer: prop(42, 42, 1, true),
  lettuce: prop(11, 11, 2), dog: prop(18, 11, 3), cat: prop(11, 12, 3), moto: prop(16, 25, 3, true), car: prop(26, 48, 5, true),
  lamp: prop(28, 44, 1, [2, 14, 12, 8]),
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
  const unbuilt = empty.filter((l) => { for (let r = l.y; r < l.y + l.h; r++) for (let c = l.x; c < l.x + l.w; c++) if (bld[at(c, r)]) return false; return true; }) // gas stations have a kiosk
    .map((l) => ({ ...l, faces: facesOf(ground, bld, l), ground: ground[at(l.x, l.y)] }));
  const block = ([i, j]) => ({ x: X.blocks[i].start, y: Y.blocks[j].start, w: X.blocks[i].size, h: Y.blocks[j].size });
  const uses = lotPass(seed, ground, bld, unbuilt, block(park), block(plaza), barrioObjects.props);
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
  return { tmj, tsj, lots, uses, park: block(park), plaza: block(plaza) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { tmj, tsj } = makeCity(7);
  mkdirSync(ROOT + "game/assets", { recursive: true });
  writeFileSync(ROOT + "game/assets/city.tmj", JSON.stringify(tmj));
  writeFileSync(ROOT + "game/assets/city.tsj", JSON.stringify(tsj));
}
