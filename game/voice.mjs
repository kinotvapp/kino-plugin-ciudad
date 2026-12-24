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
 * and, if wanted, shake (semitones it trembles, breaking up at times), fall (semitones each stressed syllable drops) and
 * push (0..1: a tense, bright voice with hard starts).
 */
const LIMITS = { pitch: [60, 450], size: [0.7, 1.4], speed: [2, 12], rough: [0, 1], breath: [0, 1], lilt: [0, 3], gain: [0, 1], shake: [0, 3], fall: [-6, 6], push: [0, 1] };
const PLAIN = { pitch: 118, size: 1, speed: 7, rough: 0, breath: 0.2, lilt: 1, gain: 0.56, shake: 0, fall: 0, push: 0 };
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
  angry: (v) => ({ ...v, pitch: v.pitch * 1.1, speed: v.speed * 1.2, rough: 0.25, gain: v.gain * 1.3, fall: 2.5, push: 0.8 }),
  scared: (v) => ({ ...v, pitch: v.pitch * 1.3, speed: v.speed * 1.25, breath: v.breath + 0.2, gain: v.gain * 1.15, shake: 0.6 }),
  happy: (v) => ({ ...v, pitch: v.pitch * 1.25, size: v.size * 1.03, speed: v.speed * 1.05, lilt: v.lilt * 1.8, gain: v.gain * 1.3, fall: -1 }),
};

// ---- Text to syllables ----

const DIGITS = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve"];
// A word as it sounds, a letter for each sound (C: ch), the accents kept: Spanish rules, and what English needs. In this order.
const SOUNDS = [[/n\u0303/g, "ñ"], [/gu\u0308/g, "gU"], [/[\u0300\u0302-\u036f'’]/g, ""], [/c(?=[ei])/g, "s"], [/g(?=[ei])/g, "j"], [/[cs]h/g, "C"], [/th/g, "d"], [/ph/g, "f"], [/h/g, ""], [/([gq])u(?=[ei])/g, "$1"], [/[cq]/g, "k"],
  [/[zx]/g, "s"], [/v/g, "b"], [/ll/g, "l"], [/y(?=[aeiou])/g, "l"], [/w(?=[aeiou])/g, "b"], [/y/g, "i"], [/[wU]/g, "u"], [/[^aeiou\u0301mnñbdgptklrsCfj]/g, ""], [/([^aeiou])\1+/g, "$1"]];
// English, when a text is in it: what is written and not said, or said otherwise.
const ENGLISH = new Set("the you is are and of it what with this that your he she we not don't have where how for in on at my i do can will there help police goal".split(" "));
const SPANISH = new Set("el la de que y en un una los las es por con mi su se lo usted como para al del le les me te si".split(" "));
const SPOKEN = [[/^k(?=n)|^w(?=r)/g, ""], [/igh/g, "ai"], [/gh/g, ""], [/mb$/g, "m"], [/([aeiouy][^aeiouy]*[^aeiouytd])ed$/g, "$1d"], [/([aeiouy][^aeiouy]*[^aeiouyscxz])es$/g, "$1s"],
  [/([aeiouy](?:[^aeiouyl]|[^aeiouy](?=[^aeiouyl])|l)+)e$/g, "$1"], [/ea|ee/g, "i"], [/oo/g, "u"], [/oa/g, "o"], [/ow/g, "ou"], [/[ae]y/g, "ei"]];
const isEnglish = (text) => !/[ñ¿¡áéíóú]/.test(text) && (text.match(/[a-z']+/g) || []).reduce((n, w) => n + (ENGLISH.has(w) || /th|wh|sh|ck|ee|oo|gh|ll$|^wr|^kn/.test(w)) - SPANISH.has(w), 0) > 0;
const weak = (v) => v === "i" || v === "u";

/**
 * The syllables of a text, by clauses: [{ tone (the signs around it), all: [{ onset: ["t", "r"], vowels: ["e"], coda: "s",
 * strong, long (a vowel drawn out: "goool"), starts (a word), leans (a short word that goes with the next), key }] }].
 */
export function syllablesOf(text) {
  const clauses = [], english = isEnglish(String(text).toLowerCase());
  for (const [, open, words, mark] of String(text).toLowerCase().replace(/\d/g, (d) => ` ${DIGITS[d]} `).normalize("NFD").matchAll(/([¿¡\s]*)([^,.;:!?…¿¡\n]+)([,.;:!?…]*)/g)) {
    const all = [], list = words.match(/[\p{L}\p{M}'’]+/gu) || [];
    list.forEach((word, w) => all.push(...wordOf(word, w === list.length - 1, english)));
    if (all.length) clauses.push({ tone: open.replace("¿", "?").replace("¡", "!").trim() + mark, all });
  }
  return clauses;
}

const respell = (word, rules) => rules.reduce((s, [from, to]) => s.replace(from, to), word);

function wordOf(word, last, english) {
  const sound = respell(english ? respell(word, SPOKEN) : word, SOUNDS), key = numberOf(word), all = [];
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
      all.push({ onset: own.slice(-3), vowels: [vowel], coda: "", strong: false, long: false, starts: !all.length, leans: false, split: false, key: key + all.length });
    }
    between = []; touching = true;
    const now = all.at(-1);
    now.split = weak(vowel) && !!accent;
    if (accent) written = all.length - 1;
    if (letters.length - accent.length > 2) now.long = true;
  }
  if (!all.length) return [{ onset: between.slice(0, 1), vowels: ["e"], coda: "", strong: last, long: false, starts: true, leans: !last, key }]; // "mmm", "tv"
  all.at(-1).coda = between[0] || "";
  const stress = written >= 0 ? written : all.length === 1 ? (last || word.length > 3 ? 0 : -1) : all.length - (/[aeiouns]$/.test(sound) ? 2 : 1); // "de", "la" lean on the next word
  if (stress >= 0) all[stress].strong = true; else all[0].leans = true;
  return all;
}

// Another consonant of the same kind, so that the word is not understood; the same word always changes alike.
const KINDS = ["mnñ", "bdg", "ptk", "lr", "sCfj"];
const swap = (c, key, k) => { const kind = KINDS.find((l) => l.includes(c)); return kind[(kind.indexOf(c) + 1 + hash(5, key, k) % (kind.length - 1)) % kind.length]; };

function murmurOf(count, turn) {
  const pick = (k, salt, from) => from[hash(turn, k, salt) % from.length];
  return [{ tone: "", all: Array.from({ length: clamp(Math.round(count) || 1, 1, 20) }, (_, k) => ({ onset: [pick(k, 1, "mnlrbdgst")], vowels: [pick(k, 2, "aeoiaeou")], coda: pick(k, 3, ["", "", "", "n"]), strong: k % 3 === 1, long: false, starts: k % 3 === 0, leans: false, key: hash(turn, k, 4) })) }];
}

// ---- Syllables to a tune ----

const OVER = 0.018, MURMUR = 1 / 3, MOST = 5; // s one breath of voice lies over the next; syllables said in one breath
const restOf = (tone) => (/…|\.\./.test(tone) ? 0.36 : /[.!?]/.test(tone) ? 0.26 : tone ? 0.15 : 0.1); // s
const TUNE = [0, 0.25, 0.5, 0.75, 1]; // where in a syllable its pitch is written down
const HEATED = new Set(["angry", "scared"]), SOFT = 0.35, PEAK = 1.15; // SOFT: how loud a sentence begins, of its loudest

/** How loud a sentence of n syllables is at its k-th (owner): who talks begins softly, swells and ends softly; who is `heated`, quarrelling
 *  or shouting, begins softly and ends hard. A word or two hardly change. */
export function swell(k, n, heated) {
  const x = n > 1 ? k / (n - 1) : 1, up = heated ? x ** 0.8 : Math.sin(Math.PI * x ** 0.75) ** 0.8;
  return PEAK * (1 - (1 - SOFT) * Math.min(1, (n - 1) / 6) * (1 - up));
}

/**
 * How a voice says a text: [{ at, secs, gain, hz (at each of TUNE), onset, vowels, coda, from, to (the sounds beside it, or
 * ""), joined (it goes on from the one before without a seam) }], times in s. mood: one of MOODS. A number for a text: a
 * murmur of that many syllables; `turn` makes one unlike another.
 */
export function planPhrase(text, voice, mood = "calm", turn = 0) {
  const murmur = typeof text === "number", v = limited((MOODS[mood] || MOODS.calm)(limited(voice))), plan = [], seed = numberOf(text) + turn;
  const some = (k, salt) => hash(seed, k, salt) % 1000 / 500 - 1; // -1..1
  const clauses = murmur ? murmurOf(text, turn) : syllablesOf(text), sentences = []; // of each clause: { n: the syllables of its sentence, from: those before it }
  for (let c = 0, now = null; c < clauses.length; c++) {
    now ||= { n: 0, heated: HEATED.has(mood) };
    sentences.push({ whole: now, from: now.n });
    now.n += clauses[c].all.length; now.heated ||= clauses[c].tone.includes("!");
    if (/[.!?…]$/.test(clauses[c].tone)) now = null; // "!,": a comma inside a shout
  }
  let at = 0;
  clauses.forEach(({ tone, all }, c) => {
    const { whole, from } = sentences[c];
    const asks = tone.includes("?"), shouts = tone.includes("!"), trails = /…|\.\./.test(tone), n = all.length, first = plan.length, pace = (1 + 0.06 * some(c, 20)) * (shouts ? 0.9 : 1) * (trails ? 1.15 : 1) / v.speed;
    // the tune: points in semitones, through which one smooth line goes
    const points = [], point = (t, semitones) => points.push([t, semitones]);
    let breath = 0, leaning = true;
    all.forEach((s, k) => {
      const last = k === n - 1, x = n > 1 ? k / (n - 1) : 1, id = plan.length;
      const secs = pace * (s.strong ? 1.28 : s.leans ? 0.74 : 0.88) * (last ? 1.26 : k === n - 2 ? 1.06 : 1) * (1.03 - 0.14 * Math.sin(Math.PI * x)) * (1 + 0.05 * some(id, 21))
        * (s.coda ? 1.08 : 1) * (s.vowels.length > 1 ? 1.12 : weak(s.vowels[0]) ? 0.94 : 1.02) * (s.onset.length > 1 ? 1.06 : 1) * (s.long ? 2.6 : 1);
      const joined = k > 0 && breath < MOST && (!s.starts || leaning);
      if (!joined) { breath = 0; leaning = true; if (k) plan.at(-1).secs += OVER; }
      breath++; leaning &&= s.leans;
      const down = 1.5 - 3 * (n > 1 ? x : 0.3), high = down + (s.strong ? 2.3 + 0.6 * some(id, 22) : 0);
      if (!k) point(at, high - (s.strong ? 1 : 0));
      if (s.long) { point(at + 0.3 * secs, high + 1); point(at + 0.7 * secs, high + 0.6); }
      else if (s.strong) { point(at + 0.35 * secs, high + v.fall * 0.4); if (!last) point(at + 0.85 * secs, high - 0.6 - v.fall * 0.6); }
      else if (!last || n === 1) point(at + 0.5 * secs, high);
      else point(at + 0.2 * secs, high);
      if (last) point(at + secs, asks ? high + 5.5 : /^[,;:]/.test(tone) ? down + 2 : trails ? down : down - 1.8 - Math.max(0, v.fall) * 0.4);
      plan.push({
        at, secs: last ? secs + OVER : secs, gain: v.gain * (murmur ? MURMUR : 1) * (shouts ? 1.12 : 1) * swell(from + k, whole.n, whole.heated) * (s.strong ? 1 : 0.74 - 0.1 * v.push) * (trails ? 1 - 0.35 * k / n : 1), hz: null,
        onset: s.onset.map((o, i) => swap(o, s.key, i)), vowels: s.vowels, coda: s.coda && swap(s.coda, s.key, 9), from: "", to: "", joined, strong: s.strong, long: s.long,
        breaks: v.shake > 0 && s.strong && hash(seed, id, 23) % 3 === 0, voice: v,
      });
      at += secs;
    });
    let p = 0;
    for (let k = first; k < plan.length; k++) {
      const s = plan[k], before = plan[k - 1], after = plan[k + 1];
      if (k > first) s.from = before.coda || before.vowels.at(-1);
      if (after) s.to = after.onset[0] || after.vowels[0];
      s.hz = TUNE.map((part) => {
        const t = s.at + part * s.secs;
        while (p < points.length - 2 && points[p + 1][0] < t) p++;
        while (p > 0 && points[p][0] > t) p--; // a breath begins a little before the last one ends
        const [t0, a] = points[p], [t1, b] = points[p + 1], x = clamp((t - t0) / (t1 - t0), 0, 1);
        const drift = 0.3 * Math.sin(4.3 * t + some(0, 24) * 3) + 0.15 * Math.sin(11 * t + some(0, 25) * 3); // nobody holds a line exactly
        return clamp(v.pitch * 2 ** (((a + (b - a) * (1 - Math.cos(Math.PI * x)) / 2 + drift) * v.lilt + (shouts ? 1.5 : 0)) / 12), 55, 520);
      });
    }
    at += restOf(tone) * (1 + 0.2 * some(c, 26)) * 7 / v.speed;
  });
  return plan;
}

// ---- Syllables to samples ----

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
  t: { secs: 0.034, at: [320, 1750, 2700, 3500], voiced: 0, hiss: [3700, 2000, 0.26, 0.55, 0.92] },
  k: { secs: 0.038, at: [320, 1250, 2200, 3300], voiced: 0, hiss: [1700, 900, 0.36, 0.5, 0.95] },
  l: { secs: 0.04, at: [340, 1350, 2700, 3500], voiced: 0.55 },
  r: { secs: 0.034, at: [430, 1450, 2350, 3400], voiced: 0.6, tap: true },
  s: { secs: 0.06, at: [320, 1650, 2600, 3500], voiced: 0, slow: true, hiss: [4100, 1500, 0.2, 0, 0.85] },
  C: { secs: 0.056, at: [300, 2000, 2700, 3500], voiced: 0, slow: true, hiss: [3000, 1300, 0.26, 0.2, 0.9] },
  f: { secs: 0.055, at: [330, 950, 2200, 3300], voiced: 0, slow: true, hiss: [3600, 3500, 0.13, 0, 0.85] },
  j: { secs: 0.055, at: [400, 1500, 2300, 3400], voiced: 0, slow: true, hiss: [1900, 1300, 0.24, 0, 0.85] },
};
const MIDDLE = [500, 1450, 2450, 3450]; // the mouth at rest, where a vowel without the stress stays nearer
const GLIDE = 0.014, VOWEL_GLIDE = 0.024, STEP = 16; // s (nearly there after two of them); samples between changes of the mouth
const mouthOf = (sound) => (CONSONANT[sound]?.at || VOWEL[sound] || null);
const PHASE = 0, JITTER = 1, SHIMMER = 2, ODD = 3, LOW = 4, LOUD = 5, NOISE = 6, HISS_HZ = 7, HISS_WIDE = 8, HISS = 9, H1 = 10, H2 = 11, X1 = 12, X2 = 13, FLOOR = 14; // of a throat's state

/**
 * What is said in one breath: `all` are syllables of a plan, the first and those joined to it. Made a syllable at a time:
 * make() until it gives true; then `samples` is ready, from 0 to 0, to be played at `at` with `gain`.
 */
function breathOf(all, rate = RATE) {
  const { at, voice: { rough, breath, push } } = all[0], end = all.at(-1), n = Math.round((end.at + end.secs - at) * rate);
  const mouth = new Float64Array(4), wide = new Float64Array(4), y1 = new Float64Array(4), y2 = new Float64Array(4), throat = new Float64Array(15);
  throat[JITTER] = throat[SHIMMER] = 1.0; throat[NOISE] = Math.round(all[0].hz[0] * 1000) | 1;
  const dark = 1 - Math.exp(-2 * Math.PI * (4600 - 3400 * breath + 2500 * push) / rate), quick = 1 - Math.exp(-1 / rate / 0.004), bass = 1 - Math.exp(-2 * Math.PI * 1200 / rate), air = 0.03 + 0.4 * breath, open = 0.62 - 0.16 * push;
  const gain = all.reduce((m, s) => Math.max(m, s.gain), 0);
  let made = 0, samples = null; // no memory until its turn comes: a long text is many breaths
  const startOf = (k) => (k < all.length ? Math.round((all[k].at - at) * rate) : n);
  return {
    at, gain,
    get samples() { return samples; },
    get ready() { return made > all.length; },
    make() {
      samples ||= new Float32Array(n);
      if (made < all.length) syllable(all[made], startOf(made), startOf(++made), made === 1);
      if (made === all.length) { made++; finish(); }
      return made > all.length;
    },
  };

  function syllable({ secs, hz, onset, vowels, coda, from, to: next, strong, long, breaks, voice: { size, shake } }, i0, i1, first) {
    const scale = clamp(secs / 0.15, 0.55, 1.4), parts = []; // one after the other: { c (a consonant) or null, to (where the mouth goes), until (s) }
    let t0 = 0;
    for (const o of onset) parts.push({ c: CONSONANT[o], to: CONSONANT[o].at, until: t0 += CONSONANT[o].secs * scale * (onset.length > 1 ? 0.8 : 1) });
    const room = Math.max(0.03, (coda ? secs - 0.05 * scale : secs) - t0), share = vowels.reduce((n, v) => n + (weak(v) ? 0.6 : 1), 0), rest = strong ? 0 : 0.2;
    for (const v of vowels) parts.push({ c: null, to: VOWEL[v].map((f, k) => f + (MIDDLE[k] - f) * rest), until: t0 += room * (weak(v) ? 0.6 : 1) / share });
    if (coda) parts.push({ c: CONSONANT[coda], to: CONSONANT[coda].at, until: secs });
    parts.at(-1).until = secs;
    const opening = 1 - Math.exp(-STEP / rate / 0.003), ease = 1 - Math.exp(-STEP / rate / GLIDE), easeVowel = 1 - Math.exp(-STEP / rate / VOWEL_GLIDE), sung = (at0) => (long ? 0.7 * Math.min(1, at0 / 0.2) : 0);
    if (first) {
      const nose = parts[0].c?.nasal, begin = nose ? NASAL : mouthOf(from) || parts[0].to;
      for (let f = 0; f < 4; f++) { mouth[f] = begin[f]; wide[f] = nose ? NASAL_WIDE[f] : WIDE[f]; }
    }
    let part = 0, start = 0;
    for (let i = i0; i < i1; i += STEP) {
      const t = (i - i0) / rate, till = Math.min(i1, i + STEP), all01 = t / secs;
      while (part < parts.length - 1 && t >= parts[part].until) start = parts[part++].until;
      const { c, to, until } = parts[part], in01 = (t - start) / (until - start), beyond = parts[part + 1]?.to || mouthOf(next);
      const opens = c?.nasal && (parts[part + 1] ? !parts[part + 1].c : VOWEL[next]) && until - t < 0.009; // the lips part: the mouth takes over from the nose almost at once
      const nose = c?.nasal && !opens, aim = nose ? NASAL : to, w = nose ? NASAL_WIDE : WIDE, toward = opens ? opening : c ? ease : easeVowel;
      const lean = !c && beyond && in01 > 0.4 ? in01 - 0.4 : 0; // a vowel is already on its way to what follows
      for (let f = 0; f < 4; f++) {
        mouth[f] += (aim[f] + (lean ? (beyond[f] - aim[f]) * lean : 0) - mouth[f]) * toward; wide[f] += (w[f] - wide[f]) * toward;
      }
      const between = !first && !part && c?.voiced === 0.22 && onset.length === 1; // b, d, g inside a word: the mouth does not quite close
      const cracks = breaks && !c && in01 > 0.45 && in01 < 0.65; // the voice fails for a moment
      const voiced = !c ? (cracks ? 0.3 : 1) : c.tap && in01 > 0.4 ? 0.1 : between ? 0.45 : c.voiced;
      const q = Math.min(3, Math.floor(all01 * 4)), g = (i / rate) + at; // g: the tremble goes on from one syllable to the next
      const bend = (shake ? shake * Math.sin(2 * Math.PI * 8.5 * g) * (0.65 + 0.5 * Math.sin(2 * Math.PI * 1.7 * g)) : 0) + sung(t) * Math.sin(2 * Math.PI * 5.5 * t) + (cracks ? 2.5 : 0);
      const tone = (hz[q] + (hz[q + 1] - hz[q]) * (all01 * 4 - q)) * 2 ** (bend / 12) / rate;
      glottis(samples, i, till, throat, tone, voiced, quick, dark, cracks ? air * 2.5 : air, open, rough, 1.4 * push, bass);
      for (let f = 0; f < 4; f++) resonance(samples, i, till, y1, y2, f, mouth[f] * size, wide[f] * size, rate);
      const loud = c?.hiss && in01 >= c.hiss[3] && in01 < c.hiss[4] ? c.hiss[2] * (c.slow ? 1 : between ? 0.5 : 1 + 0.6 * push) : 0;
      if (loud || throat[HISS] > 0.001) hiss(samples, i, till, throat, loud, c?.hiss ? c.hiss[0] : 0, c?.hiss ? c.hiss[1] : 0, c?.slow || !c ? quick * 0.45 : quick * 2, rate);
    }
  }

  // Every syllable as loud as it should be, the loudness going smoothly from one to the next, and both ends to 0.
  function finish() {
    const middles = [], levels = [];
    all.forEach((s, k) => {
      const i0 = startOf(k), i1 = startOf(k + 1);
      let sum = 0;
      for (let i = i0; i < i1; i++) sum += samples[i] * samples[i];
      middles.push((i0 + i1) / 2); levels.push(LEVEL / Math.sqrt(sum / (i1 - i0) + 1e-12) * s.gain / gain);
    });
    let k = 0, peak = 0;
    for (let i = 0; i < n; i++) {
      while (k < all.length - 1 && i > middles[k + 1]) k++;
      const x = k < all.length - 1 && i > middles[k] ? (i - middles[k]) / (middles[k + 1] - middles[k]) : 0;
      const y = samples[i] *= x ? levels[k] + (levels[k + 1] - levels[k]) * x : levels[k];
      if (y > peak) peak = y; else if (-y > peak) peak = -y;
    }
    if (peak > 0.8) for (let i = 0; i < n; i++) samples[i] *= 0.8 / peak;
    const rise = Math.min(n >> 1, Math.round((0.012 - 0.007 * push) * rate)), die = Math.min(n >> 1, Math.round(0.03 * rate));
    for (let i = 0; i < rise; i++) samples[i] *= Math.sin(Math.PI / 2 * i / rise) ** 2;
    for (let i = 0; i < die; i++) samples[n - 1 - i] *= Math.sin(Math.PI / 2 * i / die) ** 2;
  }
}

// The three loops where the time goes, apart and with numbers only, so that the browser compiles them once and for good.
// The noise is a fixed LCG, written out where it is used.

// The slope of the air through the glottis, which opens slowly and shuts at once (that step is rounded: no aliasing).
function glottis(d, i, till, s, tone, voiced, quick, dark, air, open, rough, edge, bass) {
  let phase = s[PHASE], jitter = s[JITTER], shimmer = s[SHIMMER], odd = s[ODD], low = s[LOW], loud = s[LOUD], r = s[NOISE] | 0, floor = s[FLOOR];
  for (let k = i; k < till; k++) {
    const inc = tone * jitter;
    phase += inc;
    if (phase >= 1) { // a rough voice: every other pulse is weaker, and none is on time
      phase -= 1; odd = 1 - odd;
      r = (Math.imul(r, 1103515245) + 12345) | 0; jitter = 1 + (0.01 + 0.05 * rough) * r / 2147483648;
      r = (Math.imul(r, 1103515245) + 12345) | 0; shimmer = (1 + (0.05 + 0.15 * rough) * r / 2147483648) * (1 - 0.55 * rough * odd);
    }
    const u = phase / open, past = (phase - open) / inc;
    let x = u < 1 ? u * (2 - 3 * u) : 0;
    if (past >= 0 && past < 1) x -= (1 - past) * (1 - past) / 2; else if (past < 0 && past > -1) x += (1 + past) * (1 + past) / 2;
    r = (Math.imul(r, 1103515245) + 12345) | 0;
    low += (x * shimmer + r / 2147483648 * air * (u < 1 ? 1 : 0.35) - low) * dark; // breath, more while it is open
    loud += (voiced - loud) * quick;
    floor += (low - floor) * bass; // what is above it, louder: a voice that pushes
    d[k] = (low + edge * (low - floor)) * loud;
  }
  s[PHASE] = phase; s[JITTER] = jitter; s[SHIMMER] = shimmer; s[ODD] = odd; s[LOW] = low; s[LOUD] = loud; s[NOISE] = r; s[FLOOR] = floor;
}

// One of the four resonances of the mouth.
function resonance(d, i, till, y1, y2, f, hz, width, rate) {
  const c = -Math.exp(-2 * Math.PI * width / rate), b = 2 * Math.sqrt(-c) * Math.cos(2 * Math.PI * hz / rate), a = 1 - b - c;
  let p = y1[f], q = y2[f];
  for (let k = i; k < till; k++) { const y = a * d[k] + b * p + c * q; q = p; p = y; d[k] = y; }
  y1[f] = p; y2[f] = q;
}

// The noise of the teeth or of a burst, over the voice. hz 0: the one before, dying away.
function hiss(d, i, till, s, to, hz, width, quick, rate) {
  if (hz) { s[HISS_HZ] = hz; s[HISS_WIDE] = width; }
  let loud = s[HISS], h1 = s[H1], h2 = s[H2], x1 = s[X1], x2 = s[X2], r = s[NOISE] | 0;
  const c = -Math.exp(-2 * Math.PI * s[HISS_WIDE] / rate), b = 2 * Math.sqrt(-c) * Math.cos(2 * Math.PI * s[HISS_HZ] / rate);
  for (let k = i; k < till; k++) {
    r = (Math.imul(r, 1103515245) + 12345) | 0;
    const e = r / 2147483648, h = (1 + c) / 2 * (e - x2) + b * h1 + c * h2;
    x2 = x1; x1 = e; h2 = h1; h1 = h;
    loud += (to - loud) * quick;
    d[k] += h * loud;
  }
  s[HISS] = loud; s[H1] = h1; s[H2] = h2; s[X1] = x1; s[X2] = x2; s[NOISE] = r;
}

/** A plan by breaths: what is said without a seam, together. */
export function breathsOf(plan, rate = RATE) {
  const all = [];
  for (const s of plan) if (s.joined && all.length) all.at(-1).push(s); else all.push([s]);
  return all.map((b) => breathOf(b, rate));
}

/** A whole phrase at once, for tools and tests: the game makes it syllable by syllable (createVoices). A number for a text: a murmur. */
export function renderPhrase(text, voice, mood = "calm", rate = RATE) {
  const plan = planPhrase(text, voice, mood), end = plan.at(-1), out = new Float32Array(end ? Math.ceil((end.at + end.secs) * rate) + 1 : 0);
  for (const b of breathsOf(plan, rate)) { while (!b.make()); const from = Math.round(b.at * rate); for (let i = 0; i < b.samples.length; i++) out[from + i] += b.samples[i] * b.gain; }
  return out;
}

// ---- Who speaks when ----

const LONG = 100; // ms: a frame that long was a stumble of the phone
const AHEAD = 0.04, LATE = 0.04; // s: a breath is handed over this long before its time (sfx starts it on the dot), and dropped this long after
// Said in silence while nobody speaks, a short syllable each frame: the first voice of the game would otherwise hold up
// a phone for some frames, before the browser has compiled all this.
const WARM = "¡Gracias, señor! ¿Usted trabaja en el centro, por la calle ocho? Claro que sí, mi amor... Hoy hace mucho frío.";
const RANK = { talk: 3, fight: 2, call: 1, murmur: 0 };

/**
 * play(samples, o): sfx.playSamples; what it gives is kept to be stopped, if it can be. now: a clock in ms, else the sum of what update(dt) is given. max: how many at once.
 *
 * say(text, who, mood, place, { as, after, ms }) -> whether it will be heard. It starts at the next update.
 *   text: a string, or a number: a murmur of that many syllables, another each time.
 *   who: { id, sex, age }, or { id, voice } for a voice of your own (KINO). What that id was saying stops.
 *   place: where it is heard from: { pan: -1..1, gain: 0..1 }, or a function (id) => that. Read again at each breath (a word or so), so
 *     whoever walks is followed, and only read: give the same object every time. None: in the middle, at full gain. A
 *     gain of 0 (far away): that breath goes by unheard.
 *   as: "talk" (with Kino; the default), "fight", "call" (goals, the police) or "murmur" (people among themselves). With every place taken, the oldest of the
 *     lowest ones gives its own, never to a lower one. A murmur takes nobody's place, and stops when somebody speaks.
 *   loud: of a murmur: so much of a voice, instead of a third for syllables and all of it for words.
 *   after: an id: it waits, in its place, until that one has finished.
 *   ms: cut short: only the syllables that end by then.
 */
export function createVoices({ play, now, max = 2 }) {
  const speakers = [], o = { pan0: 0, pan1: 0, gain: 0, delay: 0 }; // speakers: the oldest first
  let clock = 0, turn = 0, warm = null;
  const time = now || (() => clock);
  const where = (id) => speakers.findIndex((s) => s.id === id);
  const quit = (k) => { for (const sound of speakers.splice(k, 1)[0].sounds) sound?.stop?.(); };
  const hush = (id) => { const k = where(id); if (k >= 0) quit(k); };
  return {
    say(text, who, mood = "calm", place = null, { as = "talk", after = null, ms = Infinity, loud = 0 } = {}) {
      const murmur = typeof text === "number" || as === "murmur", rank = murmur ? RANK.murmur : RANK[as];
      if (murmur && (speakers.some((s) => s.rank > rank) || (speakers.length >= max && where(who.id) < 0))) return false;
      hush(who.id);
      const plan = planPhrase(text, who.voice || voiceOf(who), mood, murmur ? ++turn : 0).filter((e, k) => !k || (e.at + e.secs) * 1000 <= ms);
      if (!plan.length) return false; // nothing to pronounce
      if (!murmur) {
        for (let k = speakers.length - 1; k >= 0; k--) if (speakers[k].rank === RANK.murmur) quit(k);
        if (speakers.length >= max) {
          let out = null;
          for (const s of speakers) if (s.id !== after && (!out || s.rank < out.rank)) out = s;
          if (!out || out.rank > rank) return false;
          hush(out.id);
        }
      }
      const end = plan.at(-1);
      speakers.push({ id: who.id, rank, breaths: breathsOf(plan), next: 0, end: end.at + end.secs, start: -1, place, after, loud: murmur && loud ? (typeof text === "number" ? loud / MURMUR : loud) : 1, sounds: [] }); // sounds: what play gave for the last two breaths, one sounding and one about to
      return true;
    },
    /** That one stops: what is sounding fades out, if play gives { stop() }. */
    hush,
    hushAll() { while (speakers.length) quit(0); },
    /** Whether that one speaks, or waits to. */
    talking: (id) => where(id) >= 0,
    /** Every frame, dt in ms. It makes one syllable at most, of what somebody says next; what a long frame missed is not said. */
    update(dt) {
      clock += dt;
      let made = false;
      if (!speakers.length && warm?.length !== 0) { warm ||= breathsOf(planPhrase(WARM, { ...PLAIN, speed: 12 }, "scared")); if (warm.at(-1).make()) warm.pop(); }
      for (let k = speakers.length - 1; k >= 0; k--) {
        const s = speakers[k], { breaths } = s;
        if (s.start < 0 && s.after !== null && where(s.after) >= 0) continue;
        let t = s.start < 0 ? 0 : (time() - s.start) / 1000;
        const late = s.next < breaths.length && s.start >= 0 && !breaths[s.next].ready ? t - breaths[s.next].at : 0;
        if (late > 0 && dt < LONG) { s.start += late * 1000; t -= late; } // not made yet: he hesitates
        while (s.next < breaths.length && breaths[s.next].at < t - (dt < LONG ? Math.max(LATE, dt / 1000) : LATE)) s.next++;
        const b = breaths[s.next];
        if (!b) { if (t >= s.end) speakers.splice(k, 1); continue; }
        if (!b.ready) { if (made) continue; made = true; if (!b.make()) continue; }
        if (s.start < 0) s.start = time();
        if (b.at > t + AHEAD) continue;
        const from = typeof s.place === "function" ? s.place(s.id) : s.place;
        s.next++;
        o.gain = b.gain * s.loud * (from ? from.gain : 1);
        if (o.gain <= 0) continue;
        o.pan0 = o.pan1 = from ? from.pan : 0; o.delay = Math.max(0, b.at - t);
        s.sounds.push(play(b.samples, o));
        if (s.sounds.length > 2) s.sounds.shift();
      }
    },
  };
}
