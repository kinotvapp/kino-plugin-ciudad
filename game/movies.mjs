// Kino at the cinema: by the door a button opens what is on that day, a ticket takes him in, and a quiet screen later the film is over.
// Pure but for draw(), which paints it all on the #ui canvas. The films: films.mjs; the buildings: cinema.mjs. Modelled on ride.mjs.
//
// createMovies({ objects, films, wallet, clock, health, me, may }): objects, of the map; me, Kino's box, which stays where it is.
//   may() may he go in now (hiding.mjs)? If not, neither the listings open nor is a ticket sold, and the button says why
//   update(dt, ready)  ready: he can act. What has happened: "moved" (all is dark and the clock has jumped to the end of the film: the
//                      streets have to follow at once), "out" (back at the door) or null
//   down(x, y, id), up(id)  a finger, in view units; down: true when it is taken
//   back()   the back key: true when it closed the panel or ended the film
//   away     on his way in or inside: nobody and nothing sees him. watching: inside, the clock stands. busy: away, or at the panel
//   dir      the way he faces once out; dark: 0 to 1, the fade to black before the film; dirty: something of draw() has changed
//   seen     the titles he has seen since the page was opened
import { cut } from "./card.mjs";
import { cinemas } from "./cinema.mjs";
import { MARGIN, R, digit, shrunk } from "./fight-hud.mjs";
import { SEEN as WATCHED } from "./hiding.mjs";
import { t } from "./kit/text.mjs";
import { DAY } from "./memory.mjs";
import { pesos, priceOf } from "./prices.mjs";
import { BORDER, DARK, FONT, GREY, PANEL, RED, ROW_FONT, STEP, TOUCH, YELLOW, plate, text } from "./ride.mjs";
import { dirIndex } from "./walker.mjs";

const REACH = 48, MINUTE = 1000; // REACH: from the middle of the step
const EARLY = 60, LATE = 20, LENGTH = 110; // game minutes: how long before a showing they sell, how late one still gets in, a film
const FADE_MS = 250, WATCH_MS = 4000, ARM_MS = 500, POOR_MS = 2000; // ARM_MS: a double tap on the ticket does not skip the film
const REST = 30, SNACK = 30; // of his battery: for the film, and more for the popcorn
const WIDTH = 580, ROW = 36, PINK = "#ff8a8a";
const FACING = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
const GENRES = { action: "acción", adventure: "aventura", animation: "animación", comedy: "comedia", crime: "crimen", documentary: "documental", drama: "drama", family: "familiar", fantasy: "fantasía",
  history: "historia", horror: "terror", music: "música", mystery: "misterio", romance: "romance", "sci-fi": "ciencia ficción", thriller: "suspenso", war: "guerra", western: "western" };

export const hourOf = (m) => { const half = m < 720 ? "a" : "p"; return `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, "0")} ${t({ es: `${half}. m.`, en: `${half}m` })}`; };
const stars = (film) => (film.rating > 0 ? `★ ${t({ es: film.rating.toFixed(1).replace(".", ","), en: film.rating.toFixed(1) })}` : "");

export function createMovies({ objects, films, wallet, clock, health, me, may = () => true }) {
  const LABEL = t({ es: "Cartelera", en: "What's on" }), NONE = t({ es: "La cartelera no está disponible ahora.", en: "The listings are not available right now." });
  const SEEN = t({ es: "Vista", en: "Seen" }), SKIP = t({ es: "Toca para saltar", en: "Tap to skip" }), SKIP_KEY = t({ es: "Espacio para saltar", en: "Space to skip" });
  const money = (n) => pesos(n).replace(" ", "");
  const doors = cinemas(objects).map(({ x, y, face, flagship, door, at }) => {
    const step = at(door, door, 16, 16), which = flagship ? 0 : 1, barrio = objects.find((o) => o.type === "barrio" && x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h)?.name;
    const ticket = priceOf("cine", "boleta", barrio), corn = priceOf("cine", "crispetas", barrio);
    return { x: step.x0, y: step.y0, which, name: films.showing(0)[which].cinema, dir: dirIndex(...FACING[face]), price: [ticket, ticket + corn],
      buy: [t({ es: `Boleta · ${money(ticket)}`, en: `Ticket · ${money(ticket)}` }), t({ es: `Con crispetas · ${money(ticket + corn)}`, en: `With popcorn · ${money(ticket + corn)}` })],
      corn: t({ es: `Crispetas · ${money(corn)}`, en: `Popcorn · ${money(corn)}` }),
      later: t({ es: `Boleta · ${money(ticket)} · se vende desde una hora antes`, en: `Ticket · ${money(ticket)} · on sale from an hour before` }),
      poor: [ticket, ticket + corn].map((n) => t({ es: `No te alcanza: ${money(n)}`, en: `Not enough money: ${money(n)}` })) };
  });
  const seen = new Set(), shown = [], box = { x: 0, y: 0, w: 0, h: 0, row: 0, buy: 0 }; // buy: from where to the right a row sells
  let can = false, spot = null, list = null, of = null, day = -1; // the door he is at; the day's rows while the panel is open, and the films and the day they are from
  let corn = 0, poor = 0, going = null, dark = 0, left = 0, dir = 0, dirty = true; // corn: 1 with popcorn; going: { film, end, corn } he has paid for; left: ms of the quiet screen
  let finger = null, held = false, W = 0, H = 0, warned = 0; // ms left of saying that he is seen

  // 0 still to come, 1 on sale, 2 past
  const stage = (row) => { const m = (row.at - clock.ms) / MINUTE; return m > EARLY ? 0 : m > -LATE ? 1 : 2; };
  const sells = () => list.some((row) => stage(row) === 1);
  function read() {
    of = films.list; day = clock.day;
    list = films.showing(clock.ms)[spot.which].shows.filter((s) => s.film).map(({ minute, film }) => ({ film, at: day * DAY + minute * MINUTE, hour: hourOf(minute) }));
  }
  function refused() {
    if (may()) return false;
    list = null; warned = POOR_MS;
    return true;
  }
  function buy(row) {
    if (refused()) return;
    if (!wallet.pay(spot.price[corn], "cine")) { poor = POOR_MS; return; }
    going = { film: row.film, end: row.at + LENGTH * MINUTE, corn };
    dir = spot.dir; dark = 0; list = null;
  }
  function leave() {
    seen.add(going.film.title);
    health.heal(REST + going.corn * SNACK);
    going = null; left = 0;
  }

  const mark = (i, v) => { if (shown[i] !== v) { shown[i] = v; dirty = true; } };
  function look() {
    mark(0, can && !going && spot); mark(1, list); mark(2, held); mark(3, poor > 0); mark(4, corn); mark(5, left > 0); mark(9, warned > 0);
    for (let i = 0; i < 3; i++) mark(6 + i, list?.[i] ? stage(list[i]) : -1);
  }

  const atX = () => W - MARGIN, atY = () => H - MARGIN - STEP; // over the fist, where on a platform the fast travel is
  function choose(x, y) {
    const n = Math.floor((y - box.y) / box.row);
    if (x < box.x || x >= box.x + box.w || y < box.y || y >= box.y + box.h) return;
    if (n === 0) { if (x >= box.x + box.w - Math.max(box.row, TOUCH)) list = null; }
    else if (n <= list.length) { if (x >= box.buy && stage(list[n - 1]) === 1) buy(list[n - 1]); }
    else if (list.length && sells()) corn = 1 - corn;
  }

  function button(ctx) {
    const x = atX(), y = atY();
    ctx.globalAlpha = held ? 1 : 0.85;
    ctx.beginPath(); ctx.arc(x, y, R - 1, 0, 2 * Math.PI); ctx.fillStyle = held ? RED : DARK; ctx.fill();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5; ctx.stroke();
    shrunk(ctx, x, y, () => reel(ctx, x, y));
    ctx.globalAlpha = 1;
    const label = warned > 0 ? t(WATCHED) : LABEL, w = ctx.measureText(label).width + 20, right = x - R - 6;
    plate(ctx, right - w, y - 13, w, 26, 13, PANEL);
    text(ctx, label, right - 10, y + 1, warned > 0 ? PINK : "#fff", "right");
  }
  // a piece of film: its holes at both sides and two pictures
  function reel(ctx, x, y) {
    plate(ctx, x - 17, y - 20, 34, 40, 4, "#000"); plate(ctx, x - 15, y - 18, 30, 36, 3, "#fff");
    for (let k = 0; k < 4; k++) for (const u of [x - 13, x + 9]) plate(ctx, u, y - 15 + 8.5 * k, 4, 5, 1, "#000");
    plate(ctx, x - 7, y - 15, 14, 14, 2, RED); plate(ctx, x - 7, y + 1, 14, 14, 2, YELLOW);
  }

  function panel(ctx, css) {
    const row = box.row = Math.max(TOUCH * css, ROW), mid = row / 2;
    box.w = Math.min(WIDTH, W - 16); box.h = row * (list.length + 2); box.x = (W - box.w) / 2; box.y = (H - box.h) / 2;
    const { x, y, w } = box, right = x + w, k = right - mid, top = y + mid;
    ctx.fillStyle = "rgba(0,0,0,0.45)"; ctx.fillRect(0, 0, W, H);
    plate(ctx, x, y, w, box.h, 10, PANEL);
    ctx.strokeStyle = BORDER; ctx.lineWidth = 1; ctx.stroke();
    ctx.font = "bold 16px sans-serif"; text(ctx, poor > 0 ? spot.poor[corn] : spot.name, x + 16, top, poor > 0 ? PINK : YELLOW);
    ctx.beginPath(); ctx.moveTo(k - 7, top - 7); ctx.lineTo(k + 7, top + 7); ctx.moveTo(k + 7, top - 7); ctx.lineTo(k - 7, top + 7);
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.stroke();
    ctx.font = FONT;
    const label = spot.buy[corn], wide = ctx.measureText(label).width + 20;
    box.buy = right - 8 - wide;
    for (let i = 0; i < list.length; i++) {
      const { film, hour } = list[i], s = stage(list[i]), at = y + row * (i + 1), ink = s === 2 ? GREY : "#fff";
      ctx.fillStyle = BORDER; ctx.fillRect(x + 8, at, w - 16, 1);
      ctx.font = FONT;
      text(ctx, hour, x + 16, at + mid, s === 2 ? GREY : YELLOW);
      digit(ctx, i + 1, x + 8, at + mid);
      let end = right - 16;
      if (s === 1) { plate(ctx, box.buy, at + 4, wide, row - 8, 6, RED); text(ctx, label, right - 18, at + mid, "#fff", "right"); end = box.buy - 10; }
      const more = [seen.has(film.title) && SEEN, stars(film)].filter(Boolean).join(" · ");
      if (more) { text(ctx, more, end, at + mid, s === 2 ? GREY : YELLOW, "right"); end -= ctx.measureText(more).width + 10; }
      ctx.font = ROW_FONT;
      text(ctx, cut(ctx, film.title, end - x - 96), x + 96, at + mid, ink);
    }
    const last = y + box.h - row, low = last + mid;
    ctx.fillStyle = BORDER; ctx.fillRect(x + 8, last, w - 16, 1);
    ctx.font = ROW_FONT;
    if (!list.length) return text(ctx, NONE, x + 16, low, "#fff");
    if (!sells()) return text(ctx, spot.later, x + 16, low, GREY);
    plate(ctx, x + 16, low - 9, 18, 18, 4, "#fff");
    if (corn) { ctx.beginPath(); ctx.moveTo(x + 20, low); ctx.lineTo(x + 24, low + 5); ctx.lineTo(x + 31, low - 5); ctx.strokeStyle = RED; ctx.lineWidth = 3; ctx.stroke(); }
    text(ctx, spot.corn, x + 44, low, "#fff");
  }

  // He from the front among the seats, the light of the film on his face; what he watches is only told.
  function theatre(ctx) {
    const { film } = going, more = [film.genres.map((g) => t({ es: GENRES[g], en: g })).join(", "), stars(film)].filter(Boolean).join(" · ");
    const disc = (x, y, r, fill) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fillStyle = fill; ctx.fill(); };
    ctx.fillStyle = "#07080d"; ctx.fillRect(0, 0, W, H);
    ctx.beginPath(); ctx.moveTo(W / 2 - 30, 0); ctx.lineTo(W / 2 + 30, 0); ctx.lineTo(W / 2 + 190, H); ctx.lineTo(W / 2 - 190, H); ctx.closePath();
    ctx.fillStyle = "rgba(170,195,255,0.08)"; ctx.fill();
    ctx.font = "bold 20px sans-serif"; text(ctx, cut(ctx, t({ es: `Viendo: ${film.title}`, en: `Watching: ${film.title}` }), W - 40), W / 2, H * 0.17, "#fff", "center");
    ctx.font = ROW_FONT; text(ctx, cut(ctx, more, W - 40), W / 2, H * 0.17 + 26, YELLOW, "center");
    ctx.save();
    ctx.translate(W / 2, H - 100);
    for (let x = -Math.ceil(W / 220) * 110; x < W / 2 + 110; x += 110) plate(ctx, x - 48, -14, 96, 130, 16, x ? "#2a0d13" : "#4a141d");
    ctx.lineCap = "round"; ctx.strokeStyle = "#3a3a42"; ctx.lineWidth = 5;
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 14, -54); ctx.lineTo(s * 32, -80); ctx.stroke(); disc(s * 33, -82, 7, RED); }
    plate(ctx, -62, -58, 124, 112, 30, "#2b2b31");
    plate(ctx, -57, -26, 114, 76, 20, RED); plate(ctx, -52, -21, 104, 66, 16, "#17171c"); plate(ctx, -46, -16, 92, 54, 14, "#dfe8ff");
    for (const s of [-1, 1]) { disc(s * 24, 6, 8, "#17171c"); disc(s * 24 + 2, 2, 3, "#fff"); disc(s * 32, 21, 5, "#ff9a9a"); }
    ctx.beginPath(); ctx.arc(0, 16, 8, 0, Math.PI); ctx.fillStyle = "#b3202a"; ctx.fill();
    if (going.corn) {
      for (const [x, y, r] of [[74, 34, 8], [86, 28, 9], [98, 34, 8], [80, 38, 8], [92, 38, 8]]) disc(x, y, r, "#fff0b8");
      plate(ctx, 66, 40, 40, 60, 3, "#fff"); for (const x of [66, 82, 98]) plate(ctx, x, 40, 8, 60, 1, RED);
    }
    ctx.restore();
    ctx.font = FONT; text(ctx, R === 30 ? SKIP : SKIP_KEY, W - 16, H - 18, GREY, "right");
  }

  const api = {
    seen,
    get away() { return going !== null; },
    get watching() { return left > 0; },
    get busy() { return going !== null || list !== null; },
    get dark() { return dark; },
    get dir() { return dir; },
    get dirty() { return dirty; },
    update(dt, ready) {
      let event = null;
      can = ready; poor -= dt; warned -= dt;
      if (left > 0) { if ((left -= dt) <= 0) { leave(); event = "out"; } }
      else if (going && (dark += dt / FADE_MS) >= 1) { dark = 0; left = WATCH_MS; clock.advance(going.end - clock.ms); event = "moved"; }
      spot = null;
      for (const d of doors) if (Math.hypot(me.x + me.w / 2 - d.x, me.y + me.h / 2 - d.y) <= REACH) spot = d;
      if (!can || !spot) list = null;
      else if (list && (of !== films.list || day !== clock.day)) read();
      look();
      return event;
    },
    down(x, y, id) {
      if (going) { if (left > 0 && left < WATCH_MS - ARM_MS) left = 1; return true; } // over with the next update
      if (list) { choose(x, y); return true; }
      if (!can || !spot || Math.hypot(x - atX(), y - atY()) > R) return false;
      finger = id; held = true; corn = 0; poor = 0;
      if (!refused()) read();
      return true;
    },
    up(id) { if (id === finger) { finger = null; held = false; } },
    back() {
      if (list) { list = null; return true; }
      if (left > 0) left = 1;
      return going !== null;
    },
    /** For the keys: what E does (at the film, skip it), and the n-th showing. */
    get act() {
      if (going) return { x: -1, y: -1, go: () => api.down(0, 0, -1) };
      if (!can || !spot || list) return null;
      return { x: atX(), y: atY(), go: () => { corn = 0; poor = 0; if (!refused()) read(); } };
    },
    option(i) { if (!list) return false; if (list[i] && stage(list[i]) === 1) buy(list[i]); return true; },
    /** The panel shut: he leaves for the title. A film paid for goes on when he is back. */
    close() { list = null; },
    /** css: a css px in view units. */
    draw(ctx, viewW, viewH, css) {
      dirty = false; W = viewW; H = viewH;
      if (going ? !left : !can || !spot) return;
      ctx.save();
      ctx.textBaseline = "middle";
      ctx.font = FONT;
      if (going) theatre(ctx); else if (list) panel(ctx, css); else button(ctx);
      ctx.restore();
    },
  };
  return api;
}
