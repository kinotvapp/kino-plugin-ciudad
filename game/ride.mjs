// Kino on TransmiKino: from a platform he boards a bus or travels at once to another station; on the bus he rides until he gets
// off. Pure but for draw(), which paints it all on the #ui canvas. The buses: game/transit.mjs.
//
// createRide({ transit, wallet, clock, citizens, me }): wallet, of money.mjs; clock, of clock.mjs; me, Kino's box, moved here.
//   update(dt, ready)  after transit.update; ready: he can act. What has happened: "on", "off" (now on a platform beside), "moved"
//                      (far away: the camera and the streets have to follow at once) or null
//   A fare paid gives a transfer: the next boarding, on any line, is free within 60 game minutes of the end of the ride.
//   down(x, y, id), up(id)  a finger, in view units; down: true when it is taken
//   aboard   on a bus: not to be drawn. away: that, or on his way: nobody and nothing sees him. busy: that, or choosing: he does not walk
//   lead     what to add to his place for the camera, so that it glides to the bus and back
//   dir      the way he faces once out; dark: 0 to 1, the fade to black before he is there
//   dirty    something of draw() has changed
import { MARGIN, R, digit, shrunk } from "./fight-hud.mjs";
import { easeTo } from "./kit/td-math.mjs";
import { t } from "./kit/text.mjs";
import { PRICES, pesos } from "./prices.mjs";
import { CORNER } from "./health-hud.mjs";
import { capsule, label, orb } from "./ui-look.mjs";
import { dirIndex } from "./walker.mjs";

const INK = "#10182a"; // what is cut into the white drawing
const FADE_MS = 250, POOR_MS = 2000, GLIDE_MS = 250;
const AGAIN_MS = 500; // a second tap right after getting on or off would be one too many, and cost a fare
const ROOM = 20, CELL = 32; // ROOM: from him to the nearest person, to stand clear of them
export const STEP = 2 * R + 16, TOUCH = 44, PURSE = CORNER.w; // TOUCH: css px a finger needs; PURSE: the width of what is top left
export const DARK = "#262626", RED = "#e8292e", PANEL = "rgba(16,19,28,0.94)", BORDER = "rgba(255,255,255,0.2)", YELLOW = "#f5c518", GREY = "#9aa1b2";
export const FONT = "bold 13px sans-serif", ROW_FONT = "15px sans-serif";

/** A filled rect with round corners, and a line of text: movies.mjs paints with them too. */
export function plate(ctx, x, y, w, h, r, fill) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
}
export function text(ctx, s, x, y, colour, align = "left") { ctx.fillStyle = colour; ctx.textAlign = align; ctx.fillText(s, x, y); }

const TRANSFER_MS = 60000; // 60 game minutes from where the paid ride ended, as a ride alone may take longer: then the next bus, of any line, is free, once
const SKIP_MS = 40000; // the most the city's clock jumps on fast travel, 40 game minutes: nobody should lose half a morning by it
// The round buttons from the top down, over the fist: a place for each side of the platform, so that none moves when a bus comes or goes.
const UPPER = 1, LOWER = 2, TRAVEL = 3;

export function createRide({ transit, wallet, clock, citizens, me, fare = PRICES.transit.transmikino }) {
  const lead = { x: 0, y: 0 }, price = pesos(fare).replace(" ", ""), shown = [];
  const say = { [UPPER]: "", [LOWER]: "", travel: t({ es: "Viaje rápido", en: "Fast travel" }), pill: "", head: "" };
  const POOR = t({ es: `No te alcanza: ${price}`, en: `Not enough money: ${price}` }), HERE = t({ es: "Estás aquí", en: "You are here" }), FREE = t({ es: "Transbordo gratis", en: "Free transfer" });
  let can = false, stop = null, upper = null, lower = null; // the platform he stands on, the bus he can board on each side
  let bus = null, side = 0, leg = 0, starts = 0, asked = false; // side: the button he boarded by, now to get off; asked: at the next stop
  let list = null, to = null, takes = 0, dark = 0, fresh = false; // the stations to choose from while the panel is open; where he is going and the ms it takes; just put there
  let paid = false, free = -1; // on a fare that gives a transfer; the clock until which the next one is free
  let poor = 0, poorAt = 0, calm = 0, event = null, dir = 0, dirty = true;
  let finger = null, held = 0; // the button under it, 0 for none
  let W = 0, H = 0; // of the view, when last painted
  const box = { x: 0, y: 0, w: 0, h: 0, col: 0, row: 0, rows: 0 }; // the panel, and one station of it

  const cx = () => me.x + me.w / 2, cy = () => me.y + me.h / 2;
  const within = ({ x, y, w, h }) => cx() >= x && cx() < x + w && cy() >= y && cy() < y + h;
  function put(x, y) {
    lead.x += cx() - x; lead.y += cy() - y;
    me.x = x - me.w / 2; me.y = y - me.h / 2;
  }
  function space(x, y) {
    let d = ROOM;
    for (let i = 0; i < citizens.count; i++) { const p = citizens.at(i); d = Math.min(d, Math.hypot(p.x - x, p.y - y)); }
    return d;
  }
  // On the cell nearest to (x, y) with nobody in it, else the one with most room, looking to the turnstiles.
  function stand(at, x, y) {
    const w = at.wait;
    let bx = 0, by = 0, best = -1, bestD = 0;
    for (let v = w.y + CELL / 2; v < w.y + w.h; v += CELL) for (let u = w.x + CELL / 2; u < w.x + w.w; u += CELL) {
      const room = space(u, v), d = Math.hypot(u - x, v - y);
      if (room > best || (room === best && d < bestD)) { best = room; bestD = d; bx = u; by = v; }
    }
    put(bx, by);
    dir = dirIndex(at.x - w.x - w.w / 2, at.y - w.y - w.h / 2);
  }
  function ends() { if (paid) free = clock.ms + TRANSFER_MS; paid = false; }
  function arrive(at, x, y) {
    ends(); stand(at, x, y);
    lead.x = lead.y = 0; fresh = true; event = "moved";
  }

  const openOn = (which) => (which === UPPER ? upper : lower);
  function pay() {
    if (wallet.pay(fare, "transit")) return paid = true;
    poor = POOR_MS;
    return false;
  }
  function board(which) {
    poorAt = which;
    if (clock.ms < free) free = -1;
    else if (!pay()) return;
    bus = openOn(which); side = which; leg = bus.leg; starts = transit.starts;
    asked = false; poor = 0; calm = AGAIN_MS; event = "on";
    put(bus.x, bus.y);
  }
  function getOff() {
    const at = bus.next, { x, y } = bus;
    bus = null; calm = AGAIN_MS; event = "off"; ends();
    stand(at, x, y);
  }
  function follow() {
    if (!bus.placed || bus.leg !== leg || transit.starts !== starts) { // gone, or the clock was set
      let near = null, best = Infinity;
      for (const s of bus.line.stops) { const d = Math.hypot(s.x - cx(), s.y - cy()); if (d < best) { best = d; near = s; } }
      bus = null;
      return arrive(near, near.x, near.y);
    }
    me.x = bus.x - me.w / 2; me.y = bus.y - me.h / 2;
    if (bus.doors && (asked || bus.next === transit.terminal(bus))) getOff();
  }
  function go(there) {
    if (!pay()) return;
    to = there; list = null; dark = poor = 0;
    takes = Math.min(SKIP_MS, transit.travelMs(stop, there, clock.hour));
  }

  const mark = (i, v) => { if (shown[i] === v) return false; shown[i] = v; return true; };
  // What shows, compared one by one: strings are made only when something is new.
  function look() {
    const lit = can && !to, next = bus && transit.following(bus);
    let news = mark(0, lit);
    news = mark(1, stop) || news; news = mark(2, upper) || news; news = mark(10, lower) || news; news = mark(3, bus) || news; news = mark(4, asked) || news;
    news = mark(5, next) || news; news = mark(6, bus !== null && transit.arriving(bus)) || news; news = mark(7, poor > 0) || news; news = mark(8, held) || news; news = mark(9, list) || news; news = mark(11, clock.ms < free) || news;
    if (!news) return;
    dirty = true;
    say.head = poor > 0 ? POOR : `${say.travel} · ${price}`;
    if (!bus) {
      for (const which of [UPPER, LOWER]) if (openOn(which)) {
        const { name } = transit.terminal(openOn(which));
        say[which] = poor > 0 && poorAt === which ? POOR : t({ es: `A ${name} · ${shown[11] ? FREE : price}`, en: `To ${name} · ${shown[11] ? FREE : price}` });
      }
      return;
    }
    const { name } = next;
    say[side] = asked ? t({ es: `Se baja en ${name}`, en: `Getting off at ${name}` }) : t({ es: "Bajarse", en: "Get off" });
    say.pill = `${bus.line.name} · ${transit.terminal(bus).name} · ${shown[6] ? t({ es: `Llegando a ${name}`, en: `Arriving at ${name}` }) : t({ es: `Próxima: ${name}`, en: `Next: ${name}` })}`;
  }

  // on the bus the one to get off is over the fist, whichever he boarded by: higher up is the minimap
  const atX = () => W - MARGIN, atY = (which) => H - MARGIN - (bus ? 1 : TRAVEL + 1 - which) * STEP;
  const visible = (which) => can && !to && !list && (which === TRAVEL ? stop !== null : bus ? which === side : openOn(which) !== null);
  // The place of the i-th station in the panel, under the title; as many columns as they need.
  const colOf = (i) => box.x + Math.floor(i / box.rows) * box.col, rowOf = (i) => box.y + (1 + i % box.rows) * box.row;

  function choose(x, y) {
    if (y >= box.y && y < box.y + box.row && x >= box.x + box.w - box.row && x < box.x + box.w) { list = null; return; }
    for (let i = 0; i < list.length; i++) {
      if (x < colOf(i) || x >= colOf(i) + box.col || y < rowOf(i) || y >= rowOf(i) + box.row) continue;
      if (list[i].name !== stop.name) go(list[i]);
      return;
    }
  }
  function press(which) {
    if (which === TRAVEL) { list = [...new Set(transit.lines.filter((l) => stop.lines.includes(l.name)).flatMap((l) => l.stops))]; poor = 0; }
    else if (calm > 0) return;
    else if (!bus) board(which);
    else if (bus.doors) getOff();
    else asked = !asked;
  }

  // As the fist beside it: a disc, and a white bus seen from the front; two arrows on it for the fast one.
  function button(ctx, which, words) {
    const x = atX(), y = atY(which) + (held === which ? 1.5 : 0);
    ctx.globalAlpha = held === which ? 1 : 0.85;
    orb(ctx, x, y, R, true);
    shrunk(ctx, x, y, () => front(ctx, which, x, y, INK));
    label(ctx, x - R - 6, y, words, words === POOR ? "#ff8a8a" : "#fff");
    ctx.globalAlpha = 1;
  }
  function front(ctx, which, x, y, ink) {
    plate(ctx, x - 13, y + 9, 8, 11, 2, "#fff"); plate(ctx, x + 5, y + 9, 8, 11, 2, "#fff");
    plate(ctx, x - 17, y - 19, 34, 35, 8, INK);
    plate(ctx, x - 15, y - 17, 30, 31, 6, "#fff");
    plate(ctx, x - 11, y - 9, 22, 12, 2, ink); plate(ctx, x - 7, y - 14, 14, 2, 1, ink);
    plate(ctx, x - 11, y + 7, 5, 4, 1, ink); plate(ctx, x + 6, y + 7, 5, 4, 1, ink);
    if (which === TRAVEL) {
      ctx.lineJoin = "round";
      ctx.beginPath();
      for (const u of [x - 9, x]) { ctx.moveTo(u, y - 9); ctx.lineTo(u + 9, y - 2); ctx.lineTo(u, y + 5); ctx.closePath(); }
      ctx.strokeStyle = INK; ctx.lineWidth = 4; ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.fill();
    }
  }

  function panel(ctx, css) {
    box.row = TOUCH * css;
    const fit = Math.max(1, Math.floor((H - 8) / box.row) - 1), cols = Math.ceil(list.length / fit);
    box.rows = Math.ceil(list.length / cols); box.col = Math.min(300, (W - 16) / cols);
    box.w = cols * box.col; box.h = (box.rows + 1) * box.row; box.x = (W - box.w) / 2; box.y = (H - box.h) / 2;
    ctx.fillStyle = "rgba(0,0,0,0.45)"; ctx.fillRect(0, 0, W, H);
    plate(ctx, box.x, box.y, box.w, box.h, 10, PANEL);
    ctx.strokeStyle = BORDER; ctx.lineWidth = 1; ctx.stroke();
    const mid = box.row / 2, k = box.x + box.w - mid, y = box.y + mid;
    ctx.font = "bold 16px sans-serif"; text(ctx, say.head, box.x + 16, y, poor > 0 ? "#ff8a8a" : YELLOW);
    ctx.beginPath(); ctx.moveTo(k - 7, y - 7); ctx.lineTo(k + 7, y + 7); ctx.moveTo(k + 7, y - 7); ctx.lineTo(k - 7, y + 7);
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.stroke();
    ctx.font = ROW_FONT;
    for (let i = 0; i < list.length; i++) {
      const x = colOf(i), top = rowOf(i), here = list[i].name === stop.name, first = i % box.rows === 0, last = i % box.rows === box.rows - 1 || i === list.length - 1;
      ctx.fillStyle = BORDER; ctx.fillRect(x + 8, top, box.col - 16, 1);
      ctx.fillStyle = RED; ctx.fillRect(x + 21, first ? top + mid : top, 4, first || last ? mid : box.row); // the line, from stop to stop
      ctx.beginPath(); ctx.arc(x + 23, top + mid, 6, 0, 2 * Math.PI); ctx.fillStyle = here ? YELLOW : "#fff"; ctx.fill();
      text(ctx, list[i].name, x + 42, top + mid, here ? GREY : "#fff");
      digit(ctx, i + 1, x + 9, top + mid);
      if (here) text(ctx, HERE, x + box.col - 14, top + mid, YELLOW, "right");
    }
  }

  return {
    lead,
    get aboard() { return bus !== null; },
    get away() { return bus !== null || to !== null; },
    get busy() { return bus !== null || to !== null || list !== null; },
    /** He stands where buses stop: up to three buttons show, over the fist. */
    get platform() { return stop !== null; },
    get dark() { return dark; },
    get dir() { return dir; },
    get dirty() { return dirty; },
    update(dt, ready) {
      can = ready;
      poor -= dt; calm -= dt;
      lead.x = easeTo(lead.x, 0, dt, GLIDE_MS); lead.y = easeTo(lead.y, 0, dt, GLIDE_MS);
      // The streets around him have been filled since: somebody may live where he stands.
      if (fresh) { fresh = false; const at = stopHere(); if (at && space(cx(), cy()) < ROOM) { stand(at, cx(), cy()); lead.x = lead.y = 0; } }
      if (to) {
        // All is black now: the clock jumps, and the streets are filled for the new hour and place.
        if ((dark += dt / FADE_MS) >= 1) { const at = to; to = null; dark = 0; clock.advance(takes); arrive(at, at.x, at.y); }
      } else if (bus) follow();
      stop = bus || to ? null : stopHere();
      if (!can || !stop) list = null;
      upper = can && stop ? transit.openAt(stop, 0) : null; lower = can && stop ? transit.openAt(stop, 1) : null;
      look();
      const e = event;
      event = null;
      return e;
    },
    down(x, y, id) {
      if (list) { choose(x, y); return true; }
      for (let which = UPPER; which <= TRAVEL; which++) {
        if (!visible(which) || Math.hypot(x - atX(), y - atY(which)) > R) continue;
        if (!held) { finger = id; held = which; press(which); }
        return true;
      }
      return false;
    },
    up(id) { if (id === finger) { finger = null; held = 0; } },
    /** The panel shut: he leaves for the title. */
    close() { list = null; },
    /** For the keys: the button E presses, the one nearest the corner, or null; the n-th station; Escape at the panel. */
    get act() {
      for (let which = TRAVEL; which >= UPPER; which--) if (visible(which)) return { x: atX(), y: atY(which), go: () => press(which) };
      return null;
    },
    option(i) { if (!list) return false; if (list[i] && list[i].name !== stop.name) go(list[i]); return true; },
    back() { const was = list !== null; list = null; return was; },
    /** css: a css px in view units. */
    draw(ctx, viewW, viewH, css) {
      dirty = false; W = viewW; H = viewH;
      if (!can || to) return;
      ctx.save();
      ctx.textBaseline = "middle";
      if (list) panel(ctx, css);
      ctx.font = FONT;
      if (visible(UPPER)) button(ctx, UPPER, say[UPPER]);
      if (visible(LOWER)) button(ctx, LOWER, say[LOWER]);
      if (visible(TRAVEL)) button(ctx, TRAVEL, say.travel);
      if (bus) {
        ctx.font = FONT;
        const w = ctx.measureText(say.pill).width + 28, x = (W - w) / 2, y = x < PURSE + 4 ? CORNER.h + 4 : 6;
        capsule(ctx, x, y, w, 26);
        text(ctx, say.pill, W / 2, y + 14, "#fff", "center");
      }
      ctx.restore();
    },
  };

  function stopHere() {
    for (let i = 0; i < transit.stops.length; i++) if (within(transit.stops[i].wait)) return transit.stops[i];
    return null;
  }
}
