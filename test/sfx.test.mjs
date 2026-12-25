// The sound engine over a fake Web Audio context: file bank through the kit, code-made sounds, the 8-voice cap,
// the ambience looping in a buffer (never a media element), audio focus, and mute persisted by the kit.
import test from "node:test";
import assert from "node:assert/strict";
import { createSfx, SR, MADE, AMB_CONTENT } from "../game/sfx.mjs";
import { planPhrase, voiceOf, LEVEL } from "../game/voice.mjs";

const param = (v = 0) => ({ value: v, ramps: [], setValueAtTime(x) { this.value = x; }, linearRampToValueAtTime(x, t) { this.ramps.push([x, t]); }, cancelScheduledValues() {} });
const node = (extra = {}) => ({ connected: [], connect(n) { this.connected.push(n); return n; }, disconnect() { this.connected = []; }, ...extra });
function fakeContext({ panner = true, compressor = false } = {}) {
  const ac = {
    currentTime: 0, destination: node(), sources: [], decoded: [], media: [],
    createGain: () => node({ gain: param(1) }),
    createBufferSource() {
      const s = node({ buffer: null, playbackRate: param(1), started: false, stopped: false, onended: null,
        start(when, offset = 0) { this.started = true; this.at = when; this.startOffset = offset; }, stop() { this.stopped = true; this.onended?.(); } });
      ac.sources.push(s); return s;
    },
    createBuffer(ch, length, sampleRate) { const d = new Float32Array(length); return { numberOfChannels: ch, length, sampleRate, duration: length / sampleRate, getChannelData: () => d }; },
    async decodeAudioData(bytes) { ac.decoded.push(bytes.url); return { ...ac.createBuffer(1, 2205, SR), url: bytes.url }; },
    createMediaElementSource(el) { ac.media.push(el); return node(); },
    state: "running", resumes: 0, suspends: 0,
    resume() { ac.resumes++; ac.state = "running"; }, suspend() { ac.suspends++; ac.state = "suspended"; },
  };
  if (compressor) ac.createDynamicsCompressor = () => node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() });
  if (panner) ac.createStereoPanner = () => node({ pan: param(0) });
  return ac;
}
const fakeKino = (store = new Map()) => {
  const k = { focus: null, storage: { get: async (key) => store.get(key) ?? null, set: async (key, v) => { store.set(key, v); } }, app: { onAudioFocus(f) { k.focus = f; } } };
  return k;
};
const make = (o = {}) => {
  const ac = fakeContext(o), kino = o.kino || fakeKino();
  const sfx = createSfx({ kino, audio: ac, fetchBytes: async (url) => ({ url }) });
  return { ac, sfx, kino };
};
const ambSources = (ac) => ac.sources.filter((s) => s.buffer?.url === "sounds/ambience.mp3");
// no media element anywhere: on Android its media focus takes Kino's game focus away for good
const savedAudio = globalThis.Audio;
let audioElements = 0;
test.before(() => { globalThis.Audio = function () { audioElements++; }; });
test.after(() => { globalThis.Audio = savedAudio; assert.equal(audioElements, 0, "an Audio element was created"); });

test("decodes every effect file and the ambience", async () => {
  const { ac, sfx } = make();
  await sfx.ready;
  assert.deepEqual(ac.decoded.sort(), ["ambience", "bird-1", "bird-2", "bird-3", "brake", "horn-bus", "horn-car", "horn-moto", "kick-1", "kick-2", "passby-bus", "passby-car", "punch-1", "punch-2", "punch-3", "step-1", "step-2",
    "step-earth-1", "step-earth-2", "step-grass-1", "step-grass-2", "step-tile-1", "step-tile-2"].map((n) => `sounds/${n}.mp3`));
});

test("code-made sounds have the right lengths and are not silent or clipped", () => {
  const { sfx } = make();
  for (const [name, s] of Object.entries(MADE)) {
    const b = sfx.buffers[name];
    assert.ok(b, name);
    assert.equal(b.length, Math.round(s * SR), name);
    let peak = 0; for (const v of b.getChannelData(0)) peak = Math.max(peak, Math.abs(v));
    assert.ok(peak > 0.05 && peak <= 1, `${name} peak ${peak}`);
  }
  assert.deepEqual(Object.keys(MADE).sort(), ["bark", "blip", "bump", "cash", "crash", "faint", "fall", "flap", "hurt", "kick", "punch", "splash", "swing", "thud", "wake"]);
});

test("the fight sounds: their lengths, within +-1, the same on every load, starting and ending near 0", () => {
  const a = make().sfx.buffers, b = make().sfx.buffers;
  for (const [name, secs] of [["swing", 0.12], ["punch", 0.14], ["kick", 0.2], ["bump", 0.12], ["splash", 0.5], ["flap", 0.35], ["bark", 0.24], ["crash", 0.4], ["cash", 0.35]]) {
    assert.equal(a[name]?.length, Math.round(secs * SR), name);
    assert.equal(a[name].sampleRate, SR, name);
    const d = a[name].getChannelData(0);
    assert.deepEqual(d, b[name].getChannelData(0), name + " deterministic");
    let peak = 0; for (const v of d) peak = Math.max(peak, Math.abs(v));
    assert.ok(peak > 0.05 && peak <= 1, `${name} peak ${peak}`);
    assert.ok(Math.abs(d[0]) < 0.02 && Math.abs(d[d.length - 1]) < 0.02, `${name} ends ${d[0]} ${d[d.length - 1]}`);
  }
});

test("flap is several soft wing beats", () => {
  const d = make().sfx.buffers.flap.getChannelData(0), w = Math.round(0.01 * SR), rms = [];
  for (let i = 0; i + w <= d.length; i += w) rms.push(Math.sqrt(d.slice(i, i + w).reduce((n, v) => n + v * v, 0) / w));
  const loud = Math.max(...rms);
  let beats = 0, up = false;
  for (const v of rms) {
    if (!up && v > loud * 0.4) { beats++; up = true; } else if (v < loud * 0.15) up = false;
  }
  assert.ok(beats >= 3 && beats <= 6, `${beats} beats`);
  assert.ok(d.every((v) => Math.abs(v) <= 0.6), "soft");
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

test("samples made on the spot: panned, on time, copied, and silent with the mute or without the focus", async () => {
  const kino = fakeKino(), { ac, sfx } = make({ kino });
  await sfx.ready;
  ac.currentTime = 2;
  const d = Float32Array.from([0, 0.5, 0]);
  sfx.playSamples(d, { pan0: -0.5, gain: 0.4, delay: 0.03 });
  const s = ac.sources.at(-1), pan = s.connected[0];
  assert.deepEqual([s.at, pan.pan.value, pan.connected[0].gain.value, s.buffer.sampleRate], [2.03, -0.5, 0.4, SR]);
  d[1] = 9;
  assert.equal(s.buffer.getChannelData(0)[1], 0.5);
  const n = ac.sources.length;
  await sfx.setMuted(true); sfx.playSamples(d); await sfx.setMuted(false);
  kino.focus({ focus: "loss" }); sfx.playSamples(d);
  assert.equal(ac.sources.length, n);
});

test("samples can be stopped: that voice alone fades out in 60 ms, once; nothing to stop when nothing started", async () => {
  const { ac, sfx } = make(), d = new Float32Array(9000);
  await sfx.ready;
  sfx.play("punch");
  const h = sfx.playSamples(d, { gain: 0.4 }), s = ac.sources.at(-1), g = s.connected[0].connected[0], stops = [];
  s.stop = (t) => stops.push(t);
  ac.currentTime = 3;
  h.stop(); h.stop();
  assert.deepEqual([g.gain.value, g.gain.ramps, stops], [0.4, [[0, 3.06]], [3.06]]);
  assert.equal(sfx.voices, 1); assert.ok(!ac.sources.at(-2).stopped, "the punch goes on");
  const over = sfx.playSamples(d), last = ac.sources.at(-1);
  last.onended(); last.stop = () => assert.fail("it had ended");
  over.stop();
  for (let i = 0; i < 8; i++) sfx.play("punch");
  assert.equal(sfx.playSamples(d), null, "no room");
  await sfx.setMuted(true);
  assert.equal(sfx.playSamples(d), null);
});

test("the babble never takes the place of another sound, and gives its own first, even when it is louder", async () => {
  const { ac, sfx } = make(), d = new Float32Array(100);
  await sfx.ready;
  for (let i = 0; i < 7; i++) sfx.play("punch", { gain: 0.1 });
  sfx.playSamples(d, { gain: 0.5 }); sfx.playSamples(d, { gain: 0.5 });
  assert.ok(ac.sources[7].stopped && ac.sources[8].started, "one syllable for another");
  sfx.play("punch", { gain: 0.05 });
  assert.ok(ac.sources[8].stopped && ac.sources.slice(0, 7).every((s) => !s.stopped));
  const n = ac.sources.length;
  sfx.playSamples(d, { gain: 0.5 });
  assert.deepEqual([ac.sources.length, sfx.voices], [n, 8], "no room: not said");
});

test("the loudest shout is clearly under a punch", () => {
  const d = make().sfx.buffers.punch.getChannelData(0), n = Math.round(0.06 * SR), punch = Math.sqrt(d.slice(0, n).reduce((s, v) => s + v * v, 0) / n);
  for (const mood of ["calm", "angry", "scared", "happy"]) {
    const loud = Math.max(...planPhrase("¡Venga, pues!", voiceOf({ id: 1, sex: "m" }), mood).map((e) => e.gain)) * LEVEL;
    assert.ok(loud < punch / 2, `${mood} ${loud.toFixed(3)} of ${punch.toFixed(3)}`);
  }
});

test("a limiter sits between the master and the destination when the context has one", async () => {
  const { ac, sfx } = make({ compressor: true });
  await sfx.ready;
  const m = sfx.bank.master, lim = m.connected[0];
  assert.ok(lim.threshold && lim !== ac.destination, "master feeds the compressor");
  assert.deepEqual(lim.connected, [ac.destination]);
  assert.equal(lim.threshold.value, -6);
});

test("a voice dropped by the cap fades out over 10 ms instead of stopping dry", async () => {
  const { ac, sfx } = make();
  await sfx.ready;
  for (let i = 0; i < 8; i++) sfx.play("step-1", { gain: i === 3 ? 0.1 : 0.5 });
  ac.currentTime = 2;
  sfx.play("step-2", { gain: 0.5 });
  const g = ac.sources[3].connected[0].connected[0];
  assert.deepEqual(g.gain.ramps.at(-1), [0, 2.01]);
});

test("the ambience starts even when an effect file failed to load", async () => {
  const ac = fakeContext();
  const sfx = createSfx({ kino: fakeKino(), audio: ac, fetchBytes: async (url) => { if (url.includes("brake")) throw new Error("HTTP 404"); return { url }; } });
  sfx.ambience(true);
  await sfx.ready.catch(() => {});
  assert.equal(ambSources(ac).length, 1);
});

test("a failed effect that rejects before the ambience decoded: the ambience starts once its buffer exists", async () => {
  const ac = fakeContext(), decode = ac.decodeAudioData;
  ac.decodeAudioData = async (b) => { if (b.url.includes("ambience")) await new Promise((r) => setTimeout(r, 40)); return decode(b); };
  const sfx = createSfx({ kino: fakeKino(), audio: ac, fetchBytes: async (url) => { if (url.includes("brake")) throw new Error("HTTP 404"); return { url }; } });
  sfx.ambience(true);
  await sfx.ready.catch(() => {});
  sfx.ambienceLevel(0.5);
  assert.equal(ambSources(ac).length, 0, "not decoded yet");
  await new Promise((r) => setTimeout(r, 80));
  sfx.ambienceLevel(0.6);
  sfx.ambienceLevel(0.7);
  assert.equal(ambSources(ac).length, 1, "started once");
});

test("the ambience loops in a buffer source with a fade-in and a settable level, never a media element", async () => {
  const { ac, sfx } = make();
  sfx.ambience(true); // asked before the buffer is decoded: starts once it is
  assert.equal(ambSources(ac).length, 0);
  await sfx.ready;
  const [src] = ambSources(ac), fade = src.connected[0], level = fade.connected[0];
  assert.ok(src.started && src.loop);
  assert.deepEqual(fade.gain.ramps.at(-1)[0], 1, "fades in");
  assert.equal(level.connected[0], sfx.bank.master);
  sfx.ambienceLevel(0.4);
  assert.equal(level.gain.value, 0.4);
  sfx.ambienceLevel(0.405);
  assert.equal(level.gain.value, 0.4, "a change under 0.01 is not written");
  sfx.ambienceLevel(0.42);
  assert.equal(level.gain.value, 0.42);
  sfx.ambience(true);
  assert.equal(ambSources(ac).length, 1, "one loop at a time");
  sfx.ambience(false);
  assert.ok(src.stopped);
  assert.equal(fade.gain.ramps.at(-1)[0], 0, "fades out");
  assert.equal(ac.media.length, 0);
  assert.equal(sfx.diagState().amb, "stopped");
});

test("the ambience loops over its real content, whether or not the decoder kept the MP3 delay and padding", async () => {
  for (const [duration, start] of [[12, 0], [12 + 2 * 1105 / SR, 1105 / SR]]) {
    const { ac, sfx } = make();
    ac.decodeAudioData = async (bytes) => ({ ...ac.createBuffer(1, Math.round(duration * SR), SR), url: bytes.url });
    sfx.ambience(true);
    await sfx.ready;
    const [src] = ambSources(ac), d = src.buffer.duration;
    assert.ok(Math.abs(src.loopStart - start) < 1e-4, "loopStart " + src.loopStart);
    assert.ok(Math.abs(src.loopEnd - (start + AMB_CONTENT)) < 1e-4, "loopEnd " + src.loopEnd);
    assert.ok(src.loopStart >= 0 && src.loopEnd > src.loopStart && src.loopEnd <= d + 1e-9, `inside (0, ${d})`);
    assert.equal(src.startOffset, src.loopStart, "starts on the content");
  }
});

test("mute persists through the kit and silences effects and ambience", async () => {
  const store = new Map(), { ac, sfx } = make({ kino: fakeKino(store) });
  await sfx.ready;
  sfx.ambience(true);
  await sfx.setMuted(true);
  assert.equal(store.get("kit.muted"), "1");
  assert.ok(ambSources(ac)[0].stopped, "the loop stops while muted");
  assert.equal(sfx.bank.master.gain.value, 0);
  const n = ac.sources.length;
  sfx.play("hurt");
  assert.equal(ac.sources.length, n);
  const again = make({ kino: fakeKino(store) });
  again.sfx.ambience(true);
  await again.sfx.ready;
  assert.equal(again.sfx.muted, true);
  assert.equal(ambSources(again.ac).length, 0, "a saved mute never starts the loop");
  await sfx.setMuted(false);
  assert.equal(ambSources(ac).length, 2, "the wanted ambience comes back");
  assert.equal(sfx.bank.master.gain.value, 1);
});

test("audio focus: a loss suspends until gain or a touch, a duck lowers the master", async () => {
  const kino = fakeKino(), { ac, sfx } = make({ kino });
  await sfx.ready;
  sfx.ambience(true);
  kino.focus({ focus: "loss" });
  assert.equal(ac.state, "suspended");
  const n = ac.sources.length;
  sfx.play("hurt");
  assert.equal(ac.sources.length, n, "no effect (and no resume) while another app has focus");
  assert.equal(ac.state, "suspended");
  kino.focus({ focus: "gain" });
  assert.equal(ac.state, "running");
  sfx.play("hurt");
  assert.equal(ac.sources.length, n + 1);
  kino.focus({ focus: "duck" });
  assert.equal(sfx.bank.master.gain.value, 0.3);
  kino.focus({ focus: "gain" });
  assert.equal(sfx.bank.master.gain.value, 1);
  kino.focus({ focus: "transient" });
  assert.equal(ac.state, "suspended");
  sfx.unlock();
  assert.equal(ac.state, "running", "the first touch after a loss resumes");
  assert.equal(ambSources(ac).length, 1, "the same loop carries on");
  const r = ac.resumes;
  sfx.unlock();
  assert.equal(ac.resumes, r, "later touches do nothing");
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
  const sfx = createSfx({ kino, fetchBytes: async (url) => ({ url }) });
  await sfx.ready;
  assert.equal(made.length, 1);
  sfx.play("hurt");
  assert.ok(made[0].sources.at(-1).started);
  globalThis.AudioContext = undefined;
  const none = createSfx({ kino });
  await none.ready;
  none.play("hurt"); none.playSamples(new Float32Array(9)); none.ambience(true); none.ambienceLevel(0.5); none.stopAll();
  await none.setMuted(true);
  assert.equal(none.muted, true);
});

test("the thuds carry on a phone speaker: enough of their first 60 ms is above 300 Hz", () => {
  const { sfx } = make(), a = Math.exp(-2 * Math.PI * 300 / SR);
  const rms = (name, poles = 1) => { // high-pass at 300 Hz, one or two poles
    const d = sfx.buffers[name].getChannelData(0), n = Math.round(0.06 * SR);
    let y = 0, x = 0, y2 = 0, x2 = 0, sum = 0;
    for (let i = 0; i < n; i++) { y = a * (y + d[i] - x); x = d[i]; y2 = a * (y2 + y - x2); x2 = y; sum += (poles === 2 ? y2 : y) ** 2; }
    return Math.sqrt(sum / n);
  };
  const hurt = rms("hurt");
  for (const [name, share] of [["punch", 1 / 3], ["kick", 1 / 3], ["bump", 1 / 5], ["crash", 1]]) assert.ok(rms(name) >= hurt * share, `${name} ${(rms(name) / hurt).toFixed(2)} of hurt`);
  // a small speaker falls off steeper than one pole: the knock of kick and bump has to carry them there too
  const steep = rms("hurt", 2);
  for (const [name, share] of [["punch", 2 / 3], ["kick", 2 / 3], ["bump", 1 / 3], ["splash", 2 / 3], ["crash", 1]]) assert.ok(rms(name, 2) >= steep * share, `${name} ${(rms(name, 2) / steep).toFixed(2)} of hurt, two poles`);
});

test("the engine: two oscillators and no buffer, one pair however many frames; gone with him, the mute, the focus or the scene", async () => {
  const kino = fakeKino(), { ac, sfx } = make({ kino }), made = [];
  const glide = () => ({ value: 0, to: [], setTargetAtTime(v) { this.to.push(v); } });
  ac.createOscillator = () => { const o = node({ frequency: glide(), started: 0, stopped: 0, start() { this.started++; }, stop() { this.stopped++; this.onended?.(); } }); made.push(o); return o; };
  ac.createBiquadFilter = () => node({ frequency: glide() });
  const gain = ac.createGain;
  ac.createGain = () => { const g = gain(); g.gain.setTargetAtTime = () => {}; return g; };
  await sfx.ready;
  const e = { hz: 60, cut: 600, gain: 0.05 }, on = () => made.filter((o) => o.started && !o.stopped).length, before = ac.sources.length;
  for (let k = 0; k < 100; k++) { e.hz = 60 + Math.floor(k / 10) * 5; sfx.engine(e); }
  assert.deepEqual([made.length, on(), made[0].frequency.to.length, ac.sources.length], [2, 2, 10, before], "set only when it changes");
  sfx.engine(null); sfx.engine(null);
  assert.equal(on(), 0);
  for (const off of [() => sfx.stopAll(), () => { sfx.setMuted(true); sfx.engine(e); }, () => { sfx.setMuted(false); sfx.engine(e); kino.focus({ focus: "loss" }); sfx.engine(e); }]) { if (!sfx.muted) sfx.engine(e); off(); assert.equal(on(), 0, String(off)); }
});
test("no oscillators: he drives without an engine, and nothing breaks", async () => { const { sfx } = make(); await sfx.ready; sfx.engine({ hz: 60, cut: 600, gain: 0.05 }); sfx.engine(null); sfx.stopAll(); });

const played = (ac) => { const s = ac.sources.at(-1); return { url: s.buffer.url, rate: s.playbackRate.value, gain: (s.connected[0].pan ? s.connected[0].connected[0] : s.connected[0]).gain.value }; };

test("a blow to a body is one of its takes, never the same twice running, a little higher or lower; one he takes is lower and louder", async () => {
  const { ac, sfx } = make();
  await sfx.ready;
  for (const [name, set, gain, rate, takes] of [["punch", "punch", 0.38, 1, 3], ["kick", "kick", 0.42, 1, 2], ["hit", "punch", 0.437, 0.85, 3]]) {
    let last = "";
    const heard = new Set();
    for (let i = 0; i < 60; i++) {
      sfx.play(name);
      const p = played(ac);
      assert.match(p.url, new RegExp(`^sounds/${set}-\\d\\.mp3$`));
      assert.notEqual(p.url, last, `${name}: the same twice`);
      assert.ok(Math.abs(p.gain - gain) < 1e-9 && p.rate >= 0.94 * rate - 1e-9 && p.rate <= 1.06 * rate + 1e-9, `${name} ${p.gain} ${p.rate}`);
      heard.add(last = p.url);
    }
    assert.equal(heard.size, takes, name);
  }
  sfx.play("punch", { pan0: 0.5, gain: 0.5 });
  assert.ok(Math.abs(played(ac).gain - 0.19) < 1e-9, "by where it lands, as the made one was");
});

test("while a take is missing the made blow is heard; a ground whose step is missing sounds as the street; metal keeps the old thud", async () => {
  const ac = fakeContext();
  const sfx = createSfx({ kino: fakeKino(), audio: ac, fetchBytes: async (url) => { if (/punch-2|kick|step-grass/.test(url)) throw new Error("HTTP 404"); return { url }; } });
  await sfx.ready.catch(() => {});
  await new Promise((r) => setTimeout(r, 0));
  for (const name of ["punch", "kick", "hurt", "hit", "thud"]) { sfx.play(name); assert.equal(ac.sources.at(-1).buffer, sfx.buffers[name === "hit" ? "hurt" : name], name); assert.equal(played(ac).gain, 1, name); }
  sfx.play("step-grass-2");
  assert.equal(played(ac).url, "sounds/step-2.mp3");
  assert.deepEqual(sfx.buffers.thud.getChannelData(0), sfx.buffers.kick.getChannelData(0));
});

// the park: the city's two low-passes, its leaves, birds and crickets
function park() {
  const ac = fakeContext();
  ac.filters = [];
  ac.createBiquadFilter = () => { const f = node({ frequency: param(0), Q: param(1) }); ac.filters.push(f); return f; };
  const kino = fakeKino(), sfx = createSfx({ kino, audio: ac, fetchBytes: async (url) => ({ url }) });
  const leaves = () => ac.sources.filter((s) => s.loop && s.buffer && !s.buffer.url);
  const birds = () => ac.sources.filter((s) => s.buffer?.url?.includes("bird-"));
  const crickets = () => ac.sources.filter((s) => !s.loop && s.buffer && !s.buffer.url);
  const stay = (secs, p, minute) => { for (let i = 0; i < secs * 20; i++) { ac.currentTime += 0.05; sfx.ambienceLevel(0.25, p, minute); } };
  return { ac, sfx, kino, leaves, birds, crickets, stay };
}

test("in a park the city is lower and goes through two low-passes that close to 700 Hz; in the street they are open", async () => {
  const { ac, sfx, stay } = park();
  await sfx.ready; sfx.ambience(true);
  const level = ambSources(ac)[0].connected[0].connected[0], [a, b] = ac.filters;
  assert.deepEqual([level.connected, a.connected, b.connected], [[a], [b], [sfx.bank.master]]);
  stay(1, 0, 720);
  assert.deepEqual([level.gain.value, a.frequency.value, a.type, b.type], [0.25, 11000, "lowpass", "lowpass"]);
  stay(1, 1, 720);
  assert.ok(Math.abs(level.gain.value - 0.175) < 1e-9 && Math.abs(a.frequency.value - 700) < 1e-6 && a.frequency.value === b.frequency.value);
  stay(1, 0, 720);
  assert.deepEqual([level.gain.value, a.frequency.value], [0.25, 11000]);
});

test("the leaves: one loop made here, without a seam and no louder than in the sample, only in a park", async () => {
  const { ac, sfx, leaves, stay } = park();
  await sfx.ready; sfx.ambience(true);
  stay(2, 0, 720);
  assert.equal(leaves().length, 0);
  stay(2, 0.5, 720);
  const [s, more] = leaves(), d = s.buffer.getChannelData(0);
  assert.ok(!more && s.started && s.connected[0].gain.value === 0.5 && s.connected[0].connected[0] === sfx.bank.sfx);
  const rms = Math.sqrt(d.reduce((t, v) => t + v * v, 0) / d.length);
  assert.ok(rms > 0.002 && rms <= 0.0065, `rms ${rms}`);
  let step = 0;
  for (let i = 1; i < d.length; i++) step = Math.max(step, Math.abs(d[i] - d[i - 1]));
  assert.ok(Math.abs(d[0] - d.at(-1)) <= step, "seam");
  stay(1, 0, 720);
  assert.ok(s.stopped);
});

test("birds by day, one now and then and never the same twice running; fewer at noon, more at first light; none by night", async () => {
  const count = async (minute, p = 1) => {
    const { sfx, birds, crickets, stay } = park();
    await sfx.ready; sfx.ambience(true);
    stay(300, p, minute);
    return { birds: birds(), crickets: crickets().length };
  };
  const day = (await count(600)).birds;
  assert.ok(day.length > 60 && day.length < 180, `${day.length} in 300 s`);
  for (let i = 1; i < day.length; i++) assert.notEqual(day[i].buffer.url, day[i - 1].buffer.url);
  for (const s of day) {
    const pan = s.connected[0], g = pan.connected[0].gain.value;
    assert.ok(Math.abs(pan.pan.value) <= 1 && g >= 0.025 && g <= 0.05 && s.playbackRate.value >= 0.94 && s.playbackRate.value <= 1.06, `${g}`);
  }
  assert.ok((await count(720)).birds.length < day.length * 0.75, "noon");
  assert.ok((await count(360)).birds.length > day.length * 1.3, "first light");
  for (const minute of [1100, 1200, 0, 320]) assert.equal((await count(minute)).birds.length, 0, `minute ${minute}`);
  for (const minute of [330, 1090]) assert.ok((await count(minute)).birds.length > 0, `minute ${minute}`);
  assert.equal((await count(600)).crickets, 0);
});

test("crickets by night, soft and sparse, three of them at their own places and pitches, 4.2 to 4.6 kHz", async () => {
  for (const [minute, heard] of [[1110, true], [1400, true], [200, true], [1100, false], [300, false]]) {
    const { sfx, crickets, stay } = park();
    await sfx.ready; sfx.ambience(true);
    stay(30, 1, minute);
    const all = crickets();
    assert.equal(all.length > 0, heard, `minute ${minute}`);
    if (!heard) continue;
    assert.ok(all.length < 30 * 3, `${all.length}`);
    assert.equal(new Set(all.map((s) => s.connected[0].pan.value)).size, 3);
    for (const s of all) assert.ok(s.playbackRate.value * 4400 >= 4190 && s.playbackRate.value * 4400 <= 4610 && s.connected[0].connected[0].gain.value === 0.011);
  }
});

test("the park goes with Sonido, the focus, the pause and the scene, and takes no voice", async () => {
  const { ac, sfx, kino, leaves, birds, stay } = park();
  await sfx.ready; sfx.ambience(true);
  for (let i = 0; i < 8; i++) sfx.play("brake", { gain: 0.01 });
  stay(10, 1, 600);
  assert.ok(birds().length > 0 && sfx.voices === 8 && ac.sources.filter((s) => s.buffer?.url === "sounds/brake.mp3").every((s) => !s.stopped));
  for (const [off, on] of [[() => sfx.setMuted(true), () => sfx.setMuted(false)], [() => kino.focus({ focus: "loss" }), () => kino.focus({ focus: "gain" })], [() => sfx.ambience(false), () => sfx.ambience(true)]]) {
    off();
    const n = ac.sources.length;
    stay(10, 1, 600);
    assert.ok(leaves().every((s) => s.stopped), String(off));
    assert.equal(ac.sources.length, n, String(off));
    on();
    stay(1, 1, 600);
    assert.ok(leaves().some((s) => !s.stopped), String(on));
  }
});


// the pack, through the default fetch: what arrives as sounds/pack.bin
const packOf = (sounds) => {
  const head = {}, parts = Object.entries(sounds);
  let at = 0;
  for (const [n, b] of parts) { head[n] = [at, b.length]; at += b.length; }
  const json = Buffer.from(JSON.stringify(head)), len = Buffer.alloc(4);
  len.writeUInt32LE(json.length);
  return new Uint8Array(Buffer.concat([len, json, ...parts.map(([, b]) => Buffer.from(b))])).buffer;
};
const NAMES = ["passby-car", "passby-bus", "horn-car", "horn-bus", "horn-moto", "brake", "step-1", "step-2", "ambience", "punch-1", "punch-2", "punch-3", "kick-1", "kick-2",
  "step-tile-1", "step-tile-2", "step-grass-1", "step-grass-2", "step-earth-1", "step-earth-2", "bird-1", "bird-2", "bird-3"];
const WHOLE = () => packOf(Object.fromEntries(NAMES.map((n) => [n, Buffer.from(n)])));
async function fromPack(t, respond, bad) {
  const asked = [], decoded = [], saved = globalThis.fetch;
  t.after(() => { globalThis.fetch = saved; });
  globalThis.fetch = async (u) => { asked.push(u); return respond(); };
  const ac = fakeContext();
  ac.decodeAudioData = async (bytes) => {
    const text = Buffer.from(bytes).toString();
    structuredClone(bytes, { transfer: [bytes] }); // as Web Audio: the buffer is taken away
    if (text === bad) throw new Error("EncodingError");
    decoded.push(text);
    return ac.createBuffer(1, 2205, SR);
  };
  const sfx = createSfx({ kino: fakeKino(), audio: ac });
  await sfx.ready.catch(() => {});
  await new Promise((r) => setTimeout(r, 0));
  return { asked, decoded, sfx, d: sfx.diagState() };
}
const ok = (buf) => () => ({ ok: true, status: 200, arrayBuffer: async () => buf });

test("one request for the pack, and each sound is decoded from its own slice", async (t) => {
  const { asked, decoded, d } = await fromPack(t, ok(WHOLE()));
  assert.deepEqual(asked, ["sounds/pack.bin"]);
  assert.deepEqual(decoded.sort(), [...NAMES].sort());
  assert.deepEqual([d.bank, d.buffers], ["ok", NAMES.length]);
});

test("one bad sound in the pack is silent, named, and the rest are heard", async (t) => {
  const { sfx, d } = await fromPack(t, ok(WHOLE()), "brake");
  assert.deepEqual([d.bank, d.buffers, !!sfx.buffers.brake], ["error", NAMES.length - 1, false]);
});

test("a pack cut short: what is whole is heard, the cut sound is not decoded", async (t) => {
  const { sfx, d } = await fromPack(t, ok(WHOLE().slice(0, -2)));
  assert.deepEqual([d.bank, d.buffers, !!sfx.buffers["bird-3"]], ["error", NAMES.length - 1, false]);
  assert.equal(d.bankErr, "sounds/bird-3.mp3: not in pack.bin");
});

for (const [what, respond] of [["a 404", () => ({ ok: false, status: 404 })], ["a broken header", ok(new TextEncoder().encode("<html>not a pack").buffer)], ["an empty pack", ok(new ArrayBuffer(0))]]) {
  test(`${what} for the pack: all silent, the game goes on, one request`, async (t) => {
    const { asked, sfx, d } = await fromPack(t, respond);
    sfx.play("brake"); sfx.ambience(true); sfx.ambienceLevel(1);
    assert.deepEqual(asked, ["sounds/pack.bin"]);
    assert.deepEqual([d.bank, d.buffers, sfx.voices], ["error", 0, 0]);
    assert.match(d.bankErr, /^sounds\/[\w-]+\.mp3: pack\.bin: /);
  });
}
