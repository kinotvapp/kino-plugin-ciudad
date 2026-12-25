// The HUD audio line (pure formatter) and the sound engine's diagnostics and gesture unlock over fakes.
import test from "node:test";
import assert from "node:assert/strict";
import { formatAudioDiag } from "../game/audio-diag.mjs";
import { createSfx } from "../game/sfx.mjs";

const base = { ctx: "running", sr: 22050, bank: "ok", bankErr: "", buffers: 9, voices: 2, started: 14, amb: "playing", ambReady: 4, ambErr: "", muted: false, focus: "gain" };

test("formats every field on one line", () => {
  assert.equal(formatAudioDiag(base, "audio"), "audio ctx:running 22050Hz bank:ok buf:9 v:2 n:14 amb:playing/4 mute:0 focus:gain");
  const bad = formatAudioDiag({ ...base, ctx: "suspended", bank: "error", bankErr: "sounds/brake.mp3: HTTP 404", amb: "none", ambErr: "play NotAllowedError", muted: true, focus: "" }, "audio");
  assert.match(bad, /ctx:suspended/);
  assert.match(bad, /bank:error\(sounds\/brake\.mp3: HTTP 404\)/);
  assert.match(bad, /amb:none\(play NotAllowedError\)/);
  assert.match(bad, /mute:1 focus:-$/);
});

const node = () => ({ connect: (n) => n, disconnect() {}, gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime() {}, cancelScheduledValues() {} } });
const fakeCtx = () => ({ state: "suspended", sampleRate: 22050, currentTime: 0, destination: node(), resumes: 0,
  createGain: node, createBuffer: (c, n, sr) => ({ duration: n / sr, getChannelData: () => new Float32Array(n) }),
  decodeAudioData: async () => ({ duration: 1 }), resume() { this.resumes++; return Promise.resolve(); }, suspend() {},
  starts: 0, createBufferSource() { const c = this; return { ...node(), start() { c.starts++; }, stop() {} }; } });
const kino = () => ({ storage: { get: async () => null, set: async () => {} }, app: {} });

test("unlock resumes the context once; the ambience loop is one buffer source", async () => {
  const ac = fakeCtx();
  const sfx = createSfx({ kino: kino(), audio: ac, fetchBytes: async () => ({}) });
  await sfx.ready;
  sfx.ambience(true);
  const r = ac.resumes;
  sfx.unlock(); sfx.unlock();
  assert.equal(ac.resumes, r + 1);
  assert.equal(ac.starts, 1);
  const d = sfx.diagState();
  assert.equal(d.bank, "ok");
  assert.equal(d.buffers, 23);
  assert.equal(d.amb, "playing");
});

test("a failing file is named in the bank error", async () => {
  const sfx = createSfx({ kino: kino(), audio: fakeCtx(), fetchBytes: async (u) => { if (u.includes("brake")) throw new Error("HTTP 404"); return {}; } });
  await sfx.ready.catch(() => {});
  await new Promise((r) => setTimeout(r, 0));
  const d = sfx.diagState();
  assert.equal(d.bank, "error");
  assert.match(d.bankErr, /sounds\/brake\.mp3: HTTP 404/);
});
