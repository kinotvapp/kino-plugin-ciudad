import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createFistButton, drawEnergy, toView } from '../game/fight-hud.mjs';
import { pointers, joystick } from '../game/kit/touch.mjs';

function fakeTarget() {
  const l = {};
  const fire = (t, id, x, y) => l[t]?.forEach((f) => f({ pointerId: id, clientX: x, clientY: y, pointerType: 'touch' }));
  return {
    addEventListener(t, f) { (l[t] ||= []).push(f); }, removeEventListener() {},
    down: (id, x, y) => fire('pointerdown', id, x, y), move: (id, x, y) => fire('pointermove', id, x, y), up: (id, x, y) => fire('pointerup', id, x, y),
  };
}
// Records every call, and every fillRect with the style in force.
function fakeCtx() {
  const calls = [], rects = [];
  const ctx = { calls, rects, fillStyle: '', globalAlpha: 1, imageSmoothingEnabled: false, imageSmoothingQuality: 'low' };
  for (const m of ['save', 'restore']) ctx[m] = () => calls.push([m]);
  ctx.drawImage = (...a) => calls.push(['drawImage', ...a, ctx.globalAlpha, ctx.imageSmoothingEnabled, ctx.imageSmoothingQuality]);
  ctx.fillRect = (x, y, w, h) => { rects.push({ style: ctx.fillStyle, x, y, w, h }); };
  return ctx;
}
const painted = (ctx) => ctx.calls.filter(([m]) => m === 'drawImage').map(([, ...a]) => a);
function make(visible) {
  const target = fakeTarget(), P = pointers({ target });
  let punches = 0;
  const button = createFistButton({ pointers: P, onPunch: () => punches++, visible, image: 'fist' });
  button.layout(640, 360);
  return { target, P, button, punches: () => punches };
}

test('one punch per touch, at touch down; held while the finger stays', () => {
  const { target, button, punches } = make();
  assert.equal(button.held, false);
  target.down(1, 594, 314);
  assert.equal(punches(), 1);
  assert.equal(button.held, true);
  target.move(1, 600, 320);
  target.down(2, 594, 314); // a second finger on a held button does nothing
  assert.equal(punches(), 1);
  target.up(2, 594, 314);
  assert.equal(button.held, true);
  target.up(1, 594, 314);
  assert.equal(button.held, false);
  target.down(3, 594, 314);
  assert.equal(punches(), 2);
});

test('radius 30 at (viewW - 46, viewH - 46), following the layout', () => {
  const { target, button, punches } = make();
  target.down(1, 594 - 31, 314); target.up(1, 563, 314);
  assert.equal(punches(), 0);
  target.down(1, 594 - 29, 314); target.up(1, 565, 314);
  assert.equal(punches(), 1);
  button.layout(800, 360);
  target.down(1, 594, 314); target.up(1, 594, 314);
  target.down(1, 754, 314); target.up(1, 754, 314);
  assert.equal(punches(), 2);
});

test('the same 30 px above and below the centre', () => {
  const { target, punches } = make();
  for (const y of [314 - 31, 314 + 31]) { target.down(1, 594, y); target.up(1, 594, y); }
  assert.equal(punches(), 0);
  for (const y of [314 - 29, 314 + 29]) { target.down(1, 594, y); target.up(1, 594, y); }
  assert.equal(punches(), 2);
});

test('dispose stops it reacting', () => {
  const { target, button, punches } = make();
  button.dispose();
  target.down(1, 594, 314);
  assert.equal(punches(), 0);
  assert.equal(button.held, false);
});

test('never takes the joystick finger, and takes its own from a joystick made after it', () => {
  const target = fakeTarget(), P = pointers({ target });
  let punches = 0;
  const stick = joystick({ pointers: P, x: 560, y: 314, radius: 48 });
  const button = createFistButton({ pointers: P, onPunch: () => punches++ });
  button.layout(640, 360);
  target.down(1, 580, 314); // inside both: the joystick registered first and claims it
  assert.equal(stick.active, true);
  assert.equal(punches, 0);
  assert.equal(button.held, false);

  const t2 = fakeTarget(), P2 = pointers({ target: t2 });
  const b2 = createFistButton({ pointers: P2, onPunch: () => {} });
  b2.layout(640, 360);
  const s2 = joystick({ pointers: P2, x: 560, y: 314, radius: 48 });
  t2.down(1, 580, 314);
  assert.equal(b2.held, true);
  assert.equal(s2.active, false);
});

test('painted before any touch; hidden it neither paints nor punches', () => {
  const shown = make();
  const ctx = fakeCtx();
  shown.button.draw(ctx);
  assert.equal(painted(ctx).length, 1, 'painted from the start');

  let on = false;
  const { target, button, punches } = make(() => on);
  const none = fakeCtx();
  button.draw(none);
  assert.equal(none.calls.length, 0);
  target.down(1, 594, 314); target.up(1, 594, 314);
  assert.equal(punches(), 0);
  on = true;
  target.down(1, 594, 314);
  assert.equal(punches(), 1);
});

test('draws its cell of the sheet at 60x60: see-through at rest, solid and the other cell while pressed, smoothed', () => {
  const { target, button } = make();
  const idle = fakeCtx(); button.draw(idle);
  assert.deepEqual(painted(idle), [['fist', 0, 0, 192, 192, 564, 284, 60, 60, 0.85, true, 'high']]);
  target.down(1, 594, 314);
  const pressed = fakeCtx(); button.draw(pressed);
  assert.deepEqual(painted(pressed), [['fist', 192, 0, 192, 192, 564, 284, 60, 60, 1, true, 'high']]);
  assert.deepEqual([idle.calls[0], idle.calls.at(-1)], [['save'], ['restore']]);
});

test('the sheet is two 192x192 cells in a small palette PNG', () => {
  const png = readFileSync(new URL('../game/sprites/fist.png', import.meta.url));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[25]], [384, 192, 3]);
  assert.ok(png.includes('tRNS'), 'with alpha');
  assert.ok(png.length < 20 * 1024, `${png.length} bytes`);
});

test('energy bar: 34x6 centred on x, filled by frac in the health colours', () => {
  for (const [frac, colour, share] of [[1, '#4caf50', 1], [0.4, '#f5c518', 0.4], [0.1, '#e53935', 0.1], [2, '#4caf50', 1]]) {
    const ctx = fakeCtx();
    drawEnergy(ctx, 100, 50, frac);
    const [frame, fill] = ctx.rects;
    assert.deepEqual([frame.x, frame.y, frame.w, frame.h], [83, 50, 34, 6]);
    assert.equal(fill.style, colour);
    assert.ok(Math.abs(fill.w - 32 * share) < 1e-9, `width ${fill.w} at ${frac}`);
    assert.ok(fill.x === 84 && fill.y === 51 && fill.h === 4);
  }
  const empty = fakeCtx();
  drawEnergy(empty, 100, 50, 0);
  assert.equal(empty.rects.length, 1, 'only the frame');
});

test('toView maps the visible ground rect onto #ui and writes into out', () => {
  const cam = { x: 1000, y: 500, w: 320, h: 180 }, out = { x: 0, y: 0 };
  assert.equal(toView(1000, 500, cam, 640, 360, out), out);
  assert.deepEqual(out, { x: 320, y: 180 });
  assert.deepEqual(toView(840, 410, cam, 640, 360, out), { x: 0, y: 0 });
  assert.deepEqual(toView(1160, 590, cam, 640, 360, out), { x: 640, y: 360 });
});

test('where the press would rob, the rob button is drawn, and stays so while that press is held', () => {
  const target = fakeTarget();
  let other = null;
  const button = createFistButton({ pointers: pointers({ target }), onPunch() { other = null; }, image: 'fist', other: () => other });
  button.layout(640, 360);
  const drawn = () => { const ctx = fakeCtx(); button.draw(ctx); return painted(ctx)[0].slice(0, 9); };
  other = 'rob';
  assert.deepEqual(drawn(), ['rob', 0, 0, 192, 192, 564, 284, 60, 60], 'same size and place');
  target.down(1, 594, 314); // the robbery itself takes the hand away
  assert.deepEqual(drawn().slice(0, 2), ['rob', 192], 'its pressed cell');
  target.up(1, 594, 314);
  assert.deepEqual(drawn().slice(0, 2), ['fist', 0]);
});

test('the rob sheet is four 192x192 cells in a small palette PNG', () => {
  const png = readFileSync(new URL('../game/sprites/rob.png', import.meta.url));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[25]], [768, 192, 3]);
  assert.ok(png.includes('tRNS'), 'with alpha');
  assert.ok(png.length < 40 * 1024, `${png.length} bytes`);
});
