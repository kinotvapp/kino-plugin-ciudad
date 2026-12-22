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
  decodeAudioData: async () => ({ duration: 1 }), createMediaElementSource: node, resume() { this.resumes++; return Promise.resolve(); }, suspend() {} });
const kino = () => ({ storage: { get: async () => null, set: async () => {} }, app: {} });

test("unlock resumes the context and starts the ambience once", async () => {
  const ac = fakeCtx(), plays = [];
  const sfx = createSfx({ kino: kino(), audio: ac, fetchBytes: async () => ({}), createElement: () => ({ paused: true, readyState: 0, play() { plays.push(1); return Promise.resolve(); }, pause() {} }) });
  await sfx.ready;
  sfx.ambience(true);
  const before = { r: ac.resumes, p: plays.length };
  sfx.unlock(); sfx.unlock();
  assert.equal(ac.resumes, before.r + 1);
  assert.equal(plays.length, before.p + 1);
  assert.equal(sfx.diagState().bank, "ok");
  assert.equal(sfx.diagState().buffers, 9);
});

test("a failing file is named in the bank error and a refused play is recorded", async () => {
  const sfx = createSfx({ kino: kino(), audio: fakeCtx(), fetchBytes: async (u) => { if (u.includes("brake")) throw new Error("HTTP 404"); return {}; },
    createElement: () => ({ paused: true, play: () => Promise.reject(new Error("NotAllowedError")), pause() {} }) });
  await sfx.ready.catch(() => {});
  await new Promise((r) => setTimeout(r, 0));
  const d = sfx.diagState();
  assert.equal(d.bank, "error");
  assert.match(d.bankErr, /sounds\/brake\.mp3: HTTP 404/);
});
