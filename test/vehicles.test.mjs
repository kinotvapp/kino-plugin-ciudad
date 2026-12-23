import { BODY, DYES, LOOKS, PETS, PET_POSES, PEOPLE_CELL, PEOPLE_COLS, PEOPLE_ROWS, UNIFORMS } from "../game/looks.mjs";
import { poseOf } from "../game/pets.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { VEHICLES, LIGHTS, SHEET, PIGEON, BALL, MOODS, EFFECTS, BUSES } from "../game/vehicles.mjs";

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
  const apart = (a, b) => a.u1 <= b.u0 || b.u1 <= a.u0 || a.v1 <= b.v0 || b.v1 <= a.v0;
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

test("people.png holds twenty-six cells a person, walking and fighting", () => {
  const img = decode("people.png");
  assert.deepEqual([img.w, img.h], [PEOPLE_COLS * PEOPLE_CELL, PEOPLE_ROWS * PEOPLE_CELL]);
  for (let i = 0; i < 9 * 26; i++) assertPerson(img, i, `person cell ${i}`);
});

test("every look is one of nine persons, in colours of its own; the dye covers nothing outside them", () => {
  const img = decode("people.png"), dye = decode("people-dye.png");
  assert.deepEqual([dye.w, dye.h], [img.w, img.h]);
  assert.equal(BODY.length, LOOKS.length);
  assert.deepEqual([...new Set(BODY)].sort((a, b) => a - b), [0, 26, 52, 78, 104, 130, 156, 182, 208]);
  assert.equal(new Set(BODY.map((first, look) => `${first} ${DYES.slice(look * 16, look * 16 + 16)}`)).size, LOOKS.length);
  assert.equal(DYES.length, (LOOKS.length + UNIFORMS.length) * 16);
  LOOKS.forEach((l, look) => { // the alpha tells the shader which colours are very light (make_citizens.py lightness())
    const [skin, top] = [DYES[look * 16 + 3], DYES[look * 16 + 11]];
    assert.ok(skin === 0 && (l.top === "white" ? top === 255 : l.top === "yellow" ? top > 0 && top < 255 : top === 0), `look ${look}: ${l.top} ${top}`);
  });
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    if (img.at(x, y)) continue;
    const c = dye.rgb(x, y);
    if (c[0] || c[1] || c[2] || dye.at(x, y) !== 255) assert.fail(`dye without a figure at ${x}, ${y}`);
  }
});

const assertPerson = (img, i, label) => assertCell(img, i % PEOPLE_COLS, Math.floor(i / PEOPLE_COLS), label, PEOPLE_CELL);

// How far aside of cell `stand` the upper body (top 60 %) of the figure in cell i is, in px.
function aside(img, stand, i) {
  const upper = (n) => {
    const at = (x, y) => img.at((n % PEOPLE_COLS) * PEOPLE_CELL + x, Math.floor(n / PEOPLE_COLS) * PEOPLE_CELL + y) >= 128, solid = [];
    for (let y = 0; y < PEOPLE_CELL; y++) for (let x = 0; x < PEOPLE_CELL; x++) if (at(x, y)) solid.push([x, y]);
    const top = solid[0][1], end = solid.at(-1)[1] + 1;
    return solid.filter(([, y]) => y < top + (end - top) * 0.6);
  };
  const body = new Set(upper(stand).map(([x, y]) => y * PEOPLE_CELL + x)), px = upper(i);
  const overlap = (s) => px.filter(([x, y]) => body.has(y * PEOPLE_CELL + x + s)).length;
  return [-4, -3, -2, -1, 0, 1, 2, 3, 4].reduce((a, b) => (overlap(b) > overlap(a) ? b : a), 0);
}

test("a citizen's head and chest keep their place as they step", () => {
  const img = decode("people.png");
  for (let i = 0; i < 9 * 26; i += i % 26 === 8 ? 18 : 2) {
    assertPerson(img, i, `walking cell ${i}`);
    assertPerson(img, i + 1, `walking cell ${i + 1}`);
    assert.ok(Math.abs(aside(img, i, i + 1)) <= 2, `cell ${i + 1}: ${aside(img, i, i + 1)} px aside`);
  }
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

test("dogs and cats: five coats each, seventeen cells a coat, in people.png after the police", () => {
  assert.deepEqual(Object.keys(PETS.dog), ["brown", "black", "spotted", "golden", "grey"]);
  assert.deepEqual(Object.keys(PETS.cat), ["grey", "orange", "black", "spotted", "siamese"]);
  assert.equal(PET_POSES.cells, 17);
  const img = decode("people.png"), used = new Set();
  for (const [kind, coats] of Object.entries(PETS)) for (const [name, first] of Object.entries(coats)) for (let k = 0; k < PET_POSES.cells; k++) {
    const i = first + k;
    assert.ok(i >= 286 && i < 456 && i < PEOPLE_COLS * PEOPLE_ROWS, `${kind} ${name} ${k} at ${i}`);
    used.add(i);
    // the lowest paw of a walking one comes and goes a little above the line
    const { top, bottom, left, right } = box(img, i), slack = PET_POSES.sit.includes(k) ? 1 : 12;
    assert.ok(bottom >= 105 - slack && bottom <= 106, `${kind} ${name} ${k}: feet at ${bottom}`);
    assert.ok(top > 0 && left > 0 && right < 111, `${kind} ${name} ${k} touches a border`);
  }
  assert.equal(used.size, 170);
});

// What is seen of a cell: its box, and where its back is, column by column over the middle half.
function box(img, i) {
  const x0 = (i % PEOPLE_COLS) * PEOPLE_CELL, y0 = Math.floor(i / PEOPLE_COLS) * PEOPLE_CELL, tops = [];
  let top = PEOPLE_CELL, bottom = 0, left = PEOPLE_CELL, right = 0;
  for (let x = 0; x < PEOPLE_CELL; x++) {
    let first = -1;
    for (let y = 0; y < PEOPLE_CELL; y++) {
      if (img.at(x0 + x, y0 + y) < 128) continue;
      if (first < 0) first = y;
      top = Math.min(top, y); bottom = Math.max(bottom, y + 1); left = Math.min(left, x); right = Math.max(right, x);
    }
    if (first >= 0) tops.push(first);
  }
  const middle = tops.slice(tops.length >> 2, (3 * tops.length) >> 2).sort((a, b) => a - b);
  return { top, bottom, left, right, back: middle[middle.length >> 1] };
}

test("dogs and cats: the frames of a view, the standing one among them, share one box: no trembling and no jumps", () => {
  const img = decode("people.png");
  for (const coats of Object.values(PETS)) for (const first of Object.values(coats)) PET_POSES.walk.forEach(([from, n], v) => {
    const all = Array.from({ length: n }, (_, k) => box(img, first + from + k));
    assert.ok(PET_POSES.stand[v] >= from && PET_POSES.stand[v] < from + n, "standing is one of the walking drawings");
    // seen from in front or behind the paws reach down the ground and the tail sways: a little more play
    for (const [key, play] of [["top", v ? 3 : 2], ["back", v ? 4 : 2], ["left", 2], ["right", 2]]) {
      const at = all.map((c) => c[key]);
      assert.ok(Math.max(...at) - Math.min(...at) <= play, `cell ${first + from}, ${key}: ${at}`);
    }
  });
});

test("dogs and cats walking never show a sitting cell, standing shows the view's own", () => {
  for (const view of [0, 1, 2]) {
    for (let gait = 0; gait < 1; gait += 0.01) assert.ok(!PET_POSES.sit.includes(poseOf({ sit: false, view, gait })), `view ${view} at ${gait}`);
    assert.equal(poseOf({ sit: false, view, gait: -1 }), PET_POSES.stand[[1, 0, 2][view]]);
    assert.ok(PET_POSES.sit.includes(poseOf({ sit: true, view, gait: -1 })));
  }
});

test("people.png holds the police's cells: filled, feet on the line, off the borders", () => {
  const img = decode("people.png"), cells = new Set(UNIFORMS.flatMap((u) => [...u.duty, ...u.fight]));
  for (const i of cells) assertPerson(img, i, `police cell ${i}`);
});

// The lower half: every new picture as { name, x0, y0, x1, y1 (sheet px), of (its vehicle), ...fields }.
const STATES = ["open", "dented", "dentedOpen", "empty", "fallen", "kino"];
const px = (r) => ({ x0: Math.round(r.u0 * 1024), y0: Math.round(r.v0 * 1024), x1: Math.round(r.u1 * 1024), y1: Math.round(r.v1 * 1024) });
const PIECES = [
  ...VEHICLES.flatMap((v) => STATES.filter((s) => v[s]).map((s) => ({ name: `${v.id} ${s}`, state: s, of: v, ...v[s], ...px(v[s]) }))),
  ...Object.entries({ ...EFFECTS, ...BUSES }).map(([name, r]) => ({ name, ...r, ...px(r) })),
];
const CARS = ["taxi", "sedan-red", "sedan-blue", "sedan-silver", "suv-black", "police"];

test("the upper half: nothing drawn outside its pieces", () => {
  const img = decode("sheet.png"), inside = new Uint8Array(1024 * 512);
  const fill = (x, y, w, h) => { for (let j = y; j < y + h; j++) inside.fill(1, j * 1024 + x, j * 1024 + x + w); };
  for (const r of [...VEHICLES, ...PIGEON, BALL, ...Object.values(LIGHTS).flat()]) {
    const p = px(r);
    fill(p.x0, p.y0, p.x1 - p.x0, p.y1 - p.y0);
  }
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

// A figure in its cell, what is half seen or more: its top and bottom rows, and the width and middle of its head.
function measure(dir, col) {
  let top = 128, bottom = 0, left = 128, right = 0, head = 0, sum = 0, n = 0;
  for (let y = 0; y < 128; y++) {
    let width = 0;
    for (let x = 0; x < 128; x++) {
      if (kino.at(col * 128 + x, dir * 128 + y) < 128) continue;
      top = Math.min(top, y); bottom = y + 1; left = Math.min(left, x); right = Math.max(right, x + 1); width++;
      if (y < top + 14) { sum += x; n++; }
    }
    if (y < top + 16) head = Math.max(head, width);
  }
  return { top, bottom, left, right, height: bottom - top, head, middle: sum / n };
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
  for (const [col, row] of full) {
    const c = measure(row, col);
    assert.ok(c.bottom > 0, `row ${row} column ${col} is empty`);
    assert.ok(c.left >= 2 && c.right <= 126 && c.top >= 2 && c.bottom <= 126, `row ${row} column ${col} touches a border`);
  }
  for (let col = 8; col < 16; col++) assert.equal(measure(7, col).bottom, 0, `row 7 column ${col} is to be empty`);
});

test("Kino is the same size whichever way he looks, and neither jumps as he steps nor as he stops", () => {
  const heights = [0, 1, 2, 3, 4].map((dir) => {
    const cells = steps(dir), idle = measure(dir, IDLE);
    for (const [f, c] of cells.entries()) assert.ok(c.bottom >= 116 && c.bottom <= 124, `dir ${dir} step ${f + 1}: feet at ${c.bottom}`); // a lifted or a near foot
    const feet = cells.reduce((s, c) => s + c.bottom, 0) / 8;
    assert.ok(Math.abs(feet - 120) <= 2, `dir ${dir}: feet at ${feet} on average`);
    assert.ok(Math.abs(idle.bottom - 120) <= 1, `dir ${dir} standing: feet at ${idle.bottom}`);
    assert.ok(spread([idle, ...cells].map((c) => c.top)) <= 1, `dir ${dir}: the head goes up and down`);
    assert.ok(spread(cells.map((c) => c.middle)) <= 4, `dir ${dir}: the head goes from side to side`);
    assert.ok(Math.abs(idle.head - median(cells.map((c) => c.head))) <= 2, `dir ${dir}: standing head ${idle.head}, walking ${cells.map((c) => c.head)}`);
    return median(cells.map((c) => c.height));
  });
  heights.forEach((h, dir) => assert.ok(Math.abs(h / heights[2] - 1) <= 0.1, `dir ${dir} height ${h}, east ${heights[2]}`));
});

test("Kino runs at the size he walks, on the ground or a little over it, his body steady", () => {
  for (let view = 0; view < 5; view++) {
    const cells = [0, 1, 2, 3, 4, 5, 6, 7].map((step) => { const [col, row] = runCell(view, step); return measure(row, col); });
    const walking = steps(view), height = median(walking.map((c) => c.height));
    assert.ok(Math.abs(Math.max(...cells.map((c) => c.bottom)) - 120) <= 1, `view ${view}: the lowest foot`);
    for (const c of cells) assert.ok(c.bottom >= 112 && Math.abs(c.height / height - 1) <= 0.1, `view ${view}: ${c.height} high, feet at ${c.bottom}; walking ${height}`);
    assert.ok(Math.abs(median(cells.map((c) => c.head)) - median(walking.map((c) => c.head))) <= 2, `view ${view}: the head's size`);
    assert.ok(spread(cells.map((c) => c.middle)) <= 2, `view ${view}: the head goes from side to side`);
  }
});

test("Kino fights at the size he walks", () => {
  for (let dir = 0; dir < 5; dir++) {
    const walking = median(steps(dir).map((c) => c.height));
    for (const col of [GUARD, PUNCH]) { // the upright ones
      const { height } = measure(dir, col);
      assert.ok(Math.abs(height / walking - 1) <= 0.1, `dir ${dir} column ${col}: ${height}, walking ${walking}`);
    }
  }
});

// Middle of what stands on the ground: the span of the figure's bottom tenth (both feet, or the one standing foot of the
// kick and the hurt). The same thing cut_kino.py aligns.
function feetMiddle(dir, col) {
  const { top, bottom } = measure(dir, col), xs = [];
  for (let y = bottom - Math.max(2, Math.floor((bottom - top) / 10)); y < bottom; y++) {
    for (let x = 0; x < 128; x++) if (kino.at(col * 128 + x, dir * 128 + y) >= 128) xs.push(x);
  }
  return (Math.min(...xs) + Math.max(...xs) + 1) / 2;
}

test("Kino keeps his feet where they were when he fights", () => {
  for (let dir = 0; dir < 5; dir++) {
    const idle = feetMiddle(dir, IDLE);
    for (const col of FIGHT.slice(0, 4)) { // guard, punch, kick, hurt
      const got = feetMiddle(dir, col);
      assert.ok(Math.abs(got - idle) <= 2, `dir ${dir} column ${col}: feet at ${got}, idle ${idle}`);
    }
  }
});
