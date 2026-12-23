// People among themselves: two who stop to talk, a greeting in passing, a word about what has just happened, and the murmur of couples who
// walk together. It says who, when and what; citizens.mjs has them stand and turn, voice.mjs how it sounds. Pure but for draw(), which takes
// the #ui context. Everything is looked over every CHECK_MS, and nothing is allocated in between.
import { createBubbles } from "./bubbles.mjs";
import { KINO_SIZE } from "./camera.mjs";
import { HABIT, hash, random } from "./citizens.mjs";
import { toView } from "./fight-hud.mjs";
import { createRounds } from "./rounds.mjs";

export const MOST = 2; // bubbles at once
const CHECK_MS = 250, CHATS = 4;
const CHAT_MIN = 10000, CHAT_MORE = 20001, COMING_MS = 8000; // ms; for the one who goes to the other to get there
const PLACE = 128, MEET = 96, ONE_MEETING_IN = 4, ONE_IN_PLACE = 2; // u between two at one place, and on the way; how many of them talk
const AGAIN_MS = 60000, SOON_MS = 8000, REST_MIN = 20000, REST_MORE = 20001; // until the same two meet anew; until two at one place may think of it again; until somebody talks again
const HEARD = 160, FEWEST = 4, SPREAD = 6; // u from Kino; syllables a turn, 4 to 9
const TURN_MIN = 300, TURN_MORE = 901, PAUSE = 1000, PAUSE_MORE = 2001, REST = 6000, REST_LONGER = 4001, EVERY = 6; // ms between turns; of a couple on their way, one turn in EVERY followed by a rest
const PHRASE_IN = 3, BUBBLE_MS = 8000, SHOWN_MS = 1800;
const PASSING = 40, GREET_NEAR = 200, GREET_MS = 6000, NOD_MS = 500, ANSWER_MS = 700;
const WITNESS = 130, QUIET_MS = 15000, SOONEST = 300, LATEST = 1900; // u; without another blow so long, the next one is another fight; ms after it
const TOP = 6; // the highest a bubble goes: its hop stays on screen
const BUSY = new Set([HABIT.LAPS, HABIT.DANCE]);

/** _m and _f: only said to a man, to a woman. */
export const PHRASES = {
  morning: [{ es: "¡Buenos días!", en: "Good morning!" }, { es: "¿Cómo amaneció?", en: "How did you sleep?" }],
  morning_m: [{ es: "¡Buen día, vecino!", en: "Morning, neighbour!" }],
  morning_f: [{ es: "¡Buen día, vecina!", en: "Morning, neighbour!" }],
  afternoon: [{ es: "¡Buenas tardes!", en: "Good afternoon!" }, { es: "¡Buenas, buenas!", en: "Hello, hello!" }, { es: "¿Qué más, cómo le va?", en: "Hi, how are things?" }],
  night: [{ es: "¡Buenas noches!", en: "Good evening!" }, { es: "¡Que descanse!", en: "Have a good rest!" }, { es: "¡Hasta mañana!", en: "See you tomorrow!" }],
  chat: [
    { es: "¿Y la familia, bien?", en: "Family all right?" },
    { es: "Ahí vamos, luchando.", en: "Getting by, you know." },
    { es: "¡No me diga!", en: "You don't say!" },
    { es: "¿Supo lo del bus?", en: "Heard about the bus?" },
    { es: "Eso está carísimo.", en: "That's so expensive." },
    { es: "¡Qué risa!", en: "That's so funny!" },
    { es: "Toca madrugar mañana.", en: "Early start tomorrow." },
    { es: "¿Y el trabajo qué tal?", en: "How's work?" },
    { es: "Dele saludos en la casa.", en: "Say hi to them at home." },
  ],
  chat_m: [{ es: "Hace rato no lo veía.", en: "Haven't seen you in ages." }],
  chat_f: [{ es: "Hace rato no la veía.", en: "Haven't seen you in ages." }],
  early: [{ es: "Ya me hace falta un tinto.", en: "I need a coffee." }],
  noon: [{ es: "¡Qué hambre tengo!", en: "I'm so hungry!" }],
  late: [{ es: "¡Qué frío tan bravo!", en: "It's freezing!" }],
  fight: [{ es: "¡Uy, se están dando!", en: "Ooh, they're fighting!" }, { es: "¡Sepárenlos!", en: "Break it up!" }],
  crash: [{ es: "¡Virgen santísima!", en: "Good heavens!" }, { es: "¡Llamen una ambulancia!", en: "Call an ambulance!" }, { es: "¡Qué golpe tan feo!", en: "What a nasty crash!" }],
};

/**
 * citizens: citizens.mjs's. words: PHRASES in the player's language. placer: a createBubbles shared with others. hour(): 0 to 24. sexOf(id); knows(a, b):
 * neighbours, married or workmates; spare(id): how many ms they can stand about (presence.mjs); fit(p): has nothing else to do or to say; visible(p): on the
 * screen. say(text, id, as) -> will it be heard: a phrase or a number of syllables, as "chat", "greet" or "event"; speaking(id): still being heard; hush(id).
 */
export function createCompany({ citizens, words, placer = null, seed = 1, hour, sexOf, knows, spare = () => Infinity, fit = () => true, visible = () => true, say = () => true, speaking = () => false, hush = () => {} }) {
  const dice = { rng: hash(seed, 0, 17) || 1 }, lists = { fight: words.fight, crash: words.crash };
  for (const sex of ["m", "f"]) {
    for (const part of ["morning", "afternoon", "night"]) lists[`${part} ${sex}`] = [...words[part], ...(words[`${part}_${sex}`] ?? [])];
    for (const part of ["early", "noon", "late", "chat"]) lists[`chat ${part} ${sex}`] = [...words.chat, ...words[`chat_${sex}`], ...(part === "chat" ? [] : words[part])];
  }
  const pick = createRounds(lists, dice), between = (from, more) => from + random(dice) % more;
  // a, b: who talk; came: a goes to b first, to `cell`; until: -1 before they stand face to face; ms: for how long.
  const chats = Array.from({ length: CHATS }, () => ({ on: false, a: null, b: null, ida: -1, idb: -1, came: false, cell: -1, from: 0, until: -1, ms: 0 }));
  const said = Array.from({ length: MOST }, () => ({ on: false, as: "", p: null, id: -1, x: 0, y: 0, t: 0, text: "", w: 0 }));
  const met = new Map(), greeted = new Map(), rests = new Map(); // two, or one: until when; met: below 0, they will not talk this time
  const bubbles = placer ?? createBubbles(MOST), at = { x: 0, y: 0 };
  const event = { on: false, kind: "", x: 0, y: 0, from: 0, until: 0 }, happened = { fight: -Infinity, crash: -Infinity };
  const answer = { on: false, p: null, q: null, idp: -1, idq: -1, at: 0 };
  let now = 0, check = 0, wait = PAUSE, last = -1, bubbleAt = -Infinity, greetAt = -Infinity;

  const pair = (p, q) => Math.min(p.id, q.id) * 65536 + Math.max(p.id, q.id);
  const over = (map, key) => !(Math.abs(map.get(key) ?? 0) > now);
  const tidy = (map) => { if (map.size > 64) for (const [key, until] of map) if (Math.abs(until) <= now) map.delete(key); };
  const mated = (p) => p.mate !== null && p.mate.id === p.mateId;
  const chatOf = (p) => { for (let i = 0; i < CHATS; i++) if (chats[i].on && (chats[i].a === p || chats[i].b === p)) return chats[i]; return null; };
  const near = (p, q, d) => (p.x - q.x) ** 2 + (p.y - q.y) ** 2 <= d * d;
  const free = (p) => citizens.atEase(p) && fit(p) && !chatOf(p);

  // ---- Bubbles
  function show(p, text, as) {
    let s = said.find((o) => !o.on) ?? (as === "event" ? said.find((o) => o.as !== "event") : null);
    if (!s) return;
    if (s.on) drop(s);
    s.on = true; s.as = as; s.p = p; s.id = p.id; s.x = p.x; s.y = p.y; s.t = 0; s.text = text; s.w = 0;
  }
  function drop(s) { s.on = false; hush(s.id); }
  const roomFor = () => !said[0].on || !said[1].on;

  // ---- Chats
  function begin(p, q, came) {
    const c = chats.find((o) => !o.on), ms = Math.min(between(CHAT_MIN, CHAT_MORE), spare(p.id), spare(q.id));
    if (!c || ms < CHAT_MIN) return false;
    if (came && (c.cell = citizens.approach(p, q)) < 0) return false;
    c.on = true; c.a = p; c.b = q; c.ida = p.id; c.idb = q.id; c.came = came; c.from = now; c.until = -1; c.ms = ms;
    q.chat = p;
    if (!came) p.chat = q;
    return true;
  }
  function end(c) {
    c.on = false;
    if (c.a.id === c.ida && (c.a.chat === c.b || (c.came && c.a.goal === c.cell))) citizens.part(c.a, c.came);
    if (c.b.id === c.idb && c.b.chat === c.a) citizens.part(c.b, false);
    for (const id of [c.ida, c.idb]) {
      if (c.until >= 0) rests.set(id, now + between(REST_MIN, REST_MORE));
      if (id === last && speaking(id)) hush(id);
      for (let i = 0; i < MOST; i++) if (said[i].on && said[i].id === id && said[i].as === "chat") said[i].on = false;
    }
  }
  const goesOn = (p, id, other) => p.id === id && p.chat === other && citizens.atEase(p) && fit(p);
  function follow(c) {
    const { a, b } = c;
    if (c.came && c.until < 0 && a.chat === null) { // on their way to the other one
      if (a.id !== c.ida || a.goal !== c.cell || !citizens.atEase(a) || !fit(a) || !goesOn(b, c.idb, a) || now - c.from > COMING_MS) return end(c);
      if (a.move !== 0 || !citizens.abreast(a, b) || a.k < a.n) return;
      a.chat = b;
    }
    if (!goesOn(a, c.ida, b) || !goesOn(b, c.idb, a)) return end(c);
    if (c.until < 0) { if (a.move === 0 && b.move === 0) c.until = now + c.ms; } else if (now >= c.until) end(c);
  }
  const stops = (p) => p.brisk === 1 && !BUSY.has(p.habit);
  const staying = (p) => p.real && !p.way && p.habit > 0 && stops(p);
  // Two at one place: side by side they stop; standing apart, one goes over to the other.
  function atPlace(p, q) {
    const key = pair(p, q);
    if (!over(rests, p.id) || !over(rests, q.id) || !over(met, key)) return;
    const beside = citizens.abreast(p, q);
    if (!beside && (p.move || q.move)) return;
    met.set(key, -(now + SOON_MS));
    if (random(dice) % ONE_IN_PLACE) return;
    if (beside) begin(p, q, false);
    else if (p.habit === HABIT.POST || !begin(p, q, true)) if (q.habit !== HABIT.POST) begin(q, p, true);
  }
  // Two who know each other and meet: whether they stop is said once, and it happens when they are side by side.
  function onTheWay(p, q) {
    const key = pair(p, q);
    if (over(met, key)) met.set(key, (random(dice) % ONE_MEETING_IN || spare(p.id) < CHAT_MIN || spare(q.id) < CHAT_MIN ? -1 : 1) * (now + AGAIN_MS));
    if (met.get(key) > now && citizens.abreast(p, q)) { begin(p, q, false); met.set(key, -(now + AGAIN_MS)); }
  }

  // ---- Greetings
  function greet(p, q) {
    greetAt = now;
    greeted.set(pair(p, q), now + AGAIN_MS);
    hail(p, q);
    if (random(dice) & 1) { answer.on = true; answer.p = q; answer.q = p; answer.idp = q.id; answer.idq = p.id; answer.at = now + ANSWER_MS; }
  }
  function hail(p, q) {
    const h = hour(), text = pick(`${h < 12 ? "morning" : h < 18 ? "afternoon" : "night"} ${sexOf(q.id)}`);
    citizens.nod(p, q, NOD_MS);
    say(text, p.id, "greet");
    show(p, text, "greet");
  }

  // ---- What two of them do, every CHECK_MS
  function look(kino, calm) {
    const { count } = citizens;
    tidy(met); tidy(greeted); tidy(rests);
    for (let i = 0; i < CHATS; i++) { const c = chats[i]; if (c.on && (spare(c.ida) <= 0 || spare(c.idb) <= 0)) end(c); }
    for (let i = 1; i < count; i++) {
      const p = citizens.at(i);
      if (!free(p)) continue;
      for (let j = 0; j < i; j++) {
        const q = citizens.at(j);
        if (!near(p, q, PLACE) || !free(q)) continue;
        const place = staying(p) && staying(q);
        if (place) atPlace(p, q);
        if (chatOf(p)) break;
        if (!near(p, q, MEET) || p.mate === q || !knows(p.id, q.id)) continue;
        if (!place && stops(p) && stops(q) && !mated(p) && !mated(q)) { onTheWay(p, q); if (chatOf(p)) break; }
        if (!calm || now - greetAt < GREET_MS || (p.move !== 1 && q.move !== 1) || !near(p, q, PASSING) || met.get(pair(p, q)) > now || !over(greeted, pair(p, q))) continue;
        if (roomFor() && near(p, kino, GREET_NEAR) && near(q, kino, GREET_NEAR) && visible(p) && visible(q)) if (p.move === 1) greet(p, q); else greet(q, p);
      }
    }
  }

  // ---- Who is heard: the nearest who talk, by turns
  function turn(dt, kino) {
    if (last >= 0 && speaking(last)) return;
    if ((wait -= dt) > 0) return;
    let p = null, q = null, stopped = false, most = HEARD;
    for (let i = 0; i < CHATS; i++) {
      const c = chats[i], d = c.on && c.until >= 0 ? Math.min(Math.hypot(c.a.x - kino.x, c.a.y - kino.y), Math.hypot(c.b.x - kino.x, c.b.y - kino.y)) : Infinity;
      if (d <= most) { most = d; p = c.a; q = c.b; stopped = true; }
    }
    for (let i = 0; i < citizens.count; i++) {
      const a = citizens.at(i), b = a.mate;
      if (!mated(a)) continue;
      const d = Math.hypot(a.x - kino.x, a.y - kino.y);
      if (d < most && visible(a) && free(a) && free(b)) { most = d; p = a; q = b; stopped = false; }
    }
    if (!p) { wait = CHECK_MS; return; }
    if (p.id === last) { const o = p; p = q; q = o; }
    let text = between(FEWEST, SPREAD);
    const phrase = stopped && random(dice) % PHRASE_IN === 0 && now - bubbleAt >= BUBBLE_MS && roomFor() && visible(p);
    if (phrase) { const h = hour(); text = pick(`chat ${h < 9 ? "early" : h >= 11 && h < 14 ? "noon" : h >= 18 ? "late" : "chat"} ${sexOf(q.id)}`); }
    if (!say(text, p.id, "chat")) { wait = PAUSE; return; }
    if (phrase) { bubbleAt = now; show(p, text, "chat"); }
    last = p.id;
    wait = stopped ? between(TURN_MIN, TURN_MORE) : random(dice) % EVERY ? between(PAUSE, PAUSE_MORE) : between(REST, REST_LONGER);
  }

  // One of those who look at it.
  function tell() {
    if (now > event.until) { event.on = false; return; }
    let who = null, least = WITNESS;
    for (let i = 0; i < citizens.count; i++) {
      const p = citizens.at(i), d = Math.hypot(p.x - event.x, p.y - event.y);
      if (d < least && citizens.atEase(p) && fit(p) && visible(p) && citizens.sees(p, event.x, event.y)) { who = p; least = d; }
    }
    if (!who) return;
    event.on = false;
    const text = pick(event.kind);
    citizens.look(who, event.x, event.y, SHOWN_MS);
    say(text, who.id, "event");
    show(who, text, "event");
  }

  return {
    chats, said,
    /** Once an update, after everybody has moved. ready: bubbles may be up; calm: and nobody else has something to say, in a fight, at a goal or at a stall. */
    update(dt, kino, ready = true, calm = ready) {
      now += dt;
      for (let i = 0; i < CHATS; i++) if (chats[i].on) follow(chats[i]);
      for (let i = 0; i < MOST; i++) {
        const s = said[i];
        if (!s.on) continue;
        if (!ready || (!calm && s.as !== "event") || s.p.id !== s.id || !fit(s.p) || s.p.scared > 0) drop(s);
        else if ((s.t += dt) >= SHOWN_MS) s.on = false;
        else { s.x = s.p.x; s.y = s.p.y; }
      }
      if ((check -= dt) <= 0) { check = CHECK_MS; look(kino, ready && calm); if (event.on && now >= event.from) if (ready) tell(); else event.on = false; }
      if (!ready || !calm) { answer.on = false; return; }
      if (answer.on && now >= answer.at) {
        const { p, q } = answer;
        answer.on = false;
        if (p.id === answer.idp && q.id === answer.idq && roomFor() && free(p) && visible(p)) hail(p, q);
      }
      turn(dt, kino);
    },
    /** A blow of a fight ("fight"), or a crash or somebody run over ("crash"), at (x, y): the first of them is spoken of, and nobody near goes on chatting. */
    event(kind, x, y) {
      const first = now - happened[kind] >= QUIET_MS;
      happened[kind] = now;
      for (let i = 0; i < CHATS; i++) if (chats[i].on && Math.hypot(chats[i].b.x - x, chats[i].b.y - y) < WITNESS) end(chats[i]);
      if (!first) return;
      event.on = true; event.kind = kind; event.x = x; event.y = y; event.from = now + SOONEST; event.until = now + LATEST;
      citizens.onlookers(x, y);
    },
    get showing() { return said[0].on || said[1].on; },
    has(id) { for (let i = 0; i < MOST; i++) if (said[i].on && said[i].id === id) return true; return false; },
    clear() { for (let i = 0; i < MOST; i++) said[i].on = false; event.on = answer.on = false; },
    draw(ctx, cam, viewW, viewH) {
      if (!placer) bubbles.clear(); // a shared one is cleared by who shares it
      ctx.save();
      ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
      ctx.font = "bold 12px sans-serif";
      for (let i = 0; i < MOST; i++) {
        const s = said[i];
        if (!s.on) continue;
        toView(s.x, s.y, cam, viewW, viewH, at);
        if (at.x < 0 || at.x > viewW || at.y < 0 || at.y > viewH) continue;
        toView(s.x, s.y - KINO_SIZE / 2, cam, viewW, viewH, at);
        s.w ||= ctx.measureText(s.text).width + 14;
        bubbles.draw(ctx, s.text, s.w, at.x, at.y, viewW, s.t, TOP);
      }
      ctx.restore();
    },
  };
}
