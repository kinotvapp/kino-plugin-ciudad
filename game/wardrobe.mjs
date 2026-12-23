// What Kino wears and the colours he has bought: a catalogue for each part and what is stored. No money here: the shop takes it (shopping.mjs).
//
// createWardrobe({ storage, now, onChange })  onChange(look): after what was kept is read, and on every change
//   look()            { hair, top, legs }: [r,g,b], or null for the colour he came with
//   worn(part)        the key he wears; owns(part, key)  his for ever (the original always)
//   buy(part, key)    paid for: his, and put on. wear(part, key)  false when it is not his
//   said()            { hair, top, legs }: each { es, en }, how he is described in words (talk.mjs)
//   load(), save(leaving)  like needs.mjs
import { PRICES } from "./prices.mjs";

const KEY = "ciudad.wardrobe", SAVE_MS = 10000, ORIGINAL = "original";
const both = (es, en) => ({ es, en });
const colour = (price, key, es, en, rgb, say) => ({ key, name: both(es, en), rgb, price, say });
// swatch: the look of the original, only to show it
const own = (es, en, swatch, say) => ({ key: ORIGINAL, name: both(es, en), rgb: null, price: 0, swatch, say });
const shirt = (key, es, en, rgb, fem = es.toLowerCase()) => colour(PRICES.market.camiseta, key, es, en, rgb, both(`camiseta ${fem}`, `${en.toLowerCase()} T-shirt`));
const trousers = (key, es, en, rgb, say = both(`pantalón ${es.toLowerCase()}`, `${en.toLowerCase()} trousers`)) => colour(PRICES.market.pantalon, key, es, en, rgb, say);
const dye = (key, es, en, rgb, said = `${en.toLowerCase()}-haired`) => colour(PRICES.drogueria.tinte, key, es, en, rgb, both(`pelo ${es.toLowerCase()}`, said));

export const CATALOG = {
  top: [own("Gris (original)", "Grey (original)", [125, 127, 132], both("camiseta gris", "grey T-shirt")),
    shirt("white", "Blanco", "White", [232, 230, 224], "blanca"), shirt("black", "Negro", "Black", [42, 42, 46], "negra"), shirt("red", "Rojo", "Red", [176, 52, 52], "roja"),
    shirt("yellow", "Amarillo", "Yellow", [222, 180, 60], "amarilla"), shirt("blue", "Azul", "Blue", [52, 92, 160]), shirt("green", "Verde", "Green", [62, 130, 84]),
    shirt("orange", "Naranja", "Orange", [214, 116, 48]), shirt("pink", "Rosado", "Pink", [220, 130, 152], "rosada"), shirt("purple", "Morado", "Purple", [118, 82, 148], "morada"), shirt("sky", "Celeste", "Sky blue", [122, 176, 214])],
  legs: [own("Jean oscuro (original)", "Dark jeans (original)", [56, 68, 94], both("bluyines", "jeans")),
    trousers("black", "Negro", "Black", [36, 36, 40]), trousers("light-jean", "Jean claro", "Light jeans", [116, 148, 184], both("bluyines claros", "light jeans")),
    trousers("beige", "Beige", "Beige", [188, 166, 128]), trousers("grey", "Gris", "Grey", [128, 128, 126]), trousers("white", "Blanco", "White", [224, 220, 210]),
    trousers("olive", "Verde oliva", "Olive green", [108, 112, 68]), trousers("wine", "Vinotinto", "Burgundy", [110, 40, 54])],
  hair: [own("Negro (original)", "Black (original)", [32, 30, 32], both("pelo oscuro", "dark-haired")),
    dye("brown", "Castaño", "Brown", [108, 68, 40]), dye("blond", "Rubio", "Blond", [214, 176, 104], "blond"), dye("red", "Rojo", "Red", [168, 68, 40]),
    dye("grey", "Gris", "Grey", [160, 160, 164]), dye("blue", "Azul", "Blue", [56, 90, 170]), dye("pink", "Rosado", "Pink", [214, 104, 150]), dye("green", "Verde", "Green", [64, 140, 90])],
};
const PARTS = Object.keys(CATALOG);
const find = (part, key) => CATALOG[part]?.find((c) => c.key === key);
export const ORIGINALS = Object.fromEntries(PARTS.map((part) => [part, CATALOG[part][0].say]));

export function createWardrobe({ storage, now = Date.now, onChange = () => {} }) {
  const wearing = Object.fromEntries(PARTS.map((p) => [p, ORIGINAL])), owned = Object.fromEntries(PARTS.map((p) => [p, new Set()]));
  const changed = new Set(); // parts put on before the read: they stand
  let dirty = false, unread = true, loading = false, savedAt = -Infinity;
  const owns = (part, key) => key === ORIGINAL ? part in owned : !!owned[part]?.has(key);
  const look = () => Object.fromEntries(PARTS.map((p) => [p, find(p, wearing[p]).rgb]));

  async function load() {
    if (!unread || loading) return;
    loading = true;
    try {
      const kept = await storage.get(KEY);
      unread = false;
      let s = null;
      try { s = JSON.parse(kept); } catch { /* starts over */ }
      if (s?.v === 1) {
        for (const part of PARTS) {
          const list = s.owned?.[part];
          if (Array.isArray(list)) for (const key of list) if (key !== ORIGINAL && find(part, key)) owned[part].add(key);
          const key = s.wearing?.[part];
          if (!changed.has(part) && owns(part, key)) wearing[part] = key;
        }
        onChange(look());
      }
    } catch { /* not read: tried again at the next save */ }
    loading = false;
  }

  async function write() {
    if (unread) await load();
    if (unread || !dirty) return;
    dirty = false;
    try { await storage.set(KEY, JSON.stringify({ v: 1, wearing, owned: Object.fromEntries(PARTS.map((p) => [p, [...owned[p]]])) })); } catch { dirty = true; }
  }

  /** Writes at most every 10 s, `leaving` writes now; a promise only when it writes. */
  function save(leaving = false) {
    if ((!dirty && !unread) || loading || (!leaving && Math.abs(now() - savedAt) < SAVE_MS)) return;
    savedAt = now();
    return write();
  }

  function put(part, key) {
    wearing[part] = key; changed.add(part); dirty = true;
    onChange(look());
    save(true);
  }

  return {
    look,
    worn: (part) => wearing[part],
    owns,
    buy(part, key) {
      if (!find(part, key)) return false;
      if (key !== ORIGINAL) owned[part].add(key);
      put(part, key);
      return true;
    },
    wear(part, key) {
      if (!owns(part, key)) return false;
      put(part, key);
      return true;
    },
    said: () => Object.fromEntries(PARTS.map((p) => [p, find(p, wearing[p]).say])),
    load,
    save,
  };
}
