// The siren over a fake Web Audio context: nodes made once and reused, ramps at both ends, silent with the mute or without
// the focus, and never a throw.
import test from "node:test";
import assert from "node:assert/strict";
import { createSiren, TONES } from "../game/siren.mjs";
import { createSfx } from "../game/sfx.mjs";

function fakeContext() {
  const ac = { currentTime: 0, made: [], oscs: [] };
  const param = (v) => ({ value: v, ramps: [], cancelScheduledValues() {}, setValueAtTime(x) { this.value = x; }, linearRampToValueAtTime(x, t) { this.ramps.push([x, t]); } });
  const node = (kind, extra) => { const n = { kind, to: [], connect(x) { this.to.push(x); return x; }, disconnect() { this.to = []; }, ...extra }; ac.made.push(n); return n; };
  ac.destination = { connect() {} };
  ac.createGain = () => node("gain", { gain: param(1) });
  ac.createBiquadFilter = () => node("filter", { frequency: param(350), Q: param(1) });
  ac.createStereoPanner = () => node("pan", { pan: param(0) });
  ac.createOscillator = () => { const o = node("osc", { frequency: param(440), on: false, stopAt: null, start() { this.on = true; }, stop(t) { this.on = false; this.stopAt = t; this.onended?.(); } }); ac.oscs.push(o); return o; };
  return ac;
}
const on = (ac) => ac.oscs.filter((o) => o.on).length;
const of = (ac, kind) => ac.made.filter((n) => n.kind === kind);

test("a wail: a soft wave swept by a second oscillator, faded in over 30 ms, quiet", () => {
  const ac = fakeContext(), s = createSiren(ac);
  ac.currentTime = 1;
  s.set("a", { gain: 1, pan: -0.5, tone: "wail" });
  const [osc, lfo] = ac.oscs, [depth, g] = of(ac, "gain"), [f] = of(ac, "filter"), [pan] = of(ac, "pan");
  assert.equal(on(ac), 2);
  assert.equal(osc.type, "triangle"); assert.equal(f.type, "lowpass"); assert.equal(lfo.type, "triangle");
  assert.equal(osc.frequency.value, 1000); assert.equal(depth.gain.value, 350); assert.equal(lfo.frequency.value, 0.25);
  assert.equal(depth.to[0], osc.frequency);
  assert.deepEqual([osc.to[0], f.to[0], g.to[0], pan.to[0]], [f, g, pan, ac.destination]);
  assert.equal(g.gain.value, 0); assert.deepEqual(g.gain.ramps, [[g.gain.ramps[0][0], 1.03]]);
  assert.ok(g.gain.ramps[0][0] > 0 && g.gain.ramps[0][0] <= 0.06, "under the engine");
  assert.equal(pan.pan.value, -0.5);
});

test("every frame: no new nodes, nothing written while nothing changes, 50 ms glides when it does", () => {
  const ac = fakeContext(), s = createSiren(ac), o = { gain: 0.5, pan: 0, tone: "wail" };
  for (let i = 0; i < 60; i++) s.set("a", o);
  const [, g] = of(ac, "gain"), [pan] = of(ac, "pan"), n = ac.made.length;
  assert.equal(g.gain.ramps.length, 1); assert.equal(pan.pan.ramps.length, 0);
  ac.currentTime = 2; o.gain = 1; o.pan = 3; o.tone = "yelp";
  s.set("a", o); s.set("a", o);
  assert.equal(ac.made.length, n);
  assert.equal(g.gain.ramps.length, 2); assert.equal(g.gain.ramps[1][1], 2.05);
  assert.deepEqual(pan.pan.ramps, [[1, 2.05]], "clamped");
  assert.deepEqual(ac.oscs[1].frequency.ramps, [[1000 / TONES.yelp.ms, 2.05]]);
  assert.deepEqual(TONES, { wail: { low: 650, high: 1350, ms: 4000 }, yelp: { low: 650, high: 1350, ms: 350 } });
});

test("gain 0, stop and stopAll: faded out in 30 ms and the nodes dropped; several by id", () => {
  const ac = fakeContext(), s = createSiren(ac);
  s.set("a", { gain: 1 }); s.set("b", { gain: 1, tone: "yelp" }); s.set("c", { gain: 0 });
  assert.equal(on(ac), 4);
  ac.currentTime = 3;
  s.set("a", { gain: 0 });
  const [, g] = of(ac, "gain");
  assert.deepEqual(g.gain.ramps.at(-1), [0, 3.03]);
  assert.ok(ac.oscs[0].stopAt >= 3.03 && ac.oscs[1].stopAt >= 3.03);
  assert.deepEqual([on(ac), g.to], [2, []]);
  s.stop("b"); s.stop("b"); s.stop("nobody");
  assert.equal(on(ac), 0);
  s.set("a", { gain: 1 }); s.set("b", { gain: 1 }); s.stopAll();
  assert.equal(on(ac), 0);
  s.set("a", { gain: 1 });
  assert.equal(on(ac), 2, "starts again");
});

test("off (mute or focus): stops, and comes back by itself", () => {
  const ac = fakeContext();
  let off = false;
  const s = createSiren(ac, ac.destination, () => off);
  s.set("a", { gain: 1 });
  off = true; s.set("a", { gain: 1 });
  assert.equal(on(ac), 0);
  off = false; s.set("a", { gain: 1 });
  assert.equal(on(ac), 2);
});

test("no context, no oscillators or one that throws: silent, nothing breaks", () => {
  const broken = fakeContext();
  broken.createBiquadFilter = () => { throw new Error("no"); };
  for (const ac of [undefined, null, {}, broken]) {
    const s = createSiren(ac);
    s.set("a", { gain: 1 }); s.set("a", { gain: 1 }); s.stop("a"); s.stopAll();
  }
  assert.equal(on(broken), 0);
});

test("sfx.siren: through the effects bus, silent with the mute, the focus lost or the scene left", async () => {
  const ac = fakeContext(), kino = { storage: { get: async () => null, set: async () => {} }, app: { onAudioFocus(f) { kino.focus = f; } } };
  ac.createBuffer = (c, length) => { const d = new Float32Array(length); return { length, duration: length / 22050, getChannelData: () => d }; };
  ac.decodeAudioData = async () => ac.createBuffer(1, 10);
  const sfx = createSfx({ kino, audio: ac, fetchBytes: async () => ({}) }), play = () => sfx.siren.set("a", { gain: 1 });
  await sfx.ready;
  play();
  assert.equal(on(ac), 2);
  assert.equal(of(ac, "pan")[0].to[0], sfx.bank.sfx);
  sfx.stopAll(); assert.equal(on(ac), 0);
  play(); await sfx.setMuted(true); assert.equal(on(ac), 0);
  play(); assert.equal(on(ac), 0);
  await sfx.setMuted(false); play(); assert.equal(on(ac), 2);
  kino.focus({ focus: "loss" }); play(); assert.equal(on(ac), 0);
  kino.focus({ focus: "gain" }); play(); assert.equal(on(ac), 2);
});

test("without Web Audio sfx still hands out a siren", () => {
  const sfx = createSfx({ audio: null });
  sfx.siren.set("a", { gain: 1 }); sfx.siren.stopAll();
});
