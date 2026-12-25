// faces.mjs: which head of the sheet a neighbour has, how it is dyed, and how many are kept.
import test from "node:test";
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { COLOURS, dyeOf } from "../game/clothes.mjs";
import { cellOf, createFaces, dyeFace, FACE_PX, KEPT } from "../game/faces.mjs";
import { LOOKS, POLICE, UNIFORMS } from "../game/looks.mjs";

test("every look has a head of its own sex, the police the one with a cap", () => {
  const seen = new Set();
  LOOKS.forEach((l, look) => {
    const cell = cellOf(look);
    assert.ok(cell >= 0 && cell < 16, `look ${look}: ${cell}`);
    assert.equal(cell >= 8, l.sex === "m", `look ${look}`);
    seen.add(cell);
  });
  assert.equal(seen.size, 16, "all the heads are somebody's");
  for (const look of Object.keys(POLICE)) assert.equal(cellOf(Number(look), true) % 8, 5);
  assert.equal(cellOf(999), -1);
});

test("a pixel takes its share of each colour, and what is not dyed stays", () => {
  const data = new Uint8ClampedArray([10, 10, 10, 255, 9, 8, 7, 255]), mask = new Uint8ClampedArray([80, 0, 0, 255, 0, 0, 0, 255]);
  const colours = new Uint8Array(16).fill(0);
  colours.set([200, 100, 50, 0]);
  dyeFace(data, mask, colours, 0);
  const w = 1.6 * 80 / 255;
  assert.deepEqual([...data], [...new Uint8ClampedArray([10 + w * 200, 10 + w * 100, 10 + w * 50, 255, 9, 8, 7, 255])]);
});

const fake = () => {
  const dyed = [], made = [];
  const canvas = () => {
    made.push(1);
    return { getContext: () => ({ clearRect() {}, drawImage() {}, getImageData: () => ({ data: new Uint8ClampedArray(8) }), putImageData: () => dyed.push(1) }) };
  };
  return { dyed, made, canvas };
};

test("nothing before the sheets; then one canvas a person, the last 24 kept", async () => {
  const f = fake(), faces = createFaces({ load: async (url) => url, canvas: f.canvas });
  assert.equal(faces.faceOf(0), null);
  assert.equal(await faces.load(), true);
  const one = faces.faceOf(0, 0);
  assert.ok(one && faces.faceOf(0, 0) === one && f.dyed.length === 1, "made once");
  assert.notEqual(faces.faceOf(0, 1), one, "in another shirt");
  assert.equal(faces.faceOf(999), null);
  for (let look = 1; look <= KEPT; look++) faces.faceOf(look);
  const made = f.dyed.length;
  faces.faceOf(0, 0);
  assert.equal(f.dyed.length, made + 1, "the oldest was let go");
});

test("a police officer and an ambulance's crew are dyed in their uniform's row", async () => {
  const f = fake(), faces = createFaces({ load: async () => ({}), canvas: f.canvas });
  await faces.load();
  const look = Number(Object.keys(POLICE)[0]);
  assert.notEqual(faces.faceOf(look), faces.faceOf(look, 0, { uniform: "police" }));
  assert.notEqual(UNIFORMS[POLICE[look]].dye, dyeOf(look, 0));
  assert.notEqual(faces.faceOf(8), faces.faceOf(8, 0, { uniform: "crew" }));
  assert.ok(COLOURS.length > UNIFORMS.at(-1).dye * 16);
});

test("a sheet that did not load is tried again", async () => {
  let fail = true;
  const faces = createFaces({ load: async () => { if (fail) throw new Error("no"); return {}; }, canvas: fake().canvas });
  const warn = console.warn; console.warn = () => {};
  assert.equal(await faces.load(), false);
  console.warn = warn; fail = false;
  assert.equal(await faces.load(), true);
  assert.equal(FACE_PX, 256);
});

test("the two sheets are light", () => {
  const size = (name) => statSync(new URL(`../game/sprites/${name}`, import.meta.url)).size;
  assert.ok(size("faces.webp") + size("faces-dye.webp") < 330_000);
});
