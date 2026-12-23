import { PETS, PEOPLE_ROWS, UNIFORMS } from "../game/looks.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { createHash } from "node:crypto";
import { VEHICLES, LIGHTS, SHEET, KINO_FIGHT, PIGEON, MOODS, EFFECTS, BUSES } from "../game/vehicles.mjs";

test("nine vehicles, unique ids, articulated bus not cut", () => {
  assert.equal(VEHICLES.length, 9);
  assert.equal(new Set(VEHICLES.map((v) => v.id)).size, 9);
  assert.ok(!VEHICLES.some((v) => v.id.includes("articulated")));
  assert.deepEqual(SHEET, { w: 1024, h: 1024, cols: 16, rows: 16 });
});

test("uv rects stay in the vehicle area and never overlap", () => {
  for (const v of VEHICLES) {
    assert.ok(["car", "moto", "heavy"].includes(v.kind), v.id);
    assert.ok(v.u0 >= 320 / 1024 && v.u1 <= 1 && v.u0 < v.u1, v.id);
    assert.ok(v.v0 >= 0 && v.v1 <= 192 / 1024 && v.v0 < v.v1, v.id);
    assert.ok(v.weight > 0, v.id);
  }
  for (const a of VEHICLES) for (const b of VEHICLES) {
    if (a === b) continue;
    assert.ok(a.u1 <= b.u0 || b.u1 <= a.u0 || a.v1 <= b.v0 || b.v1 <= a.v0, `${a.id} overlaps ${b.id}`);
  }
});

test("sizes in world units", () => {
  for (const v of VEHICLES) assert.ok(v.length > v.width && v.width <= 30, v.id);
  const taxi = VEHICLES.find((v) => v.id === "taxi");
  assert.ok(Math.abs(taxi.length - 48) <= 0.5);
});

test("sheet.png is 1024x1024", () => {
  const b = readFileSync(new URL("../game/sprites/sheet.png", import.meta.url));
  assert.equal(b.readUInt32BE(16), 1024);
  assert.equal(b.readUInt32BE(20), 1024);
});

test("light uv rects: three states each, inside the sheet, clear of vehicles and Kino", () => {
  const rects = [...LIGHTS.head, ...LIGHTS.bar, ...LIGHTS.pole, ...LIGHTS.arrowHead, ...LIGHTS.arrowBar];
  assert.equal(LIGHTS.arrowHead.length, 2);
  assert.equal(LIGHTS.arrowBar.length, 2);
  assert.equal(LIGHTS.pole.length, 1);
  assert.equal(LIGHTS.head.length, 3);
  assert.equal(LIGHTS.bar.length, 3);
  const kino = { u0: 0, v0: 0, u1: 320 / 1024, v1: 1 };
  for (const r of rects) assert.ok(r.u0 >= 0 && r.u1 <= 1 && r.v0 >= 0 && r.v1 <= 1 && r.u0 < r.u1 && r.v0 < r.v1);
  const apart = (a, b) => a.u1 <= b.u0 || b.u1 <= a.u0 || a.v1 <= b.v0 || b.v1 <= a.v0;
  for (const [i, a] of rects.entries()) {
    for (const b of [...VEHICLES, kino]) assert.ok(apart(a, b), "light overlaps a sprite");
    for (const b of rects.slice(i + 1)) assert.ok(apart(a, b), "lights overlap");
  }
});

// Pixels of an 8-bit PNG, palette (people.png) or truecolour with alpha (sheet.png).
function decode(name) {
  const b = readFileSync(new URL(`../game/sprites/${name}`, import.meta.url));
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20), idat = [];
  assert.ok(b[24] === 8 && (b[25] === 3 || b[25] === 6), `${name} is not an 8-bit palette or RGBA PNG`);
  const n = b[25] === 6 ? 4 : 1, row = w * n;
  let trns = [], plte;
  for (let o = 8; o < b.length; o += 12 + b.readUInt32BE(o)) {
    const type = b.toString("latin1", o + 4, o + 8), data = b.subarray(o + 8, o + 8 + b.readUInt32BE(o));
    if (type === "IDAT") idat.push(data);
    if (type === "tRNS") trns = data;
    if (type === "PLTE") plte = data;
  }
  const raw = inflateSync(Buffer.concat(idat)), px = Buffer.alloc(row * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const a = x >= n ? px[y * row + x - n] : 0, u = y ? px[(y - 1) * row + x] : 0, c = x >= n && y ? px[(y - 1) * row + x - n] : 0;
      const p = a + u - c, pa = Math.abs(p - a), pu = Math.abs(p - u), pc = Math.abs(p - c);
      const pred = [0, a, u, (a + u) >> 1, pa <= pu && pa <= pc ? a : pu <= pc ? u : c][f];
      px[y * row + x] = raw[y * (row + 1) + 1 + x] + pred;
    }
  }
  if (n === 4) return { w, h, px, at: (x, y) => px[y * row + x * 4 + 3], rgb: (x, y) => px.subarray(y * row + x * 4, y * row + x * 4 + 3) };
  return { w, h, at: (x, y) => trns[px[y * w + x]] ?? 255, rgb: (x, y) => plte.subarray(px[y * w + x] * 3, px[y * w + x] * 3 + 3) };
}

// A 64 px cell: filled, off the borders, lowest pixel on the feet line (y 60).
function assertCell(img, cx, cy, label) {
  let top = 64, bottom = -1, left = 64, right = -1;
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    if (img.at(cx * 64 + x, cy * 64 + y) < 128) continue;
    top = Math.min(top, y); bottom = Math.max(bottom, y); left = Math.min(left, x); right = Math.max(right, x);
  }
  assert.ok(bottom >= 0, `${label} is empty`);
  assert.ok(Math.abs(bottom + 1 - 60) <= 1, `${label} feet at ${bottom + 1}`);
  assert.ok(top > 0 && left > 0 && right < 63, `${label} touches a border`);
}

test("Kino's 40 fight cells are drawn in the free area of the sheet", () => {
  const { dx, ...at } = KINO_FIGHT;
  assert.deepEqual(at, { col: 5, row: 4, cols: 11 });
  assert.equal(dx.length, 40);
  assert.ok(dx.every(Number.isInteger));
  const img = decode("sheet.png");
  for (let i = 0; i < 40; i++) assertCell(img, 5 + (i % 11), 4 + Math.floor(i / 11), `Kino fight cell ${i}`);
});

test("people.png holds the citizens' fight cells from 608", () => {
  const img = decode("people.png");
  assert.deepEqual([img.w, img.h], [2048, PEOPLE_ROWS * 64]);
  for (let i = 608; i < 608 + 60 * 10; i++) assertCell(img, i % 32, Math.floor(i / 32), `people cell ${i}`);
});

// Middle of what stands on the ground in a cell: the opaque span of the figure's bottom tenth (both feet, or the one
// standing foot of the kick and the hurt). Measured on the drawing, the same thing cut_kino.py aligns.
function feetMiddle(img, cx, cy) {
  const rows = [];
  for (let y = 0; y < 64; y++) {
    const xs = [];
    for (let x = 0; x < 64; x++) if (img.at(cx * 64 + x, cy * 64 + y) >= 128) xs.push(x);
    if (xs.length) rows.push({ y, xs });
  }
  const top = rows[0].y, end = rows.at(-1).y + 1;
  const xs = rows.filter((r) => r.y >= end - Math.max(2, Math.floor((end - top) / 10))).flatMap((r) => r.xs);
  return (Math.min(...xs) + Math.max(...xs) + 1) / 2;
}

function sameCell(img, ax, ay, bx, by) {
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    if ((img.at(ax * 64 + x, ay * 64 + y) >= 128) !== (img.at(bx * 64 + x, by * 64 + y) >= 128)) return false;
  }
  return true;
}

test("Kino keeps his feet where they were when he fights", () => {
  const img = decode("sheet.png");
  for (let dir = 0; dir < 8; dir++) {
    const idle = feetMiddle(img, 0, dir);
    // A direction without fight art shows its walking frames (guard = idle): they stand where walking draws them, although
    // the step frames lift a foot, so they take no dx.
    const walking = sameCell(img, 0, dir, 5 + ((dir * 5) % 11), 4 + Math.floor((dir * 5) / 11));
    for (let k = 0; k < 4; k++) { // guard, punch, kick, hurt
      const i = dir * 5 + k;
      if (walking) { assert.equal(KINO_FIGHT.dx[i], 0, `dir ${dir} pose ${k}`); continue; }
      const got = feetMiddle(img, 5 + (i % 11), 4 + Math.floor(i / 11)) + KINO_FIGHT.dx[i];
      assert.ok(Math.abs(got - idle) <= 1, `dir ${dir} pose ${k}: feet at ${got}, idle ${idle}`);
    }
  }
});

test("six 32 px pigeon cells after Kino's fight cells, filled and off their borders", () => {
  assert.equal(PIGEON.length, 6);
  const img = decode("sheet.png");
  PIGEON.forEach((r, i) => {
    const x0 = r.u0 * 1024, y0 = r.v0 * 1024;
    assert.deepEqual([x0, y0, r.u1 * 1024, r.v1 * 1024], [768 + i * 32, 448, 800 + i * 32, 480], `cell ${i}`);
    let n = 0;
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      if (img.at(x0 + x, y0 + y) < 128) continue;
      n++;
      assert.ok(x > 0 && x < 31 && y > 0 && y < 31, `cell ${i} touches a border`);
    }
    assert.ok(n > 80, `cell ${i} has ${n} pixels`);
  });
});

test("pigeons: feet on one line on the ground, the body still between the wing cells", () => {
  const img = decode("sheet.png");
  const look = (i) => {
    let bottom = 0, n = 0, sx = 0, sy = 0;
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const px = 768 + i * 32 + x, py = 448 + y;
      if (img.at(px, py) < 128) continue;
      bottom = Math.max(bottom, y + 1);
      const [r, g, b] = img.rgb(px, py);
      if (r > 130 && r - b > 80 && g < r - 20) { n++; sx += x; sy += y; }
    }
    return { bottom, orange: [sx / n, sy / n] };
  };
  for (const i of [0, 1, 2]) assert.equal(look(i).bottom, 30, `cell ${i}`);
  const [up, level, down] = [3, 4, 5].map((i) => look(i).orange); // the beak: the only orange in the air
  for (const b of [level, down]) assert.ok(Math.hypot(b[0] - up[0], b[1] - up[1]) <= 1.2, `beak moved: ${up} -> ${b}`);
});

test("the eight signs: 32x38 cells with a gutter in the block at x 896, y 0, filled and off their borders", () => {
  assert.deepEqual(Object.keys(MOODS), ["sad", "angry", "scared", "happy", "love", "surprise", "sleepy", "talking"]);
  const img = decode("sheet.png"), cells = Object.values(MOODS);
  for (const [i, r] of cells.entries()) {
    assert.deepEqual([r.w, r.h], [32, 38]);
    assert.ok(r.x >= 896 && r.x + r.w <= 1024 && r.y >= 0 && r.y + r.h <= 224, `cell ${i} outside the block`);
    assert.ok(cells.every((o) => o === r || Math.abs(o.x - r.x) > r.w || Math.abs(o.y - r.y) > r.h), `cell ${i} has no gutter`);
    let n = 0;
    for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) {
      if (img.at(r.x + x, r.y + y) < 128) continue;
      n++;
      assert.ok(x > 0 && x < 31 && y > 0 && y < 37, `cell ${i} touches a border`);
    }
    assert.ok(n > 500, `cell ${i} has ${n} pixels`);
  }
});

test("dogs and cats: five coats each, eleven cells a coat, in people.png after the fight cells", () => {
  assert.deepEqual(Object.keys(PETS.dog), ["brown", "black", "spotted", "golden", "grey"]);
  assert.deepEqual(Object.keys(PETS.cat), ["grey", "orange", "black", "spotted", "siamese"]);
  const img = decode("people.png"), used = new Set();
  for (const [kind, coats] of Object.entries(PETS)) for (const [name, first] of Object.entries(coats)) for (let k = 0; k < 11; k++) {
    const i = first + k;
    assert.ok(i >= 1216 && i < 1344, `${kind} ${name} ${k} at ${i}`);
    used.add(i);
    assertCell(img, i % 32, Math.floor(i / 32), `${kind} ${name} ${k}`);
  }
  assert.equal(used.size, 110);
});

test("dogs and cats: the body keeps its place as the legs move", () => {
  const img = decode("people.png");
  const upper = (i) => { // the pixels of the top 60 % of the figure in cell i
    const at = (x, y) => img.at((i % 32) * 64 + x, Math.floor(i / 32) * 64 + y) >= 128, solid = [];
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) if (at(x, y)) solid.push([x, y]);
    const top = solid[0][1], end = solid.at(-1)[1] + 1;
    return solid.filter(([, y]) => y < top + (end - top) * 0.6);
  };
  for (const coats of Object.values(PETS)) for (const first of Object.values(coats)) for (const view of [0, 4, 8]) {
    const stand = new Set(upper(first + view).map(([x, y]) => y * 64 + x));
    for (const step of [1, 2]) {
      const px = upper(first + view + step);
      const overlap = (s) => px.filter(([x, y]) => stand.has(y * 64 + x + s)).length;
      const best = [-4, -3, -2, -1, 0, 1, 2, 3, 4].reduce((a, b) => (overlap(b) > overlap(a) ? b : a), 0);
      assert.ok(Math.abs(best) <= 1, `cell ${first + view + step}: ${best} px aside`);
    }
  }
});

test("people.png holds the police's cells: filled, feet on the line, off the borders", () => {
  const img = decode("people.png"), cells = new Set(UNIFORMS.flatMap((u) => [...u.duty, ...u.fight]));
  for (const i of cells) assertCell(img, i % 32, Math.floor(i / 32), `police cell ${i}`);
});

// The lower half: every new picture as { name, x0, y0, x1, y1 (sheet px), of (its vehicle), ...fields }.
const STATES = ["open", "dented", "dentedOpen", "empty", "fallen", "kino"];
const px = (r) => ({ x0: Math.round(r.u0 * 1024), y0: Math.round(r.v0 * 1024), x1: Math.round(r.u1 * 1024), y1: Math.round(r.v1 * 1024) });
const PIECES = [
  ...VEHICLES.flatMap((v) => STATES.filter((s) => v[s]).map((s) => ({ name: `${v.id} ${s}`, state: s, of: v, ...v[s], ...px(v[s]) }))),
  ...Object.entries({ ...EFFECTS, ...BUSES }).map(([name, r]) => ({ name, ...r, ...px(r) })),
];
const CARS = ["taxi", "sedan-red", "sedan-blue", "sedan-silver", "suv-black", "police"];

// Kino's own cells (tools/cut_kino.py redraws them; the tests of his size and feet are above) are left out.
test("the upper half, Kino apart, is what it was before the sheet grew, to the pixel", () => {
  const { px } = decode("sheet.png"); // hidden pixels were and are transparent black
  const cells = Array.from({ length: 40 }, (_, i) => [[i % 5, i / 5 | 0], [5 + (i % 11), 4 + Math.floor(i / 11)]]).flat();
  for (const [cx, cy] of cells) for (let y = cy * 64; y < cy * 64 + 64; y++) px.fill(0, (y * 1024 + cx * 64) * 4, (y * 1024 + cx * 64 + 64) * 4);
  assert.equal(createHash("sha256").update(px.subarray(0, 1024 * 512 * 4)).digest("hex"), "8e469404b560349e35731712127468fff87dfca95df477f471441d8383497ff9");
});

test("which vehicle has which states, and the effects and buses", () => {
  for (const v of VEHICLES) {
    const want = CARS.includes(v.id) ? ["open", "dented", "dentedOpen"] : { "delivery-truck": ["open", "dented"], motorbike: ["empty", "fallen", "kino"] }[v.id] ?? [];
    assert.deepEqual(STATES.filter((s) => v[s]), want, v.id);
  }
  assert.deepEqual(Object.keys(EFFECTS), ["smoke", "smokeBig", "glass", "star"]);
  assert.deepEqual(Object.keys(BUSES), ["front", "rear", "bellows", "feeder"]);
});

test("new pictures: in the lower half, 4 px free around each, tight to the art, nothing drawn outside them", () => {
  const img = decode("sheet.png"), inside = new Uint8Array(1024 * 512);
  for (const [i, p] of PIECES.entries()) {
    assert.ok(p.x0 >= 4 && p.x1 <= 1020 && p.y0 >= 516 && p.y1 <= 1020, `${p.name} too near an edge`);
    for (const o of PIECES.slice(i + 1)) {
      assert.ok(Math.max(p.x0 - o.x1, o.x0 - p.x1, p.y0 - o.y1, o.y0 - p.y1) >= 4, `${p.name} and ${o.name} too close`);
    }
    let l = p.x1, r = 0, t = p.y1, b = 0;
    for (let y = p.y0; y < p.y1; y++) for (let x = p.x0; x < p.x1; x++) {
      inside[(y - 512) * 1024 + x] = 1;
      if (img.at(x, y) >= 128) { l = Math.min(l, x); r = Math.max(r, x + 1); t = Math.min(t, y); b = Math.max(b, y + 1); }
    }
    // The open and dented ones keep the everyday picture's frame, which the art may miss by a pixel or two; the star's
    // points thin out to nothing in the last one.
    const slack = ["open", "dented", "dentedOpen"].includes(p.state) ? 2 : p.name === "star" ? 1 : 0;
    assert.ok(Math.max(l - p.x0, p.x1 - r, t - p.y0, p.y1 - b) <= slack, `${p.name}: art ${[l, t, r, b]} in ${[p.x0, p.y0, p.x1, p.y1]}`);
  }
  for (let i = 0; i < inside.length; i++) if (!inside[i]) assert.equal(img.at(i % 1024, 512 + (i >> 10)), 0, `stray pixel at ${i % 1024}, ${512 + (i >> 10)}`);
});

test("new pictures: world sizes in the drawing's proportions", () => {
  for (const p of PIECES) {
    const length = p.h ?? p.length ?? p.of.length, width = p.w ?? p.width;
    if (p.of?.id === "delivery-truck") continue; // squeezed like the everyday one; the next test holds it to that
    assert.ok(Math.abs(width / length / ((p.x1 - p.x0) / (p.y1 - p.y0)) - 1) < 0.03, `${p.name}: ${width} x ${length}`);
  }
  for (const b of Object.values(BUSES)) assert.equal(b.width, 28);
  assert.ok(BUSES.front.length > BUSES.feeder.length && BUSES.feeder.length > BUSES.bellows.length);
  assert.ok(!VEHICLES.some((v) => v.id in BUSES), "traffic would spawn them");
  const moto = VEHICLES.find((v) => v.id === "motorbike"), { length, width } = moto.fallen;
  assert.ok(Math.hypot(length, width) > moto.length && Math.max(length, width) < moto.length, "the lying bike is as long as the standing one");
});

test("open and dented vehicles: the body stays where it is, and only the door sticks out, on the left", () => {
  const img = decode("sheet.png");
  for (const p of PIECES.filter((q) => ["open", "dented", "dentedOpen"].includes(q.state))) {
    const v = p.of, old = px(v), w = old.x1 - old.x0, h = old.y1 - old.y0, unit = v.width / w;
    assert.equal(p.y1 - p.y0, h, p.name);
    assert.ok(Math.abs(p.width - (p.x1 - p.x0) * unit) < 0.02, `${p.name}: another scale`);
    if (p.state === "dented") assert.deepEqual([p.width, p.dx], [v.width, 0], p.name);
    else assert.ok(p.dx < -2 && Math.abs(p.dx + (p.width - v.width) / 2) < 0.02, `${p.name}: the right side moved`);
    const right = (x1, y) => { let x = x1; while (img.at(x - 1, y) < 128) x--; return x - x1; };
    const end = (r, dir) => { // first row with art over the middle of the body
      for (let y = dir > 0 ? r.y0 : r.y1 - 1, n = 0; ; y += dir, n++) for (let x = r.x1 - w / 2 - 5; x < r.x1 - w / 2 + 5; x++) if (img.at(x, y) >= 128) return n;
    };
    for (const dir of [1, -1]) assert.ok(Math.abs(end(p, dir) - end(old, dir)) <= 1, `${p.name}: ${dir > 0 ? "nose" : "tail"} moved`);
    // Below the mirror; the corners, where a pixel down is several across, are the ends' business.
    for (let y = Math.round(h * 0.45); y < h * 0.9; y++) {
      const d = right(p.x1, p.y0 + y) - right(old.x1, old.y0 + y);
      assert.ok(Math.abs(d) <= 1, `${p.name}: right side ${d} px off in row ${y}`);
    }
  }
});

// The television alone in a 64 px cell (an 11x11 opening takes off antennas, legs, shoes and hands) and the whole figure's height.
function measure(img, cx, cy) {
  const solid = (x, y) => x >= 0 && x < 64 && y >= 0 && y < 64 && img.at(cx * 64 + x, cy * 64 + y) >= 128;
  const all = (x, y) => { for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) if (!solid(x + i, y + j)) return false; return true; };
  const tv = new Uint8Array(64 * 64);
  let top = 64, bottom = -1, area = 0;
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    if (solid(x, y)) { top = Math.min(top, y); bottom = Math.max(bottom, y); }
    if (all(x, y)) for (let j = -5; j <= 5; j++) for (let i = -5; i <= 5; i++) tv[(y + j) * 64 + x + i] = 1;
  }
  for (const v of tv) area += v;
  return { area, height: bottom + 1 - top };
}
const median = (v) => [...v].sort((a, b) => a - b)[v.length >> 1];
const kinoWalk = (img, dir) => [0, 1, 2, 3, 4].map((f) => measure(img, f, dir));
const near = (a, b, share) => Math.max(a, b) / Math.min(a, b) <= 1 + share;
// Rows of the sheet: s, se, e, ne, n, nw, w, sw.
const TWINS = [["e/w", 2, 6], ["ne/nw", 3, 5], ["se/sw", 1, 7]];

test("Kino is the same size whichever way he looks", () => {
  const img = decode("sheet.png");
  const dirs = [0, 1, 2, 3, 4, 5, 6, 7].map((dir) => {
    const cells = kinoWalk(img, dir);
    for (let f = 0; f < 5; f++) assertCell(img, f, dir, `dir ${dir} frame ${f}`);
    assert.ok(Math.max(...cells.map((c) => c.height)) - Math.min(...cells.map((c) => c.height)) <= 4, `dir ${dir} jumps: ${cells.map((c) => c.height)}`);
    return { area: median(cells.map((c) => c.area)), height: median(cells.map((c) => c.height)) };
  });
  for (const [name, a, b] of TWINS) {
    assert.ok(Math.abs(dirs[a].height - dirs[b].height) <= 1, `${name} heights ${dirs[a].height} ${dirs[b].height}`);
    assert.ok(near(dirs[a].area, dirs[b].area, 0.03), `${name} areas ${dirs[a].area} ${dirs[b].area}`);
  }
  dirs.forEach((d, dir) => assert.ok(near(d.area, dirs[2].area, 0.1), `dir ${dir} area ${d.area}, east ${dirs[2].area}`));
});

test("Kino fights at the size he walks", () => {
  const img = decode("sheet.png");
  const fight = [0, 1, 2, 3, 4, 5, 6, 7].map((dir) => median(kinoWalk(img, dir).map((c) => c.area)));
  fight.forEach((walking, dir) => {
    // Guard, punch, kick, hurt: not the last, whose shoes are in front of the television.
    const cells = [0, 1, 2, 3].map((k) => measure(img, 5 + ((dir * 5 + k) % 11), 4 + Math.floor((dir * 5 + k) / 11)));
    const area = median(cells.map((c) => c.area));
    assert.ok(near(area, walking, 0.1), `dir ${dir}: fighting ${area}, walking ${walking}`);
  });
});

