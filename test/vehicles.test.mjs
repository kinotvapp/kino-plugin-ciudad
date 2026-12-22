import { PETS, PEOPLE_ROWS, UNIFORMS } from "../game/looks.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { VEHICLES, LIGHTS, SHEET, KINO_FIGHT, PIGEON, MOODS } from "../game/vehicles.mjs";

test("nine vehicles, unique ids, articulated bus not cut", () => {
  assert.equal(VEHICLES.length, 9);
  assert.equal(new Set(VEHICLES.map((v) => v.id)).size, 9);
  assert.ok(!VEHICLES.some((v) => v.id.includes("articulated")));
  assert.deepEqual(SHEET, { w: 1024, h: 512, cols: 16, rows: 8 });
});

test("uv rects stay in the vehicle area and never overlap", () => {
  for (const v of VEHICLES) {
    assert.ok(["car", "moto", "heavy"].includes(v.kind), v.id);
    assert.ok(v.u0 >= 320 / 1024 && v.u1 <= 1 && v.u0 < v.u1, v.id);
    assert.ok(v.v0 >= 0 && v.v1 <= 192 / 512 && v.v0 < v.v1, v.id);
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

test("sheet.png is 1024x512", () => {
  const b = readFileSync(new URL("../game/sprites/sheet.png", import.meta.url));
  assert.equal(b.readUInt32BE(16), 1024);
  assert.equal(b.readUInt32BE(20), 512);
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

// Alpha of an 8-bit palette PNG (what both sheets are).
function alphaOf(name) {
  const b = readFileSync(new URL(`../game/sprites/${name}`, import.meta.url));
  const w = b.readUInt32BE(16), h = b.readUInt32BE(20), idat = [];
  assert.deepEqual([b[24], b[25]], [8, 3], `${name} is not an 8-bit palette PNG`);
  let trns = [], plte;
  for (let o = 8; o < b.length; o += 12 + b.readUInt32BE(o)) {
    const type = b.toString("latin1", o + 4, o + 8), data = b.subarray(o + 8, o + 8 + b.readUInt32BE(o));
    if (type === "IDAT") idat.push(data);
    if (type === "tRNS") trns = data;
    if (type === "PLTE") plte = data;
  }
  const raw = inflateSync(Buffer.concat(idat)), px = Buffer.alloc(w * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (w + 1)];
    for (let x = 0; x < w; x++) {
      const a = x ? px[y * w + x - 1] : 0, u = y ? px[(y - 1) * w + x] : 0, c = x && y ? px[(y - 1) * w + x - 1] : 0;
      const p = a + u - c, pa = Math.abs(p - a), pu = Math.abs(p - u), pc = Math.abs(p - c);
      const pred = [0, a, u, (a + u) >> 1, pa <= pu && pa <= pc ? a : pu <= pc ? u : c][f];
      px[y * w + x] = raw[y * (w + 1) + 1 + x] + pred;
    }
  }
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
  const img = alphaOf("sheet.png");
  for (let i = 0; i < 40; i++) assertCell(img, 5 + (i % 11), 4 + Math.floor(i / 11), `Kino fight cell ${i}`);
});

test("people.png holds the citizens' fight cells from 608", () => {
  const img = alphaOf("people.png");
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
  const img = alphaOf("sheet.png");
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
  const img = alphaOf("sheet.png");
  PIGEON.forEach((r, i) => {
    const x0 = r.u0 * 1024, y0 = r.v0 * 512;
    assert.deepEqual([x0, y0, r.u1 * 1024, r.v1 * 512], [768 + i * 32, 448, 800 + i * 32, 480], `cell ${i}`);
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
  const img = alphaOf("sheet.png");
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
  const img = alphaOf("sheet.png"), cells = Object.values(MOODS);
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
  const img = alphaOf("people.png"), used = new Set();
  for (const [kind, coats] of Object.entries(PETS)) for (const [name, first] of Object.entries(coats)) for (let k = 0; k < 11; k++) {
    const i = first + k;
    assert.ok(i >= 1216 && i < 1344, `${kind} ${name} ${k} at ${i}`);
    used.add(i);
    assertCell(img, i % 32, Math.floor(i / 32), `${kind} ${name} ${k}`);
  }
  assert.equal(used.size, 110);
});

test("people.png holds the police's cells: filled, feet on the line, off the borders", () => {
  const img = alphaOf("people.png"), cells = new Set(UNIFORMS.flatMap((u) => [...u.duty, ...u.fight]));
  for (const i of cells) assertCell(img, i % 32, Math.floor(i / 32), `police cell ${i}`);
});

