// The sellers of the street stalls and carts cry their wares: a bubble over the seller's head (bubbles.mjs) and their voice.
// A cry to whoever walks past, an offer with the price where one buys, thanks after he has. Pure but for draw(), which takes
// the #ui context; nothing is allocated while it runs.
import { createBubbles } from "./bubbles.mjs";
import { KINO_SIZE } from "./camera.mjs";
import { DOORWAY, POSE, hash, random } from "./citizens.mjs";
import { toView } from "./fight-hud.mjs";
import { inView } from "./pigeons.mjs";
import { isOpen, pesos, priceOf } from "./prices.mjs";
import { createRounds } from "./rounds.mjs";
import { attendant } from "./shopping.mjs";
import { dirIndex } from "./walker.mjs";

const NEAR = 130, FAR = 200, SIDE = 96; // u: heard from; the count begins again beyond; sellers this close take turns
const SHOWN_MS = 2200, FIRST_MS = 300, CHECK_MS = 250, AWAY_MS = 5000; // AWAY_MS: how long beyond FAR
const SOON = 7000, SOON_MORE = 5000, LATER = 15000, LATER_MORE = 10000; // the second cry; the third and later
const TOP = 6; // the highest a bubble goes: its hop stays on screen

export const PHRASES = {
  arepas: [
    { es: "¡Arepas calienticas!", en: "Hot arepas!" },
    { es: "¡Arepa con queso, recién hecha!", en: "Cheese arepas, just made!" },
    { es: "¡Lleve su arepita!", en: "Get your arepa!" },
    { es: "¡De chócolo y de queso!", en: "Sweet corn or cheese!" },
    { es: "¡Salen las arepas!", en: "Arepas coming up!" },
  ],
  empanadas: [
    { es: "¡Empanadas, empanadas!", en: "Empanadas, empanadas!" },
    { es: "¡Con ajicito, bien ricas!", en: "With hot sauce, so good!" },
    { es: "¡Crocantes y calienticas!", en: "Hot and crunchy!" },
    { es: "¡De carne y de pollo!", en: "Beef or chicken!" },
    { es: "¡Una no es ninguna!", en: "One is never enough!" },
  ],
  "hot-dogs": [
    { es: "¡Perros calientes!", en: "Hot dogs!" },
    { es: "¡Perro con todo!", en: "Hot dog with everything!" },
    { es: "¡Con papita y salsas!", en: "With crisps and sauces!" },
    { es: "¡El mejor perro de la cuadra!", en: "Best hot dog on the block!" },
    { es: "¡Para el hambre, un perrito!", en: "Hungry? Have a hot dog!" },
  ],
  coffee: [
    { es: "¡Tinto, tinto!", en: "Coffee, coffee!" },
    { es: "¡Tintico caliente!", en: "Nice hot coffee!" },
    { es: "¡Aromática y tinto!", en: "Herbal tea and coffee!" },
    { es: "¡Para este frío, un tintico!", en: "Cold out? Have a coffee!" },
    { es: "¡Café recién colado!", en: "Freshly brewed!" },
  ],
  fruit: [
    { es: "¡Fruta fresca!", en: "Fresh fruit!" },
    { es: "¡Mango con sal y limón!", en: "Mango with salt and lime!" },
    { es: "¡Piña dulce, dulcecita!", en: "Sweet, sweet pineapple!" },
    { es: "¡Lleve la papaya madura!", en: "Ripe papaya here!" },
    { es: "¡Vitaminas para el camino!", en: "Vitamins for the road!" },
  ],
  "ice-cream": [
    { es: "¡Helados, helados!", en: "Ice cream, ice cream!" },
    { es: "¡De mora, coco y vainilla!", en: "Blackberry, coconut, vanilla!" },
    { es: "¡Conos y paletas!", en: "Cones and lollies!" },
    { es: "¡Bien fríos!", en: "Nice and cold!" },
    { es: "¡Un heladito para el paseo!", en: "An ice cream for your walk!" },
  ],
  wafers: [
    { es: "¡Obleas, obleas!", en: "Wafers, wafers!" },
    { es: "¡Con arequipe!", en: "With caramel spread!" },
    { es: "¡Oblea con todo!", en: "Wafer with everything!" },
    { es: "¡Arequipe, queso y mora!", en: "Caramel, cheese and berry!" },
    { es: "¡Bien grandotas!", en: "Great big ones!" },
  ],
  sweets: [
    { es: "¡Dulces, chicles, galletas!", en: "Sweets, gum, biscuits!" },
    { es: "¡Bocadillo y cocadas!", en: "Guava and coconut sweets!" },
    { es: "¡Endulce el día!", en: "Sweeten your day!" },
    { es: "¡Para la tos, mentas!", en: "Mints for that cough!" },
    { es: "¡Dulces para regalar!", en: "Sweets to give away!" },
  ],
  flowers: [
    { es: "¡Rosas, lleve sus rosas!", en: "Roses, get your roses!" },
    { es: "¡Flores frescas!", en: "Fresh flowers!" },
    { es: "¡Un ramito para la casa!", en: "A little bunch for home!" },
    { es: "¡Claveles y girasoles!", en: "Carnations and sunflowers!" },
    { es: "¡Flores para quedar bien!", en: "Flowers to please someone!" },
  ],
  any: [
    { es: "¡Siga, sin compromiso!", en: "Come and look, no obligation!" },
    { es: "¡A la orden!", en: "At your service!" },
    { es: "¡Bueno, bonito y barato!", en: "Good, nice and cheap!" },
    { es: "¡Pregunte, que no muerdo!", en: "Ask away, I don't bite!" },
    { es: "¡Aproveche, que se acaba!", en: "Hurry, nearly gone!" },
    { es: "¡Venga, venga!", en: "Come on over!" },
  ],
  offer: [
    { es: "¿Qué le sirvo? A {price}", en: "What can I get you? {price}" },
    { es: "A {price}, ¿le doy?", en: "{price}, want one?" },
    { es: "Por ser usted, a {price}", en: "Yours for {price}" },
    { es: "¿Le provoca? A {price}", en: "Fancy one? {price}" },
    { es: "Por {price} se lleva lo mejor", en: "The best, for {price}" },
  ],
  thanks: [
    { es: "¡Muchas gracias!", en: "Thank you very much!" },
    { es: "¡Vuelva pronto!", en: "Come back soon!" },
    { es: "¡Gracias, que esté bien!", en: "Thanks, take care!" },
    { es: "¡Gracias por la compra!", en: "Thanks for buying!" },
  ],
};

/**
 * places: places.mjs's; citizens: { count, at(i), held(p) }; clock: { minuteOfDay }; words: PHRASES in the player's language;
 * placer: a createBubbles shared with others; say({ id, text }): they are heard; hush(id): their bubble went before its time.
 */
export function createHawkers({ places, citizens, clock, words, seed = 1, placer = null, say = () => {}, hush = () => {} }) {
  const dice = { rng: hash(seed, 0, 18) || 1 };
  const lists = { offer: words.offer, thanks: words.thanks };
  for (const k in words) if (k !== "any" && !lists[k]) lists[k] = [...words[k], ...words.any]; // a round for each product, the common ones in it
  const pick = createRounds(lists, dice);
  // count, next: cries of this visit and when the next is due (0: he has not come near); spoke: the turn of their last cry.
  const stalls = places.workplaces().filter((w) => w.kind === "stall" && lists[w.sells]).map((place) => ({
    place, price: pesos(priceOf("stall", place.sells, places.zoneAt(place.x, place.y)?.name.es)), count: 0, next: 0, away: 0, spoke: 0, offered: false }));
  const byPlace = new Map(stalls.map((s) => [s.place, s]));
  const bubble = { on: false, thanks: false, id: -1, x: 0, y: 0, t: 0, text: "", w: 0 };
  const bubbles = placer ?? createBubbles(1), at = { x: 0, y: 0 }, close = [];
  let now = 0, check = 0, turns = 0, due = null, offer = null, talker = -1;

  // Who serves there now and can say something, or null.
  function server({ place }) {
    if (!isOpen("stall", place.sells, clock.minuteOfDay)) return null;
    const p = attendant(citizens, place.seller);
    return p && p.id !== talker && fit(p) ? p : null;
  }
  const fit = (p) => !citizens.held(p) && p.pose === POSE.NONE && !(p.scared > 0) && !(p.out > 0) && p.sink === 0 && p.move !== DOORWAY;
  const gap = (count) => (count < 2 ? SOON + random(dice) % (SOON_MORE + 1) : LATER + random(dice) % (LATER_MORE + 1));
  const apart = (a, b) => Math.hypot(a.place.x - b.place.x, a.place.y - b.place.y);

  function show(p, text, thanks) {
    bubble.on = true; bubble.thanks = thanks; bubble.id = p.id; bubble.x = p.x; bubble.y = p.y; bubble.t = 0; bubble.text = text; bubble.w = 0;
    say(bubble);
  }
  function drop() { bubble.on = false; hush(bubble.id); }
  // The visit is of the sellers side by side: none of them cries before the next is due.
  function hold(s, count, next) {
    for (let i = 0; i < stalls.length; i++) { const q = stalls[i]; if (apart(q, s) <= SIDE) { q.count = count; q.next = next; } }
  }

  // Who would speak next: of those near and serving, the one side by side with the nearest who spoke longest ago.
  function look(kino, cam, spot) {
    let nearest = null, least = NEAR;
    close.length = 0;
    for (let i = 0; i < stalls.length; i++) {
      const s = stalls[i], d = Math.hypot(s.place.x - kino.x, s.place.y - kino.y);
      if (d > FAR) {
        if ((s.next || s.offered) && (s.away += CHECK_MS) >= AWAY_MS) { s.count = s.next = s.away = 0; s.offered = false; }
        continue;
      }
      s.away = 0;
      if (d > NEAR) { if (!s.count) s.next = 0; continue; }
      if (!inView(s.place, cam, 0) || !server(s)) continue;
      s.next ||= now + FIRST_MS;
      close.push(s);
      if (d <= least) { nearest = s; least = d; }
    }
    due = nearest;
    for (let i = 0; i < close.length; i++) { const s = close[i]; if (s.spoke < due.spoke && apart(s, nearest) <= SIDE) due = s; }
    const s = spot && !kino.vx && !kino.vy ? byPlace.get(spot) : null;
    offer = s && !s.offered && server(s) ? s : null;
  }

  return {
    stalls,
    /**
     * Once an update. kino: { x, y, vx, vy }; cam: the view; spot: shopping.at; ready: he is on foot and nothing else goes on;
     * buying: the panel is open (only the thanks are said over it); talkingId: who is in a talk with him.
     */
    update(dt, kino, cam, spot, ready, buying, talkingId) {
      now += dt; talker = talkingId;
      if (bubble.on) {
        let p = null;
        for (let i = 0; i < citizens.count; i++) if (citizens.at(i).id === bubble.id) { p = citizens.at(i); break; }
        if (!p || !fit(p) || p.id === talker || !ready || buying && !bubble.thanks) drop();
        else if ((bubble.t += dt) >= SHOWN_MS) bubble.on = false;
        else {
          bubble.x = p.x; bubble.y = p.y;
          if (p.move === 0) p.dir = dirIndex(kino.x - p.x, kino.y - p.y); // standing: they face whom they speak to (after citizens.update)
        }
      }
      if ((check -= dt) <= 0) { check = CHECK_MS; look(kino, cam, spot); }
      if (bubble.on || !ready || buying) return;
      const s = offer ?? (due && now >= due.next ? due : null), p = s && server(s);
      if (!p) return;
      if (offer) {
        offer = null; s.offered = true;
        hold(s, s.count, Math.max(s.next, now + gap(1)));
        show(p, s.said = pick("offer").replace("{price}", s.price), false);
      } else {
        s.spoke = ++turns;
        hold(s, s.count + 1, now + gap(s.count + 1));
        show(p, pick(s.place.sells), false);
      }
    },
    /** What its seller has offered him, or "": the buying panel repeats it under the name. */
    lineOf: (place) => byPlace.get(place)?.said ?? "",
    /** He has bought there (shopping.onBuy). */
    thank(place) {
      const s = byPlace.get(place), p = s && server(s);
      if (!p) return;
      s.offered = true; offer = null;
      hold(s, s.count, now + gap(1));
      show(p, pick("thanks"), true);
    },
    get showing() { return bubble.on; },
    has: (id) => bubble.on && bubble.id === id,
    clear() { bubble.on = false; },
    draw(ctx, cam, viewW, viewH) {
      if (!placer) bubbles.clear(); // a shared one is cleared by who shares it
      if (!bubble.on) return;
      toView(bubble.x, bubble.y, cam, viewW, viewH, at);
      if (at.x < 0 || at.x > viewW || at.y < 0 || at.y > viewH) return;
      toView(bubble.x, bubble.y, cam, viewW, viewH, at, KINO_SIZE / 2);
      ctx.save();
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
      ctx.font = "bold 12px sans-serif";
      bubble.w ||= ctx.measureText(bubble.text).width + 14;
      bubbles.draw(ctx, bubble.text, bubble.w, at.x, at.y, viewW, bubble.t, TOP);
      ctx.restore();
    },
  };
}
