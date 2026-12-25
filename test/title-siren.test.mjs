// The siren over the title's picture (game/title-siren.mjs, and siren.mjs's one pass of it), and main.js's calls to it.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createTitleSiren, SIREN, HOUR } from "../game/title-siren.mjs";
import { createSiren } from "../game/siren.mjs";

const tick = () => new Promise((r) => setImmediate(r));
function make({ state = "running", muted = false, kept = null, touched = false, ready = true, resumes = true } = {}) {
  const passed = [], stopped = [], set = [], store = new Map(kept === null ? [] : [["ciudad.siren", kept]]);
  let time = 10 * HOUR;
  const audio = { state, resume: async () => { if (!resumes) return new Promise((done) => { audio.wake = () => { audio.state = "running"; done(); }; }); audio.state = "running"; } };
  const sfx = { muted, bank: { ac: audio }, siren: { pass: (id, o) => (audio.state === "running" ? (passed.push([id, o]), true) : false), stop: (id) => stopped.push(id) } };
  const storage = { get: ready ? async (k) => store.get(k) ?? null : () => new Promise(() => {}), set: async (k, v) => { set.push([k, v]); store.set(k, v); } };
  const siren = createTitleSiren({ sfx, storage, touched: () => touched, now: () => time });
  return { siren, sfx, audio, passed, stopped, set, later: (ms) => { time += ms; } };
}

test("touched during the sentences, or a context that runs: as the title comes, once", async () => {
  for (const o of [{}, { state: "suspended", touched: true }]) {
    const p = make(o);
    await tick();
    p.siren.came();
    await tick();
    p.siren.came(); p.siren.touch();
    await tick();
    assert.deepEqual(p.passed, [["title", SIREN]]);
    assert.deepEqual(p.set, [["ciudad.siren", String(10 * HOUR)]]);
  }
  assert.deepEqual(SIREN, { gain: 1 / 3, pan: 0.6, secs: 3.5 });
});

test("not touched: at the first touch on the title", async () => {
  const p = make({ state: "suspended" });
  await tick();
  p.siren.came();
  await tick();
  assert.equal(p.passed.length, 0);
  p.siren.touch();
  await tick();
  p.siren.touch();
  assert.equal(p.passed.length, 1);
});

test("none with the sound off, not ready, or within the hour; and never later", async () => {
  for (const o of [{ muted: true }, { ready: false }, { kept: String(10 * HOUR - 60000) }]) {
    const p = make(o);
    await tick();
    p.siren.came();
    p.sfx.muted = false;
    p.siren.touch();
    await tick();
    assert.equal(p.passed.length, 0, JSON.stringify(o));
  }
  const old = make({ kept: String(9 * HOUR) });
  await tick();
  old.siren.came();
  assert.equal(old.passed.length, 1);
});

test("a context that wakes late, or after Caminar or leaving the page: nothing sounds", async () => {
  for (const stop of [false, true]) {
    const p = make({ state: "suspended", touched: true, resumes: false });
    await tick();
    p.siren.came();
    if (stop) p.siren.stop(); else p.later(5000);
    p.audio.wake();
    await tick();
    assert.equal(p.passed.length, 0);
    assert.deepEqual(p.stopped, stop ? ["title"] : []);
  }
});

test("one pass: quiet, on the right, fading in and out, ending by itself; a third of a patrol's", () => {
  const ramps = [], stops = [], param = (v) => ({ value: v, cancelScheduledValues() {}, setValueAtTime(x) { this.value = x; }, linearRampToValueAtTime(x, t) { ramps.push([x, t]); } });
  const made = [], node = (extra) => { const n = { connect() {}, disconnect() {}, ...extra }; made.push(n); return n; };
  const audio = { state: "suspended", currentTime: 1, createGain: () => node({ gain: param(1) }), createBiquadFilter: () => node({ frequency: param(1) }),
    createStereoPanner: () => node({ pan: param(0) }), createOscillator: () => node({ frequency: param(1), start() {}, stop: (t) => stops.push(t) }) };
  let off = false;
  const siren = createSiren(audio, {}, () => off);
  assert.equal(siren.pass("title", SIREN), false);
  off = true; audio.state = "running";
  assert.equal(siren.pass("title", SIREN), false);
  assert.equal(made.length, 0);
  off = false;
  assert.equal(siren.pass("title", SIREN), true);
  const peak = 0.05 / 3; // siren.mjs's own loudest, at gain 1
  assert.deepEqual(ramps.map(([, t]) => t), [1.875, 3.1, 4.5]);
  assert.ok(Math.abs(ramps[0][0] - peak / 2) < 1e-9 && Math.abs(ramps[1][0] - peak) < 1e-9 && ramps[2][0] === 0, String(ramps));
  assert.deepEqual(stops, [4.5, 4.5]);
  assert.equal(made.find((n) => n.pan).pan.value, 0.6);
});

// The wiring, by what main.js says: its behaviour is the module's, above.
test("main.js: it comes with the title, hears a touch that is not Caminar, and stops on Caminar", async () => {
  const src = readFileSync(new URL("../game/main.js", import.meta.url), "utf8");
  for (const has of ["siren.came()", "siren.touch()", "kino.app.onPause?.(() => siren.stop())", "if (!manager.busy) siren.touch()", "siren.stop(); intro.going(); pc?.walk()"]) assert.ok(src.includes(has), has);
});
