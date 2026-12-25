import { DYES, LOOKS, PETS, PET_PARTS, PET_POSES, PEOPLE_CELL, PEOPLE_W, PEOPLE_H, UNIFORMS, WEAR } from "../game/looks.mjs";
import { readPng } from "./png.mjs";
import { poseOf } from "../game/pets.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { VEHICLES, LIGHTS, SHEET, PIGEON, BALL, MOODS, EFFECTS, BUSES, AMBULANCE, PATROL } from "../game/vehicles.mjs";

const MODELS = ["hatchback", "classic", "pickup", "sport", "jeep", "minivan", "crossover", "convertible"];
const PAINTED = ["sedan", "suv", "motorbike", "delivery-truck", ...MODELS];

test("fifteen vehicles, unique ids, articulated bus not cut", () => {
  assert.deepEqual(VEHICLES.map((v) => v.id), ["taxi", "sedan", "suv", "buseta", "motorbike", "delivery-truck", "police", ...MODELS]);
  assert.ok(MODELS.every((id) => VEHICLES.find((v) => v.id === id).kind === "car"));
  assert.deepEqual(SHEET, { w: 1024, h: 1024, cols: 16, rows: 16 });
});

const apart = (a, b) => a.u1 <= b.u0 || b.u1 <= a.u0 || a.v1 <= b.v0 || b.v1 <= a.v0;

test("uv rects stay in the sheet and never overlap", () => {
  for (const v of VEHICLES) {
    assert.ok(["car", "moto", "heavy"].includes(v.kind), v.id);
    assert.ok(v.u0 >= 0 && v.u1 <= 1 && v.u0 < v.u1 && v.v0 >= 0 && v.v1 <= 1 && v.v0 < v.v1, v.id);
    assert.ok(v.weight > 0, v.id);
    for (const o of VEHICLES) assert.ok(o === v || apart(v, o), `${v.id} overlaps ${o.id}`);
  }
});

test("sizes in world units and weights", () => {
  // the cars 1.2 times what they were, to the scale of the people; nothing over 31, or two would not clear each other in lanes of 32
  for (const v of VEHICLES) assert.ok(v.length > v.width && v.width <= 31, `${v.id} ${v.width}`);
  const of = (id) => VEHICLES.find((v) => v.id === id);
  assert.ok(Math.abs(of("taxi").length - 57.6) <= 0.5 && Math.abs(of("taxi").width - 31) <= 0.5);
  assert.deepEqual(MODELS.map((id) => of(id).length), [49, 57.2, 57.6, 57, 57.6, 57.6, 56.7, 57.6]);
  assert.deepEqual(["taxi", "sedan", "suv", ...MODELS].map((id) => of(id).weight), [4, 2.4, 1.3, 2.4, 0.5, 0.8, 0.25, 0.65, 0.8, 1.6, 0.3]);
  assert.ok(Math.abs(["sedan", "suv", ...MODELS].reduce((n, id) => n + of(id).weight, 0) - 11) < 1e-9, "together, what the four painted cars weighed: as many taxis, motorbikes and buses as before");
});

test("sheet.png is 1024x1024", () => {
  const b = readFileSync(new URL("../tools/sheets/sheet.png", import.meta.url));
  assert.equal(b.readUInt32BE(16), 1024);
  assert.equal(b.readUInt32BE(20), 1024);
});

test("stop bar uv rects: three states and two arrows, no heads or poles, inside the sheet, clear of vehicles", () => {
  assert.deepEqual(Object.keys(LIGHTS), ["bar", "arrowBar"]);
  const rects = [...LIGHTS.bar, ...LIGHTS.arrowBar];
  assert.equal(LIGHTS.arrowBar.length, 2);
  assert.equal(LIGHTS.bar.length, 3);
  for (const r of rects) assert.ok(r.u0 >= 0 && r.u1 <= 1 && r.v0 >= 0 && r.v1 <= 1 && r.u0 < r.u1 && r.v0 < r.v1);
  for (const [i, a] of rects.entries()) {
    for (const b of VEHICLES) assert.ok(apart(a, b), "light overlaps a sprite");
    for (const b of rects.slice(i + 1)) assert.ok(apart(a, b), "lights overlap");
  }
});

// Pixels of an 8-bit PNG, palette or truecolour with alpha (sheet.png, people.png), read once.
const decoded = new Map();
const decode = (name) => decoded.get(name) ?? decoded.set(name, read(name)).get(name);
function read(name) {
  const b = readFileSync(new URL(`../tools/sheets/${name}`, import.meta.url));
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

// A cell (64 px; 80 in people.png): filled, off the borders, lowest pixel on the feet line (60/64 of its height).
function assertCell(img, cx, cy, label, size = 64) {
  let top = size, bottom = -1, left = size, right = -1;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (img.at(cx * size + x, cy * size + y) < 128) continue;
    top = Math.min(top, y); bottom = Math.max(bottom, y); left = Math.min(left, x); right = Math.max(right, x);
  }
  assert.ok(bottom >= 0, `${label} is empty`);
  assert.ok(Math.abs(bottom + 1 - size * 60 / 64) <= 1, `${label} feet at ${bottom + 1}`);
  assert.ok(top > 0 && left > 0 && right < size - 1, `${label} touches a border`);
}

test("people.png is all pieces, of a size a phone takes; dye only where there is a figure", () => {
  const img = decode("people.png"), dye = decode("people-dye.png");
  assert.deepEqual([img.w, img.h], [PEOPLE_W, PEOPLE_H]);
  assert.ok(PEOPLE_W <= 4096 && PEOPLE_H <= 4096);
  assert.ok(PEOPLE_W * PEOPLE_H <= 1.15 * 2352 * 2218, `${PEOPLE_W} x ${PEOPLE_H}`);
  assert.deepEqual([dye.w, dye.h], [img.w, img.h]);
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    if (img.at(x, y)) continue;
    const c = dye.rgb(x, y);
    if (c[0] || c[1] || c[2] || dye.at(x, y) !== 255) assert.fail(`dye without a figure at ${x}, ${y}`);
  }
});

test("every look is drawn in parts, in clothes or colours of its own", () => {
  assert.equal(WEAR.length, LOOKS.length);
  assert.ok(WEAR.every((w) => w.length === 3));
  assert.equal(new Set(WEAR.map((w, look) => `${w} ${DYES.slice(look * 16, look * 16 + 16)}`)).size, LOOKS.length);
  assert.equal(DYES.length, (LOOKS.length + UNIFORMS.length) * 16);
  LOOKS.forEach((l, look) => { // the alpha tells the shader which colours are very light (make_citizens.py lightness())
    const [skin, top] = [DYES[look * 16 + 3], DYES[look * 16 + 11]];
    assert.ok(skin === 0 && (l.top === "white" ? top === 64 : l.top === "yellow" ? top > 0 && top < 64 : top === 0), `look ${look}: ${l.top} ${top}`);
  });
});

test("six 32 px pigeon cells, filled and off their borders", () => {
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
    let bottom = 0, right = 0;
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const px = 768 + i * 32 + x, py = 448 + y;
      if (img.at(px, py) < 128) continue;
      bottom = Math.max(bottom, y + 1);
      right = Math.max(right, x + 1);
    }
    return { bottom, right };
  };
  for (const i of [0, 1, 2]) assert.equal(look(i).bottom, 30, `cell ${i}`);
  const [up, level, down] = [3, 4, 5].map((i) => look(i).right); // the beak, ahead of everything in the air
  for (const b of [level, down]) assert.ok(Math.abs(b - up) <= 1, `beak moved: ${up} -> ${b}`);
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

const WALK_VIEWS = 5;
// The pieces of a coat's drawing k: its rect in people.png and its place in the square.
const piece = (first, k) => { const [x, y, w, h, dx, dy] = PET_PARTS.subarray((first + k) * 6, (first + k) * 6 + 6); return { x, y, w, h, dx, dy }; };
const coats = () => Object.entries(PETS).flatMap(([kind, of]) => Object.entries(of).map(([name, first]) => ({ kind, name, first, at: PET_POSES[kind] })));

test("dogs and cats: five coats each, five views walking, standing, sitting, lying and barking, in pieces of people.png", () => {
  assert.deepEqual(Object.keys(PETS.dog), ["brown", "black", "spotted", "golden", "grey"]);
  assert.deepEqual(Object.keys(PETS.cat), ["grey", "orange", "black", "spotted", "siamese"]);
  const img = decode("people.png"), rows = new Set();
  for (const { kind, name, first, at } of coats()) {
    assert.equal(at.walk.length, WALK_VIEWS);
    let n = 0;
    for (const [from, steps] of at.walk) { assert.equal(from, n); assert.ok(steps >= 4); n += steps; }
    for (const what of ["stand", "sit", "lie", "bark"]) for (const k of at[what]) assert.equal(k, n++, `${kind} ${what}`);
    assert.equal(at.frames, n);
    for (let k = 0; k < n; k++) {
      rows.add(first + k);
      const { x, y, w, h, dx, dy } = piece(first, k), label = `${kind} ${name} ${k}`;
      assert.ok(x >= 0 && y >= 0 && x + w <= PEOPLE_W && y + h <= PEOPLE_H, `${label} outside`);
      // the same place and size in every coat
      const like = piece(Object.values(PETS[kind])[0], k);
      assert.deepEqual([w, h, dx, dy], [like.w, like.h, like.dx, like.dy], label);
      // its lowest paw on the line of everybody's feet; a walking one's comes and goes a little above it
      const bottom = dy + h - 2, walking = k < at.stand[0];
      assert.ok(bottom <= 106 && bottom >= (walking ? 93 : 104), `${label}: paws at ${bottom}`);
      assert.ok(dx >= 0 && dx + w <= PEOPLE_CELL && dy >= 0, `${label} out of its square`);
      let seen = 0, red = 0;
      for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) {
        const a = img.at(x + u, y + v);
        if (u < 2 || v < 2 || u >= w - 2 || v >= h - 2) assert.equal(a, 0, `${label} border`);
        if (a < 128) continue;
        seen++;
        const [r, g, b] = img.rgb(x + u, y + v);
        if (r > 110 && g < 0.45 * r && b < 0.45 * r) red++;
      }
      assert.ok(seen > 200, `${label} has ${seen} pixels`);
      // the dog's collar stays red in every coat, seen in most drawings
      if (kind === "dog" && walking) assert.ok(red > 5, `${label}: collar ${red}`);
    }
  }
  assert.equal(rows.size * 6, PET_PARTS.length);
});

// What is seen of a drawing in its square: its box, and where its back is, column by column over the middle half.
function box(img, { x, y, w, h, dx, dy }) {
  const tops = [];
  let top = PEOPLE_CELL, bottom = 0, left = PEOPLE_CELL, right = 0;
  for (let u = 0; u < w; u++) {
    let first = -1;
    for (let v = 0; v < h; v++) {
      if (img.at(x + u, y + v) < 128) continue;
      if (first < 0) first = dy + v;
      top = Math.min(top, dy + v); bottom = Math.max(bottom, dy + v + 1); left = Math.min(left, dx + u); right = Math.max(right, dx + u);
    }
    if (first >= 0) tops.push(first);
  }
  const middle = tops.slice(tops.length >> 2, (3 * tops.length) >> 2).sort((a, b) => a - b);
  return { top, bottom, left, right, back: middle[middle.length >> 1] };
}

test("dogs and cats: the steps of a view hold the body still: no trembling and no jumps", () => {
  const img = decode("people.png");
  for (const { kind, name, first, at } of coats()) at.walk.forEach(([from, n], v) => {
    const all = Array.from({ length: n }, (_, k) => box(img, piece(first, from + k)));
    // the paws reach about and the tail and head sway: a little play. From the side the back is the body's; seen otherwise
    // the tail stands over it.
    for (const [key, play] of [["back", 4], ["top", 7], ["left", 7], ["right", 7]].slice(v === 2 ? 0 : 1)) {
      const where = all.map((c) => c[key]);
      assert.ok(Math.max(...where) - Math.min(...where) <= play, `${kind} ${name} view ${v}, ${key}: ${where}`);
    }
  });
});

test("dogs and cats: an animal does not change size as it stops: the side view standing as long as walking", () => {
  const img = decode("people.png"), long = (b) => b.right - b.left;
  for (const { kind, name, first, at } of coats()) {
    const walking = long(box(img, piece(first, at.walk[2][0]))), standing = long(box(img, piece(first, at.stand[2])));
    assert.ok(Math.abs(walking - standing) <= 0.15 * walking, `${kind} ${name}: ${walking} walking, ${standing} standing`);
  }
});

// The lower half: every new picture as { name, x0, y0, x1, y1 (sheet px), of (its vehicle), ...fields }.
const STATES = ["open", "dented", "dentedOpen", "empty", "fallen", "kino"];
const px = (r) => ({ x0: Math.round(r.u0 * 1024), y0: Math.round(r.v0 * 1024), x1: Math.round(r.u1 * 1024), y1: Math.round(r.v1 * 1024) });
const PIECES = [
  ...VEHICLES.flatMap((v) => STATES.filter((s) => v[s]).map((s) => ({ name: `${v.id} ${s}`, state: s, of: v, ...v[s], ...px(v[s]) }))),
  { name: "ambulance", of: AMBULANCE, ...px(AMBULANCE) },
  { name: "ambulance lit", of: AMBULANCE, ...px(AMBULANCE.lit) },
  ...STATES.filter((s) => AMBULANCE[s]).map((s) => ({ name: `ambulance ${s}`, state: s, of: AMBULANCE, ...AMBULANCE[s], ...px(AMBULANCE[s]) })),
  { name: "patrol lit", of: PATROL, width: PATROL.width, ...px(PATROL.lit) },
  ...Object.entries({ ...EFFECTS, ...BUSES }).map(([name, r]) => ({ name, ...r, ...px(r) })),
];
const CARS = ["taxi", "sedan", "suv", "police", ...MODELS];

test("nothing drawn outside the pieces", () => {
  const img = decode("sheet.png"), inside = new Uint8Array(1024 * 1024);
  const fill = (x, y, w, h) => { for (let j = y; j < y + h; j++) inside.fill(1, j * 1024 + x, j * 1024 + x + w); };
  for (const p of [...PIECES, ...[...VEHICLES, ...PIGEON, BALL, ...Object.values(LIGHTS).flat()].map(px)]) fill(p.x0, p.y0, p.x1 - p.x0, p.y1 - p.y0);
  for (const r of Object.values(MOODS)) fill(r.x, r.y, r.w, r.h);
  for (let i = 0; i < inside.length; i++) if (!inside[i]) assert.equal(img.at(i % 1024, i >> 10), 0, `stray pixel at ${i % 1024}, ${i >> 10}`);
});

test("which vehicle has which states, and the effects and buses", () => {
  for (const v of VEHICLES) {
    const want = CARS.includes(v.id) ? ["open", "dented", "dentedOpen"] : { "delivery-truck": ["open", "dented"], motorbike: ["empty", "fallen", "kino"] }[v.id] ?? [];
    assert.deepEqual(STATES.filter((s) => v[s]), want, v.id);
  }
  assert.deepEqual(Object.keys(EFFECTS), ["smoke", "smokeBig", "glass", "star", "headlamp"]);
  assert.deepEqual(Object.keys(BUSES), ["front", "rear", "bellows", "feeder"]);
});

test("the pictures: 4 px free around each and from the edges, tight to the art", () => {
  const img = decode("sheet.png"), all = [...PIECES, ...VEHICLES.map((v) => ({ name: v.id, ...px(v) }))];
  for (const [i, p] of all.entries()) {
    assert.ok(p.x0 >= 4 && p.x1 <= 1020 && p.y0 >= 4 && p.y1 <= 1020, `${p.name} too near an edge`);
    for (const o of all.slice(i + 1)) {
      assert.ok(Math.max(p.x0 - o.x1, o.x0 - p.x1, p.y0 - o.y1, o.y0 - p.y1) >= 4, `${p.name} and ${o.name} too close`);
    }
    let l = p.x1, r = 0, t = p.y1, b = 0;
    for (let y = p.y0; y < p.y1; y++) for (let x = p.x0; x < p.x1; x++) {
      if (img.at(x, y) >= 128) { l = Math.min(l, x); r = Math.max(r, x + 1); t = Math.min(t, y); b = Math.max(b, y + 1); }
    }
    // The open and dented ones keep the everyday picture's frame, which the art may miss by a pixel or two; the star's
    // points thin out to nothing in the last one.
    const slack = ["open", "dented", "dentedOpen"].includes(p.state) ? 2 : p.name === "star" ? 1 : 0;
    assert.ok(Math.max(l - p.x0, p.x1 - r, t - p.y0, p.y1 - b) <= slack, `${p.name}: art ${[l, t, r, b]} in ${[p.x0, p.y0, p.x1, p.y1]}`);
  }
});

test("world sizes in the drawing's proportions", () => {
  for (const p of PIECES) {
    const length = p.h ?? p.length ?? p.of.length, width = p.w ?? p.width;
    if (["delivery-truck", "ambulance"].includes(p.of?.id)) continue; // squeezed like the everyday one; the next test holds it to that
    assert.ok(Math.abs(width / length / ((p.x1 - p.x0) / (p.y1 - p.y0)) - 1) < 0.03, `${p.name}: ${width} x ${length}`);
  }
  for (const b of Object.values(BUSES)) assert.equal(b.width, 28);
  assert.ok(BUSES.front.length > BUSES.feeder.length && BUSES.feeder.length > BUSES.bellows.length);
  assert.ok(!VEHICLES.some((v) => v.id in BUSES), "traffic would spawn them");
  const moto = VEHICLES.find((v) => v.id === "motorbike"), { length, width } = moto.fallen;
  assert.ok(Math.hypot(length, width) > moto.length && Math.max(length, width) < moto.length, "the lying bike is as long as the standing one");
});

test("the ambulance: the delivery truck's size, apart from the traffic, two light drawings that differ only in the bar", () => {
  const truck = VEHICLES.find((v) => v.id === "delivery-truck");
  assert.deepEqual([AMBULANCE.id, AMBULANCE.kind, AMBULANCE.length, AMBULANCE.width, AMBULANCE.beacon], ["ambulance", "heavy", truck.length, truck.width, true]);
  assert.ok(!VEHICLES.some((v) => v.id === "ambulance"), "traffic would spawn it");
  assert.deepEqual(VEHICLES.filter((v) => v.beacon).map((v) => v.id), ["police"]);
  assert.deepEqual(STATES.filter((s) => AMBULANCE[s]), ["open", "dented"]);
  const img = decode("sheet.png"), a = px(AMBULANCE), b = px(AMBULANCE.lit), t = px(truck);
  const w = a.x1 - a.x0, h = a.y1 - a.y0;
  assert.deepEqual([w, h], [t.x1 - t.x0, t.y1 - t.y0]);
  assert.deepEqual([b.x1 - b.x0, b.y1 - b.y0], [w, h]);
  let changed = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    assert.equal(img.at(a.x0 + x, a.y0 + y), img.at(b.x0 + x, b.y0 + y), "another outline");
    if (img.at(a.x0 + x, a.y0 + y) < 128 || String([...img.rgb(a.x0 + x, a.y0 + y)]) === String([...img.rgb(b.x0 + x, b.y0 + y)])) continue;
    changed++;
    assert.ok(y > 0.29 * h && y < 0.41 * h, `differs at ${x}, ${y}, outside the light bar`);
  }
  assert.ok(changed > 50, `${changed} pixels of light`);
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
      for (let y = dir > 0 ? r.y0 : r.y1 - 1, n = 0; ; y += dir, n++) for (let x = r.x1 - (w >> 1) - 5; x < r.x1 - (w >> 1) + 5; x++) if (img.at(x, y) >= 128) return n;
    };
    for (const dir of [1, -1]) assert.ok(Math.abs(end(p, dir) - end(old, dir)) <= 1, `${p.name}: ${dir > 0 ? "nose" : "tail"} moved`);
    // Below the mirror; the corners, where a pixel down is several across, are the ends' business.
    for (let y = Math.round(h * 0.45); y < h * 0.9; y++) {
      const d = right(p.x1, p.y0 + y) - right(old.x1, old.y0 + y);
      assert.ok(Math.abs(d) <= 1, `${p.name}: right side ${d} px off in row ${y}`);
    }
  }
});

// car_paint.py: paint is (s, s + w, s), the game takes w = g - max(r, b) for the colour; the rest has no more green than that.
test("painted vehicles: green paint in every drawing, grey otherwise; the police, taxi and buses are not painted", () => {
  assert.deepEqual(VEHICLES.filter((v) => v.paint).map((v) => v.id), ["sedan", "suv", "motorbike", "delivery-truck", ...MODELS]);
  assert.ok(!AMBULANCE.paint && !PATROL.paint && !Object.values(BUSES).some((b) => b.paint));
  const img = decode("sheet.png");
  for (const v of VEHICLES.filter((o) => o.paint)) for (const r of [v, ...STATES.filter((s) => v[s]).map((s) => v[s])]) {
    const p = px(r);
    let solid = 0, paint = 0, tinted = 0, boxed = 0;
    for (let y = p.y0; y < p.y1; y++) for (let x = p.x0; x < p.x1; x++) {
      if (img.at(x, y) < 128) continue;
      solid++;
      const [red, g, b] = img.rgb(x, y), w = g - Math.max(red, b);
      if (w > 40) { paint++; if (Math.abs(red - b) > 24) tinted++; if (y > p.y0 + (p.y1 - p.y0) * 0.45) boxed++; }
    }
    const name = `${v.id} at ${p.x0}, ${p.y0}`;
    // a motorbike is mostly tyres and engine
    assert.ok(paint > solid * (v.id === "motorbike" ? 0.04 : 0.12), `${name}: ${paint} of ${solid} painted`);
    assert.ok(tinted < paint * 0.03, `${name}: ${tinted} of ${paint} are not (s, s + w, s)`);
    if (v.id === "delivery-truck") assert.equal(boxed, 0, `${name}: paint on the box`);
  }
});

test("the hidden pixels beside a picture carry its colour: the sheet is filtered and mipmapped", () => {
  const img = decode("sheet.png"), r = px(LIGHTS.bar[0]);
  assert.equal(img.at(r.x0 - 1, r.y0 + 3), 0);
  assert.deepEqual([...img.rgb(r.x0 - 1, r.y0 + 3)], [...img.rgb(r.x0, r.y0 + 3)]);
});

// Kino has a sheet of his own (tools/cut_kino.py): 128 px cells, a row a view (s, se, e, ne, n; the west is mirrored), in
// these columns, and from row 5 the running cells, eight a view.
const [IDLE, GUARD, PUNCH] = [0, 9, 10], STEPS = [1, 2, 3, 4, 5, 6, 7, 8], FIGHT = [9, 10, 11, 12, 13];
const kino = decode("kino.png");

const runCell = (view, step) => [(view * 8 + step) % 16, 5 + ((view * 8 + step) >> 4)]; // [col, row]

// A figure in its cell, what is half seen or more: its top and bottom rows and its height; and of his hair, told by the dye, the
// width and middle. Seen from above his head is what is steady: his feet are not on one line (a step towards the camera is lower).
const SOLES = 113; // the row under his soles as he stands (cut_kino.py FEET)
const dyed = readPng(new URL("../tools/sheets/kino-dye.png", import.meta.url));
// Middle and width of the pixels of the cell that are mostly part (the dye's B: 85 hair, 170 shirt).
function partOf(dir, col, part) {
  let sum = 0, n = 0, left = 128, right = 0;
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const v = dyed.px(col * 128 + x, dir * 128 + y);
    if (((v >>> 8) & 255) === part && v >>> 24 > 127) { sum += x; n++; left = Math.min(left, x); right = Math.max(right, x + 1); }
  }
  return { middle: sum / n, width: right - left };
}
function measure(dir, col) {
  let top = 128, bottom = 0, left = 128, right = 0;
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      if (kino.at(col * 128 + x, dir * 128 + y) < 128) continue;
      top = Math.min(top, y); bottom = y + 1; left = Math.min(left, x); right = Math.max(right, x + 1);
    }
  }
  const hair = partOf(dir, col, 85);
  return { top, bottom, left, right, height: bottom - top, head: hair.width, middle: hair.middle };
}
const median = (v) => [...v].sort((a, b) => a - b)[v.length >> 1];
const steps = (dir) => STEPS.map((f) => measure(dir, f));
const spread = (v) => Math.max(...v) - Math.min(...v);

test("kino.png: 2048x1024 for mipmaps, 16 cells a direction, his edges soft", () => {
  assert.deepEqual([kino.w, kino.h], [2048, 1024]);
  let soft = 0;
  for (let y = 0; y < 1024; y++) for (let x = 0; x < 2048; x++) {
    const a = kino.at(x, y);
    if (a > 0 && a < 255) soft++;
  }
  assert.ok(soft > 10000, `${soft} soft pixels: cut with a hard edge`);
  const full = [];
  for (let dir = 0; dir < 5; dir++) for (let col = 0; col < 16; col++) full.push([col, dir]);
  for (let view = 0; view < 5; view++) for (let step = 0; step < 8; step++) full.push(runCell(view, step));
  for (let view = 0; view < 5; view++) full.push([8 + view, 7]); // the knee up of his kick
  for (const [col, row] of full) {
    const c = measure(row, col);
    assert.ok(c.bottom > 0, `row ${row} column ${col} is empty`);
    assert.ok(c.left >= 2 && c.right <= 126 && c.top >= 2 && c.bottom <= 126, `row ${row} column ${col} touches a border`);
  }
  for (let col = 13; col < 16; col++) assert.equal(measure(7, col).bottom, 0, `row 7 column ${col} is to be empty`);
});

test("Kino is the same size whichever way he looks, and his head neither jumps as he steps nor as he stops", () => {
  const walking = [0, 1, 2, 3, 4].map((dir) => {
    const cells = steps(dir), idle = measure(dir, IDLE);
    assert.ok(Math.abs(idle.bottom - SOLES) <= 2, `dir ${dir} standing: feet at ${idle.bottom}`);
    assert.ok(Math.abs(idle.height - (SOLES - 13)) <= 2, `dir ${dir} standing: ${idle.height} high`);
    for (const [f, c] of cells.entries()) assert.ok(c.bottom >= 100 && c.bottom <= 126, `dir ${dir} step ${f + 1}: feet at ${c.bottom}`);
    assert.ok(spread([idle, ...cells].map((c) => c.top)) <= 1, `dir ${dir}: the head goes up and down`);
    assert.ok(spread(cells.map((c) => c.middle)) <= 2, `dir ${dir}: the head goes from side to side`);
    assert.ok(Math.abs(idle.head - median(cells.map((c) => c.head))) <= 3, `dir ${dir}: standing head ${idle.head}, walking ${cells.map((c) => c.head)}`);
    return median(cells.map((c) => c.height));
  });
  walking.forEach((h, dir) => assert.ok(Math.abs(h / walking[2] - 1) <= 0.1, `dir ${dir} height ${h}, east ${walking[2]}`));
});

test("Kino runs at the size he walks, his head steady and as high", () => {
  for (let view = 0; view < 5; view++) {
    const cells = [0, 1, 2, 3, 4, 5, 6, 7].map((step) => { const [col, row] = runCell(view, step); return measure(row, col); });
    const walking = steps(view);
    for (const c of cells) assert.ok(c.bottom >= 100 && Math.abs(c.top - walking[0].top) <= 1, `view ${view}: head at ${c.top}, feet at ${c.bottom}`);
    assert.ok(Math.abs(median(cells.map((c) => c.head)) - median(walking.map((c) => c.head))) <= 3, `view ${view}: the head's size`);
    assert.ok(spread(cells.map((c) => c.middle)) <= 2, `view ${view}: the head goes from side to side`);
  }
});

// Middle of his trunk: between the middle of his hair and that of his shirt.
const trunk = (dir, col) => (partOf(dir, col, 85).middle + partOf(dir, col, 170).middle) / 2;

// 0.28 units a px of a cell (32 x 1.12 units in 128): with the throw of fight.mjs, 2 units, the fist and the foot then meet the
// chest of whoever stands 14 away, which begins some 14 from his middle, and do not go through it.
test("from the side his fist and his foot reach 14 units from the middle of the cell", () => {
  for (const [what, row, col] of [["fist", 2, PUNCH], ["foot", 2, 11]]) {
    const reach = (measure(row, col).right - 64) * 0.28;
    assert.ok(reach >= 13 && reach <= 14.5, `${what}: ${reach}`);
  }
});

test("Kino stays where he is as he raises his guard and punches", () => {
  for (let dir = 0; dir < 5; dir++) {
    const idle = trunk(dir, IDLE);
    assert.ok(Math.abs(trunk(dir, GUARD) - idle) <= 3, `dir ${dir} on guard: ${trunk(dir, GUARD)}, standing ${idle}`);
    // He leans into a punch and draws back from it, no more.
    for (const col of [14, 15, PUNCH]) assert.ok(Math.abs(trunk(dir, col) - idle) <= 8, `dir ${dir} column ${col}: ${trunk(dir, col)}, standing ${idle}`);
    for (const col of [14, 15, PUNCH]) assert.ok(Math.abs(measure(dir, col).bottom - measure(dir, GUARD).bottom) <= 3, `dir ${dir} column ${col}: his feet move`);
    for (const col of FIGHT.slice(0, 4)) {
      const { bottom } = measure(dir, col);
      assert.ok(bottom >= 96 && bottom <= 126, `dir ${dir} column ${col}: lowest at ${bottom}`);
    }
  }
});

test("the shine: half the sheet's size, on the vehicles' drawings and nowhere else (tools/car_shine.py)", () => {
  const shine = decode("sheet-shine.png");
  assert.deepEqual([shine.w, shine.h], [SHEET.w / 2, SHEET.h / 2]);
  const gloss = (u, v) => shine.rgb(Math.floor(u * shine.w), Math.floor(v * shine.h))[2];
  const drawings = [...VEHICLES.flatMap((v) => [v, v.open, v.dented, v.dentedOpen, v.empty, v.fallen, v.kino]), ...Object.values(BUSES)].filter(Boolean);
  for (const d of drawings) {
    let most = 0;
    for (let i = 1; i < 20; i++) for (let j = 1; j < 20; j++) most = Math.max(most, gloss(d.u0 + (d.u1 - d.u0) * i / 20, d.v0 + (d.v1 - d.v0) * j / 20));
    assert.ok(most > 15, `nothing shines at ${d.u0}, ${d.v0}`);
  }
  for (const other of [BALL, ...PIGEON, ...Object.values(EFFECTS), ...LIGHTS.bar]) assert.equal(gloss((other.u0 + other.u1) / 2, (other.v0 + other.v1) / 2), 0);
});

test("one kind of police car: the chases' and the traffic's share the drawing and the size, white and green, two light drawings that differ only in the bar", () => {
  const police = VEHICLES.find((v) => v.id === "police");
  assert.deepEqual([PATROL.id, PATROL.kind, PATROL.length, PATROL.width, PATROL.beacon], ["patrol", "car", police.length, police.width, true]);
  // lit: or the beacon of one that only goes round would flash
  assert.deepEqual([px(PATROL), PATROL.lit, PATROL.dented], [px(police), police.lit, police.dented]);
  assert.ok(!VEHICLES.some((v) => v.id === "patrol"), "traffic would spawn it");
  assert.deepEqual(STATES.filter((s) => PATROL[s]), ["dented"]);
  const img = decode("sheet.png"), a = px(PATROL), b = px(PATROL.lit), w = a.x1 - a.x0, h = a.y1 - a.y0;
  assert.deepEqual([b.x1 - b.x0, b.y1 - b.y0], [w, h]);
  let changed = 0, white = 0, green = 0, solid = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    assert.equal(img.at(a.x0 + x, a.y0 + y), img.at(b.x0 + x, b.y0 + y), "another outline");
    if (img.at(a.x0 + x, a.y0 + y) < 128) continue;
    solid++;
    const [r, g, bl] = img.rgb(a.x0 + x, a.y0 + y);
    if (r > 180 && g > 180 && bl > 180) white++;
    if (g > 70 && g > r * 1.6 && g > bl * 1.2) green++;
    if (String([r, g, bl]) !== String([...img.rgb(b.x0 + x, b.y0 + y)])) changed++;
  }
  assert.ok(white > solid * 0.15 && green > solid * 0.1 && changed > 20 && changed < solid * 0.1, `${white} white, ${green} green, ${changed} of ${solid}`);
});
