// Kino Ciudad's sound engine: the kit's sound() bank (street effects decoded from sounds/, TV sounds made in code),
// positional play (pan, gain, playback-rate ramp) with an 8-voice cap, and the city ambience streamed through the
// kit's audio() music channel (a media element: never decoded) with a level the play scene sets every frame.
import { sound } from "./kit/engine.mjs";
import { audio } from "./kit/audio.mjs";

export const SR = 22050; // the files are 22.05 kHz mono: decoding at that rate keeps the effects ~1.4 MB in memory
const FILES = ["passby-car", "passby-bus", "passby-moto", "horn-car", "horn-bus", "horn-moto", "brake", "step-1", "step-2"];
/** Code-made TV sounds and their lengths in seconds. */
export const TV = { "tv-static": 0.9, "tv-off": 0.4, "tv-on": 0.4, zap: 0.25, blip: 0.12 };
const FLAT = { pan0: 0, pan1: 0, gain: 1, rate0: 1, rate1: 1 };

// 22.05 kHz if the WebView takes it, else its default rate; null with no Web Audio at all
const newContext = () => {
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return null;
  try { return new AC({ sampleRate: SR }); } catch { /* rate refused */ }
  try { return new AC(); } catch { return null; }
};

// Same shape as createSfx, silent: a device without Web Audio still plays the game.
const silent = () => {
  const api = { buffers: {}, muted: false, voices: 0, play() {}, stopAll() {}, ambience() {}, ambienceLevel() {}, setMuted(v) { api.muted = !!v; return Promise.resolve(); } };
  api.ready = Promise.resolve(api);
  return api;
};

export function createSfx({ kino = globalThis.kino, audio: ac = newContext(), fetchBytes, createElement, base = "sounds/", maxVoices = 8 } = {}) {
  if (!ac) return silent();
  const bank = sound(Object.fromEntries(FILES.map((n) => [n, `${base}${n}.mp3`])), { kino, audio: ac, fetchBytes });
  for (const [name, s] of Object.entries(TV)) bank.buffers[name] = tvSound(ac, name, s);
  let amb = null, ambLevel = -1, wantAmb = false;
  const element = createElement || ((u) => { const a = new Audio(u); a.preload = "auto"; return a; });
  const ch = audio(bank, { kino, music: { ambience: `${base}ambience.mp3` }, createElement: (u) => { ambLevel = -1; return (amb = element(u)); } });
  const voices = [];
  const drop = (v) => { const k = voices.indexOf(v); if (k >= 0) voices.splice(k, 1); };
  const ambOn = () => { if (wantAmb && !bank.muted) ch.music.play("ambience", { loop: true, fadeMs: 800 }); };
  const api = {
    bank, buffers: bank.buffers,
    get muted() { return bank.muted; },
    get voices() { return voices.length; },
    /** o: { pan0, pan1 (pan swept over the clip), gain, rate0, rate1 (playback rate ramped over the clip) }. */
    play(name, o = FLAT) {
      const b = bank.buffers[name];
      if (bank.muted || !b) return;
      ac.resume?.();
      if (voices.length >= maxVoices) { // drop the quietest; the oldest among equals
        let q = voices[0];
        for (const v of voices) if (v.gain < q.gain) q = v;
        drop(q); try { q.src.stop(); } catch { /* already ended */ }
      }
      const t = ac.currentTime, src = ac.createBufferSource(), g = ac.createGain();
      const { pan0 = 0, pan1 = pan0, gain = 1, rate0 = 1, rate1 = rate0 } = o;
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
      const v = { src, gain };
      src.onended = () => { drop(v); g.disconnect(); };
      voices.push(v);
      src.start(0);
    },
    /** Stops every effect still playing (leaving the play scene). */
    stopAll() { for (const v of voices.splice(0)) try { v.src.stop(); } catch { /* already ended */ } },
    /** Starts (true) or fades out (false) the city ambience. */
    ambience(on) { wantAmb = on; if (on) ambOn(); else { ch.music.stop(800); amb = null; } },
    /** Ambience level 0..1 (the stream element's volume; the music channel volume stays the player's). */
    ambienceLevel(v) { if (amb && ch.music.name && Math.abs(v - ambLevel) > 0.01) amb.volume = ambLevel = v; }, // a media-element write per change, not per frame
    setMuted(v) {
      const done = bank.setMuted(v);
      if (v) { ch.music.stop(); amb = null; } else ambOn(); // no silent stream decoding in the background
      return done;
    },
  };
  // the saved mute is only known once the kit has read it: an ambience started before that stops here
  api.ready = bank.ready.then(() => ch.ready).then(() => { if (bank.muted && amb) { ch.music.stop(); amb = null; } return api; });
  return api;
}

// TV sounds filled sample by sample (no OfflineAudioContext needed). The noise is a fixed LCG, so they are the same
// on every load.
function tvSound(ac, name, secs) {
  const n = Math.round(secs * SR), buf = ac.createBuffer(1, n, SR), d = buf.getChannelData(0);
  let seed = 12345, lp = 0, ph = 0;
  const noise = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 2147483648 - 1; };
  const click = (i, at) => (i >= at && i < at + 60 ? (1 - (i - at) / 60) * 0.6 : 0);
  for (let i = 0; i < n; i++) {
    const p = i / n, ts = i / SR;
    let v = 0;
    if (name === "tv-static") { // hiss: noise minus its low end, quick attack, fades over the last 0.2 s
      lp += (noise() - lp) * 0.3; const x = noise() - lp * 0.5;
      v = 0.3 * x * Math.min(1, ts / 0.02) * Math.min(1, (secs - ts) / 0.2);
    } else if (name === "tv-off") { // click, then a tone falling 1200 -> 60 Hz as the picture collapses
      ph += 2 * Math.PI * 1200 * Math.pow(0.05, p) / SR;
      v = click(i, 0) + 0.35 * Math.sin(ph) * (1 - p);
    } else if (name === "tv-on") { // a rising whoosh (noise through an opening low-pass) and a click at the end
      lp += (noise() - lp) * (0.02 + 0.5 * p);
      ph += 2 * Math.PI * (150 + 1500 * p * p) / SR;
      v = (0.6 * lp + 0.12 * Math.sin(ph)) * Math.min(1, p * 4) + click(i, n - 80);
    } else if (name === "zap") { // a 110 Hz buzz chopped at 30 Hz, with grit, decaying
      ph += 2 * Math.PI * 110 / SR;
      const saw = (ph / Math.PI) % 2 - 1;
      v = (0.45 * saw + 0.12 * noise()) * (Math.sin(2 * Math.PI * 30 * ts) > 0 ? 1 : 0.4) * (1 - p);
    } else { // blip: two quick rising notes for a full meter
      ph += 2 * Math.PI * (p < 0.5 ? 880 : 1320) / SR;
      v = 0.4 * Math.sin(ph) * Math.min(1, ts / 0.005) * Math.min(1, (secs - ts) / 0.02);
    }
    d[i] = v;
  }
  return buf;
}
