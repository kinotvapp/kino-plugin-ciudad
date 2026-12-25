// A neighbour's face for the card and the talk: their head of sprites/faces.webp (tools/make_faces.py), in their own skin,
// hair or cap and top, the same colours they are seen with in the street.
import { art } from "./art.mjs";
import { COLOURS, dyeOf } from "./clothes.mjs";
import { LOOKS, POLICE, UNIFORMS, WEAR } from "./looks.mjs";

export const FACE_PX = 256, KEPT = 24;
const HEAD_0 = { f: 2125, m: 500 }, PIECES = 125, HEADS = 8, UNIT = 1.6; // HEAD_0: the piece in PARTS of the first head of each sex
const URLS = [art("sprites/faces.webp"), art("sprites/faces-dye.webp")];
const PARTS = ["skin", "hair", "top"];

/** The cell of the sheet (women 0-7, men 8-15) of who wears this, or -1. police: in the uniform, with its cap. */
export function cellOf(look, police = false) {
  const sex = LOOKS[look]?.sex, wear = (police && UNIFORMS[POLICE[look]]?.wear) || WEAR[look];
  const head = wear ? (wear[2] - HEAD_0[sex]) / PIECES : -1;
  return head >= 0 && head < HEADS ? (sex === "m" ? HEADS : 0) + head : -1;
}

/** Dyes the pixels of a face (RGBA) in place. mask: its dye pixels; row: 16 bytes of COLOURS; wears: { skin, hair, top } over them. */
export function dyeFace(data, mask, colours, row, wears = null) {
  const c = [], a = [];
  for (let k = 0; k < 3; k++) {
    const at = row * 16 + k * 4;
    c.push(wears?.[PARTS[k]] ?? [colours[at], colours[at + 1], colours[at + 2]]);
    a.push(wears?.[PARTS[k]] ? 0 : colours[at + 3] / 255 * 0.8); // the exponent of lit() (topdown-gl's shader)
  }
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3] || !(mask[i] | mask[i + 1] | mask[i + 2])) continue;
    const light = Math.min(1, Math.max(0.001, UNIT * (mask[i] + mask[i + 1] + mask[i + 2]) / 255 + Math.min(data[i], data[i + 1], data[i + 2]) / 255));
    for (let k = 0; k < 3; k++) {
      if (!mask[i + k]) continue;
      const w = UNIT * mask[i + k] / 255 * (a[k] ? light ** a[k] : 1);
      data[i] += w * c[k][0]; data[i + 1] += w * c[k][1]; data[i + 2] += w * c[k][2]; // clamped by the array
    }
  }
}

const image = (url) => new Promise((done, fail) => { const i = new Image(); i.onload = () => done(i.decode?.().then(() => i) ?? i); i.onerror = () => fail(new Error("image " + url)); i.src = url; });
const canvasOf = (size) => { const c = document.createElement("canvas"); c.width = c.height = size; return c; };

export function createFaces({ load = image, canvas = canvasOf } = {}) {
  const kept = new Map(); // "cell row" -> canvas, the latest used last
  let sheets = null, loading = null, desk = null;

  // The pixels of a cell of one of the two sheets, on the one desk.
  function cut(sheet, cell) {
    desk ??= canvas(FACE_PX).getContext("2d", { willReadFrequently: true });
    desk.clearRect(0, 0, FACE_PX, FACE_PX);
    desk.drawImage(sheet, (cell % HEADS) * FACE_PX, Math.floor(cell / HEADS) * FACE_PX, FACE_PX, FACE_PX, 0, 0, FACE_PX, FACE_PX);
    return desk.getImageData(0, 0, FACE_PX, FACE_PX);
  }

  return {
    /** The sheets. A failed load is tried again the next time. */
    load() {
      return (loading ??= Promise.all(URLS.map((url) => load(url))).then((got) => !!(sheets = got), (e) => { loading = null; console.warn("faces", e); return false; }));
    },
    /** A FACE_PX canvas, or null (not loaded yet, or nobody with a head here). uniform: "police" | "crew" (an ambulance's). */
    faceOf(look, variant = 0, { uniform = null, wears = null } = {}) {
      const police = uniform === "police" && !!UNIFORMS[POLICE[look]];
      const cell = sheets ? cellOf(look, police) : -1;
      if (cell < 0) return null;
      const row = police ? UNIFORMS[POLICE[look]].dye : dyeOf(look, variant, uniform === "crew");
      const key = wears ? `${cell} ${row} ${PARTS.map((p) => wears[p]?.join(".") ?? "").join("/")}` : `${cell} ${row}`;
      let face = kept.get(key);
      if (face) kept.delete(key);
      else {
        const pixels = cut(sheets[0], cell);
        dyeFace(pixels.data, cut(sheets[1], cell).data, COLOURS, row, wears);
        face = canvas(FACE_PX);
        face.getContext("2d").putImageData(pixels, 0, 0);
        if (kept.size >= KEPT) kept.delete(kept.keys().next().value);
      }
      kept.set(key, face);
      return face;
    },
  };
}
