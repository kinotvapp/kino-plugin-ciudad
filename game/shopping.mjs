// Kino buys: before a shop, a public place that sells, a stall or a hot dog cart a button opens what there is, at the prices of the neighbourhood.
// Clothes and hair dye open a second screen of the panel with the colours (wardrobe.mjs); looking at one buys nothing.
// At an outdoor gym he trains, at the library he reads and at the Pentecostal church he rests, for nothing. At a bank he saves and takes out. Pure but for draw(), which paints it all on the #ui canvas. Modelled on movies.mjs.
//
// createShopping({ objects, places, citizens, transit, wallet, body, clock, health, me, wardrobe, tailor, may }): body, of needs.mjs; me, Kino's box.
//   there(key) is that stall or cart there (stalls.mjs)? One that is not has no button
//   may() may he go into a shop now (hiding.mjs)? If not, its button says why and opens nothing
//   inside   the place with a door whose panel is open while it is open for the day, or null: he has gone in
//   tailor.preview(ctx, x, y, h, look) draws Kino from the front in an h by h box
//   update(dt, ready)  ready: he can act. "moved": all is dark and the clock has jumped, the streets have to follow at once; else null
//   down(x, y, id), up(id)  a finger, in view units; down: true when it is taken
//   back()   the back key: true when it went back a screen or closed the panel. close(): he leaves for the title
//   busy     at the panel, or training, reading or resting; dark: 0 to 1, the fade to black; dirty: something of draw() has changed
//   gift     what he has in hand to give away: "flowers", "sweets" or null. Whoever takes it sets it to null
//   at       the place of places.workplaces() where he stands to buy, or null
//   onBuy    null, or a function (place of places.workplaces(), thing of PRICES), called after each purchase
import { cut } from "./card.mjs";
import { MARGIN, R, digit, shrunk } from "./fight-hud.mjs";
import { goods, pictureOf } from "./goods.mjs";
import { SEEN } from "./hiding.mjs";
import { t } from "./kit/text.mjs";
import { DAY } from "./memory.mjs";
import { hourOf } from "./movies.mjs";
import { PRICES, isOpen, pesos, priceOf, spansOf } from "./prices.mjs";
import { BAD, GOLD, GREY_RING, SOFT, TEXT, UP, dimmed, font, glass, itemCard, pill, portrait, priceButton, roundButton, round, shownPicture } from "./ui-look.mjs";
import { CATALOG } from "./wardrobe.mjs";
import { BORDER, DARK, FONT, GREY, PANEL, RED, ROW_FONT, STEP, TOUCH, YELLOW, plate, text } from "./ride.mjs";

const REACH = 48, BUYER = 24, HALF = 16; // from a door step or a pump; from the middle of a buyers' cell; half a cell
const FADE_MS = 250, SAY_MS = 2000, AGAIN_MS = 500, SPENT = 30 * 1000, RESTS = 40; // AGAIN_MS: a double tap buys once; SPENT: 30 game minutes of gym, reading or rest; RESTS: of battery
const HUNGRY = 0.7, FULL = 1 / 3; // over HUNGRY he hits less hard (needs.mjs)
const WIDTH = 580, PINK = "#ff8a8a"; // WIDTH: of the colours' screen
const ROW = 36; // of the colours' screen
const SHOP_W = 620, LEAST_W = 400, CARD_W = 134, SOLE_W = 150, NARROWEST = 100, GAP = 8, PAD = 16, SOON = 60; // of the panel and its cards; SOON: game minutes before closing when the hours are told
const OFF_NAME = "rgba(255,255,255,0.45)", BARS = [["#ff5a5a", "#ff8a4d"], ["#ffb02e", "#ffd34d"], ["#5fe07f", "#b6f06a"]];
const OPEN = 0, CLOSED = 1, NOBODY = 2;
const CELL = 50, VIEW_W = 176, ACT_W = 140; // of the colours' screen: a swatch, Kino's column, its button
const css3 = (c) => `rgb(${(c.rgb ?? c.swatch).join(",")})`;

const both = (es, en) => ({ es, en });
// The bank's rows: how much of what he carries, or of what he has saved, in whole thousands.
const BANK = [["save", 1, both("Guardar todo", "Save all")], ["save", 2, both("Guardar la mitad", "Save half")], ["take", 1, both("Sacar todo", "Take out all")], ["take", 2, both("Sacar la mitad", "Take out half")]];
// What each does to him: `heal` of his battery; care: it is no food; gift: he keeps it in hand; wear: a colour of that part (no food, no care).
const THINGS = {
  gaseosa: { name: both("Gaseosa", "Soda"), heal: 10 }, empanada: { name: both("Empanada", "Empanada"), heal: 10 }, tinto: { name: both("Tinto", "Black coffee"), heal: 10 }, pan: { name: both("Pan", "Bread"), heal: 10 },
  desayuno: { name: both("Desayuno", "Breakfast"), heal: 40 }, almuerzo: { name: both("Almuerzo", "Set lunch"), heal: 40 }, sopa: { name: both("Sopa", "Soup"), heal: 20 }, torta: { name: both("Torta", "Cake"), heal: 20 },
  fruta: { name: both("Fruta", "Fruit"), heal: 10 }, jugo: { name: both("Jugo", "Juice"), heal: 10 },
  "hot-dogs": { name: both("Perro caliente", "Hot dog"), heal: 20 }, arepas: { name: both("Arepa", "Arepa"), heal: 20 }, "ice-cream": { name: both("Helado", "Ice cream"), heal: 10 }, wafers: { name: both("Oblea", "Wafer"), heal: 10 },
  fruit: { name: both("Fruta", "Fruit"), heal: 10 }, coffee: { name: both("Tinto", "Black coffee"), heal: 10 }, empanadas: { name: both("Empanada", "Empanada"), heal: 10 },
  sweets: { name: both("Dulces", "Sweets"), gift: true }, flowers: { name: both("Flores", "Flowers"), gift: true },
  curitas: { name: both("Curitas", "Band-aids"), heal: 30, care: true }, remedio: { name: both("Remedio", "Medicine"), heal: 70, care: true },
  urgencias: { name: both("Urgencias", "Emergency care"), heal: 100, care: true }, consulta: { name: both("Consulta", "Check-up"), heal: 80, care: true }, recarga: { name: both("Recarga de batería", "Battery charge"), heal: 100, care: true },
  camiseta: { name: both("Camiseta", "T-shirt"), wear: "top" }, pantalon: { name: both("Pantalón", "Trousers"), wear: "legs" }, tinte: { name: both("Tinte de pelo", "Hair dye"), wear: "hair" },
}; // no `mercado`: he has no kitchen to cook it in
// The kinds where he can do something. Not yet: taller, hotel, airport; the cinema is movies.mjs's.
const KINDS = {
  super: both("D1", "D1"), iglesia: both("Descansar", "Rest"), banco: both("Banco Kino", "Banco Kino"),
  tienda: both("Tienda", "Corner shop"), panaderia: both("Panadería", "Bakery"), drogueria: both("Droguería", "Drugstore"), corrientazo: both("Corrientazo", "Set lunches"), cafe: both("Café", "Café"),
  market: both("Plaza de mercado", "Market"), hospital: both("Hospital", "Hospital"), "health-post": both("Puesto de salud", "Health post"), gasolinera: both("Gasolinera", "Gas station"),
  gym: both("Entrenar", "Work out"), library: both("Leer", "Read"), crafts: both("Artesanías", "Crafts"),
};
const STALLS = {
  "hot-dogs": both("Perros calientes", "Hot dogs"), "ice-cream": both("Helados", "Ice cream"), arepas: both("Arepas", "Arepas"), wafers: both("Obleas", "Wafers"), fruit: both("Frutas", "Fruit"),
  coffee: both("Tintos", "Coffee"), empanadas: both("Empanadas", "Empanadas"), sweets: both("Dulces", "Sweets"), flowers: both("Flores", "Flowers"),
};

/** Who is serving at a stall or a counter, or null: only who sells ever stands in that cell (presence.mjs). */
export function attendant(citizens, seller) {
  for (let i = 0; i < citizens.count; i++) { const p = citizens.at(i); if (Math.abs(p.x - seller.x) < HALF && Math.abs(p.y - seller.y) < HALF && p.sink === 0 && !(p.out > 0)) return p; }
  return null;
}

/** The bank's rows for what he carries and what he has saved: { way, amount (0: cannot be done), why }. */
export function bankRows(balance, savings, open = true) {
  return BANK.map(([way, part, name]) => {
    const from = way === "save" ? balance : savings, amount = open ? Math.floor(from / (1000 * part)) * 1000 : 0;
    const why = amount ? null : !open ? both("El banco no responde", "The bank is not answering") : !from ? (way === "save" ? both("No tienes plata", "You have no money") : both("No tienes ahorros", "No savings"))
      : from < 1000 ? both("Menos de $ 1.000", "Under $ 1.000") : both("No alcanza para la mitad", "Too little to halve");
    return { way, name, amount, why };
  });
}

export function createShopping({ objects, places, citizens, transit, wallet, body, clock, health, me, wardrobe, tailor, may = () => true, there = () => true, face = () => null, says = () => "" }) {
  const SAY = { trained: t(both("Ya entrenaste hoy", "Already worked out today")), hungry: t(both("Kino tiene hambre", "Kino is hungry")), some: t(both("Kino tiene algo de hambre", "Kino is a bit hungry")), full: t(both("Kino está lleno", "Kino is full")),
    rested: t(both("Ya descansaste hoy", "Already rested today")), saved: t(both("Guardado", "Saved")), taken: t(both("Aquí tienes", "Here you are")),
    fine: t(both("Kino no lo necesita: batería llena", "Kino does not need it: battery full")), held: t(both("Ya lo llevas en la mano", "You already have it in hand")), nobody: t(both("No hay nadie atendiendo", "Nobody is serving")), always: t(both("Abierto las 24 horas", "Open 24 hours")),
    food: t(both("¡Que aproveche!", "Enjoy!")), wear: t(both("¡Te queda muy bien!", "Looks great on you!")), care: t(both("¡Que te mejores!", "Get well soon!")), recarga: t(both("¡Batería llena!", "Fully charged!")), gift: t(both("¡Gracias por tu compra!", "Thank you!")), give: t(both("para regalar", "to give away")) };
  const BAR = { hunger: t(both("Hambre", "Hunger")), battery: t(both("Batería", "Battery")) };
  const money = (n) => pesos(n).replace(" ", "");
  const spots = [];
  for (const place of places.workplaces()) {
    const { kind, sells } = place, name = kind === "stall" ? STALLS[sells] : KINDS[kind];
    if (!name) continue;
    const spot = { place, label: t(name), x: 0, y: 0, r: REACH };
    // a gas station has no door: he is served at the pumps
    const pumps = kind === "gasolinera" && objects.filter((o) => o.type === "pump" && Math.hypot(o.x - place.x, o.y - place.y) < 400).map((o) => ({ x: o.x + o.w / 2, y: o.y + o.h / 2 }));
    for (const { x, y } of pumps || place.buyers || [place]) spots.push({ ...spot, x, y, r: place.buyers ? BUYER : REACH });
    // a cart is served from any side: its cells for buyers are only two
    const cart = place.cart && objects.find((o) => o.type === "cart" && place.key === `stall ${Math.round(o.x)},${Math.round(o.y)}`);
    if (cart) spots.push({ ...spot, x: cart.x, y: cart.y });
  }
  // the craft stalls are only drawings on the map: nobody works there
  for (const { type, x, y } of objects) if (type === "crafts") spots.push({ place: { kind: "crafts", key: `crafts ${Math.round(x)},${Math.round(y)}`, x, y }, label: t(KINDS.crafts), x, y, r: REACH });
  const box = { x: 0, y: 0, w: 0, h: 0, row: 0 }, shown = [];
  const hits = [], cross = { x: 0, y: 0, s: 0 }; // of the panel, as last painted: its cards and its cross
  let can = false, spot = null, list = null, opens = "", hours = ""; // list: the cards while the panel is open
  let picking = null, seen = ""; // the row whose colours are on screen, and the key of the one he looks at
  const WORDS = { wear: t(both("Usar", "Wear")), worn: t(both("En uso", "Wearing")) };
  const shut = () => { list = picking = null; };
  let say = null, bad = false, saying = 0, calm = 0; // a line for two seconds; bad: it is a no
  let going = null, dark = 0, trained = -1, gift = null, dirty = true; // going: the place he trains or reads at; trained: the last day he did
  let finger = null, held = false, W = 0, H = 0;

  const free = ({ kind }) => kind === "gym" || kind === "library" || kind === "iglesia";
  const tell = (s, no = false) => { say = s; bad = no; saying = SAY_MS; };
  function onPlatform(x, y) { // there the place of the button is the fast travel's
    for (let i = 0; i < transit.stops.length; i++) { const w = transit.stops[i].wait; if (x >= w.x && x < w.x + w.w && y >= w.y && y < w.y + w.h) return true; }
    return false;
  }
  function here() {
    const x = me.x + me.w / 2, y = me.y + me.h / 2;
    let best = null, bestD = Infinity;
    for (let i = 0; i < spots.length; i++) { const s = spots[i], d = Math.hypot(x - s.x, y - s.y); if (d <= s.r && d < bestD && there(s.place.key)) { best = s; bestD = d; } }
    return best && !onPlatform(x, y) ? best : null;
  }
  const stage = ({ place }) => (!isOpen(place.kind, place.sells, clock.minuteOfDay, clock.day) ? CLOSED : place.seller && !attendant(citizens, place.seller) ? NOBODY : OPEN);
  const hunger = () => { const h = body.hunger; return h > HUNGRY ? SAY.hungry : h > FULL ? SAY.some : SAY.full; };

  function hoursOf({ kind, sells }) {
    const spans = spansOf(kind, sells, clock.day), next = spans.find((s) => clock.minuteOfDay < s[0]) ?? spansOf(kind, sells, clock.day + 1)[0];
    const said = (join, to) => spans.map(([a, b]) => `${hourOf(a)} ${to} ${hourOf(b)}`).join(` ${join} `);
    opens = next ? t(both(`Cerrado · abre a las ${hourOf(next[0])}`, `Closed · opens at ${hourOf(next[0])}`)) : "";
    hours = spans.length ? t(both(`Horario: ${said("y", "a")}`, `Hours: ${said("and", "to")}`)) : SAY.always;
  }
  function bankRead() {
    list = bankRows(wallet.balance, wallet.savings, wallet.open).map(({ way, name, amount, why }) => ({ way, amount, name: t(name), cost: amount ? money(amount) : "—", why: why ? t(why) : "" }));
  }
  function bank({ way, amount }) {
    if (calm > 0 || !amount) return;
    calm = AGAIN_MS;
    if (way === "save" ? wallet.deposit(amount) : wallet.withdraw(amount)) tell(way === "save" ? SAY.saved : SAY.taken);
    bankRead();
  }
  function read() {
    const { kind, sells, x, y } = spot.place, barrio = places.zoneAt(x, y)?.name.es;
    if (kind === "banco") return bankRead();
    list = (kind === "stall" ? [sells] : Object.keys(PRICES[kind]).filter((k) => THINGS[k])).map((thing) => {
      const { name, heal, gift: gives, care, wear } = THINGS[thing], price = priceOf(kind, thing, barrio);
      return { thing, heal, gives, care, wear, price, food: !care && !gives && !wear, name: t(name), cost: money(price), tag: gives ? SAY.give : wear ? "" : `+${heal}`,
        poor: t(both(`No te alcanza: ${money(price)}`, `Not enough money: ${money(price)}`)), thanks: wear ? SAY.wear : gives ? SAY.gift : !care ? SAY.food : SAY[thing] ?? SAY.care };
    });
  }
  function buy({ thing, heal, gives, price, food, poor, thanks }) {
    if (calm > 0) return;
    calm = AGAIN_MS;
    if (gives && gift === thing) return tell(SAY.held, true);
    if (!food && !gives && health.value >= health.max) return tell(SAY.fine, true); // care for nothing would only cost
    if (!wallet.pay(price, spot.place.kind)) return tell(poor, true);
    if (gives) gift = thing; else health.heal(heal);
    if (food) body.eat(thing);
    tell(thanks);
    api.onBuy?.(spot.place, thing);
  }
  // The button under the colours: his already, it is free; else it is paid and put on at once.
  function dress() {
    const { wear: part, price, poor, thanks, thing } = picking;
    if (calm > 0 || wardrobe.worn(part) === seen) return;
    calm = AGAIN_MS;
    if (wardrobe.owns(part, seen)) { wardrobe.wear(part, seen); return tell(thanks); }
    if (!wallet.pay(price, spot.place.kind)) return tell(poor, true);
    wardrobe.buy(part, seen);
    tell(thanks);
    api.onBuy?.(spot.place, thing);
  }
  // Once a day, also after the page was opened again: his cheer says when it was.
  const hasTrained = () => trained === clock.day || (body.cheer?.key === "gym" && Math.floor(body.cheer.since / DAY) === clock.day);
  function press() {
    const { place } = spot;
    hoursOf(place);
    if (!free(place) && place.door && !may()) tell(t(SEEN), true);
    else if (!free(place)) { say = null; picking = null; hits.length = 0; cross.s = 0; read(); }
    else if (stage(spot) === CLOSED) tell(opens, true);
    else if (place.kind === "gym" && hasTrained()) tell(SAY.trained, true);
    else if (place.kind === "iglesia" && body.rested) tell(SAY.rested, true);
    else { going = place; dark = 0; }
  }

  const seller = () => (spot.place.seller ? attendant(citizens, spot.place.seller) : null);
  // Is closing near enough to tell the hours?
  function soon() {
    const { kind, sells } = spot.place, m = clock.minuteOfDay;
    return spansOf(kind, sells, clock.day).some(([a, b]) => (m >= a && m < b && b - m <= SOON) || (m + 1440 < b && b - m - 1440 <= SOON));
  }
  // Which of the two what is sold here mends: food his hunger, care his battery.
  const barOf = () => (list.some((q) => q.food) ? "hunger" : list.some((q) => q.care) ? "battery" : null);
  // Cannot be had now: dimmed, and a tap says why. Colours open even so: what is his is free there.
  function off(q, now) {
    if (now !== OPEN) return true;
    if (q.way) return !q.amount;
    if (q.wear) return wallet.balance < q.price;
    return (q.gives && gift === q.thing) || (!q.food && !q.gives && health.value >= health.max) || wallet.balance < q.price;
  }
  function tapped(q) {
    const now = stage(spot);
    if (now !== OPEN) return tell(now === CLOSED ? opens : SAY.nobody, true);
    if (q.way) return q.amount ? bank(q) : tell(q.why, true);
    if (q.wear) { picking = q; seen = wardrobe.worn(q.wear); say = null; box.act = null; return; } // it only opens; nothing to tap until painted
    buy(q);
  }

  const mark = (i, v) => { if (shown[i] !== v) { shown[i] = v; dirty = true; } };
  function look() {
    mark(0, can && !going && spot); mark(1, list); mark(7, picking); mark(8, seen); mark(9, picking && wardrobe.worn(picking.wear)); mark(2, held); mark(3, say); mark(4, gift);
    mark(5, list && stage(spot)); mark(6, list && hunger());
    mark(10, list && Math.round(body.hunger * 100)); mark(11, list && Math.round(health.value)); mark(12, list && wallet.balance); mark(13, list && wallet.savings); mark(14, list && wallet.open);
    mark(15, list && soon()); mark(16, list && seller()?.id); mark(17, list && says(spot.place)); mark(18, list && goods.ready);
  }

  const atX = () => W - MARGIN, atY = () => H - MARGIN - STEP; // over the fist, as the cinema's
  const inside = (x, y, q) => x >= q.x && x < q.x + q.w && y >= q.y && y < q.y + q.h;
  // On the colours' screen: the arrow and the cross of its title, a swatch (only looks) or the button.
  function pick(x, y) {
    const { cell, cols, gx, gy } = box, colours = CATALOG[picking.wear];
    if (!box.act || !inside(x, y, box)) return;
    if (y < box.y + box.row) {
      if (x < box.x + box.row) { picking = null; say = null; } else if (x >= box.x + box.w - box.row) shut();
    } else if (inside(x, y, box.act)) dress();
    else {
      const u = Math.floor((x - gx) / cell), v = Math.floor((y - gy) / cell), c = u >= 0 && u < cols && v >= 0 ? colours[v * cols + u] : null;
      if (c) { seen = c.key; say = null; }
    }
  }
  function choose(x, y) {
    if (picking) return pick(x, y);
    if (Math.abs(x - cross.x) <= cross.s / 2 && Math.abs(y - cross.y) <= cross.s / 2) return shut();
    for (let i = 0; i < hits.length && i < list.length; i++) if (inside(x, y, hits[i])) return tapped(list[i]);
  }

  function line(ctx, points, colour, width) {
    ctx.beginPath(); for (let i = 0; i < points.length; i += 2) ctx[i ? "lineTo" : "moveTo"](points[i], points[i + 1]);
    ctx.strokeStyle = colour; ctx.lineWidth = width; ctx.stroke();
  }
  function icon(ctx, kind, x, y) {
    if (kind === "gym") { // a dumbbell
      plate(ctx, x - 12, y - 2, 24, 4, 1, "#fff");
      for (const s of [-1, 1]) { plate(ctx, x + s * 11 - 3, y - 11, 6, 22, 2, RED); plate(ctx, x + s * 17 - 2, y - 7, 4, 14, 2, "#fff"); }
    } else if (kind === "banco") { // a coin
      ctx.beginPath(); ctx.arc(x, y, 14, 0, 2 * Math.PI); ctx.fillStyle = YELLOW; ctx.fill();
      ctx.font = "bold 18px sans-serif"; text(ctx, "$", x, y + 1, DARK, "center");
    } else if (kind === "library" || kind === "iglesia") { // an open book
      plate(ctx, x - 18, y - 11, 36, 24, 3, RED); plate(ctx, x - 15, y - 13, 14, 23, 2, "#fff"); plate(ctx, x + 1, y - 13, 14, 23, 2, "#fff");
      for (const u of [x - 12, x + 4]) for (let k = 0; k < 3; k++) plate(ctx, u, y - 8 + 5 * k, 8, 2, 1, GREY);
    } else { // a basket
      ctx.beginPath(); ctx.arc(x, y - 3, 11, Math.PI, 2 * Math.PI); ctx.strokeStyle = "#fff"; ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - 16, y); ctx.lineTo(x + 16, y); ctx.lineTo(x + 11, y + 16); ctx.lineTo(x - 11, y + 16); ctx.closePath(); ctx.fillStyle = YELLOW; ctx.fill();
      for (const u of [-6, 0, 6]) line(ctx, [x + u, y + 4, x + u * 0.8, y + 13], DARK, 2);
      plate(ctx, x - 18, y - 4, 36, 5, 2, "#fff");
    }
  }
  function button(ctx) {
    const x = atX(), y = atY(), label = say ?? spot.label;
    ctx.globalAlpha = held ? 1 : 0.85;
    ctx.beginPath(); ctx.arc(x, y, R - 1, 0, 2 * Math.PI); ctx.fillStyle = held ? RED : DARK; ctx.fill();
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5; ctx.stroke();
    shrunk(ctx, x, y, () => icon(ctx, spot.place.kind, x, y));
    ctx.globalAlpha = 1;
    ctx.font = FONT;
    const w = ctx.measureText(label).width + 20, right = x - R - 6;
    plate(ctx, right - w, y - 13, w, 26, 13, PANEL);
    text(ctx, label, right - 10, y + 1, say && bad ? PINK : "#fff", "right");
  }

  // Its head: the seller's face when somebody attends, the place's name, what he has and the cross.
  function head(ctx, css, x, y, w, h, who) {
    const cy = y + h / 2, line = who && stage(spot) === OPEN ? says(spot.place) : "";
    let left = x + PAD;
    if (who) { portrait(ctx, left + 23, cy, 22, GOLD, face(who.id)); left += 56; }
    cross.x = x + w - PAD - 16; cross.y = cy; cross.s = Math.max(44 * css, 32);
    roundButton(ctx, cross.x, cy, "×");
    let right = pill(ctx, cross.x - 24, cy, money(wallet.balance));
    if (spot.place.kind === "banco") right = pill(ctx, right - 8, cy, t(both(`Ahorros: ${money(wallet.savings)}`, `Savings: ${money(wallet.savings)}`)), TEXT);
    ctx.textAlign = "left"; ctx.textBaseline = "middle";
    ctx.font = font(18, true); ctx.fillStyle = GOLD; ctx.fillText(cut(ctx, spot.label, right - 8 - left), left, line ? cy - 8 : cy);
    if (line) { ctx.font = font(12); ctx.fillStyle = SOFT; ctx.fillText(cut(ctx, `«${line}»`, right - 8 - left), left, cy + 12); }
  }
  function need(ctx, which, x, y, w) {
    const hungry = which === "hunger", part = hungry ? 1 - body.hunger : health.value / health.max;
    const tone = hungry ? (body.hunger > HUNGRY ? 0 : body.hunger > FULL ? 1 : 2) : part < 0.3 ? 0 : part < 0.7 ? 1 : 2;
    const word = hungry ? hunger() : `${Math.round(part * 100)} %`;
    ctx.font = font(12); ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.fillStyle = TEXT;
    ctx.fillText(BAR[which], x, y);
    const from = x + ctx.measureText(BAR[which]).width + 8, to = x + w - ctx.measureText(word).width - 8;
    ctx.fillStyle = hungry && tone === 0 ? BAD : TEXT; ctx.textAlign = "right"; ctx.fillText(word, x + w, y);
    round(ctx, from, y - 4.5, to - from, 9, 4.5); ctx.fillStyle = "rgba(255,255,255,0.12)"; ctx.fill();
    const g = ctx.createLinearGradient(from, 0, to, 0);
    g.addColorStop(0, BARS[tone][0]); g.addColorStop(1, BARS[tone][1]);
    round(ctx, from, y - 4.5, Math.max(9, (to - from) * Math.min(1, Math.max(0, part))), 9, 4.5); ctx.fillStyle = g; ctx.fill();
  }
  function card(ctx, q, i, r, img, now) {
    const no = off(q, now), { x, y, w, h } = r, mid = x + w / 2;
    itemCard(ctx, x, y, w, h);
    const colour = q.wear && q.wear !== "hair" ? CATALOG[q.wear].find((c) => c.key === wardrobe.worn(q.wear)).rgb : null;
    const down = q.gives ? 16 : 0; // a gift's words are long: its picture goes under them
    shownPicture(ctx, pictureOf(q.way ? "savings" : q.thing, colour), mid - (img - down) / 2, y + 7 + down, img - down, no);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = font(13, true); ctx.fillStyle = no ? OFF_NAME : TEXT; ctx.fillText(cut(ctx, q.name, w - 8), mid, y + img + 18);
    priceButton(ctx, x + 7, y + h - 37, w - 14, 30, q.cost, !no);
    if (q.tag) {
      ctx.font = font(11, true);
      const tw = ctx.measureText(q.tag).width + 12;
      round(ctx, x + w - 6 - tw, y + 6, tw, 17, 8.5); ctx.fillStyle = "rgba(12,42,25,0.85)"; ctx.fill();
      ctx.fillStyle = UP; ctx.textAlign = "center"; ctx.fillText(q.tag, x + w - 6 - tw / 2, y + 15);
    }
    digit(ctx, i + 1, x + 10, y + 10);
  }
  function panel(ctx, css) {
    const now = stage(spot), n = list.length, bar = barOf(), who = seller();
    let cols = n > 4 ? 4 : n, cardW = n === 1 ? SOLE_W : CARD_W;
    const most = Math.min(SHOP_W, W - 16);
    while (cols > 1 && (most - 2 * PAD - (cols - 1) * GAP) / cols < NARROWEST) cols--;
    cardW = Math.min(cardW, Math.floor((most - 2 * PAD - (cols - 1) * GAP) / cols));
    const rows = Math.ceil(n / cols), headH = Math.max(46, 44 * css), foot = (bar ? 18 : 0) + 14, fixed = 10 + headH + 7 + (rows - 1) * GAP + 7 + foot + 7;
    const img = Math.max(20, Math.min(n === 1 ? 76 : 62, Math.floor((H - 8 - fixed) / rows) - 66)), cardH = img + 66;
    const w = Math.min(most, Math.max(LEAST_W, cols * cardW + (cols - 1) * GAP + 2 * PAD)), h = fixed + rows * cardH;
    const x = (W - w) / 2, y = (H - h) / 2, top = y + 10 + headH + 7;
    box.x = x; box.y = y; box.w = w; box.h = h;
    dimmed(ctx, W, H);
    glass(ctx, x, y, w, h);
    head(ctx, css, x, y + 10, w, headH, who);
    hits.length = n;
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / cols), inRow = Math.min(cols, n - row * cols), r = (hits[i] ??= {});
      r.x = x + (w - inRow * cardW - (inRow - 1) * GAP) / 2 + (i % cols) * (cardW + GAP); r.y = top + row * (cardH + GAP); r.w = cardW; r.h = cardH;
      card(ctx, list[i], i, r, img, now);
    }
    let low = top + rows * cardH + (rows - 1) * GAP + 7 + 9;
    if (bar) { need(ctx, bar, x + PAD, low, w - 2 * PAD); low += 18; }
    const why = now === CLOSED ? opens : now === NOBODY ? SAY.nobody : spot.place.kind === "banco" && !wallet.open ? list[0].why : "";
    const note = say ?? why, told = now === CLOSED || soon() ? hours : "";
    ctx.font = font(12); ctx.textBaseline = "middle"; ctx.textAlign = "left";
    if (note) { ctx.fillStyle = say ? (bad ? BAD : GOLD) : BAD; ctx.fillText(note, x + PAD, low); }
    if (told) { ctx.fillStyle = SOFT; ctx.textAlign = note ? "right" : "left"; ctx.fillText(told, note ? x + w - PAD : x + PAD, low); }
  }

  function ring(ctx, x, y, w, colour) { round(ctx, x, y, w, w, 9); ctx.strokeStyle = colour; ctx.lineWidth = 3; ctx.stroke(); }
  // Kino with the colour he looks at, and the colours of the part, the original first: ticked if his, ringed in yellow the one he wears.
  function colours(ctx, css) {
    const part = picking.wear, all = CATALOG[part], row = box.row = Math.max(TOUCH * css, ROW), mid = row / 2;
    box.w = Math.min(WIDTH, W - 16);
    const column = Math.min(VIEW_W, Math.floor(box.w * 0.32)), cell = box.cell = Math.max(TOUCH * css, CELL), cols = box.cols = Math.max(1, Math.floor((box.w - column - 24) / cell));
    const rows = Math.ceil(all.length / cols), tall = Math.max(rows * cell, Math.min(column, H - 16 - 2 * row));
    box.h = 2 * row + tall + 8; box.x = (W - box.w) / 2; box.y = (H - box.h) / 2;
    const { x, y, w } = box, top = y + mid, low = y + box.h - mid;
    dimmed(ctx, W, H);
    glass(ctx, x, y, w, box.h);
    const r = Math.min(16, mid - 2), c = all.find((q) => q.key === seen);
    roundButton(ctx, x + mid, top, "‹", r); roundButton(ctx, x + w - mid, top, "×", r);
    pill(ctx, x + w - row - 4, top, money(wallet.balance));
    shownPicture(ctx, pictureOf(picking.thing, part === "hair" ? null : c.rgb), x + row + 6, top - 15, 30);
    ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.font = font(18, true); ctx.fillStyle = GOLD; ctx.fillText(picking.name, x + row + 42, top);
    ctx.fillStyle = BORDER; ctx.fillRect(x + 8, y + row, w - 16, 1); ctx.fillRect(x + 8, low - mid, w - 16, 1);
    const size = Math.min(column, tall) - 8, px = x + 8 + (column - size) / 2, py = y + row + (tall - size) / 2 + 4;
    itemCard(ctx, px, py, size, size);
    tailor.preview(ctx, px, py, size, { ...wardrobe.look(), [part]: c.rgb });
    const gx = box.gx = x + column + 16, gy = box.gy = y + row + 4 + (tall - rows * cell) / 2;
    ctx.font = FONT;
    all.forEach((q, i) => {
      const u = gx + (i % cols) * cell, v = gy + Math.floor(i / cols) * cell;
      plate(ctx, u + 5, v + 5, cell - 10, cell - 10, 9, css3(q));
      ctx.strokeStyle = BORDER; ctx.lineWidth = 1; ctx.stroke();
      if (wardrobe.worn(part) === q.key) ring(ctx, u + 5, v + 5, cell - 10, GOLD);
      if (q.key === seen) ring(ctx, u + 2, v + 2, cell - 4, "#fff");
      digit(ctx, i + 1, u + 12, v + cell - 12);
      if (!wardrobe.owns(part, q.key)) return;
      ctx.beginPath(); ctx.arc(u + cell - 11, v + 11, 8, 0, 2 * Math.PI); ctx.fillStyle = DARK; ctx.fill();
      text(ctx, "✓", u + cell - 11, v + 12, "#fff", "center");
    });
    const worn = wardrobe.worn(part) === seen, wide = Math.max(ACT_W, TOUCH * css);
    box.act = { x: x + w - 8 - wide, y: low - mid + 4, w: wide, h: row - 4 };
    priceButton(ctx, box.act.x, box.act.y, wide, box.act.h - 4, worn ? WORDS.worn : wardrobe.owns(part, seen) ? WORDS.wear : picking.cost, !worn);
    ctx.font = ROW_FONT;
    text(ctx, say ?? t(c.name), x + 16, low, !say ? TEXT : bad ? BAD : GOLD);
  }

  // What he has in hand, to the right of his money (purse.mjs).
  function present(ctx) {
    ctx.font = FONT;
    const x = 130 + ctx.measureText(pesos(wallet.balance)).width, y = 16;
    const disc = (u, v, r, fill) => { ctx.beginPath(); ctx.arc(x + u, y + v, r, 0, 2 * Math.PI); ctx.fillStyle = fill; ctx.fill(); };
    if (gift === "flowers") {
      for (const u of [-4, 0, 4]) line(ctx, [x + u, y - 3, x, y + 9], "#4caf50", 2);
      for (const [u, v, fill] of [[-5, -3, RED], [5, -3, "#c77dff"], [0, -6, YELLOW]]) { disc(u, v, 4, fill); disc(u, v, 1.5, "#fff"); }
    } else { // a wrapped sweet
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(x + s * 4, y); ctx.lineTo(x + s * 11, y - 5); ctx.lineTo(x + s * 11, y + 5); ctx.closePath(); ctx.fillStyle = PINK; ctx.fill(); }
      disc(0, 0, 6, RED); disc(-1.5, -1.5, 2, "#fff");
    }
  }

  const api = {
    onBuy: null,
    get gift() { return gift; },
    set gift(v) { gift = v; },
    get at() { return spot?.place ?? null; },
    get inside() { return list !== null && spot?.place.door && stage(spot) !== CLOSED ? spot.place : null; },
    get busy() { return list !== null || going !== null; },
    get dark() { return dark; },
    get dirty() { return dirty; },
    update(dt, ready) {
      let event = null;
      can = ready; calm -= dt;
      if (say && (saying -= dt) <= 0) say = null;
      if (going && !can) { going = null; dark = 0; } // he was hit
      else if (going && (dark += dt / FADE_MS) >= 1) {
        if (going.kind === "gym") { body.train(); trained = clock.day; }
        else if (going.kind === "iglesia") { body.rest(); health.heal(RESTS); }
        else body.read();
        going = null; dark = 0;
        clock.advance(SPENT);
        event = "moved";
      }
      const was = spot;
      spot = here();
      if (spot?.place !== was?.place) { say = null; shut(); }
      if (!can) shut();
      if (picking && stage(spot) !== OPEN) picking = null; // shut for the day, or nobody there
      look();
      return event;
    },
    down(x, y, id) {
      if (going) return true;
      if (list) { choose(x, y); return true; }
      if (!can || !spot || Math.hypot(x - atX(), y - atY()) > R) return false;
      finger = id; held = true;
      press();
      return true;
    },
    up(id) { if (id === finger) { finger = null; held = false; } },
    back() {
      if (picking) { picking = null; say = null; return true; }
      const was = list !== null; list = null; return was;
    },
    close() { shut(); },
    /** For the keys: the button E presses, or null (on the colours' screen, its button); the n-th row or colour. */
    get act() {
      if (can && picking) return { x: -1, y: -1, go: dress };
      return can && spot && !going && !list ? { x: atX(), y: atY(), go: press } : null;
    },
    option(i) {
      if (!list) return false;
      if (picking) {
        const c = CATALOG[picking.wear][i];
        if (c) { seen = c.key; say = null; }
        return true;
      }
      if (list[i]) tapped(list[i]); // as a finger on that card
      return true;
    },
    /** css: a css px in view units. */
    draw(ctx, viewW, viewH, css) {
      dirty = false; W = viewW; H = viewH;
      ctx.save();
      ctx.textBaseline = "middle";
      if (gift) present(ctx);
      if (can && spot && !going) { if (picking) colours(ctx, css); else if (list) panel(ctx, css); else button(ctx); }
      ctx.restore();
    },
  };
  return api;
}
