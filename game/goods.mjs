// The picture of each thing that is bought, on a small canvas made once: its cell of sprites/goods.webp (tools/make_goods.py),
// or its emoji while the game has no sheet.
export const SHEET = false; // true once sprites/goods.webp is in the game: until then nothing asks for it
export const PX = 128, COLUMNS = 4, URL_OF_SHEET = "sprites/goods.webp";
// In the order of the sheet's cells.
export const GOODS = { gaseosa: "🥤", empanada: "🥟", tinto: "☕", pan: "🥖", desayuno: "🍳", almuerzo: "🍛", sopa: "🍲", torta: "🍰", fruta: "🍎", jugo: "🧃", "hot-dogs": "🌭", arepas: "🫓",
  "ice-cream": "🍦", wafers: "🧇", sweets: "🍬", flowers: "💐", curitas: "🩹", remedio: "💊", urgencias: "🚑", consulta: "🩺", recarga: "🔋", camiseta: "👕", pantalon: "👖", tinte: "🧴",
  boleta: "🎟️", crispetas: "🍿", savings: "🐷", mercado: "🛒" };
const SAME = { coffee: "tinto", fruit: "fruta", empanadas: "empanada" };

export function createGoods({ sheet = SHEET, canvas = () => globalThis.document?.createElement("canvas"), Picture = globalThis.Image } = {}) {
  const kept = new Map(); // "thing colour source" -> canvas
  let art = null, loading = null;

  function load() {
    loading = new Picture();
    loading.onload = () => { art = loading; };
    loading.onerror = () => console.warn("goods", URL_OF_SHEET); // the emoji stay
    loading.src = URL_OF_SHEET;
  }

  return {
    /** The sheet is here: who has drawn an emoji draws again. */
    get ready() { return art !== null; },
    /** The thing centred in a square canvas, or null where there is none to make. rgb: the colour a white shirt or trousers are dyed. */
    pictureOf(thing, rgb = null) {
      const name = SAME[thing] ?? thing, emoji = GOODS[name];
      if (!emoji) return null;
      if (sheet && !loading) load();
      const key = `${name} ${rgb ?? ""} ${art ? "sheet" : "emoji"}`;
      let c = kept.get(key);
      if (c) return c;
      c = canvas();
      if (!c) return null;
      c.width = c.height = PX;
      const g = c.getContext("2d");
      const draw = () => {
        if (art) {
          const i = Object.keys(GOODS).indexOf(name);
          g.drawImage(art, (i % COLUMNS) * PX, Math.floor(i / COLUMNS) * PX, PX, PX, 0, 0, PX, PX);
        } else {
          g.font = "100px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillStyle = "#fff";
          g.fillText(emoji, PX / 2, PX * 0.55);
        }
      };
      if (rgb && !art) g.filter = "grayscale(1) brightness(1.8)"; // an emoji comes in its own colour
      draw();
      if (rgb) {
        g.filter = "none";
        g.globalCompositeOperation = "multiply"; g.fillStyle = `rgb(${rgb.join(",")})`; g.fillRect(0, 0, PX, PX);
        g.filter = art ? "none" : "grayscale(1)";
        g.globalCompositeOperation = "destination-in"; draw(); // the multiply has filled the square
      }
      kept.set(key, c);
      return c;
    },
  };
}
export const goods = createGoods();
export const pictureOf = goods.pictureOf;
