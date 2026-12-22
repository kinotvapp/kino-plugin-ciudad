// Avenida Carrera 30, Avenida Primera de Mayo and the streets that come down to them: runs after compose() and changes only their
// strips. Own random stream. Plan: docs/superpowers/plans/2026-12-22-avenidas.md. Sides are the screen's ("n" = up).
import { CARRERA_30, CITY_AT, OLD } from "./layout.mjs";

const ASPHALT = 0, SIDEWALK = 1, GRASS = 2, CROSSWALK = 3, TREES = 6, LOT = 7;
const [CX, CY] = CITY_AT, CHICO_CALLES = [38, 126]; // CHICO_CALLES: columns of Chicó's two calles, from its left edge
export const TRUNK = { y: CARRERA_30[0] + 1, h: 5 }; // Carrera 30's road rows: cars, busway, median, busway, cars; a kerb lane on each side
// Primera de Mayo IS the right side of the city's ring, one cell wider: a second street beside it would leave no room for cars between their lights.
export const MAYO = { x: CX + OLD.CITY_W - 5, w: 3 };
const DOWN = [214, 267, 302]; // the ordinary calles that go down, by their columns with seed 7: another seed's nearest ones
const STATION = 8, OPEN = 6, PLANTED = 8; // cells of median: kept for a station beside a crosswalk of Carrera 30; free of solid things so that cars can pass a stopped one; between two such gaps

export function pave({ ground, bld, flipped, props, pieces, chico }, { width: W, rect, nearRect }) {
  const at = (c, r) => r * W + c, [zx, zy] = chico;
  const set = (c, r, id) => { ground[at(c, r)] = id; flipped.delete(at(c, r)); };
  const area = (x, y, w, h, id) => { for (let r = y; r < y + h; r++) for (let c = x; c < x + w; c++) set(c, r, id); };
  const apron = (c, r) => { ground[at(c, r)] = ASPHALT; flipped.add(at(c, r)); };
  const paved = (i) => ground[i] === ASPHALT || ground[i] === CROSSWALK, road = (c, r) => paved(at(c, r)) && !flipped.has(at(c, r));
  // the outer side of a 2x2 bend, as elsewhere: sx, sy point out of it
  const bend = (x, y, sx, sy) => { for (let k = -1; k <= 2; k++) { apron(sx < 0 ? x - 1 : x + 2, y + k); apron(x + k, sy < 0 ? y - 1 : y + 2); } };

  // calles of the city: [first column, width]
  const calles = pieces.cols.flatMap((a, i, all) => (a === "A" && all[i - 1] !== "A" && i > 4 && i < OLD.CITY_W - 5 ? [[CX + i, all[i + 2] === "A" ? 3 : 2]] : []));
  const dorado = calles.find(([, w]) => w === 3)[0], south = CY + OLD.SOUTH, chicoSouth = zy + OLD.SOUTH + OLD.CHICO_H - 2;
  const down = [...DOWN.map((x) => calles.filter(([, w]) => w === 2).reduce((a, b) => (Math.abs(b[0] - x) < Math.abs(a[0] - x) ? b : a))), [dorado, 3]].map(([x, w]) => ({ x, w, y: south }));
  for (const c of CHICO_CALLES) down.push({ x: zx + c, w: 2, y: chicoSouth });
  const { y: top, h: deep } = TRUNK, mid = top + 2, bottom = top + deep, x0 = zx + CHICO_CALLES[0], x1 = MAYO.x + MAYO.w, edge = down[2].x, low = bottom + 12;
  const stubs = []; // the carreras that end at the ring's right side, by their first row
  for (let r = CY + 5; r < south + 2; r++) if (road(MAYO.x - 3, r) && !road(MAYO.x - 3, r - 1)) { let h = 1; while (road(MAYO.x - 3, r + h)) h++; stubs.push([r, h]); }
  const first = stubs[0][0];

  // Primera de Mayo: the ring's right side with a column more, then on down. A bend works between streets 2 wide only (lanes.mjs:
  // wider ones get a U-turn there that jams), so the block above the first carrera keeps 2, in line with the lane that goes up.
  for (let r = CY + 3; r < bottom; r++) for (let c = MAYO.x; c < x1; c++) if (r > south + 1 || c === x1 - 1) set(c, r, r > south + 1 || !road(c - 1, r) ? ASPHALT : ground[at(c - 1, r)]);
  area(MAYO.x, CY + 5, 1, first - CY - 5, SIDEWALK);
  for (let c = x1; c < x1 + 2; c++) for (let r = CY + 1; r < bottom + 3; r++) set(c, r, road(c + 2, r) ? CROSSWALK : SIDEWALK); // CROSSWALK: a street of San Cristóbal's comes in
  area(MAYO.x - 2, south + 3, 2, bottom - south, SIDEWALK);
  for (const [y, h] of stubs) if (!road(x1 + 2, y)) for (let r = y - 1; r <= y + h; r++) apron(x1, r);
  bend(x1 - 2, CY + 3, 1, -1);
  // at both ends of the 3 wide part the crosswalk's middle cells carry the aprons' flip: no lane of the 2 wide one runs on into the median
  const stop = (r) => { for (const k of [r, r + 1]) { ground[at(MAYO.x + 1, k)] = CROSSWALK; flipped.add(at(MAYO.x + 1, k)); } };
  stop(first + 2);
  // the corner with Carrera 17 is a T now
  for (const r of [south - 2, south + 2]) area(MAYO.x, r, MAYO.w, 2, CROSSWALK);
  area(MAYO.x - 2, south, 2, 2, CROSSWALK); area(MAYO.x - 2, south + 2, 2, 1, SIDEWALK);

  // the calles, each from a street that was a T there and is a 4-way now: no left turns, so no apron
  for (const { x, w, y } of down) {
    const side = w === 3 ? 2 : 1;
    area(x - side, y + 2, w + 2 * side, top - y - 2, SIDEWALK);
    area(x, y + 2, w, top - y - 2, ASPHALT); area(x, y + 2, w, 2, CROSSWALK); area(x, top - 2, w, 2, CROSSWALK);
  }

  // Carrera 30, from the first of them to Primera de Mayo
  area(x0, top, x1 - x0, deep, ASPHALT);
  const free = (c, r) => ground[at(c, r)] === TREES || ground[at(c, r)] === GRASS;
  for (let c = x0 - 2; c < x1 + 2; c++) for (const r of [top - 3, top - 2, top - 1, bottom, bottom + 1, bottom + 2]) if (free(c, r)) set(c, r, SIDEWALK);
  const crossings = [...down, MAYO];
  for (const { x, w } of crossings) for (const c of [x - 2, x - 1, x + w, x + w + 1]) if (c > x0 && c < x1) for (let r = top; r < bottom; r++) set(c, r, r === mid ? SIDEWALK : CROSSWALK); // the refuge
  for (let r = top - 1; r <= bottom; r++) { apron(x1, r); apron(x0 - 1, r); }
  // Its lanes cannot turn a corner either: at both ends it stops at a T, and the street that goes on comes back up to it as the
  // next calle. That one has to cross it: buses never turn left at a light, so a T from below would leave lanes no bus gets to.
  const back = zx + CHICO_CALLES[1], blocks = [[x0, back], [edge, x1 - 2]], streets = blocks.flatMap(([a, b]) => [[a, bottom, 2, low + 2 - bottom], [b, bottom, 2, low + 2 - bottom], [a, low, b + 2 - a, 2]]);
  const isStreet = (c, r) => streets.some(([x, y, w, h]) => c >= x && c < x + w && r >= y && r < y + h);
  for (const [x, y, w, h] of streets) for (let r = y - 1; r <= y + h; r++) for (let c = x - 1; c <= x + w; c++) if (isStreet(c, r)) set(c, r, r < bottom + 2 ? CROSSWALK : ASPHALT); else if (free(c, r) || (r >= bottom && c > x0 - 2 && c < x1 && r < bottom + 3)) set(c, r, SIDEWALK);
  for (const [a, b] of blocks) { bend(a, low, -1, 1); bend(b, low, 1, 1); }
  for (const { x, w } of down) if (![edge, x0, back].includes(x)) for (let c = x - 1; c <= x + w; c++) apron(c, bottom);
  area(MAYO.x, top - 2, MAYO.w, 2, CROSSWALK); stop(top - 2);
  // where an apron took the only sidewalk, the lawn behind it takes over
  for (const i of [...flipped]) { const c = i % W, r = Math.floor(i / W); if (r >= top || (c > MAYO.x && r > CY)) for (let y = r - 1; y <= r + 1; y++) for (let x = c - 1; x <= c + 1; x++) if (free(x, y)) set(x, y, SIDEWALK); }
  // kerb lanes, 3 cells clear of the crosswalks
  const bays = [];
  for (const r of [top - 1, bottom]) for (let c = x0, from = -1; c <= MAYO.x; c++) {
    const near = crossings.some(({ x, w }) => c >= x - 5 && c < x + w + 5);
    if (!near) { set(c, r, LOT); if (from < 0) from = c; } else if (from >= 0) { bays.push({ x: from, y: r, w: c - from, h: 1 }); from = -1; }
  }
  for (const b of bays) {
    const q = { x: b.x * 32, y: b.y * 32, w: b.w * 32, h: 32 };
    rect("cover", q, [{ name: "surface", type: "string", value: "asphalt" }]);
    rect("stripe", { ...q, y: b.y < mid ? q.y + 30 : q.y, h: 2 }, []);
  }

  // The footpath that led round the city's corner is the avenue's sidewalk now. The two over the creek start on that sidewalk.
  const gone = new Set(), dots = (o) => o.polyline.slice(1).flatMap((q, i) => Array.from({ length: 17 }, (_, k) => [0, 1].map((j) => [o.x, o.y][j] + (o.polyline[i]["xy"[j]] * (16 - k) + q["xy"[j]] * k) / 16)));
  const under = (pts, radius) => new Set(pts.flatMap(([x, y]) => [-1, 0, 1].flatMap((dr) => [-1, 0, 1].map((dc) => [Math.floor(x / 32) + dc, Math.floor(y / 32) + dr]))
    .filter(([c, r]) => nearRect(x, y, { x: c * 32, y: r * 32, w: 32, h: 32 }) < radius).map(([c, r]) => at(c, r))));
  const over = pieces.hill.props.filter((o) => o.type === "path"), trodden = new Set();
  for (const o of over) {
    const half = o.properties[0].value / 2, starts = () => [...under([[o.x + o.polyline[0].x, o.y + o.polyline[0].y]], half)].some(paved);
    while (starts()) { const [, q] = o.polyline; o.x += q.x; o.y += q.y; o.polyline = o.polyline.slice(1).map((p) => ({ x: p.x - q.x, y: p.y - q.y })); }
    for (const i of under(dots(o), half)) trodden.add(i);
  }
  const link = props.find((o) => o.type === "path");
  gone.add(link);
  for (const i of under(dots(link), link.properties[0].value / 2)) if (ground[i] === GRASS && !trodden.has(i)) ground[i] = TREES;
  const patched = new Set([...pieces.hill.props, ...props].filter((o) => o.type === "patio").map((o) => at(o.x / 32, o.y / 32)));
  for (const i of trodden) if (ground[i] === SIDEWALK && !patched.has(i)) rect("patio", { x: (i % W) * 32, y: Math.floor(i / W) * 32, w: 32, h: 32 }, [{ name: "surface", type: "string", value: "sidewalk" }]);
  const joinsHill = []; for (let r = CY; r < south; r++) if (road(x1 + 2, r) && !road(x1 + 2, r - 1)) joinsHill.push(r); // the rows of the streets to San Cristóbal
  return { down, joinsHill, trunk: { x: x0, y: top, w: x1 - x0, h: deep }, mayo: { ...MAYO, y: first, h: bottom - first }, dorado, gone,
    foot: { edge, back, low } };
}

// What stands where something new is (its cells, and `works`, the new props) goes: `before` and `built` are the ground and buildings as compose() left them.
export function clear(list, before, built, { ground, bld, width: W, artBox, hit }, works, gone) {
  const art = works.filter((o) => o.point).map((o) => artBox(o.type, o.x, o.y));
  const changed = (i) => ground[i] !== before[i] || bld[i] !== built[i];
  for (const o of list) {
    if (o.polyline || gone.has(o) || !(o.point || o.type === "patio" || o.type === "wall")) continue;
    const b = o.point ? artBox(o.type, o.x, o.y) : o.type === "wall" ? { x: o.x, y: o.y, w: o.width, h: o.height } : { x: o.x, y: o.y, w: 1, h: 1 };
    if (o.point && !o.properties.some((p) => p.name === "z") && art.some((q) => hit(q, b))) gone.add(o);
    if (o.type === "patio" && ground[Math.floor(o.y / 32) * W + Math.floor(o.x / 32)] === SIDEWALK) continue;
    for (let r = Math.floor(b.y / 32); r * 32 < b.y + b.h; r++) for (let c = Math.floor(b.x / 32); c * 32 < b.x + b.w; c++) if (changed(r * W + c)) gone.add(o);
  }
}

// Green medians, and trees and lamps along both sides: solid things only where nobody walks and no car needs to pass.
export function plant({ ground, bld, flipped, down, trunk, mayo }, standing, seed, { width: W, mulberry32, rect, put, artBox, hit }) {
  const rnd = mulberry32(seed + 9000), at = (c, r) => r * W + c, pick = (...a) => a[Math.floor(rnd() * a.length)];
  const road = (c, r) => (ground[at(c, r)] === ASPHALT || ground[at(c, r)] === CROSSWALK) && !flipped.has(at(c, r)) && !bld[at(c, r)];
  const art = standing.filter((o) => o.point).map((o) => artBox(o.type, o.x, o.y));
  for (const o of standing) if (o.type === "stream") for (const q of o.polyline) art.push({ x: o.x + q.x - 40, y: o.y + q.y - 40, w: 80, h: 80 });
  const add = (type, x, y, ok) => {
    const b = artBox(type, x, y);
    if (art.some((q) => hit(q, b))) return;
    for (let r = Math.floor(b.y / 32); r * 32 < b.y + b.h; r++) for (let c = Math.floor(b.x / 32); c * 32 < b.x + b.w; c++) if (!ok(c, r)) return;
    art.push(b); put(type, x, y);
  };
  const dorado = down.find((s) => s.w === 3), last = trunk.y - 1;
  const lines = [ // [flat, median, from, to, first cells kept at a crosswalk]
    [true, trunk.y + 2, trunk.x, trunk.x + trunk.w - 1, STATION], [false, mayo.x + 1, mayo.y, last, 0], [false, dorado.x + 1, dorado.y + 2, last, 0],
  ];
  for (const [flat, m, from, to, kept] of lines) {
    const cell = (k, d = 0) => (flat ? [k, m + d] : [m + d, k]), half = flat ? 2 : 1;
    const green = (k) => ground[at(...cell(k))] === ASPHALT && !road(...cell(k, -half - 1)) && !road(...cell(k, half + 1));
    for (let k = from; k <= to; k++) {
      if (!green(k)) continue;
      let n = 1; while (k + n <= to && green(k + n)) n++;
      const [c, r] = cell(k), b = { x: c * 32, y: r * 32, w: flat ? n * 32 : 32, h: flat ? 32 : n * 32 };
      rect("cover", b, [{ name: "surface", type: "string", value: "grass" }]);
      const inside = (i, j) => (flat ? j >= r - 1 && j <= r + 1 && i >= k && i < k + n : i >= c - 1 && i <= c + 1 && j >= k && j < k + n);
      const free = n - 2 * kept, solidTo = free >= PLANTED + 2 * OPEN ? free : free - OPEN; // a short block keeps one gap
      for (let i = 0; i < free; i++) {
        const [x, y] = cell(k + kept + i), px = x * 32 + 16, py = y * 32 + 16, p = i % (PLANTED + OPEN);
        const solid = i < solidTo && p < PLANTED;
        if (solid && p === 1) add("lamp", px, py - 8, inside);
        else if (solid && p % 2) add(pick("palm", "palm", "tree-small"), px, py, inside);
        else if (rnd() < 0.55) add("bush", px, py, inside);
      }
      k += n;
    }
  }
  // beside the sidewalks, on the lawn only; dir: which way the lawn goes on
  const lawn = (c, r) => ground[at(c, r)] === TREES && !bld[at(c, r)];
  const row = (flat, line, dir, from, to) => {
    for (let k = from + 3, i = 0; k < to; k += 5, i++) {
      const type = i % 2 ? "lamp" : pick("tree-small", "tree-small", "pine", "palm"), b = artBox(type, 0, 0), edge = line * 32 + (dir < 0 ? 32 : 0), out = dir * (Math.ceil((flat ? b.h : b.w) / 2) + 1);
      add(type, flat ? k * 32 + 16 : edge + out, flat ? edge + out : k * 32 + 16, lawn);
    }
  };
  const end = trunk.y - 4;
  row(true, end, -1, trunk.x, trunk.x + trunk.w); row(true, trunk.y + trunk.h + 3, 1, trunk.x, trunk.x + trunk.w);
  row(false, dorado.x - 3, -1, dorado.y + 4, end); row(false, dorado.x + 5, 1, dorado.y + 4, end);
  row(false, mayo.x - 3, -1, dorado.y + 4, end); row(false, mayo.x + mayo.w + 2, 1, mayo.y, trunk.y + trunk.h);
}
