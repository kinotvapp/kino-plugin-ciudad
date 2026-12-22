// The sound engine over a fake Web Audio context: file bank through the kit, code-made TV sounds, the 8-voice cap,
// the ambience streamed through a media element, and mute persisted by the kit.
import test from "node:test";
import assert from "node:assert/strict";
import { createSfx, SR, TV } from "../game/sfx.mjs";

const param = (v = 0) => ({ value: v, ramps: [], setValueAtTime(x) { this.value = x; }, linearRampToValueAtTime(x, t) { this.ramps.push([x, t]); }, cancelScheduledValues() {} });
const node = (extra = {}) => ({ connected: [], connect(n) { this.connected.push(n); return n; }, disconnect() { this.connected = []; }, ...extra });
function fakeContext({ panner = true } = {}) {
  const ac = {
    currentTime: 0, destination: node(), sources: [], decoded: [], media: [],
    createGain: () => node({ gain: param(1) }),
    createBufferSource() {
      const s = node({ buffer: null, playbackRate: param(1), started: false, stopped: false, onended: null,
        start() { this.started = true; }, stop() { this.stopped = true; this.onended?.(); } });
      ac.sources.push(s); return s;
    },
    createBuffer(ch, length, sampleRate) { const d = new Float32Array(length); return { numberOfChannels: ch, length, sampleRate, duration: length / sampleRate, getChannelData: () => d }; },
    async decodeAudioData(bytes) { ac.decoded.push(bytes.url); return ac.createBuffer(1, 2205, SR); },
    createMediaElementSource(el) { ac.media.push(el); return node(); },
    resume() {}, suspend() {},
  };
  if (panner) ac.createStereoPanner = () => node({ pan: param(0) });
  return ac;
}
const fakeKino = (store = new Map()) => ({ storage: { get: async (k) => store.get(k) ?? null, set: async (k, v) => { store.set(k, v); } }, app: {} });
const fakeElement = (url) => ({ url, loop: false, volume: 1, playing: false, play() { this.playing = true; return Promise.resolve(); }, pause() { this.playing = false; } });
const make = (o = {}) => {
  const ac = fakeContext(o), kino = o.kino || fakeKino(), els = [];
  const sfx = createSfx({ kino, audio: ac, fetchBytes: async (url) => ({ url }), createElement: (u) => { const e = fakeElement(u); els.push(e); return e; } });
  return { ac, sfx, els, kino };
};

test("decodes every effect file but not the ambience", async () => {
  const { ac, sfx } = make();
  await sfx.ready;
  assert.deepEqual(ac.decoded.sort(), ["brake", "horn-bus", "horn-car", "horn-moto", "passby-bus", "passby-car", "passby-moto", "step-1", "step-2"].map((n) => `sounds/${n}.mp3`));
});

test("code-made TV sounds have the right lengths and are not silent or clipped", () => {
  const { sfx } = make();
  for (const [name, s] of Object.entries(TV)) {
    const b = sfx.buffers[name];
    assert.ok(b, name);
    assert.equal(b.length, Math.round(s * SR), name);
    let peak = 0; for (const v of b.getChannelData(0)) peak = Math.max(peak, Math.abs(v));
    assert.ok(peak > 0.05 && peak <= 1, `${name} peak ${peak}`);
  }
  assert.deepEqual(Object.keys(TV).sort(), ["blip", "tv-off", "tv-on", "tv-static", "zap"]);
});

test("positional play: panner, gain and a playback-rate ramp over the clip", async () => {
  const { ac, sfx } = make();
  await sfx.ready;
  sfx.play("passby-car", { pan0: -0.5, pan1: -0.2, gain: 0.7, rate0: 1.05, rate1: 0.95 });
  const s = ac.sources.at(-1), pan = s.connected[0], g = pan.connected[0];
  assert.ok(s.started);
  assert.equal(pan.pan.value, -0.5); assert.equal(pan.pan.ramps[0][0], -0.2);
  assert.equal(g.gain.value, 0.7); assert.equal(g.connected[0], sfx.bank.sfx);
  assert.equal(s.playbackRate.value, 1.05); assert.equal(s.playbackRate.ramps[0][0], 0.95);
});

test("without a StereoPanner the sound still plays, unpanned", async () => {
  const { ac, sfx } = make({ panner: false });
  await sfx.ready;
  sfx.play("brake", { pan0: 1 });
  const s = ac.sources.at(-1);
  assert.ok(s.started && s.connected[0].gain);
});

test("at most 8 voices: the quietest goes first, the oldest among equals", async () => {
  const { ac, sfx } = make();
  await sfx.ready;
  for (let i = 0; i < 8; i++) sfx.play("step-1", { gain: i === 3 ? 0.1 : 0.5 });
  assert.equal(sfx.voices, 8);
  sfx.play("step-2", { gain: 0.5 });
  assert.equal(sfx.voices, 8);
  assert.ok(ac.sources[3].stopped, "the quiet one was dropped");
  sfx.play("step-2", { gain: 0.5 });
  assert.ok(ac.sources[0].stopped && !ac.sources[1].stopped, "then the oldest");
  ac.sources[1].onended();
  assert.equal(sfx.voices, 7, "a voice that ends frees its slot");
});

test("the ambience streams through a media element with a settable level", async () => {
  const { ac, sfx, els } = make();
  await sfx.ready;
  sfx.ambience(true);
  assert.equal(els.length, 1);
  assert.equal(els[0].url, "sounds/ambience.mp3");
  assert.ok(els[0].loop && els[0].playing);
  assert.equal(ac.media[0], els[0]);
  sfx.ambienceLevel(0.4);
  assert.equal(els[0].volume, 0.4);
  sfx.ambienceLevel(0.405);
  assert.equal(els[0].volume, 0.4, "a change under 0.01 is not written");
  sfx.ambienceLevel(0.42);
  assert.equal(els[0].volume, 0.42);
  sfx.ambience(false);
  sfx.ambienceLevel(0.9); // no element playing: ignored
});

test("mute persists through the kit and silences effects and ambience", async () => {
  const store = new Map(), { ac, sfx, els } = make({ kino: fakeKino(store) });
  await sfx.ready;
  sfx.ambience(true);
  await sfx.setMuted(true);
  assert.equal(store.get("kit.muted"), "1");
  assert.equal(els[0].playing, false, "the stream stops while muted");
  const n = ac.sources.length;
  sfx.play("zap");
  assert.equal(ac.sources.length, n);
  const again = make({ kino: fakeKino(store) });
  await again.sfx.ready;
  assert.equal(again.sfx.muted, true);
  await sfx.setMuted(false);
  assert.equal(els.at(-1).playing, true, "the wanted ambience comes back");
});

test("stopAll stops every playing effect", async () => {
  const { ac, sfx } = make();
  await sfx.ready;
  for (let i = 0; i < 3; i++) sfx.play("brake");
  sfx.stopAll();
  assert.equal(sfx.voices, 0);
  assert.ok(ac.sources.every((s) => s.stopped));
});

test("a refused 22.05 kHz context falls back to the default one; no Web Audio makes sound a no-op", async (t) => {
  const saved = globalThis.AudioContext;
  t.after(() => { globalThis.AudioContext = saved; });
  const made = [];
  globalThis.AudioContext = class { constructor(o) { if (o) throw new Error("rate"); const c = fakeContext(); made.push(c); return c; } };
  const kino = fakeKino();
  const sfx = createSfx({ kino, fetchBytes: async (url) => ({ url }), createElement: fakeElement });
  await sfx.ready;
  assert.equal(made.length, 1);
  sfx.play("zap");
  assert.ok(made[0].sources.at(-1).started);
  globalThis.AudioContext = undefined;
  const none = createSfx({ kino });
  await none.ready;
  none.play("zap"); none.ambience(true); none.ambienceLevel(0.5); none.stopAll();
  await none.setMuted(true);
  assert.equal(none.muted, true);
});
