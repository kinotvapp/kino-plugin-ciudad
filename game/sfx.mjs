// Kino Ciudad's sound engine: the kit's sound() bank (street effects and the city ambience decoded from sounds/pack.bin, others
// made in code), positional play (pan, gain, playback-rate ramp) with an 8-voice cap, and the ambience as a looping
// buffer with a level the play scene sets every frame. No media element: on Android, Chromium's media focus for an
// <audio> takes Kino's game audio focus away for good (see docs/2026-12-22-sound-design.md, Ruling).
import { art } from "./art.mjs";
import { sound } from "./kit/engine.mjs";
import { createSiren } from "./siren.mjs";
import { createNature } from "./nature.mjs";

export const SR = 22050; // the files are 22.05 kHz mono: decoding at that rate keeps everything ~3.5 MB in memory
const FILES = ["passby-car", "passby-bus", "horn-car", "horn-bus", "horn-moto", "brake", "step-1", "step-2", "ambience",
  "punch-1", "punch-2", "punch-3", "kick-1", "kick-2", "step-tile-1", "step-tile-2", "step-grass-1", "step-grass-2", "step-earth-1", "step-earth-2", "bird-1", "bird-2", "bird-3"];
// A blow to a body is one of these files, at its full peak; BESIDE: how loud each is when it lands beside him (the owner: a
// punch 0.38 over the street, a kick a tenth over it, one he takes a sixth, and lower). Until they are in, the made ones.
const TAKES = { punch: ["punch-1", "punch-2", "punch-3"], kick: ["kick-1", "kick-2"] }, BESIDE = { punch: 0.38, kick: 0.42, hit: 0.437 }, HIT_RATE = 0.85;
const OPEN = 11000, FAR = 700, FAR_LEVEL = 0.7; // the city's low-pass in the street and in the middle of a park, Hz; its level there
/** The sounds made in code and their lengths in seconds. */
export const MADE = { faint: 0.9, fall: 0.4, wake: 0.4, hurt: 0.25, blip: 0.12, cash: 0.35, swing: 0.12, punch: 0.14, kick: 0.2, thud: 0.2, bump: 0.12, splash: 0.5, flap: 0.35, bark: 0.24, crash: 0.4 };
const FLAT = { pan0: 0, pan1: 0, gain: 1, rate0: 1, rate1: 1 };
const AMB_FADE = 0.8, DUCK = 0.3, HUSH = 0.06; // s; master gain while another app ducks us; s
// The ambience loop's real length (manifest.json contentDuration; a test keeps them equal). A decoder that keeps the MP3
// encoder delay (1105 samples at the start) and padding would otherwise put a gap or click at every wrap.
export const AMB_CONTENT = 12, MP3_DELAY = 1105 / SR;

// 22.05 kHz if the WebView takes it, else its default rate; null with no Web Audio at all
const newContext = () => {
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return null;
  try { return new AC({ sampleRate: SR }); } catch { /* rate refused */ }
  try { return new AC(); } catch { return null; }
};

/** fetchBytes for the bank out of one file (tools/pack_sounds.mjs: Kino takes 200 files a game at most): `<base><name>.mp3` is
 *  that sound's slice of `<base>pack.bin`, fetched once; a copy, as decodeAudioData takes the buffer away. */
export function unpack(fetchOne, base) {
  let pack = null;
  const open = async () => {
    try {
      const buf = await fetchOne(`${base}pack.bin`), n = new DataView(buf).getUint32(0, true);
      return { buf, at: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), from: 4 + n };
    } catch (e) { throw new Error(`pack.bin: ${e && e.message || e}`); }
  };
  return async (u) => {
    const { buf, at, from } = await (pack ??= open());
    const [off, len] = at[u.slice(base.length, -4)] || [];
    if (!(from + off + len <= buf.byteLength)) throw new Error("not in pack.bin");
    return buf.slice(from + off, from + off + len);
  };
}

// Same shape as createSfx, silent: a device without Web Audio still plays the game.
const silent = () => {
  const api = { buffers: {}, muted: false, voices: 0, unlock() {}, diagState: () => ({ ctx: "none", sr: 0, bank: "ok", buffers: 0, voices: 0, started: 0, amb: "none", muted: false }), play() {}, playSamples: () => null, stopAll() {}, engine() {}, siren: createSiren(null), ambience() {}, ambienceLevel() {}, setMuted(v) { api.muted = !!v; return Promise.resolve(); } };
  api.ready = Promise.resolve(api);
  return api;
};

export function createSfx({ kino = globalThis.kino, audio: ac = newContext(), fetchBytes, base = art("sounds/"), maxVoices = 8 } = {}) {
  if (!ac) return silent();
  // What the debug HUD shows (see audio-diag.mjs); a failed file is recorded by name.
  const diag = { bank: "pending", bankErr: "", started: 0, ambErr: "", focus: "", unlocked: false };
  const getBytes = fetchBytes || unpack(async (u) => { const r = await fetch(u); if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); }, base);
  const tracked = async (u) => { try { return await getBytes(u); } catch (e) { diag.bankErr = `${u}: ${e && e.message || e}`; throw e; } };
  const bank = sound(Object.fromEntries(FILES.map((n) => [n, `${base}${n}.mp3`])), { kino, audio: ac, fetchBytes: tracked });
  for (const [name, s] of Object.entries(MADE)) bank.buffers[name] = madeSound(ac, name, s);
  if (bank.master && ac.createDynamicsCompressor) { // limiter: two pass-bys plus the ambience would clip at +-1
    const lim = ac.createDynamicsCompressor();
    lim.threshold.value = -6; lim.knee.value = 6; lim.ratio.value = 12; lim.attack.value = 0.003; lim.release.value = 0.25;
    bank.master.disconnect(); bank.master.connect(lim); lim.connect(ac.destination);
  }
  const out = bank.master || ac.destination;
  // ambience: per start a looping source -> its fade gain; then one level gain (cars near) -> master
  const ambLevel = ac.createGain();
  // and after the level two low-passes, open in the street: in a park they close and the city is heard far off
  const far = ac.createBiquadFilter ? [ac.createBiquadFilter(), ac.createBiquadFilter()] : [];
  for (const f of far) { f.type = "lowpass"; f.Q.value = -3; f.frequency.value = OPEN; }
  far.reduce((from, f) => (from.connect(f), f), ambLevel).connect(out);
  const nature = createNature(ac, bank.sfx || ac.destination, bank.buffers, SR);
  let shade = 0;
  let amb = null, ambFade = null, level = -1, wantAmb = false, focusLost = false, ducked = false;
  const applyMaster = () => { if (bank.master) bank.master.gain.value = bank.muted ? 0 : ducked ? DUCK : 1; };
  bank.onMute = applyMaster;
  const ambOn = () => {
    const b = bank.buffers.ambience;
    if (amb || !wantAmb || bank.muted || focusLost || !b) return;
    const t = ac.currentTime;
    amb = ac.createBufferSource(); amb.buffer = b; amb.loop = true;
    amb.loopStart = b.duration - AMB_CONTENT > 0.001 ? Math.min(b.duration - AMB_CONTENT, MP3_DELAY) : 0;
    amb.loopEnd = Math.min(b.duration, amb.loopStart + AMB_CONTENT);
    ambFade = ac.createGain(); ambFade.gain.setValueAtTime(0, t); ambFade.gain.linearRampToValueAtTime(1, t + AMB_FADE);
    amb.connect(ambFade); ambFade.connect(ambLevel);
    amb.start(0, amb.loopStart);
  };
  const ambOff = (fade) => {
    nature.stop();
    if (!amb) return;
    const t = ac.currentTime, src = amb, g = ambFade;
    amb = ambFade = null;
    if (fade) { g.gain.cancelScheduledValues?.(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + AMB_FADE); }
    src.onended = () => g.disconnect();
    try { src.stop(fade ? t + AMB_FADE : 0); } catch { /* already stopped */ }
  };
  // Kino forwards Android audio focus: another app taking it suspends us until focus comes back or the player touches
  // the game again; a duck lowers everything.
  kino?.app?.onAudioFocus?.((e) => {
    const f = diag.focus = e && e.focus || "";
    if (f === "loss" || f === "transient") { focusLost = true; diag.unlocked = false; ac.suspend?.(); }
    else if (f === "duck") { ducked = true; applyMaster(); }
    else if (f === "gain") { focusLost = false; ducked = false; applyMaster(); ac.resume?.(); ambOn(); }
  });
  // The engine: two oscillators a little apart, through a low-pass. No buffer, so nothing of the budget.
  let motor = null;
  const motorOff = () => {
    if (!motor) return;
    const { a, b, g } = motor, t = ac.currentTime;
    motor = null;
    a.onended = () => g.disconnect();
    try { g.gain.setTargetAtTime(0, t, 0.05); a.stop(t + 0.3); b.stop(t + 0.3); } catch { /* already stopped */ }
  };
  const motorOn = () => {
    const a = ac.createOscillator(), b = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
    a.type = b.type = "sawtooth"; f.type = "lowpass"; g.gain.value = 0;
    a.connect(f); b.connect(f); f.connect(g); g.connect(bank.sfx || ac.destination);
    a.start(); b.start();
    motor = { a, b, f, g, hz: 0, gain: 0 };
  };
  const voices = [];
  const drop = (v) => { const k = voices.indexOf(v); if (k >= 0) voices.splice(k, 1); };
  // babble: the people's voices, which give their place before any other sound
  const start = (b, o, babble) => {
    if (bank.muted || focusLost) return null;
    ac.resume?.();
    if (voices.length >= maxVoices) { // drop the quietest; the oldest among equals
      let q = voices[0];
      for (const v of voices) if (v.babble !== q.babble ? v.babble : v.gain < q.gain) q = v;
      if (babble && !q.babble) return null;
      drop(q); // a 10 ms fade, not a dry stop (click)
      try { const e = ac.currentTime; q.g.gain.setValueAtTime(q.g.gain.value, e); q.g.gain.linearRampToValueAtTime(0, e + 0.01); q.src.stop(e + 0.01); } catch { /* already ended */ }
    }
    const { pan0 = 0, pan1 = pan0, gain = 1, rate0 = 1, rate1 = rate0, delay = 0 } = o;
    const t = ac.currentTime + delay, src = ac.createBufferSource(), g = ac.createGain();
    src.buffer = b; src.playbackRate.value = rate0;
    if (rate1 !== rate0) { src.playbackRate.setValueAtTime(rate0, t); src.playbackRate.linearRampToValueAtTime(rate1, t + b.duration * 2 / (rate0 + rate1)); }
    g.gain.value = gain;
    const pan = ac.createStereoPanner?.(); // old WebViews lack it: play unpanned
    if (pan) {
      pan.pan.value = pan0;
      if (pan1 !== pan0) { pan.pan.setValueAtTime(pan0, t); pan.pan.linearRampToValueAtTime(pan1, t + b.duration); }
      src.connect(pan); pan.connect(g);
    } else src.connect(g);
    g.connect(bank.sfx || ac.destination);
    const v = { src, gain, g, babble };
    src.onended = () => { drop(v); g.disconnect(); };
    voices.push(v);
    src.start(delay ? t : 0);
    diag.started++;
    return v;
  };
  const last = { punch: -1, kick: -1 }, shot = { pan0: 0, pan1: 0, gain: 1, rate0: 1, rate1: 1 };
  // one of the takes of a blow, never the same twice running, each time a little higher or lower; false while they are not in
  const blow = (name, o) => {
    const set = name === "hit" ? "punch" : name, takes = TAKES[set];
    if (!takes || !takes.every((n) => bank.buffers[n])) return false;
    const n = takes.length, k = last[set] = last[set] < 0 ? Math.random() * n | 0 : (last[set] + 1 + (Math.random() * (n - 1) | 0)) % n;
    const rate = (0.94 + 0.12 * Math.random()) * (name === "hit" ? HIT_RATE : 1);
    shot.pan0 = o.pan0 ?? 0; shot.pan1 = o.pan1 ?? shot.pan0; shot.gain = (o.gain ?? 1) * BESIDE[name];
    shot.rate0 = (o.rate0 ?? 1) * rate; shot.rate1 = (o.rate1 ?? o.rate0 ?? 1) * rate;
    start(bank.buffers[takes[k]], shot, false);
    return true;
  };
  const siren = createSiren(ac, bank.sfx || ac.destination, () => bank.muted || focusLost);
  const api = {
    bank, buffers: bank.buffers,
    get muted() { return bank.muted; },
    get voices() { return voices.length; },
    /** o: { pan0, pan1 (pan swept over the clip), gain, rate0, rate1 (playback rate ramped over the clip), delay (s until it starts) }. */
    play(name, o = FLAT) {
      if (blow(name, o)) return;
      const b = bank.buffers[name] || (name === "hit" ? bank.buffers.hurt : name.startsWith("step-") ? bank.buffers["step-" + name.slice(-1)] : null); // a ground whose file is missing: the street's
      if (b) start(b, o, false);
    },
    /** Samples made on the spot (22.05 kHz mono; copied), as play(): the people's babble (voice.mjs), which gives way to every other sound.
     *  Gives { stop() }, which fades it out at once, or null when nothing started. */
    playSamples(d, o = FLAT) {
      if (bank.muted || focusLost) return null;
      const b = ac.createBuffer(1, d.length, SR);
      b.getChannelData(0).set(d);
      const v = start(b, o, true);
      return v && { stop() {
        if (!voices.includes(v)) return; // ended, or stopped before
        drop(v);
        const e = ac.currentTime, { gain } = v.g;
        try { gain.setValueAtTime(gain.value, e); gain.linearRampToValueAtTime(0, e + HUSH); v.src.stop(e + HUSH); } catch { /* already ended */ }
      } };
    },
    /** A real touch: resume the context and start the ambience if it should play. Again after a focus loss, else a no-op. */
    unlock() {
      if (diag.unlocked && !focusLost) return;
      diag.unlocked = true; focusLost = false;
      try { ac.resume?.()?.catch?.((e) => { diag.ambErr = "resume " + (e && e.message || e); }); } catch (e) { diag.ambErr = "resume " + (e && e.message || e); }
      ambOn();
    },
    diagState: () => ({
      ctx: ac.state || "?", sr: ac.sampleRate || 0, bank: diag.bank, bankErr: diag.bankErr, buffers: Object.keys(bank.buffers).length - Object.keys(MADE).length,
      voices: voices.length, started: diag.started, amb: amb ? "playing" : bank.buffers.ambience ? "stopped" : "none",
      ambReady: bank.buffers.ambience ? "buf" : "-", ambErr: diag.ambErr, muted: bank.muted, focus: diag.focus,
    }),
    /** The engine of what he drives, every frame: { hz, cut, gain } of engine-sound.mjs, or null: none. */
    engine(e) {
      if (!e || bank.muted || focusLost || !ac.createOscillator || !ac.createBiquadFilter) return motorOff();
      if (!motor) motorOn();
      if (Math.abs(e.hz - motor.hz) < 0.5 && Math.abs(e.gain - motor.gain) < 0.002) return;
      const t = ac.currentTime;
      motor.hz = e.hz; motor.gain = e.gain;
      motor.a.frequency.setTargetAtTime(e.hz, t, 0.05); motor.b.frequency.setTargetAtTime(e.hz * 1.013, t, 0.05);
      motor.f.frequency.setTargetAtTime(e.cut, t, 0.05); motor.g.gain.setTargetAtTime(e.gain, t, 0.05);
    },
    /** Sirens by id (see siren.mjs), on the effects bus. */
    siren,
    /** Stops every effect still playing (leaving the play scene). */
    stopAll() { motorOff(); siren.stopAll(); for (const v of voices.splice(0)) try { v.src.stop(); } catch { /* already ended */ } },
    /** Starts (true) or fades out (false) the city ambience; it starts once its buffer is decoded. */
    ambience(on) { wantAmb = on; if (on) ambOn(); else ambOff(true); },
    /** Every frame. Ambience level 0..1 (cars near): written to its gain only when it moves by more than 0.01. park 0..1: how
     *  much of a park he is in, and minute the city's, for what is heard there (nature.mjs). */
    ambienceLevel(v, park = 0, minute = 720) {
      ambOn(); // the kit's ready rejects at the first failed file, maybe before the ambience decoded: retry every frame
      v *= 1 - (1 - FAR_LEVEL) * park;
      if (Math.abs(v - level) > 0.01) ambLevel.gain.value = level = v;
      if (Math.abs(park - shade) > 0.005 || !park && shade) { shade = park; for (const f of far) f.frequency.value = OPEN * (FAR / OPEN) ** park; }
      if (amb && !bank.muted && !focusLost) nature.update(park, minute); else nature.stop();
    },
    setMuted(v) {
      const done = bank.setMuted(v);
      if (v) { api.stopAll(); ambOff(false); } else ambOn();
      return done;
    },
  };
  // the saved mute is known once the kit has read it, and the ambience once decoded: start it now if it is wanted
  // (also when a file failed: the ambience still plays if its own buffer decoded)
  api.ready = bank.ready.then(() => { applyMaster(); ambOn(); return api; }, (e) => { applyMaster(); ambOn(); throw e; });
  api.ready.then(() => { diag.bank = "ok"; }, (e) => { diag.bank = "error"; diag.bankErr ||= String(e && e.message || e); });
  return api;
}

const PLATE = [[530, 0.16, 0.09], [910, 0.13, 0.07], [1430, 0.1, 0.05], [2290, 0.08, 0.035]]; // crash: Hz, how loud, how fast it dies (s)
const BUBBLES = [[0.17, 420], [0.27, 560], [0.37, 480]]; // splash: start s, Hz
// Filled sample by sample (no OfflineAudioContext needed). The noise is a fixed LCG, so they are the same
// on every load.
function madeSound(ac, name, secs) {
  const n = Math.round(secs * SR), buf = ac.createBuffer(1, n, SR), d = buf.getChannelData(0);
  let seed = 12345, lp = 0, ph = 0, lo = 0;
  const noise = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 2147483648 - 1; };
  const knock = (hz, amp, ts) => amp * Math.sin(2 * Math.PI * hz * ts) * Math.exp(-ts / 0.025) * Math.min(1, ts / 0.003);
  for (let i = 0; i < n; i++) {
    const p = i / n, ts = i / SR;
    let v = 0;
    if (name === "faint") { // a heart that slows down: two beats of two knocks, the second softer
      for (const [at, amp] of [[0, 1], [0.16, 0.7], [0.48, 0.6], [0.68, 0.4]]) if (ts >= at) {
        const u = ts - at;
        v += amp * (0.6 * Math.sin(2 * Math.PI * 62 * u) * Math.exp(-u / 0.06) * Math.min(1, u / 0.006) + knock(300, 0.25, u)); // phone speakers drop the low sine
      }
      v *= Math.min(1, (secs - ts) / 0.05);
    } else if (name === "fall") { // he drops: a low thud and the rustle of clothes
      ph += 2 * Math.PI * 120 * Math.pow(0.4, p) / SR;
      lp += (noise() - lp) * 0.2;
      v = (0.6 * Math.sin(ph) * Math.exp(-ts / 0.07) + 0.6 * lp * Math.exp(-ts / 0.1) + knock(380, 0.2, ts)) * Math.min(1, ts / 0.004) * (1 - p);
    } else if (name === "wake") { // a breath in: soft noise that opens and dies away
      lp += (noise() - lp) * (0.05 + 0.3 * p);
      lo += (lp - lo) * 0.03;
      v = 0.7 * (lp - lo) * Math.sin(Math.PI * Math.pow(p, 1.5));
    } else if (name === "hurt") { // a blow to the body: a dull knock and a slap
      ph += 2 * Math.PI * 170 * Math.pow(0.4, p) / SR;
      lp += (noise() - lp) * 0.4;
      v = (0.42 * Math.sin(ph) + 0.48 * lp * Math.exp(-ts / 0.03)) * Math.min(1, ts / 0.002) * (1 - p) * (1 - p) + knock(420, 0.17, ts);
    } else if (name === "swing") { // a whoosh: band of noise whose pitch rises and falls, silent at both ends
      const arc = Math.sin(Math.PI * p), x = noise();
      lp += (x - lp) * (0.08 + 0.45 * arc);
      lo += (lp - lo) * 0.06;
      v = 0.7 * (lp - lo) * arc;
    } else if (name === "punch" || name === "kick" || name === "thud") { // a thud: a falling sine plus a short slap of noise; the kick is lower and longer
      const low = name !== "punch"; // thud: the kick, under its own name for metal and the ball
      ph += 2 * Math.PI * (low ? 110 : 190) * Math.pow(0.35, p) / SR;
      lp += (noise() - lp) * (low ? 0.15 : 0.35);
      v = (0.7 * Math.sin(ph) + 0.6 * lp * Math.exp(-ts / 0.012)) * Math.min(1, ts / 0.002) * (1 - p) * (1 - p);
      if (low) v += knock(450, 0.3, ts); // phone speakers drop the low sine
    } else if (name === "bump") { // soft: a low rounded knock, no noise
      ph += 2 * Math.PI * (150 - 60 * p) / SR;
      v = 0.3 * Math.sin(ph) * Math.min(1, ts / 0.01) * (1 - p) * (1 - p) + knock(420, 0.14, ts);
    } else if (name === "splash") { // somebody falls in: noise through a closing low-pass, then three rising bubbles
      lp += (noise() - lp) * (0.04 + 0.7 * Math.exp(-ts / 0.08));
      v = 0.7 * lp * Math.min(1, ts / 0.004) * Math.exp(-ts / 0.11);
      for (const [at, hz] of BUBBLES) {
        const u = (ts - at) / 0.07; // each lasts 70 ms and ends at twice its starting pitch
        if (u > 0 && u < 1) v += 0.22 * Math.sin(2 * Math.PI * hz * 0.07 * (u + u * u / 2)) * Math.sin(Math.PI * u);
      }
      v *= Math.min(1, (secs - ts) / 0.03);
    } else if (name === "crash") { // sheet metal: a thud, a crunch of noise in three bites, and plates that ring out of tune
      ph += 2 * Math.PI * 120 * Math.pow(0.4, p) / SR;
      lp += (noise() - lp) * 0.55;
      v = 0.35 * Math.sin(ph) * Math.exp(-ts / 0.05);
      for (const at of [0, 0.045, 0.11]) if (ts >= at) v += 0.4 * lp * Math.min(1, (ts - at) / 0.002) * Math.exp(-(ts - at) / 0.028);
      for (const [hz, amp, dies] of PLATE) v += amp * Math.sin(2 * Math.PI * hz * ts) * Math.exp(-ts / dies);
      v *= Math.min(1, ts / 0.002) * Math.min(1, (secs - ts) / 0.05);
    } else if (name === "bark") { // two short woofs: a falling sawtooth with grit, the second lower
      const second = ts >= 0.13, u = (second ? ts - 0.13 : ts) / 0.1;
      ph += 2 * Math.PI * (second ? 380 : 460) * (1 - 0.45 * Math.min(1, u)) / SR;
      lp += (noise() - lp) * 0.3;
      v = u < 1 ? (0.32 * ((ph / Math.PI) % 2 - 1) + 0.3 * lp) * Math.sin(Math.PI * u) : 0;
    } else if (name === "flap") { // wings: four soft beats of band noise, each quieter than the one before
      const u = (p * 4) % 1, x = noise();
      lp += (x - lp) * 0.35;
      lo += (lp - lo) * 0.08;
      v = 0.6 * (lp - lo) * Math.sin(Math.PI * Math.min(1, u / 0.7)) ** 2 * (u < 0.7 ? 1 : 0) * (1 - 0.4 * p);
    } else if (name === "cash") { // money picked up: two coin pings a fifth apart, out of tune partials, over a soft rustle of paper
      const x = noise();
      lp += (x - lp) * 0.5;
      v = 0.12 * (x - lp) * Math.sin(Math.PI * Math.min(1, ts / 0.16)) ** 2;
      for (const [at, hz] of [[0.015, 1760], [0.095, 2637]]) if (ts >= at) {
        const u = ts - at;
        for (const [k, amp, dies] of [[1, 0.2, 0.07], [2.76, 0.08, 0.035], [4.1, 0.04, 0.02]]) v += amp * Math.sin(2 * Math.PI * hz * k * u) * Math.exp(-u / dies) * Math.min(1, u / 0.002);
      }
      v *= Math.min(1, ts / 0.002) * Math.min(1, (secs - ts) / 0.04);
    } else { // blip: two quick rising notes for a full meter
      ph += 2 * Math.PI * (p < 0.5 ? 880 : 1320) / SR;
      v = 0.4 * Math.sin(ph) * Math.min(1, ts / 0.005) * Math.min(1, (secs - ts) / 0.02);
    }
    d[i] = v;
  }
  return buf;
}
