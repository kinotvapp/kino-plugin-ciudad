import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawHealthMeter, meterKey } from '../game/health-hud.mjs';

const FILLS = ['#4caf50', '#f5c518', '#e53935', '#ffffff'];

// Records every fillRect with the fillStyle in force, and every drawImage.
function fakeCtx() {
  const rects = [], images = [];
  return {
    rects, images, fillStyle: '', strokeStyle: '', lineWidth: 1,
    save() {}, restore() {}, strokeRect() {},
    fillRect(x, y, w, h) { rects.push({ style: this.fillStyle, x, y, w, h }); },
    drawImage(img, x, y, w, h) { images.push({ img, x, y, w, h }); },
  };
}
const fillOf = (ctx) => ctx.rects.filter((r) => FILLS.includes(r.style));

test('fill colour by level, white while blinking', () => {
  for (const [v, blink, colour] of [[80, false, '#4caf50'], [40, false, '#f5c518'], [10, false, '#e53935'], [80, true, '#ffffff'], [10, true, '#ffffff']]) {
    const ctx = fakeCtx();
    drawHealthMeter(ctx, 6, 6, v, 100, 'face', blink);
    const f = fillOf(ctx);
    assert.equal(f.length, 1, `one fill at ${v}`);
    assert.equal(f[0].style, colour, `colour at ${v} blink ${blink}`);
  }
});

test('the face is drawn 20x20 at the meter origin', () => {
  const ctx = fakeCtx();
  drawHealthMeter(ctx, 6, 6, 50, 100, 'face', false);
  assert.deepEqual(ctx.images, [{ img: 'face', x: 6, y: 6, w: 20, h: 20 }]);
});

test('the fill width is proportional to the value', () => {
  const width = (v) => { const ctx = fakeCtx(); drawHealthMeter(ctx, 6, 6, v, 100, 'face', false); return fillOf(ctx)[0]?.w ?? 0; };
  const full = width(100);
  assert.ok(full > 40 && full <= 60, `full fill ${full} inside the 60 px battery`);
  assert.ok(Math.abs(width(80) - full * 0.8) < 1e-9);
  assert.ok(Math.abs(width(30) - full * 0.3) < 1e-9);
  assert.equal(width(0), 0);
});

test('meterKey changes only when the meter looks different', () => {
  assert.equal(meterKey(80.2, 100, false), meterKey(80.4, 100, false));
  assert.notEqual(meterKey(80, 100, false), meterKey(79, 100, false));
  assert.notEqual(meterKey(80, 100, false), meterKey(80, 100, true));
  assert.equal(typeof meterKey(50, 100, false), 'string');
});
