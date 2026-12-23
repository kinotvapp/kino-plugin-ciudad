// Text to babble, as in The Sims: a text goes in and its murmur comes out, with its rhythm, its vowels and its tune but other
// consonants, so that no word is understood (see docs/superpowers/specs/2026-12-23-voces-design.md). No sounds are kept:
// each syllable is made when it is due, a pulse of the glottis through the resonances of a mouth. Pure: no DOM, no Web Audio.
import { hash } from "./citizens.mjs";

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const numberOf = (text) => { let h = 7; for (const c of String(text)) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0; return h; };

// ---- Voices ----

/**
 * A voice is plain data: pitch (Hz), size (how high the mouth resonates: 0.8 a big body, 1 a man, 1.16 a woman, 1.3 a child),
 * speed (syllables a second), rough and breath (0..1), lilt (how much the melody moves; 0 is flat), gain (1 is still under a punch);
 * and, if wanted, shake (semitones it trembles) and fall (semitones each syllable drops).
 */
const LIMITS = { pitch: [60, 450], size: [0.7, 1.4], speed: [2, 12], rough: [0, 1], breath: [0, 1], lilt: [0, 3], gain: [0, 1], shake: [0, 3], fall: [-6, 6] };
const PLAIN = { pitch: 118, size: 1, speed: 7, rough: 0, breath: 0.2, lilt: 1, gain: 0.56, shake: 0, fall: 0 };
const limited = (v) => Object.fromEntries(Object.entries(LIMITS).map(([k, [lo, hi]]) => [k, clamp(Number.isFinite(v[k]) ? v[k] : PLAIN[k], lo, hi)]));

/** Kino as a speaker: a young man, bright and lively, between a man's voice and a woman's. */
export const KINO = { id: "kino", voice: { ...PLAIN, pitch: 158, size: 1.08, speed: 7.6, breath: 0, lilt: 1.5 } };

/** The voice of a person, always the same for the same id. */
export function voiceOf({ id, sex, age = 30 }) {
  const own = typeof id === "number" ? id : numberOf(id), some = (salt) => hash(11, own, salt) % 1000 / 500 - 1; // -1..1
  const woman = sex === "f", old = age >= 60, child = age < 14;
  return {
    ...PLAIN,
    pitch: (child ? 270 : woman ? 205 : 116) * 2 ** (some(1) * 2.4 / 12) * (old ? 0.88 : 1),
    size: (child ? 1.28 : woman ? 1.16 : 1) * (1 + 0.05 * some(2)),
    speed: 7 * (1 + 0.1 * some(3)) * (old ? 0.8 : 1), breath: 0.2 + 0.12 * some(4) + (old ? 0.15 : 0), lilt: 1 + 0.3 * some(5),
  };
}

/** What a mood does to a voice. */
export const MOODS = {
  calm: (v) => v,
  angry: (v) => ({ ...v, pitch: v.pitch * 1.1, speed: v.speed * 1.2, rough: 0.6, gain: v.gain * 1.3, fall: 2.5 }),
  scared: (v) => ({ ...v, pitch: v.pitch * 1.3, speed: v.speed * 1.25, breath: v.breath + 0.2, gain: v.gain * 1.15, shake: 0.6 }),
  happy: (v) => ({ ...v, pitch: v.pitch * 1.25, speed: v.speed * 1.05, lilt: v.lilt * 1.8, gain: v.gain * 1.3, fall: -1 }),
};

// ---- Text to syllables ----

const DIGITS = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve"];
// A word as it sounds, a letter for each sound (C: ch), the accents kept: Spanish rules, and what English needs. In this order.
const SOUNDS = [[/n\u0303/g, "ñ"], [/gu\u0308/g, "gU"], [/[\u0300\u0302-\u036f'’]/g, ""], [/c(?=[ei])/g, "s"], [/g(?=[ei])/g, "j"], [/[cs]h/g, "C"], [/th/g, "d"], [/ph/g, "f"], [/h/g, ""], [/([gq])u(?=[ei])/g, "$1"], [/[cq]/g, "k"],
  [/[zx]/g, "s"], [/v/g, "b"], [/ll/g, "l"], [/y(?=[aeiou])/g, "l"], [/w(?=[aeiou])/g, "b"], [/y/g, "i"], [/[wU]/g, "u"], [/[^aeiou\u0301mnñbdgptklrsCfj]/g, ""], [/([^aeiou])\1+/g, "$1"]];
const weak = (v) => v === "i" || v === "u";

/**
 * The syllables of a text, by clauses: [{ tone (the signs around it), all: [{ onset: ["t", "r"], vowels: ["e"], coda: "s",
 * strong, long (a vowel drawn out: "goool"), key }] }].
 */
export function syllablesOf(text) {
  const clauses = [];
  for (const [, open, words, mark] of String(text).toLowerCase().replace(/\d/g, (d) => ` ${DIGITS[d]} `).normalize("NFD").matchAll(/([¿¡\s]*)([^,.;:!?…¿¡\n]+)([,.;:!?…]*)/g)) {
    const all = [], list = words.match(/[\p{L}\p{M}'’]+/gu) || [];
    list.forEach((word, w) => all.push(...wordOf(word, w === list.length - 1)));
    if (all.length) clauses.push({ tone: open.replace("¿", "?").replace("¡", "!").trim() + mark, all });
  }
  return clauses;
}

function wordOf(word, last) {
  const sound = SOUNDS.reduce((s, [from, to]) => s.replace(from, to), word), key = numberOf(word), all = [];
  let between = [], touching = false, written = -1;
  for (const [letters, vowel, accent] of sound.matchAll(/([aeiou])(\u0301?)\1*|[^\u0301]/g)) {
    if (!vowel) { between.push(letters); touching = false; continue; }
    const before = all.at(-1), prev = before?.vowels.at(-1);
    if (touching && before.vowels.length < 3 && ((weak(vowel) && !accent) || (weak(prev) && !before.split))) before.vowels.push(vowel); // one mouthful: "au", "io"; not "ea" nor "ía"
    else {
      let own = between;
      if (before && between.length) { // the last consonant goes with this vowel, and "tr" or "bl" together; the rest closes the one before
        own = between.splice(/[pbfgkdt][lr]$/.test(between.join("")) ? -2 : -1);
        before.coda = between[0] || "";
      }
      all.push({ onset: own.slice(-3), vowels: [vowel], coda: "", strong: false, long: false, split: false, key: key + all.length });
    }
    between = []; touching = true;
    const now = all.at(-1);
    now.split = weak(vowel) && !!accent;
    if (accent) written = all.length - 1;
    if (letters.length - accent.length > 2) now.long = true;
  }
  if (!all.length) return [{ onset: between.slice(0, 1), vowels: ["e"], coda: "", strong: last, long: false, key }]; // "mmm", "tv"
  all.at(-1).coda = between[0] || "";
  const stress = written >= 0 ? written : all.length === 1 ? (last || word.length > 3 ? 0 : -1) : all.length - (/[aeiouns]$/.test(sound) ? 2 : 1); // "de", "la" lean on the next word
  if (stress >= 0) all[stress].strong = true;
  return all;
}

// Another consonant of the same kind, so that the word is not understood; the same word always changes alike.
const KINDS = ["mnñ", "bdg", "ptk", "lr", "sCfj"];
const swap = (c, key, k) => { const kind = KINDS.find((l) => l.includes(c)); return kind[(kind.indexOf(c) + 1 + hash(5, key, k) % (kind.length - 1)) % kind.length]; };

function murmurOf(count, turn) {
  const pick = (k, salt, from) => from[hash(turn, k, salt) % from.length];
  return [{ tone: "", all: Array.from({ length: clamp(Math.round(count) || 1, 1, 20) }, (_, k) => ({ onset: [pick(k, 1, "mnlrbdgst")], vowels: [pick(k, 2, "aeoiaeou")], coda: pick(k, 3, ["", "", "", "n"]), strong: k % 3 === 1, long: false, key: hash(turn, k, 4) })) }];
}

// ---- Syllables to a tune ----

const OVER = 0.018, MURMUR = 1 / 3; // s one syllable lies over the next
const restOf = (tone) => (/…|\.\./.test(tone) ? 0.36 : /[.!?]/.test(tone) ? 0.26 : tone ? 0.15 : 0.1); // s

/**
 * How a voice says a text: [{ at, secs, gain, hz0, hz1, onset, vowels, coda, from (the vowel it comes from, or "") }], times in
 * s. mood: one of MOODS. A number for a text: a murmur of that many syllables; `turn` makes one unlike another.
 */
export function planPhrase(text, voice, mood = "calm", turn = 0) {
  const murmur = typeof text === "number", v = limited((MOODS[mood] || MOODS.calm)(limited(voice))), plan = [];
  let at = 0;
  for (const { tone, all } of murmur ? murmurOf(text, turn) : syllablesOf(text)) {
    const asks = tone.includes("?"), shouts = tone.includes("!"), trails = /…|\.\./.test(tone), n = all.length;
    let from = "", before = null;
    all.forEach((s, k) => {
      const last = k === n - 1, down = 1.4 - 2.8 * k / Math.max(1, n - 1);
      const start = down + (s.strong ? 2.2 : 0) + (last && asks ? 0.5 : 0), end = last ? (asks ? start + 5.5 : /^[,;:]/.test(tone) ? start + 1.5 : trails ? start : start - 2.5) : start - 0.4;
      const toHz = (semitones) => clamp(v.pitch * 2 ** ((semitones * v.lilt + (shouts ? 1.5 : 0)) / 12), 55, 520);
      const secs = (s.strong ? 1.25 : 0.88) * (last ? 1.2 : 1) * (s.coda ? 1.1 : 1) * (s.vowels.length > 1 ? 1.12 : 1) * (s.long ? 2.6 : 1) * (shouts ? 0.9 : 1) * (trails ? 1.15 : 1) / v.speed;
      const hz0 = before ? (toHz(start) + before.hz1) / 2 : toHz(start); // the tune is one line, not steps
      plan.push(before = {
        at, secs: secs + OVER, gain: v.gain * (murmur ? MURMUR : 1) * (shouts ? 1.12 : 1) * (s.strong ? 1 : 0.82) * (trails ? 1 - 0.35 * k / n : 1), hz0, hz1: toHz(end) * 2 ** (-v.fall / 12),
        onset: s.onset.map((c, i) => swap(c, s.key, i)), vowels: s.vowels, coda: s.coda && swap(s.coda, s.key, 9), from, voice: v,
      });
      from = s.coda ? "" : s.vowels.at(-1);
      at += secs;
    });
    at += restOf(tone) * 7 / v.speed;
  }
  return plan;
}

// ---- A syllable to samples ----

export const RATE = 22050;
/** RMS of every syllable, before its gain. */
export const LEVEL = 0.12;
// Resonances of a man's mouth in Hz, and their widths.
const VOWEL = { a: [750, 1300, 2500, 3500], e: [470, 1850, 2550, 3500], i: [300, 2250, 2950, 3600], o: [490, 930, 2450, 3400], u: [330, 760, 2300, 3300] };
const WIDE = [75, 95, 140, 220], NASAL = [260, 1150, 2200, 3300], NASAL_WIDE = [90, 280, 320, 400];
// secs: how long it lasts; at: where the mouth is; voiced: how loud the voice is in it; hiss, its noise: [Hz, width, how
// loud, from which part of it, until which]. A stop is silent or murmurs until its burst.
const CONSONANT = {
  m: { secs: 0.045, at: [260, 950, 2150, 3300], voiced: 0.5, nasal: true },
  n: { secs: 0.042, at: [260, 1550, 2500, 3400], voiced: 0.5, nasal: true },
  ñ: { secs: 0.05, at: [260, 2050, 2700, 3500], voiced: 0.5, nasal: true },
  b: { secs: 0.03, at: [250, 850, 2150, 3300], voiced: 0.22, hiss: [900, 900, 0.12, 0.76, 1] },
  d: { secs: 0.028, at: [260, 1650, 2650, 3500], voiced: 0.22, hiss: [3600, 1800, 0.16, 0.75, 1] },
  g: { secs: 0.03, at: [260, 1300, 2200, 3300], voiced: 0.22, hiss: [1500, 800, 0.16, 0.72, 1] },
  p: { secs: 0.032, at: [350, 900, 2200, 3300], voiced: 0, hiss: [1000, 1200, 0.25, 0.6, 0.9] },
  t: { secs: 0.034, at: [320, 1750, 2700, 3500], voiced: 0, hiss: [4000, 2200, 0.32, 0.55, 0.92] },
  k: { secs: 0.038, at: [320, 1250, 2200, 3300], voiced: 0, hiss: [1700, 900, 0.36, 0.5, 0.95] },
  l: { secs: 0.04, at: [340, 1350, 2700, 3500], voiced: 0.55 },
  r: { secs: 0.034, at: [430, 1450, 2350, 3400], voiced: 0.6, tap: true },
  s: { secs: 0.06, at: [320, 1650, 2600, 3500], voiced: 0, hiss: [5200, 1800, 0.3, 0, 0.9] },
  C: { secs: 0.056, at: [300, 2000, 2700, 3500], voiced: 0, hiss: [3500, 1500, 0.34, 0.2, 0.92] },
  f: { secs: 0.055, at: [330, 950, 2200, 3300], voiced: 0, hiss: [4500, 5000, 0.16, 0, 0.9] },
  j: { secs: 0.055, at: [400, 1500, 2300, 3400], voiced: 0, hiss: [1900, 1300, 0.26, 0, 0.9] },
};
const GLIDE = 0.014, OPEN = 0.62, STEP = 16; // s (nearly there after two of them); share of a period the glottis is open; samples between changes of the mouth
const at = new Float64Array(4), wide = new Float64Array(4), B = new Float64Array(4), C = new Float64Array(4), y1 = new Float64Array(4), y2 = new Float64Array(4); // reused

/** The samples of one syllable of a plan, in an array of its own: starts and ends at 0, always the same. */
export function syllable({ secs, hz0, hz1, onset, vowels, coda, from, voice: { size, rough, breath, shake } }, rate = RATE) {
  const n = Math.round(secs * rate), d = new Float32Array(n), scale = clamp(secs / 0.15, 0.55, 1.4);
  // the parts of the syllable one after the other: { c (a consonant) or vowel, until (s) }
  const parts = [];
  let t0 = 0;
  for (const c of onset) parts.push({ c: CONSONANT[c], until: t0 += CONSONANT[c].secs * scale * (onset.length > 1 ? 0.8 : 1) });
  const closes = coda ? secs - 0.05 * scale : secs, room = Math.max(0.03, closes - t0), share = vowels.reduce((s, v) => s + (weak(v) ? 0.6 : 1), 0);
  for (const v of vowels) parts.push({ c: null, vowel: VOWEL[v], until: t0 += room * (weak(v) ? 0.6 : 1) / share });
  if (coda) parts.push({ c: CONSONANT[coda], until: secs });
  parts.at(-1).until = Infinity;

  const first = parts[0].c, begin = first?.nasal ? NASAL : from ? VOWEL[from] : first ? first.at : VOWEL[vowels[0]];
  for (let f = 0; f < 4; f++) { at[f] = begin[f]; wide[f] = first?.nasal ? NASAL_WIDE[f] : WIDE[f]; y1[f] = y2[f] = 0; }
  const ease = 1 - Math.exp(-STEP / rate / GLIDE), opening = 1 - Math.exp(-STEP / rate / 0.003), quick = 1 - Math.exp(-1 / rate / 0.004), dark = 1 - Math.exp(-2 * Math.PI * (3800 - 3000 * breath) / rate), air = 0.03 + 0.4 * breath;
  let part = 0, start = 0, phase = 0, jitter = 1, shimmer = 1, odd = false, low = 0, loud = 0, hissLoud = 0, h1 = 0, h2 = 0, x1 = 0, x2 = 0, hb = 0, hc = 0;
  let r = Math.round(hz0 * 1000) | 1; // noise: a fixed LCG, written out where it is used (a function here costs a third of the time)
  for (let i = 0; i < n; i += STEP) {
    const t = i / rate, end = Math.min(n, i + STEP);
    while (t >= parts[part].until) start = parts[part++].until;
    const { c, vowel, until } = parts[part], in01 = c ? (t - start) / (Math.min(until, secs) - start) : 0;
    const opens = c?.nasal && part < parts.length - 1 && until - t < 0.009; // the lips part: the mouth takes over from the nose almost at once
    const to = !c ? vowel : c.nasal && !opens ? NASAL : c.at, w = c?.nasal && !opens ? NASAL_WIDE : WIDE, toward = opens ? opening : ease;
    for (let f = 0; f < 4; f++) {
      at[f] += (to[f] - at[f]) * toward; wide[f] += (w[f] - wide[f]) * toward;
      C[f] = -Math.exp(-2 * Math.PI * wide[f] * size / rate);
      B[f] = 2 * Math.sqrt(-C[f]) * Math.cos(2 * Math.PI * at[f] * size / rate);
    }
    const voiced = !c ? 1 : c.tap && in01 > 0.4 ? 0.1 : c.voiced;
    let hissing = 0;
    if (c && c.hiss) {
      if (in01 >= c.hiss[3] && in01 < c.hiss[4]) hissing = c.hiss[2];
      hc = -Math.exp(-2 * Math.PI * c.hiss[1] / rate); hb = 2 * Math.sqrt(-hc) * Math.cos(2 * Math.PI * c.hiss[0] / rate);
    }
    const tone = (hz0 + (hz1 - hz0) * i / n) * (shake ? 2 ** (shake * Math.sin(2 * Math.PI * 9 * t) / 12) : 1) / rate;
    for (let k = i; k < end; k++) {
      // the glottis: the slope of the air through it, which opens slowly and shuts at once (that step is rounded: no aliasing)
      const inc = tone * jitter;
      phase += inc;
      if (phase >= 1) { // a rough voice: every other pulse is weaker, and none is on time
        phase -= 1; odd = !odd;
        r = (Math.imul(r, 1103515245) + 12345) | 0; jitter = 1 + (0.01 + 0.05 * rough) * r / 2147483648;
        r = (Math.imul(r, 1103515245) + 12345) | 0; shimmer = (1 + (0.05 + 0.15 * rough) * r / 2147483648) * (odd ? 1 - 0.55 * rough : 1);
      }
      const u = phase / OPEN, past = (phase - OPEN) / inc;
      let x = u < 1 ? u * (2 - 3 * u) : 0;
      if (past >= 0 && past < 1) x -= (1 - past) * (1 - past) / 2; else if (past < 0 && past > -1) x += (1 + past) * (1 + past) / 2;
      r = (Math.imul(r, 1103515245) + 12345) | 0;
      low += (x * shimmer + r / 2147483648 * air * (u < 1 ? 1 : 0.35) - low) * dark; // breath, more while it is open
      loud += (voiced - loud) * quick;
      d[k] = low * loud;
    }
    for (let f = 0; f < 4; f++) { // the four resonances, one after the other
      const b = B[f], c1 = C[f], a = 1 - b - c1;
      let p = y1[f], q = y2[f];
      for (let k = i; k < end; k++) { const y = a * d[k] + b * p + c1 * q; q = p; p = y; d[k] = y; }
      y1[f] = p; y2[f] = q;
    }
    if (hissing || hissLoud > 0.001) for (let k = i; k < end; k++) { // the noise of the teeth or of a burst
      r = (Math.imul(r, 1103515245) + 12345) | 0;
      const e = r / 2147483648, h = (1 + hc) / 2 * (e - x2) + hb * h1 + hc * h2;
      x2 = x1; x1 = e; h2 = h1; h1 = h;
      hissLoud += (hissing - hissLoud) * quick * 2;
      d[k] += h * hissLoud;
    }
  }
  const rise = Math.min(n >> 1, Math.round(0.012 * rate)), die = Math.min(n >> 1, Math.round(0.03 * rate));
  for (let i = 0; i < rise; i++) d[i] *= Math.sin(Math.PI / 2 * i / rise) ** 2;
  for (let i = 0; i < die; i++) d[n - 1 - i] *= Math.sin(Math.PI / 2 * i / die) ** 2;
  let sum = 0, peak = 0;
  for (let i = 0; i < n; i++) { sum += d[i] * d[i]; peak = Math.max(peak, Math.abs(d[i])); }
  const g = Math.min(LEVEL / Math.sqrt(sum / n), 0.8 / peak);
  for (let i = 0; i < n; i++) d[i] *= g;
  return d;
}

/** A whole phrase at once, for tools and tests: the game makes it syllable by syllable (createVoices). A number for a text: a murmur. */
export function renderPhrase(text, voice, mood = "calm", rate = RATE) {
  const plan = planPhrase(text, voice, mood), end = plan.at(-1), out = new Float32Array(end ? Math.ceil((end.at + end.secs) * rate) + 1 : 0);
  for (const s of plan) { const d = syllable(s, rate), from = Math.round(s.at * rate); for (let i = 0; i < d.length; i++) out[from + i] += d[i] * s.gain; }
  return out;
}

// ---- Who speaks when ----

const AHEAD = 0.04, LATE = 0.04; // s: a syllable is handed over this long before its time (sfx starts it on the dot), and dropped this long after
// Said in silence while nobody speaks, a syllable cut short each frame: the first voice of the game would otherwise hold up
// a phone for some frames, before the browser has compiled all this.
const WARM = "¡Gracias, señor! ¿Usted trabaja en el centro, por la calle ocho? Claro que sí, mi amor... Hoy hace mucho frío.";
const RANK = { talk: 3, fight: 2, call: 1, murmur: 0 };

/**
 * play(samples, o): sfx.playSamples. now: a clock in ms, else the sum of what update(dt) is given. max: how many at once.
 *
 * say(text, who, mood, place, { as, after, ms }) -> whether it will be heard. It starts at the next update.
 *   text: a string, or a number: a murmur of that many syllables, another each time.
 *   who: { id, sex, age }, or { id, voice } for a voice of your own (KINO). What that id was saying stops.
 *   place: where it is heard from: { pan: -1..1, gain: 0..1 }, or a function (id) => that. Read again at each syllable, so
 *     whoever walks is followed, and only read: give the same object every time. None: in the middle, at full gain. A
 *     gain of 0 (far away): that syllable goes by unheard.
 *   as: "talk" (with Kino; the default), "fight" or "call" (goals, the police). With every place taken, the oldest of the
 *     lowest ones gives its own, never to a lower one. A murmur takes nobody's place, and stops when somebody speaks.
 *   after: an id: it waits, in its place, until that one has finished.
 *   ms: cut short: only the syllables that end by then.
 */
export function createVoices({ play, now, max = 2 }) {
  const speakers = [], o = { pan0: 0, pan1: 0, gain: 0, delay: 0 }; // speakers: the oldest first
  let clock = 0, turn = 0, warm = null;
  const time = now || (() => clock);
  const where = (id) => speakers.findIndex((s) => s.id === id);
  const hush = (id) => { const k = where(id); if (k >= 0) speakers.splice(k, 1); };
  return {
    say(text, who, mood = "calm", place = null, { as = "talk", after = null, ms = Infinity } = {}) {
      const murmur = typeof text === "number", rank = murmur ? RANK.murmur : RANK[as];
      if (murmur && (speakers.some((s) => s.rank > rank) || (speakers.length >= max && where(who.id) < 0))) return false;
      hush(who.id);
      const plan = planPhrase(text, who.voice || voiceOf(who), mood, murmur ? ++turn : 0).filter((e, k) => !k || (e.at + e.secs) * 1000 <= ms);
      if (!plan.length) return false; // nothing to pronounce
      if (!murmur) {
        for (let k = speakers.length - 1; k >= 0; k--) if (speakers[k].rank === RANK.murmur) speakers.splice(k, 1);
        if (speakers.length >= max) {
          let out = null;
          for (const s of speakers) if (s.id !== after && (!out || s.rank < out.rank)) out = s;
          if (!out || out.rank > rank) return false;
          hush(out.id);
        }
      }
      speakers.push({ id: who.id, rank, plan, next: 0, samples: null, start: -1, place, after }); // samples: of plan[next], once made
      return true;
    },
    /** No more syllables of that one; the one sounding ends by itself. */
    hush,
    hushAll() { speakers.length = 0; },
    /** Whether that one speaks, or waits to. */
    talking: (id) => where(id) >= 0,
    /** Every frame, dt in ms. It makes one syllable at most, the next of somebody; what a long frame missed is not said. */
    update(dt) {
      clock += dt;
      let made = false;
      if (!speakers.length && warm?.length !== 0) { warm ||= planPhrase(WARM, PLAIN, "scared"); syllable({ ...warm.pop(), secs: 0.05 }); }
      for (let k = speakers.length - 1; k >= 0; k--) {
        const s = speakers[k], { plan } = s;
        if (s.start < 0 && s.after !== null && where(s.after) >= 0) continue;
        const t = s.start < 0 ? 0 : (time() - s.start) / 1000;
        while (s.next < plan.length && plan[s.next].at < t - LATE) { s.next++; s.samples = null; }
        const e = plan[s.next];
        if (!e) { const end = plan.at(-1); if (t >= end.at + end.secs) speakers.splice(k, 1); continue; }
        if (!s.samples) { if (made) continue; s.samples = syllable(e); made = true; }
        if (s.start < 0) s.start = time();
        if (e.at > t + AHEAD) continue;
        const { samples } = s, from = typeof s.place === "function" ? s.place(s.id) : s.place;
        s.next++; s.samples = null;
        o.gain = e.gain * (from ? from.gain : 1);
        if (o.gain <= 0) continue;
        o.pan0 = o.pan1 = from ? from.pan : 0; o.delay = Math.max(0, e.at - t);
        play(samples, o);
      }
    },
  };
}
