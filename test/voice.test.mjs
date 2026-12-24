// Text to babble: the syllables of a text, the voice they are said with, their samples, and who speaks when.
import test from "node:test";
import assert from "node:assert/strict";
import { syllablesOf, swell, planPhrase, breathsOf, renderPhrase, voiceOf, MOODS, KINO, LEVEL, RATE, createVoices } from "../game/voice.mjs";
import { SR } from "../game/sfx.mjs";

const PLAIN = { pitch: 120, size: 1, speed: 7, rough: 0, breath: 0.1, lilt: 1, gain: 0.45 };
const whole = (b) => { while (!b.make()); return b; };
const one = (secs, vowels, over = {}) => whole(breathsOf([{ at: 0, secs, gain: 1, hz: Array(5).fill(over.pitch || 120), onset: [], vowels, coda: "", from: "", to: "", joined: false, strong: true, long: false, breaks: false, voice: { size: 1, rough: 0, breath: 0.1, shake: 0, push: 0, ...over } }])[0]).samples;
const say = (v, over) => one(0.25, [v], over);
const middle = (d) => d.subarray(Math.round(d.length * 0.35), Math.round(d.length * 0.35) + Math.round(0.06 * RATE));
const pitchOf = (d) => {
  let best = 0, hz = 0;
  for (let lag = Math.round(RATE / 500); lag <= RATE / 60; lag++) {
    let sum = 0, a = 0, b = 0;
    for (let i = 0; i + lag < d.length; i++) { sum += d[i] * d[i + lag]; a += d[i] ** 2; b += d[i + lag] ** 2; }
    if (sum / Math.sqrt(a * b) > best + 0.02) { best = sum / Math.sqrt(a * b); hz = RATE / lag; } // + 0.02: not an octave below
  }
  return hz;
};
const at = (d, hz) => { // energy around a frequency, wide enough to see the resonance and not the harmonics
  let re = 0, im = 0, sum = 0;
  const w = Math.round(0.008 * RATE);
  for (let from = 0; from + w <= d.length; from += w >> 1) {
    re = im = 0;
    for (let i = 0; i < w; i++) { const v = d[from + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / w)), a = 2 * Math.PI * hz * i / RATE; re += v * Math.cos(a); im += v * Math.sin(a); }
    sum += re * re + im * im;
  }
  return sum;
};
const peak = (d, from, to) => { let best = 0, hz = 0; for (let f = from; f <= to; f += 25) { const e = at(d, f) * f ** 2; if (e > best) { best = e; hz = f; } } return hz; }; // f ** 2: the voice itself falls with the pitch

test("a text to syllables and stresses, Spanish and English, whatever is in it", () => {
  const read = (t) => syllablesOf(t).map((c) => c.all.map((s) => { const x = s.onset.join("") + s.vowels.join("") + s.coda; return s.strong ? x.toUpperCase() : x; }).join("-") + c.tone).join(" ");
  for (const [text, want] of [
    ["¡Auxilio! ¡Policía, policía!", "au-SI-lio!! po-li-SI-a!, po-li-SI-a!"], ["Buenas, vecino.", "BUE-nas, be-SI-no."], ["¿Usted sabe a qué hora pasa?", "us-TED-SA-be-a-KE-O-ra-PA-sa??"],
    ["El transporte está atrasado", "el-tran-POR-te-es-TA-a-tra-SA-do"], ["Agüita con pingüino, guitarra", "a-GUI-ta-kon-pin-GUI-no, gi-TA-ra"], ["Construir la ciudad", "kon-TRUIR-la-siu-DAD"],
    ["Tengo 25 años...", "TEN-go-dos-SIN-ko-A-ños..."], ["¡Goooool!", "GOL!!"], ["café", "ka-FE"], ["Where do you live, my friend?", "BER-do-lou-LIB, mi-FRIEN?"], ["down the street", "DOUN-de-STRIT"],
    ["Mmm... no", "ME... NO"], ["", ""], ["... $%& —", ""],
  ]) assert.equal(read(text), want, text);
  for (const odd of ["Привет 你好", "😀 ok", "a\u0301\u0301b", null, undefined, "x".repeat(500), "'", "ü"]) assert.doesNotThrow(() => renderPhrase(odd, PLAIN), String(odd));
  assert.equal(syllablesOf("¡Goooool!")[0].all[0].long, true);
});

test("the vowels stay and every consonant becomes another of its kind, the same word always alike", () => {
  const KIND = ["mnñ", "bdg", "ptk", "lr", "sCfj"];
  for (const text of ["¿Usted sabe a qué hora pasa la buseta del centro?", "Mañana llueve mucho, vecino."]) {
    const from = syllablesOf(text).flatMap((c) => c.all), to = planPhrase(text, PLAIN);
    assert.equal(to.length, from.length);
    from.forEach((s, k) => {
      assert.deepEqual(to[k].vowels, s.vowels);
      [...s.onset, s.coda].forEach((c, i) => { const d = [...to[k].onset, to[k].coda][i]; if (c) assert.ok(d !== c && KIND.some((l) => l.includes(c) && l.includes(d)), c + d); else assert.equal(d, ""); });
    });
  }
  const [a, b, c, d, ...rest] = planPhrase("policía, policía", PLAIN).map((s) => s.onset.join());
  assert.deepEqual(rest, [a, b, c, d]);
});

test("every breath: its syllables without a seam, within its time, as loud as it should be, unclipped, from 0 to 0, always the same", () => {
  for (const mood of Object.keys(MOODS)) for (const who of [voiceOf({ id: 1, sex: "m" }), voiceOf({ id: 2, sex: "f", age: 70 }), KINO.voice, { ...PLAIN, pitch: 60, size: 0.8, speed: 3 }, { ...PLAIN, pitch: 300, size: 1.3, speed: 12 }]) {
    const plan = planPhrase("¡Gracias, señor! ¿El transporte cuesta mucho? Extraordinariamente.", who, mood), all = breathsOf(plan).map(whole);
    assert.ok(all.length < plan.length / 1.5 && plan.reduce((n, s) => [s.joined ? n[0] + 1 : 1, Math.max(n[1], s.joined ? n[0] + 1 : 1)], [0, 0])[1] <= 5);
    breathsOf(plan).map(whole).forEach((b, k) => {
      const d = b.samples, rms = Math.sqrt(d.reduce((n, v) => n + v * v, 0) / d.length), top = d.reduce((p, v) => Math.max(p, Math.abs(v)), 0);
      assert.ok(top <= 0.8001 && rms <= LEVEL * 1.3 && rms > LEVEL * 0.6, `${mood}: peak ${top} level ${rms}`);
      assert.ok(Math.abs(d[0]) < 0.002 && Math.abs(d.at(-1)) < 0.002);
      assert.deepEqual(all[k].samples, d);
    });
  }
  assert.equal(RATE, SR);
});

test("a voice that pushes is brighter", () => {
  const bright = (push) => { const d = middle(say("a", { push })); return at(d, 2500) / at(d, 750); };
  assert.ok(bright(0.8) > bright(0) * 2, `${bright(0.8) / bright(0)}`);
});

test("one syllable each time it is asked, and no memory before", () => {
  const plan = planPhrase("policía", PLAIN), [b] = breathsOf(plan);
  assert.equal(b.samples, null);
  let times = 1; while (!b.make()) times++;
  assert.deepEqual([times, b.ready], [4, true]);
  assert.equal(b.samples.length, Math.round((plan[3].at + plan[3].secs) * RATE));
});

test("the mouth follows the vowels of the text", () => {
  const first = { a: 750, e: 470, i: 300, o: 490, u: 330 }, second = { a: 1300, e: 1850, i: 2250, o: 930, u: 760 };
  for (const v of "aeiou") {
    const d = middle(say(v));
    for (const o of "aeiou") if (Math.abs(second[o] - second[v]) > 300) assert.ok(at(d, second[v]) / at(d, second[o]) > at(middle(say(o)), second[v]) / at(middle(say(o)), second[o]), `second of ${v} against ${o}`);
    for (const o of "aeiou") if (Math.abs(first[o] - first[v]) > 130) assert.ok(at(d, first[v]) / at(d, first[o]) > at(middle(say(o)), first[v]) / at(middle(say(o)), first[o]), `first of ${v} against ${o}`);
  }
  const au = one(0.3, ["a", "i"]);
  assert.ok(peak(au.subarray(1000, 2500), 1000, 2700) < 1600 && peak(au.subarray(4800, 5900), 1000, 2700) > 1900, "ai glides");
});

test("pitch, size and speed move only their own", () => {
  for (const hz of [90, 120, 200, 300]) for (const size of [0.85, 1, 1.25]) {
    const got = pitchOf(middle(say("a", { pitch: hz, size })));
    assert.ok(Math.abs(got - hz) < hz * 0.05, `${hz} Hz at size ${size}: ${got.toFixed(0)}`);
  }
  const mouth = (size, pitch) => peak(middle(say("e", { size, pitch })), 1200, 2700);
  for (const pitch of [90, 150]) for (const size of [0.85, 1.2]) assert.ok(Math.abs(mouth(size, pitch) / 1850 / size - 1) < 0.08, `mouth ${mouth(size, pitch)} at ${size}, ${pitch} Hz`);
  const text = "Hoy vamos a la casa", secs = (over) => planPhrase(text, { ...PLAIN, ...over }).at(-1).at, hz = (over) => planPhrase(text, { ...PLAIN, ...over }).flatMap((s) => s.hz);
  assert.ok(Math.abs(secs({ speed: 3.5 }) / secs({}) - 2) < 0.01 && secs({ pitch: 200, size: 1.3 }) === secs({}));
  assert.deepEqual(hz({ size: 1.3 }), hz({}));
  assert.ok(Math.abs(Math.max(...hz({ speed: 4 })) / Math.max(...hz({})) - 1) < 0.05);
  assert.ok(new Set(hz({ lilt: 0 }).map((x) => x.toFixed(6))).size === 1, "no lilt: flat");
});

test("the tune: one line without steps; it falls, a question ends rising, a shout is higher, louder and quicker, stresses stand out", () => {
  const of = (mark) => planPhrase("Hoy hace frío en la calle" + mark, PLAIN), plain = of("."), asks = of("?"), shouts = of("!"), end = (p) => p.at(-1).hz[4];
  assert.ok(end(plain) < plain.at(-1).hz[0] && end(plain) < plain[0].hz[0]);
  assert.ok(end(asks) > asks.at(-1).hz[0] * 1.2);
  assert.ok(shouts[0].gain > plain[0].gain && Math.max(...shouts.flatMap((s) => s.hz)) > Math.max(...plain.flatMap((s) => s.hz)));
  assert.ok(shouts.at(-1).at < plain.at(-1).at * 1.02);
  for (const mood of Object.keys(MOODS)) for (const p of ["¿Usted sabe a qué hora pasa la buseta?", "¡Auxilio! ¡Policía!"].map((t) => planPhrase(t, PLAIN, mood))) p.forEach((s, k) => { if (s.joined) assert.ok(Math.abs(s.hz[0] - p[k - 1].hz[4]) < 0.01); });
  const [ca, sa] = planPhrase("casa, no", PLAIN);
  assert.ok(ca.gain > sa.gain && Math.max(...ca.hz) > Math.max(...sa.hz));
  const gap = (mark) => { let sum = 0; for (const w of ["no", "ya", "pan", "sol", "voy", "tres"]) { const [a, b] = planPhrase(`${w}${mark} no`, PLAIN); sum += (b.at - a.at - a.secs) / 6; } return sum; };
  assert.ok(gap(",") > 0.1 && gap(".") > gap(",") && gap("...") > gap("."));
});

test("who talks begins softly, swells and ends softly; who quarrels or shouts begins softly and ends hard; each sentence anew (owner)", () => {
  // the loudness of a sentence's first and last stresses, of its loudest
  const text = "Yo trabajo en la tienda de la esquina con mi hermano desde hace muchos años", ends = (mark, mood) => { const g = planPhrase(text + mark, PLAIN, mood).filter((s) => s.strong).map((s) => s.gain), top = Math.max(...g); return [g[0] / top, g.at(-1) / top]; };
  for (const mood of ["calm", "happy", "sad"]) { const [a, b] = ends(".", mood); assert.ok(a < 0.8 && b < 0.7, `${mood}: ${a} ${b}`); }
  for (const [mark, mood] of [[".", "angry"], [".", "scared"], ["!", "calm"]]) { const [a, b] = ends(mark, mood); assert.ok(a < 0.65 && b === 1, `${mood}${mark}: ${a} ${b}`); }
  const two = planPhrase(`${text}. ${text}.`, PLAIN), half = two.length / 2;
  two.slice(0, half).forEach((s, k) => assert.ok(Math.abs(s.gain - two[half + k].gain) < 1e-9));
  assert.ok(swell(0, 1, false) === swell(0, 1, true) && swell(0, 2, false) > 0.9, "a word or two hardly change");
});

test("the rhythm: short words are quick, stresses and the end of a clause slow, and no two phrases breathe alike", () => {
  const secs = (text) => planPhrase(text, PLAIN).map((s) => s.secs), [la, ca] = secs("la casa, no"), mean = (x) => x.reduce((a, b) => a + b) / x.length;
  assert.ok(la < ca * 0.75);
  const all = secs("Mi hermana vive en el barrio de al lado con su hijo"), spread = Math.sqrt(mean(all.map((x) => (x - mean(all)) ** 2))) / mean(all);
  assert.ok(spread > 0.2 && spread < 0.5, `spread ${spread}`);
  assert.ok(all.at(-1) > mean(all));
  const rest = (w) => { const [a, b] = planPhrase(`${w}. no`, PLAIN); return b.at - a.at - a.secs; };
  assert.ok(new Set(["no", "ya", "pan", "sol"].map((w) => rest(w).toFixed(3))).size > 2);
});

test("English: the letters nobody says", () => {
  const count = (t) => syllablesOf(t).flatMap((c) => c.all).length;
  for (const [text, want] of [["I live here with the police", 7], ["the knife and the light", 5], ["Where have you been?", 4], ["they walked home", 3], ["the people wrote", 4]]) assert.equal(count(text), want, text);
  for (const [text, want] of [["ese hombre sabe la calle", 9], ["noche", 2], ["dice que viene", 5]]) assert.equal(count(text), want, text);
});

test("moods and people: each its own way, always the same; numbers out of bounds are kept within", () => {
  const text = "Eso no se hace, vecino.", v = voiceOf({ id: 3, sex: "m" }), of = (mood) => planPhrase(text, v, mood), calm = of("calm"), top = (p) => Math.max(...p.flatMap((s) => s.hz));
  assert.ok(top(of("scared")) > top(calm) * 1.15 && of("scared").at(-1).at < calm.at(-1).at);
  assert.ok(of("angry")[0].voice.push > 0.5 && of("angry")[0].gain > calm[0].gain);
  assert.ok(top(of("happy")) > top(calm) * 1.15 && of("happy")[0].gain > calm[0].gain);
  assert.deepEqual(planPhrase(text, v, "no such mood"), calm);
  assert.deepEqual(voiceOf({ id: 3, sex: "m" }), v);
  const men = Array.from({ length: 200 }, (_, id) => voiceOf({ id, sex: "m" })), women = men.map((_, id) => voiceOf({ id, sex: "f" }));
  assert.ok(new Set(men.map((m) => m.pitch.toFixed(1))).size > 80);
  assert.ok(Math.max(...men.map((m) => m.pitch)) < KINO.voice.pitch * 0.9 && Math.min(...women.map((m) => m.pitch)) > KINO.voice.pitch * 1.1, "nobody has Kino's");
  assert.ok(Math.min(...women.map((m) => m.size)) > Math.max(...men.map((m) => m.size)));
  const old = voiceOf({ id: 3, sex: "m", age: 75 }), child = voiceOf({ id: 3, sex: "m", age: 9 });
  assert.ok(old.pitch < v.pitch && old.speed < v.speed && child.pitch > 220 && child.size > 1.2);
  for (const wild of [{}, { pitch: NaN, speed: 0, size: 9, rough: 7, breath: -3, lilt: 1e9, gain: 5 }, { pitch: 1e6, speed: 1e6 }]) assert.ok(renderPhrase(text, wild, "angry").every(Number.isFinite));
});

test("a whole phrase is its syllables together; a murmur has no text, is quieter, and changes with the turn", () => {
  const plan = planPhrase("Buenas, vecino.", PLAIN), d = renderPhrase("Buenas, vecino.", PLAIN);
  assert.ok(Math.abs(d.length / RATE - plan.at(-1).at - plan.at(-1).secs) < 0.001);
  assert.deepEqual(renderPhrase("Buenas, vecino.", PLAIN), d);
  assert.equal(renderPhrase("", PLAIN).length, 0);
  assert.equal(planPhrase(6, PLAIN).length, 6);
  assert.notDeepEqual(planPhrase(6, PLAIN, "calm", 1), planPhrase(6, PLAIN, "calm", 2));
  assert.ok(Math.abs(Math.max(...planPhrase(6, PLAIN).map((s) => s.gain)) / PLAIN.gain - 1 / 3) < 0.06);
});

test("quick enough to be made while it is said", () => { // 0.3 ms on the desktop it was written on; the limit is for a busy one
  const all = planPhrase("¿Usted sabe a qué hora pasa la buseta del centro, vecino?", voiceOf({ id: 1, sex: "f" })), took = [];
  for (let k = 0; k < 20; k++) for (const b of breathsOf(all)) for (let done = false; !done;) { const from = performance.now(); done = b.make(); took.push(performance.now() - from); }
  took.sort((a, b) => a - b);
  assert.ok(took[took.length >> 1] < 2, `median ${took[took.length >> 1].toFixed(2)} ms`);
});

const man = { id: 3, sex: "m", age: 30 }, woman = { id: 8, sex: "f", age: 30 };
const stage = (o) => {
  const heard = [], v = createVoices({ play: (d, e) => heard.push({ d, ...e }), ...o });
  return { heard, v, run(ms, dt = 16) { for (let t = 0; t < ms; t += dt) v.update(dt); } };
};
const LONG = "Yo vivo en la casa de la esquina, vecino.";
const breaths = (text, who, ms = Infinity) => breathsOf(planPhrase(text, who.voice || voiceOf(who)).filter((e) => (e.at + e.secs) * 1000 <= ms)).map(whole);
// whose samples these are
const by = (d, text, who, ms) => breaths(text, who, ms).some(({ samples: e }) => e.length === d.length && e.every((v, i) => v === d[i]));

test("a phrase is played whole and on the dot, whatever the frames, each breath in an array of its own", () => {
  for (const dt of [8, 16]) {
    const { v, heard } = stage(), plan = breaths(LONG, man), starts = [];
    v.say(LONG, man, "calm", { pan: 0.5, gain: 0.5 });
    for (let t = 0; v.talking(3) && t < 6000; t += dt) { const n = heard.length; v.update(dt); assert.ok(heard.length <= n + 1); if (heard.length > n) starts.push(t / 1000 + heard.at(-1).delay - (starts[0] || 0)); }
    assert.equal(heard.length, plan.length);
    plan.forEach((e, k) => { if (k) assert.ok(Math.abs(starts[k] - e.at) < 1e-6, `${starts[k]} ${e.at}`); assert.deepEqual(heard[k].d, e.samples); });
    assert.ok(starts[0] < 0.1, "he starts at once");
    assert.equal(heard[0].pan0, 0.5); assert.equal(heard[0].gain, plan[0].gain * 0.5);
    assert.equal(new Set(heard.map((e) => e.d.buffer)).size, heard.length);
    assert.equal(v.talking(3), false);
  }
});

test("two who start together are both heard from the first syllable", () => {
  const { v, heard, run } = stage();
  v.say(LONG, man); v.say(LONG, woman); run(6000);
  assert.equal(heard.length, 2 * breaths(LONG, man).length);
});

test("on a slow phone he hesitates, and leaves nothing out", () => {
  for (const dt of [33, 50, 90]) { const { v, heard, run } = stage(); v.say(LONG, man); v.say(LONG, woman); run(12000, dt); assert.equal(heard.length, breaths(LONG, man).length * 2, `${dt} ms`); assert.ok(!v.talking(3)); }
});

test("the place is read at each breath; far away it goes by unheard; a clock of its own", () => {
  const spot = { pan: 0, gain: 1 }, { v, heard, run } = stage();
  v.say(LONG, man, "calm", (id) => { assert.equal(id, 3); return spot; });
  run(400); spot.pan = -1; run(700);
  assert.equal(heard[0].pan0, 0); assert.equal(heard.at(-1).pan0, -1);
  const n = heard.length; spot.gain = 0; run(500);
  assert.equal(heard.length, n); assert.ok(v.talking(3));
  let t = 1000; const own = stage({ now: () => t });
  own.v.say(LONG, man); for (let k = 0; k < 40; k++) { own.v.update(0); t += 20; }
  assert.ok(own.heard.length >= 2);
});

test("a long frame skips what it missed, never several at once", () => {
  const { v, heard, run } = stage(), all = breaths(LONG, man);
  v.say(LONG, man); run(100);
  assert.equal(heard.length, 1);
  v.update(900); assert.equal(heard.length, 1);
  run(4000); assert.ok(heard.length < all.length && heard.length >= 2 && !v.talking(3));
  assert.deepEqual(heard.at(-1).d, all.at(-1).samples);
  v.say(LONG, man); run(100); const n = heard.length; v.update(20000); v.update(16);
  assert.equal(heard.length, n); assert.equal(v.talking(3), false);
});

test("who is hushed, or gives the place to another or to their own new words, fades out at once; who ends does not", () => {
  const sounds = [], { v, run } = stage({ play: (d) => { const s = { d, stops: 0, stop() { s.stops++; } }; sounds.push(s); return s; } }), last = () => sounds.at(-1).stops;
  v.say(LONG, man); run(200); assert.equal(last(), 0);
  v.hush(3); assert.equal(last(), 1);
  v.say(LONG, man); run(200); v.say("No.", man); assert.equal(last(), 1, "their own new words");
  v.hushAll(); v.say(LONG, man); run(200); v.hushAll(); assert.equal(last(), 1);
  v.say(LONG, man); run(200); const his = sounds.at(-1); v.say(LONG, woman); v.say(LONG, KINO); assert.equal(his.stops, 1, "the third");
  v.hushAll(); v.say(6, man); run(200); v.say(LONG, woman, "angry", null, { as: "fight" }); assert.equal(last(), 1, "a murmur");
  v.hushAll(); const from = sounds.length; v.say("No, vecino.", man); run(3000);
  assert.ok(sounds.length > from && sounds.slice(from).every((s) => !s.stops));
  for (const play of [() => {}, () => null]) { const quiet = stage({ play }); quiet.v.say(LONG, man); quiet.run(200); quiet.v.hush(3); quiet.v.hushAll(); }
});

test("nothing to pronounce: not said, and whoever speaks goes on", () => {
  const { v } = stage();
  v.say(LONG, man); v.say(LONG, woman);
  assert.equal(v.say("...", KINO), false);
  assert.deepEqual([3, 8].map(v.talking), [true, true]);
});

test("two at most: the third takes the place of the oldest; the same one starts again; hush", () => {
  const { v, run, heard } = stage();
  v.say(LONG, man); v.say(LONG, woman); v.say(LONG, KINO);
  assert.deepEqual([3, 8, "kino"].map(v.talking), [false, true, true]);
  v.say("No.", woman);
  assert.deepEqual([8, "kino"].map(v.talking), [true, true]);
  v.hush(8); assert.equal(v.talking(8), false);
  v.hushAll(); run(500); assert.equal(heard.length, 0);
});

test("priorities: a talk, a fight, goals and the police, murmurs", () => {
  const { v } = stage(), who = (id) => ({ id, sex: "m", age: 30 }), on = () => [1, 2, 3, 4, 5].filter(v.talking);
  assert.ok(v.say(5, who(1)) && v.say(5, who(2)));
  assert.equal(v.say(5, who(3)), false, "a murmur takes nobody's place");
  assert.ok(v.say(LONG, who(3), "happy", null, { as: "call" }));
  assert.deepEqual(on(), [3], "murmurs stop when somebody speaks");
  assert.equal(v.say(5, who(1)), false, "and do not start");
  assert.ok(v.say(LONG, who(1), "angry", null, { as: "fight" }) && v.say(LONG, who(2)));
  assert.deepEqual(on(), [1, 2], "the call goes, though the fight is newer");
  assert.equal(v.say(LONG, who(4), "calm", null, { as: "call" }), false);
  assert.ok(v.say(LONG, who(4))); assert.deepEqual(on(), [2, 4]);
  assert.equal(v.say(LONG, who(5), "angry", null, { as: "fight" }), false);
  assert.equal(v.say(4, who(2)), false, "nor over his own words");
  assert.deepEqual(on(), [2, 4]);
});

test("Kino says the option he picked, cut short, and then the other answers", () => {
  const { v, heard, run } = stage(), answer = "Claro que sí.";
  v.say(LONG, woman); run(200); // still on her last line
  v.say(LONG, KINO, "calm", null, { ms: 700 }); v.say(answer, woman, "calm", null, { after: "kino" });
  heard.length = 0; run(400);
  assert.ok(v.talking(8) && heard.length && heard.every((e) => by(e.d, LONG, KINO, 700)), "she waits");
  run(330); assert.ok(!v.talking("kino"));
  const his = heard.filter((e) => by(e.d, LONG, KINO, 700)).length;
  run(2000); assert.ok(!v.talking(8));
  assert.ok(his >= 2 && heard.length === his + breaths(answer, woman).length && heard.slice(his).every((e) => by(e.d, answer, woman)));
  v.say(LONG, man); v.say(LONG, KINO); v.say("No.", woman, "calm", null, { after: "kino" });
  assert.deepEqual([3, "kino", 8].map(v.talking), [false, true, true], "never in place of whom she waits for");
  v.hush("kino"); heard.length = 0; run(200);
  assert.ok(by(heard[0].d, "No.", woman), "nobody to wait for");
});

test("words said as a murmur take nobody's place, and stop when somebody speaks", () => {
  const { say, talking, update } = createVoices({ play: () => null });
  assert.equal(say("¡Buenos días!", { id: 1, sex: "m" }, "calm", null, { as: "murmur" }), true);
  assert.equal(say("¿Y la familia, bien?", { id: 2, sex: "f" }, "calm", null, { as: "call" }), true);
  assert.equal(talking(1), false);
  update(16);
  assert.equal(say("¡Buenos días!", { id: 1, sex: "m" }, "calm", null, { as: "murmur" }), false);
});

test("a murmur can be as loud as asked, words and syllables alike: half a voice", () => {
  const loudest = (text, o) => { let most = 0; const v = createVoices({ play: (_, { gain }) => { most = Math.max(most, gain); return null; } }); v.say(text, { id: 1, sex: "m" }, "calm", { pan: 0, gain: 1 }, o); for (let i = 0; i < 200; i++) v.update(16); return most; };
  const voice = loudest("Ahí vamos, luchando."), words = loudest("Ahí vamos, luchando.", { as: "murmur", loud: 0.5 }), syllables = loudest(7, { as: "murmur", loud: 0.5 });
  assert.ok(Math.abs(words / voice - 0.5) < 0.01, `${words / voice}`);
  assert.ok(syllables / voice > 0.4 && syllables / voice < 0.65, `${syllables / voice}`);
  assert.ok(Math.min(words, syllables) * 0.55 >= 0.12, "lost under the ambience at the edge of the screen");
});
