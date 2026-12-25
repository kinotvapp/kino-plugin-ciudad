import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CORNER, RING_COLOURS, drawHealthMeter, meterKey, paintFace } from '../game/health-hud.mjs';

// Records every stroke: its colour and the arc under it.
function fakeCtx() {
  const strokes = [], images = [];
  let arc = null;
  const own = {
    strokes, images,
    arc: (x, y, r, from, to) => { arc = { x, y, r, from, to }; },
    stroke: () => strokes.push({ style: own.strokeStyle, width: own.lineWidth, ...arc }),
    drawImage: (img, x, y, w, h) => images.push({ img, x, y, w, h }),
  };
  return new Proxy(own, { get: (o, k) => (k in o ? o[k] : () => {}), set: (o, k, v) => { o[k] = v; return true; } });
}
const TRACK = 'rgba(255,255,255,0.17)';
const fillOf = (ctx) => ctx.strokes.filter((s) => s.width === 4.5 && s.style !== TRACK);
const paint = (value, blink = false) => { const ctx = fakeCtx(); drawHealthMeter(ctx, 4, 4, value, 100, 'face', blink); return ctx; };

test('ring colour by level, one running into the next; white while blinking', () => {
  for (const [v, blink, colour] of [[80, false, '#6be585'], [40, false, '#ffb82e'], [10, false, '#ff5252'], [80, true, '#ffffff'], [10, true, '#ffffff']]) {
    const f = fillOf(paint(v, blink));
    assert.equal(f.length, 1, `one fill at ${v}`);
    assert.equal(f[0].style, colour, `colour at ${v} blink ${blink}`);
  }
  assert.ok(!['#6be585', '#ffb82e'].includes(RING_COLOURS[55]) && !['#ff5252', '#ffb82e'].includes(RING_COLOURS[28]), 'between');
});

test('the ring empties clockwise from the top, and the face sits inside it, within the corner', () => {
  for (const v of [100, 80, 30]) {
    const [f] = fillOf(paint(v));
    assert.equal(f.from, -Math.PI / 2);
    assert.ok(Math.abs(f.to - f.from - 2 * Math.PI * v / 100) < 1e-9, `at ${v}`);
  }
  assert.equal(fillOf(paint(0)).length, 0);
  const [face] = paint(50).images;
  assert.ok(face.img === 'face' && face.x > 4 && face.x + face.w < 52 && 52 <= CORNER.h);
});

test('meterKey changes only when the meter looks different', () => {
  assert.equal(meterKey(80.2, 100, false, 9000), meterKey(80.4, 100, false, 9100));
  assert.notEqual(meterKey(80, 100, false, 20000), meterKey(79, 100, false, 20000));
  assert.notEqual(meterKey(80, 100, false, 30000), meterKey(80, 100, true, 30000));
  assert.equal(typeof meterKey(50, 100, false, 40000), 'string');
});

test('a blow flashes for 250 ms; under a quarter it beats once a second; neither repaints more than 12 times a second', () => {
  meterKey(100, 100, false, 100000);
  const hit = meterKey(60, 100, false, 101000);
  assert.ok(paint(60).strokes.some((s) => s.width === 4 && s.r > 24), 'the glow');
  assert.equal(meterKey(60, 100, false, 101240), hit);
  assert.notEqual(meterKey(60, 100, false, 101260), hit);
  meterKey(20, 100, false, 110000);
  const changes = (from) => { let n = 0, was = meterKey(20, 100, false, from); for (let ms = from; ms < from + 1000; ms += 16) { const k = meterKey(20, 100, false, ms); if (k !== was) n++; was = k; } return n; };
  assert.ok(changes(111000) >= 2 && changes(111000) <= 12);
  meterKey(30, 100, false, 120000);
  const still = meterKey(30, 100, false, 121000);
  for (let ms = 121000; ms < 122000; ms += 16) assert.equal(meterKey(30, 100, false, ms), still);
});

test('the face is painted over its marker colours with what he wears', () => {
  const run = (colours) => {
    const data = new Uint8ClampedArray([20, 190, 20, 255, 235, 10, 10, 255, 200, 150, 120, 255]); // shirt, hair, skin
    let out = null;
    paintFace({ width: 3, height: 1, getContext: () => ({ clearRect() {}, drawImage() {}, getImageData: () => ({ data }), putImageData: (d) => { out = [...d.data]; } }) }, 'rob', colours);
    return [out.slice(0, 3), out.slice(4, 7), out.slice(8, 11)];
  };
  assert.deepEqual(run(null), [[92, 96, 106], [58, 42, 34], [200, 150, 120]]);
  assert.deepEqual(run({ top: [200, 0, 0], hair: null }), [[200, 0, 0], [58, 42, 34], [200, 150, 120]]);
});
