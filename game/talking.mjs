// Talking with somebody, on screen: who can be talked to, both standing face to face, the box at the bottom and when it
// closes. What is said is talk.mjs's. The kit's dialogue is not used: its choices are one column above the box that does not
// wrap them, four of them a thumb can hit do not fit a phone in landscape.
import { DOORWAY, POSE, walked } from "./citizens.mjs";
import { measure, t } from "./kit/text.mjs";
import { cheer } from "./needs.mjs";
import { trustOf } from "./trust.mjs";
import { bandOf, BOTTOM, door, font, glassButton, goldButton, GOLD, hearts, INK, MOOD_COLOURS, NAME, portrait, shade, TEXT, title } from "./ui-look.mjs";
import { dirIndex } from "./walker.mjs";

export const HELLO = { es: "¡Hola!", en: "Hello!" };
const STRANGER = { f: { es: "Desconocida", en: "Stranger" }, m: { es: "Desconocido", en: "Stranger" } };
// CALL: within it they can be talked to; from further than NEAR they come up to COME of him. AHEAD_MS: the age up to which a talk made at the tap is still theirs.
const CALL = 120, COME = 40, WAY = 16, AHEAD_MS = 8000, NEAR = 45, APART = 70, BESIDE = 90, WITH = 64, STATION = 480, STREETS = 1440, WAIT_MS = 4000, FACING = 28, STEP = 60, PULL = 0.6; // PULL: of the stick, to walk away
const CPS = 60, DOTS_MS = 300, AFTER_MS = 2500, CLOSE_MS = 3500, ARM_MS = 250; // ARM_MS: a tap that completes the line takes no option
const LONG_WORD = /(\S{30})(?=\S)/g;
const VOICE_MS = 6000; // past its time, the most a line waits for its voice to finish before it closes or goes on
// The options: OPTION_H thumb high; OPTION_MIN wide at least, or they go in two rows; the door of who leaves, DOOR square.
const PAD = 8, GAP = 8, OPTION_H = 44, OPTION_MIN = 150, OPTION_MAX = 320, DOOR = 44, MIDDLE = 10; // MIDDLE: between the line and the options
const SAID = font(13, true), SAID_H = 16, HEART = 10, BEAT_MS = 450;

/**
 * city(): main.js's city, or null. kino: { x, y, alive }. image: the sheet, for the mood.
 * make: createTalk, else load() brings talk.mjs behind the walk. While `on`, the stick and the fist rest.
 * onSay(text, id | "kino"): a line starts, theirs, or Kino picks an option. onHush(id): what is heard of the talk with id stops.
 * speaking(id): are they still heard? named(id): is their name always shown (the story's people)?
 * face(id): their picture, or null. still(): no motion that says nothing.
 */
export function createTalking({ pointers, city, kino, health, memory, clock, films = null, lang, make = null, onSay = () => {}, onHush = () => {}, speaking = () => false, named = () => false, face = () => null, still = () => !!globalThis.kino?.device?.reducedMotion }) {
  const heard = new Map(), buttons = [], box = { x: 0, y: 0, w: 0, h: 0 };
  let them = null, talk = null, scripted = false, story = false, p = null, id = -1, name = "", stranger = "", turn = null, text = "", options = [];
  let chars = 0, typed = 0, waited = 0, after = false, armed = false, hurt = 0, lift = 0, back = null; // back: where they step to, too close to him or too far
  let ahead = null, limit = APART, known = true, firstName = null; // ahead: { who, talk, age, noted }, made at the tap; limit: further apart than this it breaks; firstName: theirs, as a line has it

  let dirty = false, drawn = null;
  let level = 0, beat = -1, pressed = null; // level: the hearts; beat: ms since one filled, or -1; pressed: the option just taken, { b, lines }
  const wrapped = { text: null, options: null, w: 0, said: [], lines: [], rows: [], cols: 1, colW: 0, door: -1 };
  const split = (s) => s.replace(LONG_WORD, "$1 "); // a word without end would leave the box
  const dots = () => (waited < DOTS_MS ? 0 : 1 + Math.floor(waited / DOTS_MS) % 3);
  // forScript: a mission's lines are said whether or not they are scared or after him.
  const talkable = (q, c, forScript) => q.sink === 0 && !(q.out > 0) && (forScript || (!(q.scared > 0) && !(q.after > 0))) && q.pose === POSE.NONE && q.move !== DOORWAY && c.brawls.against(q.id) < 0;
  const calm = (c) => kino.alive && !c.fight.foe && !c.cops?.rival(kino.x, kino.y) && !c.fight.busy && !c.purse.bending && !c.ride.busy && !c.taking?.busy;
  const apart = (q) => Math.hypot(q.x - kino.x, q.y - kino.y);

  function can(who, forScript = false) {
    const c = city(), q = !talk && (forScript || make) && c?.people.find(who);
    return !!q && calm(c) && talkable(q, c, forScript) && (!c.citizens.held(q) || (forScript && q.by === "story") || q.by === "yard") && !c.citizens.inStreet(q) && apart(q) <= CALL;
  }

  // The talk with them, made and asked to have its first line ready. Before they are held or turn to him: what he sees of them is as it is now.
  function prepare(q) {
    const c = city(), who = q.id, person = c.people.who(who), seen = beside(q, person, c), at = c.yards?.time(who) ?? c.presence.time(who); // the clock stands while they talk, and so does their day
    const made = make({ who: person, lang, memory, now: () => clock.ms,
      ctx: { now: () => clock.ms, memory, person: c.people.who, gone: c.people.gone, money: c.people.money, films, heard, wears: c.wardrobe?.said(), here: c.people.here(q),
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
    pressed = null; beat = -1;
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

  // How well they know him: the talk's own count while it goes on; a script has none.
  const heartsNow = (person) => talk.trust ?? trustOf(person, { memory, ms: clock.ms });

  // The turn there is now, from its start.
  function take() {
    turn = talk.turn;
    dirty = true;
    pressed = null;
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
    const n = buttons.findIndex((b) => b && inside(b));
    if (n >= 0 || inside(box)) q.claimed = true; // the box takes its finger; elsewhere the stick may have it
    answer(n);
  });
  // The n-th option, or (-1) on: the line in full, then what comes after it.
  function answer(n) {
    if (turn.state === "thinking") return;
    if (!full()) { chars = text.length; typed = 0; dirty = true; onHush(id); }
    else if (n >= 0 && typed >= ARM_MS) {
      const picked = options[n].text, b = buttons[n], lines = wrapped.lines[n];
      buttons.length = 0; onHush(id); onSay(picked, "kino"); talk.choose(n); take();
      if (b && turn?.state === "thinking") pressed = { b, lines, n };
    }
    else if (turn.state === "over") more();
  }

  const wrap = (ctx, f, s, maxWidth) => { ctx.font = f; return measure(f, s, { maxWidth, ctx }).lines; };
  // Once a turn and a width: measuring text every frame is not free.
  // In one row where they fit, else in two, else one under another; the one that ends the talk goes apart, as a door.
  function lay(ctx, band, viewW) {
    if (wrapped.text === text && wrapped.options === options && wrapped.w === viewW) return wrapped;
    const leave = options.findIndex((o) => o.kind === "bye"), many = options.length - (leave < 0 ? 0 : 1);
    const room = band.w - (leave < 0 ? 0 : DOOR + GAP);
    let cols = Math.max(1, many), colW, lines;
    for (;;) {
      colW = Math.min(OPTION_MAX, (room - GAP * (cols - 1)) / cols);
      lines = options.map((o, i) => (i === leave ? [] : wrap(ctx, SAID, split(o.text), colW - 2 * PAD)));
      const fits = colW >= OPTION_MIN && lines.every((l) => l.length <= 2 && l.every((row) => ctx.measureText(row).width <= colW - 2 * PAD));
      if (fits || cols === 1) break;
      cols = Math.ceil(cols / 2);
    }
    const rows = [], said = lines.filter((_, i) => i !== leave);
    for (let i = 0; i < said.length; i += cols) rows.push(Math.max(OPTION_H, ...said.slice(i, i + cols).map((l) => l.length * SAID_H + 12)));
    if (!rows.length && leave >= 0) rows.push(OPTION_H);
    ctx.font = NAME;
    const wide = ctx.measureText((known ? name : stranger).toUpperCase()).width;
    return Object.assign(wrapped, { wide, text, options, w: viewW, said: wrap(ctx, band.line, text, band.textW), lines, rows, cols, colW, door: leave });
  }

  function button(ctx, b, lines, gold, down) {
    (gold ? goldButton : glassButton)(ctx, b.x, b.y, b.w, b.h, 9, down);
    ctx.font = SAID; ctx.fillStyle = gold ? INK : TEXT; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (let k = 0; k < lines.length; k++) ctx.fillText(lines[k], b.x + b.w / 2, b.y + b.h / 2 + (k - (lines.length - 1) / 2) * SAID_H);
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
      text = ""; box.h = 0; them = person; // a first turn still being thought of has no line: none of the last talk's
      onSay(t(HELLO, lang), "kino");
      talk.open();
      take();
      if (talk) level = heartsNow(person); // those they had do not beat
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
      const now = talk.trust ?? level; // a script has no count of its own, and nothing is read each frame for it
      if (now !== level) { if (now > level && !still()) beat = 0; level = now; dirty = true; }
      if (beat >= 0) { if ((beat += dt) >= BEAT_MS) beat = -1; dirty = true; }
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
      const thinking = turn.state === "thinking", band = bandOf(viewW);
      ctx.save();
      const { said, lines, rows, cols, colW, wide, door: leave } = lay(ctx, band, viewW);
      const top = Math.max(band.faceD + 4, 20 + Math.max(2, said.length) * band.lineH);
      // While they think the box keeps its height, so the picture does not jump.
      const h = thinking ? Math.max(box.h, top + MIDDLE + OPTION_H + BOTTOM) : top + MIDDLE + rows.reduce((sum, r) => sum + r + GAP, -GAP) + BOTTOM;
      box.x = band.x; box.w = band.w; box.h = h; box.y = viewH - h;
      lift = h / viewH / 2;
      shade(ctx, viewW, viewH, box.y);
      const r = band.faceD / 2;
      portrait(ctx, band.x + r + 2, box.y + top - r - 2, r, MOOD_COLOURS[turn.mood] ?? GOLD, face(id), 2.5);
      const head = box.y + top - 20 - Math.max(2, said.length) * band.lineH + 8;
      title(ctx, known ? name : stranger, band.textX, head);
      hearts(ctx, band.textX + wide + 10, head - HEART / 2, HEART, level, beat < 0 ? -1 : level - 1, beat < 0 ? 1 : 1 + 0.5 * Math.sin(Math.PI * beat / BEAT_MS));
      ctx.font = band.line; ctx.fillStyle = TEXT; ctx.textAlign = "left"; ctx.textBaseline = "top";
      let y = head + 12;
      if (thinking && dots()) ctx.fillText(".".repeat(dots()), band.textX, y);
      else {
        let n = thinking ? text.length : Math.floor(chars);
        for (const line of said) {
          if (n <= 0) break;
          ctx.fillText(line.slice(0, n), band.textX, y);
          n -= line.length + 1; y += band.lineH;
        }
      }
      buttons.length = 0;
      if (thinking && pressed && !dots()) button(ctx, pressed.b, pressed.lines, pressed.n === (leave === 0 ? 1 : 0), true); // as it was taken
      if (!thinking && full()) {
        const first = box.y + top + MIDDLE, across = cols * colW + (cols - 1) * GAP;
        let oy = first, row = 0, k = 0;
        for (let i = 0; i < lines.length; i++) {
          if (i === leave) continue;
          const b = { x: band.x + (k % cols) * (colW + GAP), y: oy, w: colW, h: rows[row] };
          button(ctx, b, lines[i], k === 0, false);
          buttons[i] = b;
          if (++k % cols === 0) oy += rows[row++] + GAP;
        }
        if (leave >= 0) {
          const b = { x: band.x + (k ? Math.min(band.w - DOOR, across + GAP) : 0), y: box.y + h - BOTTOM - OPTION_H, w: DOOR, h: OPTION_H };
          glassButton(ctx, b.x, b.y, b.w, b.h, 9);
          door(ctx, b.x + b.w / 2, b.y + b.h / 2, 18);
          buttons[leave] = b;
        }
      }
      ctx.restore();
    },
  };
}
