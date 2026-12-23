// Kino in other colours: his hair, shirt and trousers repainted on the CPU, once, from the dye sheet of tools/dye_kino.py
// (R how much of the pixel is that part, G the light of the cloth there, B the part). Pure: no DOM, no GL.
export const PARTS = ["hair", "top", "legs"];
const ID = { hair: 85, top: 170, legs: 255 }; // the dye's B
/** The parts' usual colours as drawn (tools/dye_kino.py has the same): what a part's share of a pixel is taken off as. */
export const CLOTH = { hair: [33, 26, 23], top: [55, 57, 65], legs: [24, 29, 44] };
// How hard the folds show (the hair's own light runs much wider than cloth's), and how much the highlights lift towards white.
const FOLDS = { hair: 0.65, top: 0.9, legs: 0.8 }, SHINE = { hair: 0.3, top: 0.22, legs: 0.22 };
// No cloth is pure black or pure white: there would be no room left for its folds.
const DARKEST = 14, LIGHTEST = 232;

// For each light the dye can say (0..255, 128 the usual), r, g, b: the colour of the cloth there, and the drawn cloth's.
function tables(part, colour) {
  const tint = new Float32Array(256 * 3), drawn = new Float32Array(256 * 3);
  const pale = (colour[0] * 0.299 + colour[1] * 0.587 + colour[2] * 0.114) / 255, folds = FOLDS[part] * (1 - 0.35 * pale); // a pale cloth shades softer
  for (let k = 0; k < 3; k++) {
    const c = DARKEST + colour[k] * (LIGHTEST - DARKEST) / 255;
    for (let g = 0; g < 256; g++) {
      const l = g / 128;
      tint[g * 3 + k] = l < 1 ? c * l ** folds : c + (255 - c) * Math.min(1, (l - 1) * SHINE[part]);
      drawn[g * 3 + k] = CLOTH[part][k] * l;
    }
  }
  return { tint, drawn };
}

/** base repainted into out (both RGBA {data, width, height}, of the dye's size; they may be the same). colours: { hair, top,
 *  legs }, each null (that part as drawn) or [r, g, b]. */
export function dyeInto(base, dye, colours, out) {
  const b = base.data, d = dye.data, o = out.data, by = new Array(256).fill(null);
  if (d.length !== b.length || o.length !== b.length) throw new Error("dye: not one size");
  for (const part of PARTS) if (colours?.[part]) by[ID[part]] = tables(part, colours[part]);
  if (o !== b) o.set(b);
  for (let i = 0; i < d.length; i += 4) {
    const amount = d[i];
    if (amount === 0) continue;
    const to = by[d[i + 2]];
    if (to === null) continue;
    // a: the cloth's share of the pixel, swapped for the new cloth; what is left is the skin or whatever lies beside it.
    // Where it is all cloth (own near 1) nothing of the drawn colour is left, or the jeans' wash would tinge the new one.
    const a = amount / 255, own = a * a * a * a, at = d[i + 1] * 3, { tint, drawn } = to;
    o[i] = b[i] * (1 - own) + a * tint[at] - (a - own) * drawn[at];
    o[i + 1] = b[i + 1] * (1 - own) + a * tint[at + 1] - (a - own) * drawn[at + 1];
    o[i + 2] = b[i + 2] * (1 - own) + a * tint[at + 2] - (a - own) * drawn[at + 2];
  }
  return out;
}

/** Whether nothing is dyed. */
export const plain = (colours) => PARTS.every((part) => !colours?.[part]);

/** "hair:ffd34d,top:ffffff" as colours; what is not said, or not a colour, is null. */
export function coloursOf(text) {
  const out = { hair: null, top: null, legs: null };
  for (const piece of String(text ?? "").split(",")) {
    const m = /^(hair|top|legs):([0-9a-f]{6})$/i.exec(piece);
    if (m) out[m[1].toLowerCase()] = [0, 2, 4].map((i) => parseInt(m[2].slice(i, i + 2), 16));
  }
  return out;
}

/** The clear pixels take the colour beside them, in place: a texture that is filtered mixes them into the edges. */
export function bleed({ data, width, height }, reach = 8) {
  const seen = new Uint8Array(width * height);
  for (let i = 0; i < seen.length; i++) seen[i] = data[i * 4 + 3] > 0 ? 1 : 0;
  for (let pass = 0; pass < reach; pass++) {
    const found = [];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (seen[i]) continue;
      let r = 0, g = 0, b = 0, n = 0;
      for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, y > 0 ? i - width : -1, y < height - 1 ? i + width : -1]) {
        if (j < 0 || !seen[j]) continue;
        r += data[j * 4]; g += data[j * 4 + 1]; b += data[j * 4 + 2]; n++;
      }
      if (n) { data[i * 4] = r / n; data[i * 4 + 1] = g / n; data[i * 4 + 2] = b / n; found.push(i); }
    }
    for (const i of found) seen[i] = 1;
  }
}
