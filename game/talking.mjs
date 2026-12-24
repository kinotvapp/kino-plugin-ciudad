// Talking with somebody, on screen: who can be talked to, both standing face to face, the box at the bottom and when it
// closes. What is said is talk.mjs's. The kit's dialogue is not used: its choices are one column above the box that does not
// wrap them, four of them a thumb can hit do not fit a phone in landscape.
import { DOORWAY, POSE, walked } from "./citizens.mjs";
import { measure, t } from "./kit/text.mjs";
import { cheer } from "./needs.mjs";
import { trustOf } from "./trust.mjs";
import { MOODS } from "./vehicles.mjs";
import { dirIndex } from "./walker.mjs";

export const HELLO = { es: "¡Hola!", en: "Hello!" };
const STRANGER = { f: { es: "Desconocida", en: "Stranger" }, m: { es: "Desconocido", en: "Stranger" } };
// CALL: within it they can be talked to; from further than NEAR they come up to COME of him. AHEAD_MS: the age up to which a talk made at the tap is still theirs.
const CALL = 120, COME = 40, WAY = 16, AHEAD_MS = 8000, NEAR = 45, APART = 70, BESIDE = 90, WITH = 64, STATION = 480, STREETS = 1440, WAIT_MS = 4000, FACING = 28, STEP = 60, PULL = 0.6; // PULL: of the stick, to walk away
const CPS = 60, DOTS_MS = 300, AFTER_MS = 2500, CLOSE_MS = 3500, ARM_MS = 250; // ARM_MS: a tap that completes the line takes no option
const LONG_WORD = /(\S{30})(?=\S)/g;
const VOICE_MS = 6000; // past its time, the most a line waits for its voice to finish before it closes or goes on
const PAD = 10, GAP = 6, MARGIN = 6, MAX_W = 620, WIDE = 520, OPTION_H = 44;
const NAME = "bold 13px sans-serif", LINE = "15px sans-serif", SAID = "14px sans-serif";
const LINE_H = 19, SAID_H = 17;

/**
 * city(): main.js's city, or null. kino: { x, y, alive }. image: the sheet, for the mood.
 * make: createTalk, else load() brings talk.mjs behind the walk. While `on`, the stick and the fist rest.
 * picker: talk-pick.mjs's, handed to every talk.
 * onSay(text, id | "kino"): a line starts, theirs, or Kino picks an option. onHush(id): what is heard of the talk with id stops.
 * speaking(id): are they still heard? named(id): is their name always shown (the story's people)?
 */
export function createTalking({ pointers, city, kino, health, memory, clock, films = null, picker = null, image, lang, make = null, onSay = () => {}, onHush = () => {}, speaking = () => false, named = () => false }) {
  const heard = new Map(), buttons = [], box = { x: 0, y: 0, w: 0, h: 0 };
  let talk = null, scripted = false, story = false, p = null, id = -1, name = "", stranger = "", turn = null, text = "", options = [];
  let chars = 0, typed = 0, waited = 0, after = false, armed = false, hurt = 0, lift = 0, back = null; // back: where they step to, too close to him or too far
  let ahead = null, limit = APART, known = true, firstName = null; // ahead: { who, talk, age, noted }, made at the tap; limit: further apart than this it breaks; firstName: theirs, as a line has it

  let dirty = false, drawn = null;
  const wrapped = { text: null, options: null, w: 0, said: [], lines: [], rows: [] };
  const split = (s) => s.replace(LONG_WORD, "$1 "); // a word without end would leave the box
  const dots = () => (waited < DOTS_MS ? 0 : 1 + Math.floor(waited / DOTS_MS) % 3);
  // forScript: a mission's lines are said whether or not they are scared or after him.
  const talkable = (q, c, forScript) => q.sink === 0 && !(q.out > 0) && (forScript || (!(q.scared > 0) && !(q.after > 0))) && q.pose === POSE.NONE && q.move !== DOORWAY && c.brawls.against(q.id) < 0;
  const calm = (c) => kino.alive && !c.fight.foe && !c.fight.busy && !c.purse.bending && !c.ride.busy && !c.taking?.busy;
  const apart = (q) => Math.hypot(q.x - kino.x, q.y - kino.y);

  function can(who, forScript = false) {
    const c = city(), q = !talk && (forScript || make) && c?.people.find(who);
    return !!q && calm(c) && talkable(q, c, forScript) && (!c.citizens.held(q) || (forScript && q.by === "story") || q.by === "yard") && !c.citizens.inStreet(q) && apart(q) <= CALL;
  }

  // The talk with them, made and asked to have its first line ready. Before they are held or turn to him: what he sees of them is as it is now.
  function prepare(q) {
    const c = city(), who = q.id, person = c.people.who(who), seen = beside(q, person, c), at = c.yards?.time(who) ?? c.presence.time(who); // the clock stands while they talk, and so does their day
    const made = make({ who: person, lang, memory, picker, now: () => clock.ms,
      ctx: { now: () => clock.ms, memory, person: c.people.who, gone: c.people.gone, money: c.people.money, films, heard, wears: c.wardrobe?.said(), here: c.people.here(q), about: (language, trust) => c.people.facts(who, language, trust),
        beside: seen, cheer: (o, ms) => cheer(o, ms, c.people), ...(at !== null && { routines: c.routines, at: () => at }) } });
    made.prepare?.(t(HELLO, lang));
    return made;
  }
  function drop() { ahead?.talk.leave(); ahead = null; }
  const noted = (who) => memory?.records?.(who)[0]?.at ?? 0; // newest first

  // He tapped them: whoever is within reach stops at the next cell and looks at him for a while, which is time to press the button, and to think.
  function call(who, forScript = false) {
    if (ahead && ahead.who !== who) drop();
    if (!can(who, forScript)) return;
    const q = city().people.find(who);
    if (!forScript) ahead ??= { who, talk: prepare(q), age: 0, noted: noted(who) };
    city().citizens.look(q, kino.x, kino.y, WAIT_MS);
  }

  function stop() {
    drop(); // also with nobody talking: an arrest or a new game leaves the talk made ahead behind
    if (!talk) return;
    onHush(id);
    talk.leave();
    if (p.id === id && p.by === "talk") {
      if (story) city().citizens.hold(p, "story"); else city().citizens.release(p);
    }
    talk = p = turn = null;
    scripted = story = false;
    buttons.length = 0;
    lift = 0;
    dirty = true;
  }

  // What Kino sees beside them, before they turn to him.
  function beside(q, person, c) {
    const near = (o) => !!o && Math.hypot(o.x - q.x, o.y - q.y) <= WITH, home = c.people.home(q.id);
    const station = (o, far) => !!o && c.transit.stops.some((s) => Math.hypot(o.x - s.x, o.y - s.y) <= far); // of TransmiKino
    return { dog: c.pets.list.some((o) => o.role === "own" && o.owner === q.id && near(o)), mate: person.spouse != null && near(c.people.find(person.spouse)), curb: q.curb >= 0,
      stop: c.presence.atStop(q.id), station: station(q, STATION), homeStation: station(home, STREETS), trunk: c.presence.atStation(q.id), rider: c.routines.rides(person) };
  }

  // Can they walk all the way to (tx, ty) on the pavement?
  function way(tx, ty) {
    const len = Math.hypot(tx - p.x, ty - p.y);
    for (let d = WAY; d < len; d += WAY) if (!city().citizens.room(p.x + (tx - p.x) * d / len, p.y + (ty - p.y) * d / len, p)) return false;
    return city().citizens.room(tx, ty, p);
  }

  // On top of him or under a station's roof nobody sees who talks: a step to where they are seen, away from him if there is free pavement, else to
  // another side. Who sells at a stall stays. From far off only who is hidden moves, by a free way, and never whom the story holds.
  function stepBack() {
    const under = (x, y) => !!city().hides?.(x, y), hid = under(p.x, p.y), far = apart(p) > NEAR;
    if ((apart(p) >= FACING && !hid) || (p.range > 0 && p.range < 1) || (far && story)) return null;
    const sx = p.x < kino.x ? -FACING : FACING, sy = p.y < kino.y ? -FACING : FACING, wide = Math.abs(p.x - kino.x) >= Math.abs(p.y - kino.y);
    const x = [[kino.x + sx, p.y], [kino.x - sx, p.y]], y = [[p.x, kino.y + sy], [p.x, kino.y - sy]];
    const free = (wide ? [x[0], y[0], x[1], y[1]] : [y[0], x[0], y[1], x[1]]).filter(([tx, ty]) => Math.hypot(tx - kino.x, ty - kino.y) <= limit && (far ? way(tx, ty) : city().citizens.room(tx, ty, p)));
    return free.find(([tx, ty]) => !under(tx, ty)) ?? (hid && apart(p) < FACING ? free[0] : null) ?? null;
  }

  // From further off they come up to him, if they can walk all the way on the pavement. Who sells at a stall and whom the story holds stay.
  function comeUp() {
    if (story || (p.range > 0 && p.range < 1)) return null;
    const k = COME / apart(p), tx = kino.x + (p.x - kino.x) * k, ty = kino.y + (p.y - kino.y) * k;
    return !city().hides?.(tx, ty) && way(tx, ty) ? [tx, ty] : null;
  }

  // Has anything happened to them or to Kino?
  function broken() {
    const c = city();
    if (health.value < hurt || !calm(c) || p.id !== id || !c.citizens.held(p) || p.by !== "talk" || !talkable(p, c, scripted) || apart(p) > limit) return true;
    hurt = health.value;
    for (let i = 0; i < c.citizens.count; i++) {
      const q = c.citizens.at(i);
      if (q !== p && c.brawls.against(q.id) >= 0 && Math.hypot(q.x - p.x, q.y - p.y) < BESIDE) return true;
    }
    return false;
  }

  // A stranger's name is on the box once they have said it.
  const hear = (line) => { known ||= firstName.test(line); };

  // The turn there is now, from its start.
  function take() {
    turn = talk.turn;
    dirty = true;
    known ||= talk.trust !== 0;
    if (turn.state === "thinking") { waited = 0; options = []; return; }
    if (turn.line == null) return stop();
    hear(turn.line);
    text = split(turn.line); chars = typed = 0; after = false; options = turn.options;
    onSay(turn.line, id);
  }
  const full = () => chars >= text.length;
  // What of the turn shows now, as one number.
  const shown = () => (turn.state === "thinking" ? -1 - dots() : full() ? text.length + 1 : Math.floor(chars));
  function more() {
    if (turn.after && !after) { after = true; hear(turn.after); text = split(turn.after); chars = typed = 0; dirty = true; onSay(turn.after, id); } else stop();
  }

  pointers.onDown((q) => {
    if (!talk || q.claimed) return;
    const inside = (b) => q.x >= b.x && q.x < b.x + b.w && q.y >= b.y && q.y < b.y + b.h;
    const n = buttons.findIndex(inside);
    if (n >= 0 || inside(box)) q.claimed = true; // the box takes its finger; elsewhere the stick may have it
    answer(n);
  });
  // The n-th option, or (-1) on: the line in full, then what comes after it.
  function answer(n) {
    if (turn.state === "thinking") return;
    if (!full()) { chars = text.length; typed = 0; dirty = true; onHush(id); }
    else if (n >= 0 && typed >= ARM_MS) { const picked = options[n].text; buttons.length = 0; onHush(id); onSay(picked, "kino"); talk.choose(n); take(); }
    else if (turn.state === "over") more();
  }

  // A panel as the card's (card.mjs).
  function panel(ctx, b, fill) {
    const r = 8, x1 = b.x + b.w, y1 = b.y + b.h;
    ctx.beginPath();
    ctx.moveTo(b.x + r, b.y);
    ctx.arcTo(x1, b.y, x1, y1, r); ctx.arcTo(x1, y1, b.x, y1, r); ctx.arcTo(b.x, y1, b.x, b.y, r); ctx.arcTo(b.x, b.y, x1, b.y, r);
    ctx.closePath();
    ctx.fillStyle = fill; ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.2)"; ctx.lineWidth = 1; ctx.stroke();
  }
  const wrap = (ctx, font, s, maxWidth) => { ctx.font = font; return measure(font, s, { maxWidth, ctx }).lines; };
  // Once a turn and a width: measuring text every frame is not free.
  function lay(ctx, w, colW, cols) {
    if (wrapped.text === text && wrapped.options === options && wrapped.w === w) return wrapped;
    Object.assign(wrapped, { text, options, w, said: wrap(ctx, LINE, text, w - 2 * PAD), lines: options.map((o) => wrap(ctx, SAID, split(o.text), colW - 2 * PAD)), rows: [] });
    for (let i = 0; i < wrapped.lines.length; i += cols) wrapped.rows.push(Math.max(OPTION_H, ...wrapped.lines.slice(i, i + cols).map((l) => l.length * SAID_H + 12)));
    return wrapped;
  }

  return {
    get on() { return talk !== null; },
    /** How far up the camera's picture goes, as a part of its height, so that both are seen over the box. */
    get lift() { return lift; },
    /** How far below Kino is the middle between the two. */
    get middle() { return p ? (p.y - kino.y) / 2 : 0; },
    /** Where Kino looks while they talk. */
    get dir() { return p ? dirIndex(p.x - kino.x, p.y - kino.y) : -1; },
    /** Whom they talk with, or -1. */
    get id() { return p ? id : -1; },
    /** Over whose head the talking sign goes: theirs while their line appears, Kino's while the answer is on its way. */
    get sign() { return !talk ? null : turn.state === "thinking" ? { x: kino.x, y: kino.y } : full() ? null : { x: p.x, y: p.y }; },
    /** Something on the box changed since it was drawn, or it has to be cleared. */
    get dirty() { return dirty; },
    /** The options as last drawn. */
    buttons,
    can,
    call,
    stop,
    /** A key: n as answer()'s. */
    key(n) { if (talk && !(n >= 0 && full() && !buttons[n])) answer(n); },
    async load() {
      await (make ?? import("./talk.mjs").then((m) => { make = m.createTalk; }, (e) => console.warn("talk", e)));
    },
    /** script: a conversation written beforehand (script.mjs), played as it is: nothing is asked of or told to talk.mjs. */
    start(who, script = null) {
      if (!can(who, script !== null)) return;
      const c = city();
      p = c.people.find(who); id = who;
      scripted = script !== null; story = c.citizens.held(p) && p.by === "story";
      const person = c.people.who(who), ready = !script && ahead?.who === who && noted(who) <= ahead.noted ? ahead.talk : null;
      if (ready) ahead = null; else drop();
      talk = script ?? ready ?? prepare(p);
      c.citizens.hold(p, "talk");
      name = `${person.first} ${person.last.split(" ")[0]}`;
      firstName = new RegExp(`(?<!\\p{L})${person.first}(?!\\p{L})`, "u");
      stranger = t(STRANGER[person.sex] ?? STRANGER.m, lang);
      known = scripted || story || named(who) || trustOf(person, { memory, ms: clock.ms }) >= 1;
      const far = apart(p);
      limit = Math.max(APART, far + 25);
      hurt = health.value; armed = false; back = (far > NEAR && comeUp()) || stepBack();
      text = ""; box.h = 0; // a first turn still being thought of has no line: none of the last talk's
      onSay(t(HELLO, lang), "kino");
      talk.open();
      take();
    },
    update(dt, stick) {
      if (ahead && ((ahead.age += dt) > AHEAD_MS || !can(ahead.who))) drop();
      if (!talk) return;
      if (stick.strength === 0) armed = true;
      if (broken() || (armed && stick.strength > PULL)) return stop();
      if (back) {
        const dx = back[0] - p.x, dy = back[1] - p.y, left = Math.hypot(dx, dy), k = Math.min(1, STEP * dt / 1000 / left);
        if (left < 0.5) { back = null; if (apart(p) <= APART) limit = APART; } // who only got out from under a roof is still far
        else {
          const { x, y } = p;
          city().citizens.move(p, dx * k, dy * k, true);
          walked(p, Math.hypot(p.x - x, p.y - y), dt);
        }
      }
      p.dir = dirIndex(kino.x - p.x, kino.y - p.y);
      if (talk.turn !== turn) take();
      if (!talk) return;
      if (turn.state === "thinking") waited += dt;
      else if (!full()) chars += dt * CPS / 1000;
      else {
        const due = turn.after && !after ? AFTER_MS : CLOSE_MS;
        if ((typed += dt) >= due && turn.state === "over" && (typed >= due + VOICE_MS || !speaking(id))) more();
      }
      if (talk && shown() !== drawn) dirty = true;
    },
    draw(ctx, viewW, viewH) {
      dirty = false;
      if (!talk) return;
      drawn = shown();
      const thinking = turn.state === "thinking";
      const w = Math.min(MAX_W, viewW - 2 * MARGIN), x = (viewW - w) / 2, cols = viewW >= WIDE ? 2 : 1;
      const colW = (w - GAP * (cols - 1)) / cols;
      ctx.save();
      const { said, lines, rows } = lay(ctx, w, colW, cols);
      const top = 2 * PAD + 18 + Math.max(2, said.length) * LINE_H;
      // While they think the box keeps its height, so the picture does not jump.
      const h = thinking ? Math.max(box.h, top) : top + rows.reduce((sum, r) => sum + r + GAP, 0);
      box.x = x; box.w = w; box.h = h; box.y = viewH - MARGIN - h;
      lift = h / viewH / 2;
      panel(ctx, { x, y: box.y, w, h: thinking ? h : top }, "rgba(16,19,28,0.92)");
      ctx.textAlign = "left"; ctx.textBaseline = "top";
      let y = box.y + PAD, left = x + PAD;
      const s = MOODS[turn.mood];
      if (s && image) { ctx.drawImage(image, s.x, s.y, s.w, s.h, left, y - 1, 14, 14 * s.h / s.w); left += 19; }
      ctx.font = NAME; ctx.fillStyle = "#d6ee6b"; ctx.fillText(known ? name : stranger, left, y);
      y += 18;
      ctx.font = LINE; ctx.fillStyle = "#ffffff";
      if (thinking && dots()) ctx.fillText(".".repeat(dots()), x + PAD, y);
      else {
        let n = thinking ? text.length : Math.floor(chars);
        for (const line of said) {
          if (n <= 0) break;
          ctx.fillText(line.slice(0, n), x + PAD, y);
          n -= line.length + 1; y += LINE_H;
        }
      }
      buttons.length = 0;
      if (!thinking && full()) {
        let oy = box.y + top + GAP;
        for (let i = 0; i < lines.length; i++) {
          const b = { x: x + (i % cols) * (colW + GAP), y: oy, w: colW, h: rows[Math.floor(i / cols)] };
          panel(ctx, b, "rgba(38,46,68,0.95)");
          ctx.font = SAID; ctx.fillStyle = "#ffffff";
          lines[i].forEach((line, k) => ctx.fillText(line, b.x + PAD, b.y + (b.h - lines[i].length * SAID_H) / 2 + k * SAID_H + 1));
          buttons.push(b);
          if (i % cols === cols - 1) oy += b.h + GAP;
        }
      }
      ctx.restore();
    },
  };
}
