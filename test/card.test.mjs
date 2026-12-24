import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCard } from '../game/card.mjs';
import { pointers, joystick, touchButton } from '../game/kit/touch.mjs';
import { MOODS } from '../game/vehicles.mjs';
import { describe } from '../game/describe.mjs';
import { FRONT, NEAR, SAY, WORK } from '../game/routines-data.mjs';

function fakeTarget() {
  const l = {};
  const fire = (t, id, x, y) => l[t]?.forEach((f) => f({ type: t, pointerId: id, clientX: x, clientY: y, pointerType: 'touch' }));
  return {
    addEventListener(t, f) { (l[t] ||= []).push(f); }, removeEventListener() {},
    down: (id, x, y) => fire('pointerdown', id, x, y), move: (id, x, y) => fire('pointermove', id, x, y), up: (id, x, y) => fire('pointerup', id, x, y),
    cancel: (id, x, y) => fire('pointercancel', id, x, y),
  };
}
// 6 units a character; records text, images and the panel's corners.
function fakeCtx() {
  const texts = [], images = [], points = [];
  const ctx = { texts, images, points, font: '', fillStyle: '', strokeStyle: '', lineWidth: 1 };
  for (const m of ['save', 'restore', 'beginPath', 'closePath', 'fill', 'stroke']) ctx[m] = () => {};
  for (const m of ['moveTo', 'lineTo']) ctx[m] = (x, y) => points.push([x, y]);
  ctx.arcTo = (x1, y1) => points.push([x1, y1]);
  ctx.measureText = (s) => ({ width: s.length * 6 });
  ctx.fillText = (s, x, y) => texts.push({ s, x, y, font: ctx.font, style: ctx.fillStyle });
  ctx.drawImage = (...a) => images.push(a);
  return ctx;
}

const CARD = ['Ana Ruiz, 30 años', 'Brava con Kino', 'Panadera · casada', 'Vive en Restrepo'];
// People stand at these view points: id 1 and 2 on the right half, 3 on the left.
const PEOPLE = [[1, 400, 200], [2, 500, 200], [3, 100, 100]];
function make({ before = () => {}, visible, mood = 'angry', card: text = CARD } = {}) {
  const target = fakeTarget(), P = pointers({ target }), opened = [];
  before(P);
  const card = createCard({
    pointers: P, visible, image: 'sheet', onOpen: (id) => opened.push(id),
    personAt: (x, y) => PEOPLE.find(([, px, py]) => Math.hypot(x - px, y - py) <= 22)?.[0] ?? -1,
    lines: () => ({ card: text, mood }),
  });
  const tap = (x, y, finger = 9) => { target.down(finger, x, y); card.update(16); target.up(finger, x, y); };
  return { target, P, card, tap, opened };
}
// The panel alone: its corners are the outline without the beak.
function paint(card, viewW = 640, viewH = 360) {
  const ctx = fakeCtx();
  card.draw(ctx, viewW, viewH);
  const xs = ctx.points.map((p) => p[0]), ys = ctx.points.map((p) => p[1]);
  ctx.box = ctx.points.length && { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  return ctx;
}

test('a tap on a person opens their card; their lines are drawn, the mood in its colour with its sign', () => {
  const { card, tap, opened } = make();
  assert.equal(card.id, -1);
  tap(405, 205);
  assert.equal(card.id, 1);
  assert.deepEqual(opened, [1]);
  card.place(400, 200, 180);
  const ctx = paint(card);
  assert.deepEqual(ctx.texts.map((t) => t.s), CARD);
  assert.equal(ctx.texts[0].font, 'bold 13px sans-serif');
  assert.equal(ctx.texts[1].style, '#ff6b6b');
  assert.equal(ctx.texts[2].font, '11px sans-serif');
  const r = MOODS.angry;
  assert.deepEqual(ctx.images.map((a) => a.slice(0, 5)), [['sheet', r.x, r.y, r.w, r.h]]);
  assert.ok(ctx.box.y1 <= 180, 'above the head, the beak reaching it');
  assert.ok(ctx.box.x1 - ctx.box.x0 >= 150 && ctx.box.x1 - ctx.box.x0 <= 230);
});

test('a calm person has no sign and no mood colour', () => {
  const { card, tap } = make({ mood: null });
  tap(400, 200);
  card.place(400, 200, 180);
  const ctx = paint(card);
  assert.equal(ctx.images.length, 0);
  assert.equal(ctx.texts[1].style, ctx.texts[2].style);
});

test('a drag, a long press and a tap on nobody do not open', () => {
  const { target, card } = make();
  target.down(1, 400, 200); target.move(1, 415, 200); target.move(1, 400, 200); target.up(1, 400, 200);
  assert.equal(card.id, -1, 'dragged away and back');
  target.down(1, 400, 200); target.up(1, 412, 200);
  assert.equal(card.id, -1, 'lifted too far');
  target.down(1, 400, 200); card.update(301); target.up(1, 400, 200);
  assert.equal(card.id, -1, 'held too long');
  target.down(1, 250, 50); target.up(1, 250, 50);
  assert.equal(card.id, -1);
  target.down(1, 400, 200); target.move(1, 409, 200); card.update(300); target.up(1, 409, 200);
  assert.equal(card.id, 1, 'within 10 units and 300 ms');
});

test('a touch the system cancels is not a tap', () => {
  const { target, card } = make();
  target.down(1, 400, 200); target.cancel(1, 400, 200);
  assert.equal(card.id, -1);
  target.down(1, 400, 200); target.up(1, 400, 200);
  assert.equal(card.id, 1);
});

test('a second finger on a held button is not a tap', () => {
  const { target, card } = make({ before: (P) => { const b = touchButton({ pointers: P, r: 30 }); b.x = 400; b.y = 200; } });
  target.down(1, 400, 200);
  target.down(2, 405, 200); target.up(2, 405, 200);
  assert.equal(card.id, -1);
});

test('not visible when the finger lifts: nothing opens', () => {
  let on = true;
  const { target, card, opened } = make({ visible: () => on });
  target.down(1, 400, 200); on = false; target.up(1, 400, 200);
  assert.equal(card.id, -1);
  assert.deepEqual(opened, []);
});

test('no lines, no card; an open one closes', () => {
  let text = CARD;
  const target = fakeTarget(), P = pointers({ target }), opened = [];
  const card = createCard({ pointers: P, personAt: (x) => (x < 450 ? 1 : 2), lines: () => ({ card: text, mood: null }), onOpen: (id) => opened.push(id) });
  const tap = (x) => { target.down(1, x, 200); target.up(1, x, 200); };
  tap(400);
  text = [];
  tap(500);
  assert.equal(card.id, -1);
  tap(400);
  assert.equal(card.id, -1);
  assert.deepEqual(opened, [1]);
});

test('the beak points at the person, down from above and up from below', () => {
  for (const [y, headY, side] of [[200, 180, 1], [40, 20, -1]]) {
    const { card, tap } = make();
    tap(400, 200);
    card.place(40, y, headY); // well off the panel's middle
    const { points } = paint(card);
    const tip = points.find(([x, py]) => x === 40 && points.every((p) => (p[1] - py) * side <= 0));
    assert.ok(tip, `no tip ${side > 0 ? 'under' : 'over'} the panel`);
    assert.ok(points.filter((p) => p[1] === tip[1]).length === 1 && (y - tip[1]) * side > 0);
  }
});

test('happy has its own colour and sign', () => {
  const { card, tap } = make({ mood: 'happy' });
  tap(400, 200);
  card.place(400, 200, 180);
  const { texts, images } = paint(card);
  assert.equal(texts[1].style, '#d6ee6b');
  assert.deepEqual(images[0].slice(1, 3), [MOODS.happy.x, MOODS.happy.y]);
});

test('a tap the stick, a button or the HUD corner claimed does not open', () => {
  const stick = make({ before: (P) => joystick({ pointers: P, side: 'left', viewW: () => 640, radius: 48 }) });
  stick.tap(100, 100);
  assert.equal(stick.card.id, -1);
  const button = make({ before: (P) => { const b = touchButton({ pointers: P, r: 30 }); b.x = 400; b.y = 200; } });
  button.tap(400, 200);
  assert.equal(button.card.id, -1);
  const corner = make({ before: (P) => P.onDown((q) => { q.claimed = true; }) });
  corner.tap(400, 200);
  assert.equal(corner.card.id, -1);
});

test('made before the stick, a still tap on its half opens and the stick still gets the finger', () => {
  const { target, P, card } = make();
  const stick = joystick({ pointers: P, side: 'left', viewW: () => 640, radius: 48 });
  target.down(1, 100, 100);
  assert.equal(stick.active, true);
  target.up(1, 100, 100);
  assert.equal(card.id, 3);
  target.down(1, 120, 250); target.move(1, 160, 250);
  assert.ok(stick.strength > 0, 'walks with the card open');
  target.up(1, 160, 250);
  assert.equal(card.id, 3, 'walking does not close it');
});

test('another person replaces; the same person or elsewhere closes', () => {
  const { card, tap, opened } = make();
  tap(400, 200); tap(500, 200);
  assert.equal(card.id, 2);
  tap(500, 200);
  assert.equal(card.id, -1);
  tap(400, 200); tap(250, 50);
  assert.equal(card.id, -1);
  assert.deepEqual(opened, [1, 2, 1]);
});

test('a tap on the card closes it, whoever stands behind', () => {
  const { card, tap } = make();
  tap(400, 200);
  card.place(500, 300, 280);
  paint(card);
  tap(500, 200); // person 2, covered by the card
  assert.equal(card.id, -1);
});

test('closes after 6 s, on hide() and when not visible; a new person starts the 6 s again', () => {
  let on = true;
  const { card, tap } = make({ visible: () => on });
  tap(400, 200);
  card.update(5000);
  tap(500, 200);
  card.update(5983);
  assert.equal(card.id, 2);
  card.update(20);
  assert.equal(card.id, -1);
  tap(400, 200); card.hide();
  assert.equal(card.id, -1);
  tap(400, 200); on = false; card.update(16);
  assert.equal(card.id, -1);
  tap(400, 200);
  assert.equal(card.id, -1, 'hidden it ignores taps');
});

test('inside the screen with 6 units of margin at all four corners, both ways up', () => {
  for (const [vw, vh] of [[640, 360], [360, 640]]) {
    for (const [x, y] of [[0, 0], [vw, 0], [0, vh], [vw, vh]]) {
      const { card, tap } = make({ card: [...CARD, 'uno', 'dos', 'tres'] });
      tap(400, 200);
      card.place(x, y, y - 20);
      const { box } = paint(card, vw, vh);
      // The beak may reach into the margin; the panel may not.
      assert.ok(box.x0 >= 6 && box.x1 <= vw - 6 && box.y0 >= 0 && box.y1 <= vh, `${vw}x${vh} at ${x},${y}: ${JSON.stringify(box)}`);
    }
  }
});

test('below the head when there is no room above', () => {
  const { card, tap } = make();
  tap(400, 200);
  card.place(300, 40, 20);
  const { box } = paint(card);
  assert.ok(box.y0 >= 40, `${box.y0}`);
});

test('not under the thumb or the fist button', () => {
  for (const [x, y] of [[20, 340], [620, 340], [20, 110]]) {
    const { card, tap } = make({ card: [...CARD, 'uno', 'dos', 'tres'] });
    tap(400, 200);
    card.place(x, y, y - 20);
    const { box } = paint(card);
    assert.ok(!(box.x0 < 130 && box.y1 > 230), `under the thumb at ${x},${y}`);
    assert.ok(!(box.x1 > 564 && box.y1 > 284), `under the fist at ${x},${y}`);
  }
});

// What is drawn for one card of these lines, at 6 units a character.
function shown(lines, viewW = 640, viewH = 360, mood = null) {
  const { card, tap } = make({ card: lines, mood });
  tap(400, 200);
  card.place(180, 300, 280);
  const { texts, box } = paint(card, viewW, viewH);
  for (const t of texts) assert.ok(t.x + t.s.length * 6 <= box.x1 - 8, `"${t.s}" leaves the panel`);
  return { texts: texts.map((t) => t.s), width: box.x1 - box.x0, card };
}

test('the panel grows to what the longest line needs, up to 270 units, 300 in portrait', () => {
  const line = 'x'.repeat(40); // 240 units of text
  assert.deepEqual(shown(['Ana, 30 años', line]).texts[1], line);
  assert.equal(shown(['Ana, 30 años', line]).width, 256);
  const over = 'x'.repeat(60);
  assert.equal(shown([over]).width <= 270 && shown([over]).width > 260, true);
  assert.ok(shown([over]).texts[0].endsWith('…'));
  const wide = shown([over], 360, 640).width;
  assert.ok(wide > 290 && wide <= 300, `${wide}`);
  const narrow = shown([over], 280, 640).width;
  assert.ok(narrow > 260 && narrow <= 268, `inside the margins: ${narrow}`);
});

test('turned while open, the lines are cut anew from the whole ones', () => {
  const line = 'x'.repeat(46); // 276 units: whole only in portrait
  const { card, tap } = make({ card: ['Ana', line], mood: null });
  tap(400, 200);
  card.place(180, 300, 280);
  assert.ok(paint(card).texts[1].s.endsWith('…'));
  assert.equal(paint(card, 360, 640).texts[1].s, line);
});

test('a name too long loses the second surname before any letter', () => {
  const full = 'María Fernanda Bohórquez Gutiérrez, 50 años'; // 43 characters: 258 units
  assert.equal(shown([full], 360, 640).texts[0], full);
  assert.equal(shown([full]).texts[0], 'María Fernanda Bohórquez, 50 años');
  assert.equal(shown(['Ana Ruiz, 30 años']).texts[0], 'Ana Ruiz, 30 años');
});

test('the age is never cut', () => {
  for (const age of ['45 años', '45']) {
    const [line] = shown([`Maximiliano Alejandro Rodríguez de la Santísima Trinidad de Todos los Santos, ${age}`]).texts;
    assert.ok(line.endsWith(`…, ${age}`), line);
  }
});

test('dirty on opening, closing and moving a pixel or more, not otherwise', () => {
  const { card, tap } = make();
  assert.equal(card.dirty, false);
  card.update(16); card.place(1, 1, 1);
  assert.equal(card.dirty, false, 'closed');
  tap(400, 200);
  assert.equal(card.dirty, true);
  card.place(400, 200, 180);
  paint(card);
  assert.equal(card.dirty, false);
  card.place(400.6, 200.6, 180.6); card.update(16);
  assert.equal(card.dirty, false);
  card.place(401, 200, 180);
  assert.equal(card.dirty, true);
  paint(card);
  card.place(401, 200, 179);
  assert.equal(card.dirty, true, 'only the head moved');
  paint(card);
  card.hide();
  assert.equal(card.dirty, true);
  const after = paint(card);
  assert.equal(after.texts.length, 0);
  assert.equal(card.dirty, false);
});

test('dispose stops it reacting', () => {
  const { card, tap } = make();
  card.dispose();
  tap(400, 200);
  assert.equal(card.id, -1);
});

test('the button shows while it can be used; its finger is claimed, the card closes and it runs', () => {
  const target = fakeTarget(), P = pointers({ target }), ran = [], claimed = [];
  let able = true;
  const card = createCard({ pointers: P, personAt: () => 4, lines: () => ({ card: ['Rosa, 40 años', 'x'], mood: null }), image: 'sheet',
    action: { label: 'Conversar', can: () => able, run: (id) => ran.push(id) } });
  P.onDown((q) => claimed.push(!!q.claimed));
  target.down(1, 300, 200); target.up(1, 300, 200);
  card.place(300, 250, 230);
  const rects = [], texts = [], ctx = new Proxy({ fillRect: (...a) => rects.push(a), fillText: (s) => texts.push(s), measureText: () => ({ width: 40 }) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });
  card.draw(ctx, 640, 360);
  assert.ok(texts.includes('Conversar'));
  const [x, y, w, h] = rects.at(-1);
  assert.ok(h >= 44);
  able = false; card.update(16); card.draw(ctx, 640, 360);
  able = true; card.update(16); texts.length = 0; card.draw(ctx, 640, 360);
  assert.ok(texts.includes('Conversar'), 'back again');
  claimed.length = 0;
  target.down(2, x + w / 2, y + h / 2);
  assert.deepEqual([ran, claimed, card.id], [[4], [true], -1]);
});

test('the button that appears on an open card calls onOpen once more, and only once', () => {
  const target = fakeTarget(), P = pointers({ target }), opened = [];
  let able = false;
  const card = createCard({ pointers: P, personAt: () => 4, lines: () => ({ card: ['Rosa, 40 años'], mood: null }), onOpen: (id) => opened.push(id), action: { label: '¡Hola!', can: () => able, run() {} } });
  target.down(1, 300, 200); target.up(1, 300, 200);
  card.update(16);
  assert.deepEqual(opened, [4]);
  able = true; card.update(16); card.update(16);
  assert.deepEqual(opened, [4, 4]);
  able = false; card.update(16);
  assert.deepEqual(opened, [4, 4]);
});

test('a tall card with no room above or below goes beside them', () => {
  const target = fakeTarget(), P = pointers({ target });
  const card = createCard({ pointers: P, personAt: () => 4, lines: () => ({ card: Array(7).fill('Rosa, 40 años'), mood: null }), image: 'sheet', action: { label: 'Conversar', can: () => true, run() {} } });
  target.down(1, 300, 200); target.up(1, 300, 200);
  card.place(320, 180, 165);
  const rects = [], ctx = new Proxy({ fillRect: (...a) => rects.push(a), measureText: () => ({ width: 250 }), fillText() {} }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });
  card.draw(ctx, 640, 360);
  const [x, y, w, h] = rects.at(-1), left = x - 8, bottom = y + h + 8;
  assert.ok(left >= 320 + 16 || left + w + 16 <= 320 - 16 || bottom <= 165, `over them: ${left} ${w} ${bottom}`);
});

test('beside them the card points at nobody and leaves the meter and the money in sight', () => {
  const target = fakeTarget(), P = pointers({ target });
  const card = createCard({ pointers: P, personAt: () => 4, lines: () => ({ card: Array(7).fill('Rosa, 40 años'), mood: null }), image: 'sheet', action: { label: 'Conversar', can: () => true, run() {} } });
  target.down(1, 300, 200); target.up(1, 300, 200);
  for (const at of [320, 400]) { // to their right, to their left
    card.place(at, 180, 165);
    const rects = [], points = [], add = (...a) => points.push(a);
    const ctx = new Proxy({ fillRect: (...a) => rects.push(a), measureText: () => ({ width: 250 }), fillText() {}, moveTo: add, lineTo: add, arcTo: add }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });
    card.draw(ctx, 640, 360);
    const [x, y, , h] = rects.at(-1), top = y + h + 8 - (16 + 17 + 6 * 14 + 52);
    assert.ok(points.every((p) => p[1] >= top && p[1] <= y + h + 8), `a beak at ${at}`);
    assert.ok(x - 8 >= 172 || top >= 28, `over the meter at ${at}: ${x - 8}, ${top}`);
  }
});

test('Kino, who has come up to them, is not under the card either: it goes to the side he is not on', () => {
  for (const lines of [5, 7]) for (const [dx, dy] of [[0, -34], [0, 34], [-36, 0], [36, 0], [-25, -25], [25, 25]]) for (const at of [320, 460, 180]) {
    const target = fakeTarget(), P = pointers({ target });
    const card = createCard({ pointers: P, personAt: () => 4, lines: () => ({ card: Array(lines).fill('Rosa, 40 años'), mood: null }), image: 'sheet', action: { label: 'Conversar', can: () => true, run() {} } });
    target.down(1, 300, 200); target.up(1, 300, 200);
    const x = at, y = 180 - dy, kx = x + dx, ky = 180; // he is in the middle of the picture
    card.place(x, y, y - 17, kx, ky);
    const points = [], ctx = new Proxy({ measureText: () => ({ width: 230 }), fillText() {}, arcTo: (a, b) => points.push([a, b]) }, { get: (o, k) => (k in o ? o[k] : () => {}), set: () => true });
    card.draw(ctx, 640, 360);
    const [x0, x1] = [Math.min, Math.max].map((f) => f(...points.map((p) => p[0]))), [y0, y1] = [Math.min, Math.max].map((f) => f(...points.map((p) => p[1])));
    for (const [who, px, py] of [['Kino', kx, ky], ['them', x, y]]) assert.ok(px + 10 <= x0 || px - 10 >= x1 || py + 15 <= y0 || py - 15 >= y1, `${lines} lines, Kino at ${dx},${dy} of ${at}: over ${who}, ${x0}-${x1} ${y0}-${y1}`);
    assert.ok(x0 >= 0 && y0 >= 0 && x1 <= 640 && y1 <= 360);
  }
});

// Every activity text, with the longest of what goes in for its marks, through describe() and the card at 915 x 412.
test('every activity text of a person is read whole on their card, in both languages', () => {
  const FILL = [
    { w: ' con su esposa', m: 'su esposa', n: 'María Fernanda Bohórquez', p: 'en el carrito de perros calientes', q: 'el Puesto de Salud San Cristóbal', a: 'en una oficina del tercer piso de la Avenida El Dorado',
      z: 'en San Cristóbal', h: 'en una casa de San Cristóbal', g: 'echándoles maíz a las palomas', G: 'Echándoles maíz a las palomas', i: 'echarles maíz a las palomas', d: 'la perrita', x: 'hablando por teléfono', o: 'San Cristóbal' },
    { w: ' with her husband', m: 'her husband', n: 'María Fernanda Bohórquez', p: 'at the hot dog cart', q: 'the Puesto de Salud San Cristóbal', a: 'in an office on the third floor of Avenida El Dorado',
      z: 'in San Cristóbal', h: 'at a house in San Cristóbal', g: 'feeding the pigeons', G: 'Feeding the pigeons', i: 'feed the pigeons', d: 'the dog', x: 'on the phone', o: 'San Cristóbal' },
  ];
  const texts = [SAY, NEAR, FRONT, ...Object.values(WORK)].flatMap((o) => Object.values(o));
  assert.ok(texts.length > 80);
  const who = { first: 'Ana', last: 'Ruiz', sex: 'f', age: 30 };
  for (const pair of texts) for (const [i, lang] of ['es', 'en'].entries()) {
    const said = pair[i].replace(/%(\w)/g, (_, k) => FILL[i][k]).replace(/\[([^/\]]*)\/[^\]]*\]/g, '$1').replace(/\{[^{}|]*\|([^{}]*)\}/g, '$1');
    const stage = { es: said, en: said }, { card: lines } = describe({ id: 1 }, { who, doing: 'walking', stage }, lang);
    const { card, tap } = make({ card: lines, mood: null });
    tap(400, 200);
    card.place(400, 300, 280);
    const ctx = fakeCtx();
    ctx.measureText = (s) => ({ width: s.length * 5.5 }); // no less than the phone's 11 px letters
    card.draw(ctx, 915, 412);
    const read = ctx.texts.map((t) => t.s).join(' '), whole = said.length <= 48 ? said : said.replace(/,[^,]*$/, ''); // describe() may leave out what follows the last comma
    assert.ok(read.includes(whole) && !read.includes('…'), `${lang}: "${whole}" reads "${read}"`);
  }
});

test('for the keys: the button under the lines, while it is there', () => {
  const target = fakeTarget(), P = pointers({ target }), run = [];
  const card = createCard({ pointers: P, image: 'sheet', personAt: () => 1, lines: () => ({ card: CARD, mood: null }), action: { label: 'Hi', can: () => true, run: (id) => run.push(id) } });
  assert.equal(card.act, null);
  target.down(1, 400, 200); card.update(16); target.up(1, 400, 200);
  card.place(400, 200, 180); card.draw(new Proxy({ measureText: () => ({ width: 50 }) }, { get: (o, k) => o[k] ?? (() => {}), set: () => true }), 640, 360);
  card.act.go();
  assert.deepEqual([run, card.id, card.act], [[1], -1, null]);
});
