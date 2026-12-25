import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCard, GREET, TALK } from '../game/card.mjs';
import { fakeCtx } from './fake-2d.mjs';
import { pointers, joystick, touchButton } from '../game/kit/touch.mjs';
import { MOOD_COLOURS, GREY_RING } from '../game/ui-look.mjs';

function fakeTarget() {
  const l = {};
  const fire = (t, id, x, y) => l[t]?.forEach((f) => f({ type: t, pointerId: id, clientX: x, clientY: y, pointerType: 'touch' }));
  return {
    addEventListener(t, f) { (l[t] ||= []).push(f); }, removeEventListener() {},
    down: (id, x, y) => fire('pointerdown', id, x, y), move: (id, x, y) => fire('pointermove', id, x, y), up: (id, x, y) => fire('pointerup', id, x, y),
    cancel: (id, x, y) => fire('pointercancel', id, x, y),
  };
}
const CARD = { name: 'Ana Ruiz', under: 'Panadera', day: 'Brava con Kino', hearts: 2 };
const DRAWN = ['Ana Ruiz', 'Panadera', 'Brava con Kino'];
const LONG = { ...CARD, day: 'Triste por la pelea con María Fernanda Bohórquez Gutiérrez' }; // two rows
// People stand at these view points: id 1 and 2 on the right half, 3 on the left.
const PEOPLE = [[1, 400, 200], [2, 500, 200], [3, 100, 100]];
function make({ before = () => {}, visible, mood = 'angry', card: text = CARD } = {}) {
  const target = fakeTarget(), P = pointers({ target }), opened = [];
  before(P);
  const card = createCard({
    pointers: P, visible, onOpen: (id) => opened.push(id),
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
  const xs = (ctx.outline ?? []).map((p) => p[0]), ys = (ctx.outline ?? []).map((p) => p[1]);
  ctx.box = ctx.outline && { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
  return ctx;
}

test('a tap on a person opens their card: name, the line under it, their day beside a dot of the mood', () => {
  const { card, tap, opened } = make();
  assert.equal(card.id, -1);
  tap(405, 205);
  assert.equal(card.id, 1);
  assert.deepEqual(opened, [1]);
  card.place(400, 200, 180);
  const ctx = paint(card);
  assert.deepEqual(ctx.texts.map((t) => t.s), DRAWN);
  assert.ok(ctx.fills.filter((f) => f === MOOD_COLOURS.angry).length >= 2, 'the ring and the dot');
  assert.ok(ctx.box.y1 <= 180, 'above the head, the beak reaching it');
  assert.ok(ctx.box.x1 - ctx.box.x0 >= 200 && ctx.box.x1 - ctx.box.x0 <= 290);
});

test('a calm person has a grey ring; nothing on their day, no row for it', () => {
  const calm = make({ mood: null, card: { ...CARD, day: '' } }), busy = make();
  for (const { card, tap } of [calm, busy]) { tap(400, 200); card.place(400, 300, 280); }
  const a = paint(calm.card), b = paint(busy.card);
  assert.ok(a.fills.includes(GREY_RING) && !a.fills.includes(MOOD_COLOURS.angry));
  assert.deepEqual(a.texts.map((t) => t.s), DRAWN.slice(0, 2));
  assert.ok(a.box.y1 - a.box.y0 < b.box.y1 - b.box.y0);
});

test('their face is in the ring, when there is one', () => {
  const target = fakeTarget(), P = pointers({ target }), asked = [];
  const card = createCard({ pointers: P, personAt: () => 4, lines: () => ({ card: CARD, mood: null }), face: (id) => { asked.push(id); return 'face'; } });
  target.down(1, 300, 200); target.up(1, 300, 200);
  card.place(300, 250, 230);
  assert.deepEqual(paint(card).images.map((a) => a[0]), ['face']);
  assert.deepEqual(asked, [4]);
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
  text = null;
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
    const { outline: points } = paint(card);
    const tip = points.find(([x, py]) => x === 40 && points.every((p) => (p[1] - py) * side <= 0));
    assert.ok(tip, `no tip ${side > 0 ? 'under' : 'over'} the panel`);
    assert.ok(points.filter((p) => p[1] === tip[1]).length === 1 && (y - tip[1]) * side > 0);
  }
});

test('happy has its own colour', () => {
  const { card, tap } = make({ mood: 'happy' });
  tap(400, 200);
  card.place(400, 200, 180);
  assert.ok(paint(card).fills.includes(MOOD_COLOURS.happy));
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
      const { card, tap } = make({ card: LONG });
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
    const { card, tap } = make({ card: LONG });
    tap(400, 200);
    card.place(x, y, y - 20);
    const { box } = paint(card);
    assert.ok(!(box.x0 < 130 && box.y1 > 230), `under the thumb at ${x},${y}`);
    assert.ok(!(box.x1 > 564 && box.y1 > 284), `under the fist at ${x},${y}`);
  }
});

// What is drawn for one card, at 6 units a character.
function shown(info, viewW = 640, viewH = 360) {
  const { card, tap } = make({ card: info, mood: null });
  tap(400, 200);
  card.place(180, 300, 280);
  const { texts, box } = paint(card, viewW, viewH);
  for (const t of texts) assert.ok(t.x + t.s.length * 6 <= box.x1 - 8, `"${t.s}" leaves the panel`);
  return { texts: texts.map((t) => t.s), width: box.x1 - box.x0 };
}

test('as wide as what it holds, 200 to 290 units, inside the margins of a narrow screen', () => {
  assert.equal(shown({ ...CARD, day: '' }).width, 200);
  assert.equal(shown({ ...CARD, day: 'x'.repeat(36) }).width, 264);
  const over = shown({ ...CARD, name: 'x'.repeat(60) });
  assert.ok(over.width <= 290 && over.width > 280 && over.texts[0].endsWith('…'), `${over.width}`);
  assert.ok(shown(LONG, 240, 640).width <= 228);
});

test('their day goes in two rows at most, whole where it fits', () => {
  const two = shown(LONG).texts.slice(2);
  assert.equal(two.length, 2);
  assert.equal(two.join(' '), LONG.day);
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
  let able = true, hearts = 0;
  const card = createCard({ pointers: P, personAt: () => 4, lines: () => ({ card: { ...CARD, hearts }, mood: null }),
    action: { label: (c) => (c.hearts ? TALK : GREET).es, can: () => able, run: (id) => ran.push(id) } });
  P.onDown((q) => claimed.push(!!q.claimed));
  target.down(1, 300, 200); target.up(1, 300, 200);
  card.place(300, 250, 230);
  let ctx = paint(card);
  assert.equal(ctx.texts.at(-1).s, 'Saludar', 'a stranger');
  const { x, y } = ctx.texts.at(-1);
  assert.ok(ctx.box.y1 - (y - 22) >= 44);
  able = false; card.update(16);
  assert.ok(!paint(card).texts.some((t) => t.s === 'Saludar'));
  able = true; card.update(16);
  assert.ok(paint(card).texts.some((t) => t.s === 'Saludar'), 'back again');
  claimed.length = 0;
  target.down(2, x, y + 21);
  assert.deepEqual([ran, claimed, card.id], [[4], [true], -1]);
  hearts = 1;
  target.down(3, 300, 200); target.up(3, 300, 200);
  card.place(300, 250, 230);
  assert.equal(paint(card).texts.at(-1).s, 'Hablar', 'known');
});

test('the button that appears on an open card calls onOpen once more, and only once', () => {
  const target = fakeTarget(), P = pointers({ target }), opened = [];
  let able = false;
  const card = createCard({ pointers: P, personAt: () => 4, lines: () => ({ card: CARD, mood: null }), onOpen: (id) => opened.push(id), action: { label: () => 'Hablar', can: () => able, run() {} } });
  target.down(1, 300, 200); target.up(1, 300, 200);
  card.update(16);
  assert.deepEqual(opened, [4]);
  able = true; card.update(16); card.update(16);
  assert.deepEqual(opened, [4, 4]);
  able = false; card.update(16);
  assert.deepEqual(opened, [4, 4]);
});

const tall = () => {
  const target = fakeTarget(), P = pointers({ target });
  const card = createCard({ pointers: P, personAt: () => 4, lines: () => ({ card: LONG, mood: null }), action: { label: () => 'Hablar', can: () => true, run() {} } });
  target.down(1, 300, 200); target.up(1, 300, 200);
  return card;
};

test('a tall card with no room above or below goes beside them', () => {
  const card = tall();
  card.place(320, 180, 165);
  const { box } = paint(card);
  assert.ok(box.x0 >= 320 + 16 || box.x1 <= 320 - 16 || box.y1 <= 165, `over them: ${JSON.stringify(box)}`);
});

test('beside them the card points at nobody and leaves the meter and the money in sight', () => {
  const card = tall();
  for (const at of [320, 400]) { // to their right, to their left
    card.place(at, 180, 165);
    const { outline, box } = paint(card);
    assert.equal(outline.length, 5, `a beak at ${at}`);
    assert.ok(box.x0 >= 172 || box.y0 >= 28, `over the meter at ${at}: ${box.x0}, ${box.y0}`);
  }
});

test('Kino, who has come up to them, is not under the card either: it goes to the side he is not on', () => {
  for (const info of [{ ...CARD, day: '' }, LONG]) for (const [dx, dy] of [[0, -34], [0, 34], [-36, 0], [36, 0], [-25, -25], [25, 25]]) for (const at of [320, 460, 180]) {
    const { card, tap } = make({ card: info });
    tap(400, 200);
    const x = at, y = 180 - dy, kx = x + dx, ky = 180; // he is in the middle of the picture
    card.place(x, y, y - 17, kx, ky);
    const { x0, x1, y0, y1 } = paint(card).box;
    for (const [who, px, py] of [['Kino', kx, ky], ['them', x, y]]) assert.ok(px + 10 <= x0 || px - 10 >= x1 || py + 15 <= y0 || py - 15 >= y1, `Kino at ${dx},${dy} of ${at}: over ${who}, ${x0}-${x1} ${y0}-${y1}`);
    assert.ok(x0 >= 0 && y0 >= 0 && x1 <= 640 && y1 <= 360);
  }
});

test('for the keys: the button under the lines, while it is there', () => {
  const target = fakeTarget(), P = pointers({ target }), run = [];
  const card = createCard({ pointers: P, personAt: () => 1, lines: () => ({ card: CARD, mood: null }), action: { label: () => 'Hi', can: () => true, run: (id) => run.push(id) } });
  assert.equal(card.act, null);
  target.down(1, 400, 200); card.update(16); target.up(1, 400, 200);
  card.place(400, 200, 180); paint(card);
  card.act.go();
  assert.deepEqual([run, card.id, card.act], [[1], -1, null]);
});

test('covers says whether a point is on the card, only while it is shown', () => {
  let visible = true;
  const { card, tap } = make({ visible: () => visible });
  assert.equal(card.covers(400, 100), false, 'closed');
  tap(400, 200);
  card.place(400, 200, 180);
  const { x0, y0, x1, y1 } = paint(card).box, mid = [(x0 + x1) / 2, (y0 + y1) / 2];
  assert.equal(card.covers(...mid), true);
  assert.equal(card.covers(x0 + 1, y0 + 1), true);
  assert.equal(card.covers(x1 + 2, mid[1]), false);
  assert.equal(card.covers(mid[0], y0 - 12), false);
  visible = false;
  assert.equal(card.covers(...mid), false, 'hidden');
  visible = true;
  card.hide();
  assert.equal(card.covers(...mid), false, 'gone');
});
