import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createCarButton, createFistButton, drawEnergy, MARGIN, R, fromView, toView } from '../game/fight-hud.mjs';
import { GLASS, GOLD, INK, TEXT } from '../game/ui-look.mjs';
import { CORNER } from '../game/health-hud.mjs';
import { fakeCtx as drawing } from './fake-2d.mjs';
import { TURNED } from '../game/camera.mjs';
import { clampCamera } from '../game/kit/td-math.mjs';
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
  ctx.strokes = [];
  for (const m of ['beginPath', 'arc', 'fill']) ctx[m] = () => {};
  ctx.stroke = () => ctx.strokes.push(ctx.strokeStyle);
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

test('its drawing at 60x60 on a disc: see-through at rest, solid and a little down while pressed, smoothed', () => {
  const { target, button } = make();
  const idle = fakeCtx(); button.draw(idle);
  assert.deepEqual(painted(idle), [['fist', 0, 0, 192, 192, 564, 284, 60, 60, 0.85, true, 'high']]);
  target.down(1, 594, 314);
  const pressed = fakeCtx(); button.draw(pressed);
  assert.deepEqual(painted(pressed), [['fist', 0, 0, 192, 192, 564, 285.5, 60, 60, 1, true, 'high']]);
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
  assert.deepEqual(drawn().slice(0, 2), ['rob', 0], 'held');
  target.up(1, 594, 314);
  assert.deepEqual(drawn().slice(0, 2), ['fist', 0]);
});

test('the button of the moment is ringed in gold, the fist is not', () => {
  let other = null;
  const button = createFistButton({ pointers: pointers({ target: fakeTarget() }), onPunch() {}, image: 'fist', other: () => other });
  const rings = () => { const ctx = fakeCtx(); button.draw(ctx); return ctx.strokes; };
  assert.ok(!rings().includes('#ffd34d'));
  other = 'fist'; // main.js hands the fist's own picture too
  assert.ok(!rings().includes('#ffd34d'));
  other = 'wheel';
  assert.ok(rings().includes('#ffd34d'));
});

test('the rob sheet is four 192x192 cells in a small palette PNG', () => {
  const png = readFileSync(new URL('../game/sprites/rob.png', import.meta.url));
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[25]], [768, 192, 3]);
  assert.ok(png.includes('tRNS'), 'with alpha');
  assert.ok(png.length < 40 * 1024, `${png.length} bytes`);
});

test("with the picture turned, toView turns the ground about the middle of the screen, and fromView undoes it", () => {
  const cam = clampCamera({}, 5000, 4000, 1000, 0.1, 2, 20000, 20000, TURNED), view = {}, back = {};
  assert.deepEqual([cam.angle, cam.vh, cam.vw], [TURNED, 2000 * Math.tan(0.05), 4000 * Math.tan(0.05)]);
  // the box round the screen, wider and taller than it
  assert.ok(Math.abs(cam.w - (cam.vw * Math.cos(TURNED) + cam.vh * Math.sin(TURNED))) < 1e-9 && cam.h > cam.vh);
  // east of the middle goes down the screen: clockwise
  toView(cam.x + 50, cam.y, cam, 640, 320, view);
  assert.ok(view.x > 320 && view.y > 160);
  for (const [x, y] of [[cam.x + 80, cam.y - 30], [cam.x - 120, cam.y + 70]]) {
    toView(x, y, cam, 640, 320, view);
    fromView(view.x, view.y, cam, 640, 320, back);
    assert.ok(Math.hypot(back.x - x, back.y - y) < 1e-9);
  }
  // rise: straight up the screen
  const at = { ...toView(cam.x + 50, cam.y, cam, 640, 320, view) }, up = toView(cam.x + 50, cam.y, cam, 640, 320, back, 20);
  assert.deepEqual([up.x, up.y < at.y], [at.x, true]);
});

test("turned: at the map's edge no corner of the screen is past it; not turned, the camera is as ever", () => {
  const cam = clampCamera({}, 0, 0, 1000, 0.1, 2, 4000, 4000, TURNED);
  for (const [i, j] of [[0, 0], [640, 0], [0, 320], [640, 320]]) {
    const p = fromView(i, j, cam, 640, 320, {});
    assert.ok(p.x >= -1e-9 && p.y >= -1e-9, `${p.x}, ${p.y}`);
  }
  assert.deepEqual(clampCamera({}, 0, 0, 1000, 0.1, 2, 4000, 4000, 0), clampCamera({}, 0, 0, 1000, 0.1, 2, 4000, 4000));
});

function carSetup() {
  const listeners = {}, target = { addEventListener: (type, f) => (listeners[type] ??= []).push(f), removeEventListener() {} };
  const P = pointers({ target }), s = { presses: 0, shown: true, claimed: null };
  s.button = createCarButton({ pointers: P, onPress: () => s.presses++, visible: () => s.shown, label: () => "Robar" });
  P.onDown((q) => (s.claimed = q.claimed === true)); // who comes after it
  const fire = (type, x, y, id = 1) => { for (const f of listeners[type] ?? []) f({ pointerId: id, pointerType: "touch", clientX: x, clientY: y }); };
  s.down = (x, y, id) => fire("pointerdown", x, y, id);
  s.up = (x, y, id) => fire("pointerup", x, y, id);
  const ctx = drawing();
  s.draw = () => { ctx.texts.length = 0; s.button.draw(ctx); return ctx.texts.map((t) => [t.s, t.x, t.y]); };
  return s;
}

test("a second button of the car's says its own word: dark with light letters and a gold edge while it is not lit, gold while it is", () => {
  const P = pointers({ target: { addEventListener() {}, removeEventListener() {} } }), ctx = drawing();
  let lit = false;
  const b = createCarButton({ pointers: P, onPress() {}, visible: () => true, label: () => "Sirena", lit: () => lit });
  b.place(300, 200, 915, 412);
  const painted = () => { ctx.texts.length = 0; b.draw(ctx); return ctx.texts[0]; };
  assert.equal(painted().s, "Sirena");
  const edges = [];
  ctx.stroke = () => edges.push(ctx.strokeStyle);
  assert.equal(painted().style, TEXT);
  assert.equal(edges.at(-1), GOLD);
  assert.ok(ctx.fills.includes(GLASS), "not the dark pill of the labels");
  lit = true;
  assert.equal(painted().style, INK);
});

test("a long word widens the button, drawn and touched, and it stays whole on the screen", () => {
  let press = null, presses = 0, word = "Trabajar";
  const P = { onDown: (f) => { press = f; return () => {}; }, onUp: () => () => {} }, ctx = drawing(), W = 915, H = 412;
  const b = createCarButton({ pointers: P, onPress: () => presses++, visible: () => true, label: () => word });
  const widest = () => { ctx.points.length = 0; b.above(W, H); b.draw(ctx); const xs = ctx.points.map((p) => p[0]); return [Math.min(...xs), Math.max(...xs)]; };
  const tap = (x) => { const q = { x, y: b.at.y, id: 1, claimed: false }; press(q); return q.claimed; };
  widest();
  assert.ok(!tap(b.at.x + 36), "wider than its word asks");
  word = "Trabajando"; // 60 units here
  const [left, right] = widest();
  assert.ok(right - left >= 70 && right <= W, `${left}..${right}`);
  assert.ok(tap(b.at.x + 36), "what is drawn is not touched");
});

test("over a vehicle: it is where it is put, whole, and off the corners", () => {
  const s = carSetup(), { at } = s.button, W = 915, H = 412;
  s.button.place(300, 200, W, H);
  assert.deepEqual([at.x, at.y], [300, 200]);
  assert.deepEqual(s.draw(), [["Robar", 300, 200]]);
  s.button.place(-50, -50, W, H);
  assert.deepEqual([at.x, at.y], [32, CORNER.h + 22], "whole, and under the corner of health and money");
  s.button.place(2000, 100, W, H);
  assert.equal(at.x, W - 32);
  for (const [x, y] of [[W, H], [W - 46, H - 46], [W - 46, H - 80], [W - 90, H]]) {
    s.button.place(x, y, W, H);
    const dx = Math.max(Math.abs(at.x - (W - MARGIN)) - 32, 0), dy = Math.max(Math.abs(at.y - (H - MARGIN)) - 22, 0);
    assert.ok(Math.hypot(dx, dy) >= R && at.y + 22 <= H, `on the fist from ${x},${y}: ${at.x},${at.y}`);
  }
});

test("over a vehicle: a finger on it presses once and is claimed; beside it, not", () => {
  const s = carSetup();
  s.button.place(300, 200, 915, 412);
  s.down(300, 221); // 44 high, though the pill is 30
  assert.deepEqual([s.presses, s.claimed, s.button.held], [1, true, true]);
  s.down(300, 200, 2);
  assert.deepEqual([s.presses, s.claimed], [1, true], "a second finger on it is its too");
  s.up(300, 221, 2); s.up(300, 221);
  assert.equal(s.button.held, false);
  for (const [x, y] of [[333, 200], [300, 223]]) { s.down(x, y); s.up(x, y); assert.deepEqual([s.presses, s.claimed], [1, false]); }
  s.button.dispose();
  s.down(300, 200);
  assert.equal(s.presses, 1);
});

test("over a vehicle: hidden it hears nothing", () => {
  const s = carSetup();
  s.button.place(300, 200, 915, 412);
  s.shown = false;
  s.down(300, 200);
  assert.deepEqual([s.presses, s.claimed, s.draw()], [0, false, []]);
});

test("over a vehicle: the gold button of the card, its words in ink; pressed, the darker gold", () => {
  const s = carSetup(), ctx = drawing();
  s.button.place(300, 200, 915, 412);
  s.button.draw(ctx);
  assert.equal(typeof ctx.fills[1], "object", "not the gradient"); // after its glow
  assert.deepEqual([ctx.texts[0].font, ctx.texts[0].style], ["bold 13px sans-serif", INK]);
  s.down(300, 200);
  ctx.fills.length = 0;
  s.button.draw(ctx);
  assert.equal(ctx.fills[1], "#e09a00");
});
