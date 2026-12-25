// Who dresses Kino: repaints his sheet and his cell on the motorbike when his colours change, and tells them to who draws his face (outfit.mjs). The dye
// is loaded the first time it is wanted and never goes to the GPU; with nothing dyed the pictures are the drawn ones.
import { art } from "./art.mjs";
import { bleed, dyeInto, PARTS, plain } from "./outfit.mjs";
import { PAINTS, paintInto } from "./paint.mjs";

const CELL = 128, COLS = 16, ROWS = 8, SOLES = 113 / CELL; // the row under his soles (cut_kino.py FEET): his shadow stands on it
const DYES = [art("sprites/kino-dye.webp"), art("sprites/kino-moto-dye.webp")];
const KEPT = 32; // previews in cache
const BAND = 2; // rows of cells dyed at a time
const breathe = () => new Promise((done) => setTimeout(done, 0));

// Decoded before it is used, off the main thread: a lossless sheet this size would stall the frame that first draws it.
const image = (url) => new Promise((done, fail) => { const i = new Image(); i.onload = () => done(i.decode?.().then(() => i) ?? i); i.onerror = () => fail(new Error("image " + url)); i.src = url; });
const canvasOf = (width, height) => {
  const c = document.createElement("canvas"); c.width = width; c.height = height;
  return c;
};
// The pixels of a piece of a picture.
function pixels(img, x, y, w, h) {
  const g = canvasOf(w, h).getContext("2d", { willReadFrequently: true });
  g.drawImage(img, x, y, w, h, 0, 0, w, h);
  return g.getImageData(0, 0, w, h);
}
const keyOf = (colours) => PARTS.map((p) => colours[p]?.join(".") ?? "-").join("/");

/** hero: sprites/kino.webp; sheet: sprites/sheet.webp; rider: vehicle.kino of the motorbike (uv); gl: the renderer;
 *  changed(colours): after a new look, or with the dye just here; colours: what he wears, null as drawn; report(what, error). */
export function createTailor({ gl, hero, sheet, rider, changed, report, load = image }) {
  let asked = 0, look = hero, patch = null, worn = null; // what is worn now
  let ridden = 0; // the colour of the motorbike under him (paintOf), for the patch
  let dyes = null, loaded = null, cell = null; // the dye pictures: the promise, then the pictures; cell 0, 0 for previews
  const previews = new Map();
  const at = { x: 0, y: 0, w: 0, h: 0 }; // the rider's cell in sheet px
  const place = () => {
    at.x = Math.round(rider.u0 * sheet.width); at.y = Math.round(rider.v0 * sheet.height);
    at.w = Math.round(rider.u1 * sheet.width) - at.x; at.h = Math.round(rider.v1 * sheet.height) - at.y;
  };

  // A failed load is tried again the next time.
  const fetchDyes = () => (dyes ??= Promise.all(DYES.map((url) => load(url))).then((got) => (loaded = got), (e) => { dyes = null; report("dye", e); return null; }));

  function dress() {
    gl.setHero(look, COLS, ROWS, SOLES);
    gl.patchSprites(patch, at.x, at.y);
    changed(worn);
  }

  // In steps, with a frame's breath between them: all at once it is a tenth of a second on a PC, more on a phone.
  // Given up, and false, as soon as a later call has been made.
  async function repaint(colours, mine) {
    const next = async () => { await breathe(); return mine === asked; };
    place();
    const base = pixels(hero, 0, 0, COLS * CELL, ROWS * CELL);
    if (!await next()) return false;
    const dye = pixels(loaded[0], 0, 0, COLS * CELL, ROWS * CELL);
    const rows = (img, r) => ({ data: img.data.subarray(r * CELL * img.width * 4, (r + BAND) * CELL * img.width * 4) });
    for (let r = 0; r < ROWS; r += BAND) {
      if (!await next()) return false;
      const band = rows(base, r);
      dyeInto(band, rows(dye, r), colours, band);
    }
    const bike = mounted(colours);
    if (!await next()) return false;
    look = base; patch = bike; worn = colours;
    return true;
  }

  // The rider's cell in colours, the bike painted before he is: the shader would take a green shirt of his for paint.
  function mounted(colours) {
    const bike = pixels(sheet, at.x, at.y, at.w, at.h);
    bleed(bike); // the canvas lost what was under the clear pixels
    if (ridden) paintInto(bike.data, PAINTS[ridden - 1].rgb);
    return dyeInto(bike, pixels(loaded[1], 0, 0, at.w, at.h), colours, bike);
  }

  /** He is drawn on a motorbike of that colour: what the shader is still to paint of his cell, 0 when it is painted here. */
  function ride(paint) {
    const changes = paint !== ridden;
    ridden = paint;
    if (!worn) return paint;
    if (changes) gl.patchSprites(patch = mounted(worn), at.x, at.y);
    return 0;
  }

  /** Puts colours on him: { hair, top, legs }, each null or [r, g, b]. Resolves to whether he wears them; of two calls that
   *  cross, the later wins. */
  function wear(colours) {
    const mine = ++asked, want = {};
    for (const p of PARTS) want[p] = colours?.[p] ? [...colours[p]] : null;
    if (plain(want)) {
      if (look !== hero) { look = hero; patch = worn = null; dress(); }
      return Promise.resolve(true);
    }
    return fetchDyes().then(async (got) => {
      if (!got || mine !== asked || !await repaint(want, mine)) return false;
      dress();
      return true;
    }).catch((e) => { report("dye", e); return false; });
  }

  // Cell 0, 0 in colours, as a canvas; null while the dye is not here.
  function portrait(colours) {
    const key = keyOf(colours);
    let c = previews.get(key);
    if (c) return c;
    if (!loaded) return null;
    cell ??= { base: pixels(hero, 0, 0, CELL, CELL), dye: pixels(loaded[0], 0, 0, CELL, CELL) };
    c = canvasOf(CELL, CELL);
    const g = c.getContext("2d"), out = g.createImageData(CELL, CELL);
    g.putImageData(dyeInto(cell.base, cell.dye, colours, out), 0, 0);
    if (previews.size >= KEPT) previews.delete(previews.keys().next().value);
    previews.set(key, c);
    return c;
  }

  /** Kino from the front, standing, on a 2D canvas: a square of side h with its corner at (x, y). Until the dye is here he is
   *  drawn as he is, and changed() tells when to draw again. */
  function preview(ctx, x, y, h, colours) {
    let own = null;
    if (!plain(colours)) {
      own = portrait(colours);
      if (!own && !dyes) fetchDyes().then((got) => got && changed(worn));
    }
    const smooth = ctx.imageSmoothingEnabled;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(own ?? hero, 0, 0, CELL, CELL, x, y, h, h);
    ctx.imageSmoothingEnabled = smooth;
  }

  return { wear, preview, dress, ride };
}
