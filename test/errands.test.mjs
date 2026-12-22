// citizens.mjs with people who have something to do: a way, a place to stay about, a door, somebody beside them. Small streets drawn in text.
import test from "node:test";
import assert from "node:assert/strict";
import { DOORWAY, KIND, OUT_MS, POSE, createCitizens } from "../game/citizens.mjs";
import { dirIndex } from "../game/walker.mjs";
import { createWays } from "../game/ways.mjs";

const { SOLID, ROAD, WALK, CROSS } = KIND, FAR = { x: -9000, y: -9000, vx: 0, vy: 0, running: false }, NOWHERE = { x: -500, y: -500, w: 1, h: 1 };
// rows of "#" wall, "w" sidewalk, "." road, "X" crosswalk.
function streets(rows, opts = {}) {
  const cols = rows[0].length, kinds = Uint8Array.from(rows.join(""), (ch) => ({ "#": SOLID, ".": ROAD, w: WALK, X: CROSS })[ch]), area = { x: 0, y: 0, w: cols * 32, h: rows.length * 32 };
  const ways = createWays({ cols, rows: rows.length, kinds }), citizens = createCitizens({ cols, rows: rows.length, kinds, next: ways.nextCell, fills: () => false, ...opts });
  const at = (c, r) => ({ x: c * 32 + 16, y: r * 32 + 16 }), cell = (p) => `${Math.floor(p.x / 32)},${Math.floor(p.y / 32)}`, kindOf = (p) => kinds[Math.floor(p.y / 32) * cols + Math.floor(p.x / 32)];
  const put = (id, c, r) => { const p = citizens.come(id, at(c, r).x, at(c, r).y); assert.ok(p, `no room for ${id}`); return p; };
  const send = (p, c, r) => citizens.send(p, ways.wayBetween(p, at(c, r), 1));
  const run = (ms, each = () => {}) => { for (let t = 0; t < ms; t += 20) { citizens.update(20, FAR, area, NOWHERE); if (each(t) === true) return t; } return -1; };
  return { citizens, ways, area, at, cell, kindOf, put, send, run, kinds, cols };
}
const straight = ["##########", "wwwwwwwwww", "##########"];
const crossing = ["wwwwww", "..XX..", "..XX..", "wwwwww"];

test("whoever has a way walks it to its end, straight on and without a rest", () => {
  const { put, send, run, cell } = streets(straight), p = put(1, 0, 1), seen = new Set();
  send(p, 9, 1);
  const t = run(20000, () => { seen.add(cell(p)); return p.there; });
  assert.ok(t > 0 && t < 9 * 32 / p.pace * 1000 + 700, `${t} ms`);
  assert.deepEqual([...seen], Array.from({ length: 10 }, (_, c) => `${c},1`));
});

test("over a street only when it is safe, however long that takes; after 20 s they give it up and say which", () => {
  let safe = false;
  const { put, send, run, kindOf, cols } = streets(crossing, { mayCross: () => safe }), p = put(1, 2, 0);
  send(p, 2, 3);
  run(19000, () => { assert.equal(kindOf(p), WALK); });
  assert.ok(p.curb >= 0 && !p.lost);
  safe = true;
  assert.ok(run(5000, () => p.there) > 0);
  const other = streets(crossing, { mayCross: () => false }), q = other.put(1, 2, 0);
  other.send(q, 2, 3);
  assert.ok(other.run(21500, () => q.lost) > 19000);
  assert.equal(q.refused, cols + 2);
  other.run(4000, () => { assert.equal(other.kindOf(q), WALK, "over a street that was not safe"); });
  assert.notEqual(other.cell(q), "2,0", "stands there still");
});

test("two who meet on a sidewalk one cell wide change places and go on; nobody shares a cell for good", () => {
  const { put, send, run } = streets(straight), p = put(1, 0, 1), q = put(2, 9, 1);
  send(p, 9, 1); send(q, 0, 1);
  assert.ok(run(20000, () => p.there && q.there) > 0, "one of them never got there");
});

test("behind somebody who waits to go the same way they wait too, and do not change places with them for ever", () => {
  let safe = false;
  const { put, send, run, cell } = streets(["##w###", "##w###", "wwwwww", "..XX..", "..XX..", "wwwwww"], { mayCross: () => safe }), p = put(1, 2, 2), q = put(2, 2, 1);
  send(p, 2, 5); send(q, 2, 5);
  run(3000);
  let swaps = 0, last = cell(p);
  run(12000, () => { if (cell(p) !== last) { swaps++; last = cell(p); } });
  assert.equal(swaps, 0);
  safe = true;
  assert.ok(run(20000, () => p.there) > 0);
});

test("where somebody waits to cross, the other lane of the crosswalk serves", () => {
  let safe = false;
  const { put, send, run, kindOf } = streets(["wwwwww", "..XX..", "..XX..", "wwwwww"], { mayCross: () => safe }), p = put(1, 2, 0), q = put(2, 3, 0);
  send(p, 2, 3); send(q, 2, 3);
  run(3000);
  assert.ok(p.curb >= 0 && q.curb >= 0 && p.curb !== q.curb, `${p.curb} ${q.curb}`);
  safe = true;
  let both = false;
  run(3000, () => { both ||= kindOf(p) === CROSS && kindOf(q) === CROSS; });
  assert.ok(both);
});

test("two who jumped into one cell of an alley do not shut it: both lines get through, and so do they", () => {
  const { citizens, put, send, run } = streets(["##################", "wwwwwwwwwwwwwwwwww", "##################"]), row = (from, id) => [0, 1, 2, 3, 4, 5, 6].map((k) => put(id + k, from + k, 1));
  // The first of each line in the cell between them, as a dodge leaves them, and the lines close behind.
  const a = put(20, 8, 1), b = put(21, 16, 1), east = [...row(1, 1), a], west = [b, ...row(9, 11)], all = [...east, ...west];
  citizens.hold(b); b.x = 8 * 32 + 16; citizens.release(b);
  for (const p of east) send(p, 17, 1);
  for (const p of west) send(p, 0, 1);
  const got = new Set(), to = new Map(all.map((p) => [p, east.includes(p) ? 17 : 0]));
  const t = run(60000, () => {
    for (const [p, c] of to) {
      if (p.there) { got.add(p.id); to.delete(p); citizens.leave(p); } else if (p.lost && !(p.roam > 0) && p.move === 0) send(p, c, 1); // as presence.mjs does
    }
    return to.size === 0;
  });
  assert.ok(t > 0, `${got.size} of 16 got there`);
});

test("past whoever lies in the way: round them where there is room, else they walk about and then need another way", () => {
  const wide = streets(["##########", "wwwwwwwwww", "wwwwwwwwww", "##########"]), p = wide.put(1, 0, 1), down = wide.put(2, 4, 1);
  wide.citizens.knockOut(down);
  wide.send(p, 9, 1);
  assert.ok(wide.run(15000, () => p.there) > 0, "never got round");
  const narrow = streets(straight), q = narrow.put(1, 0, 1), out = narrow.put(2, 4, 1);
  narrow.citizens.knockOut(out);
  narrow.send(q, 9, 1);
  assert.ok(narrow.run(15000, () => q.lost) > 0);
  const from = narrow.cell(q);
  narrow.run(3000);
  assert.notEqual(narrow.cell(q), from, "stands behind them");
  assert.notEqual(narrow.cell(q), narrow.cell(out));
});

test("whoever ran into a cell with others steps out of it before going on, at a kerb too", () => {
  const { citizens, put, send, run, cell } = streets(["wwwwww", "wwwwww", "..XX..", "..XX..", "wwwwww"], { mayCross: () => false }), all = [0, 1, 2, 3].map((k) => put(k + 1, k, 0));
  for (const p of all) { citizens.hold(p); p.x = 80 + p.ox; p.y = 48 + p.oy; citizens.release(p); send(p, 2, 4); }
  run(4000);
  assert.equal(new Set(all.map(cell)).size, 4, all.map(cell).join(" "));
});

test("whoever stays about a place keeps near it, at rest most of the time but not on a doorstep", () => {
  const { citizens, put, at, run, cell } = streets(straight), p = put(1, 5, 1), still = {};
  citizens.doorstep(at(5, 1).x, at(5, 1).y);
  citizens.keep(p, at(5, 1).x, at(5, 1).y, 2, 1);
  run(120000, () => { const c = Math.floor(p.x / 32); assert.ok(c >= 3 && c <= 7, cell(p)); if (p.move === 0 && p.wait > 0) still[c] = (still[c] ?? 0) + 20; });
  const all = Object.values(still).reduce((a, b) => a + b, 0);
  assert.ok(all > 60000 && !(still[5] > 500), JSON.stringify(still));
});

test("driven off they come nearer again, and never further", () => {
  const { citizens, put, at, run } = streets(straight), p = put(1, 0, 1);
  citizens.keep(p, at(7, 1).x, at(7, 1).y, 1, 2);
  let most = 0;
  run(60000, () => { const c = Math.floor(p.x / 32); assert.ok(c >= most - 0 || most >= 6, `${c} after ${most}`); most = Math.max(most, c); });
  assert.ok(most >= 6);
});

test("out of a door: from behind the wall, only onto free sidewalk, and nobody's to touch until they are out", () => {
  const { citizens, at, put, run, kindOf } = streets(straight), inside = { x: at(4, 1).x, y: 2 }, first = put(9, 4, 1);
  assert.equal(citizens.come(1, at(4, 1).x, at(4, 1).y, inside), null, "onto somebody");
  citizens.leave(first);
  run(20);
  const p = citizens.come(1, at(4, 1).x, at(4, 1).y, inside);
  assert.deepEqual([p.move, kindOf(p), p.y], [DOORWAY, SOLID, 2]);
  assert.equal(citizens.come(2, at(4, 1).x, at(4, 1).y), null, "their cell is given away");
  citizens.hold(p); citizens.knockOut(p); citizens.flee(p, 0, 0, 1000);
  assert.deepEqual([p.move, p.pose, p.energy, p.scared], [DOORWAY, POSE.NONE, 100, 0]);
  assert.equal(citizens.nearest(p.x, p.y, 40), null);
  assert.ok(run(3000, () => p.move !== DOORWAY) > 0);
  assert.equal(kindOf(p), WALK);
  assert.equal(citizens.nearest(p.x, p.y, 40), p);
});

test("in by a door: standing on the sidewalk and with nothing else on; then they are gone, and may come again", () => {
  const { citizens, at, put, run, kindOf } = streets(straight), p = put(1, 4, 1);
  citizens.flee(p, 0, 0, 500);
  assert.equal(citizens.goIn(p, at(4, 1).x, 2), false, "while running away");
  run(1200);
  citizens.halt(p);
  run(1500);
  assert.equal(citizens.goIn(p, p.x, 2), true);
  let where = null;
  assert.ok(run(3000, () => { if (p.id === 1) where = kindOf(p); return p.id !== 1; }) > 0);
  assert.deepEqual([where, citizens.count], [SOLID, 0]);
  assert.ok(citizens.come(1, at(4, 1).x, at(4, 1).y));
});

// How far apart two walk, over the way: [side by side, one behind the other, further].
function walked(rows, from, to, side) {
  const s = streets(rows), p = s.put(1, ...from), q = s.put(2, ...side), n = [0, 0, 0];
  s.citizens.pair(q, p);
  s.send(p, ...to); s.send(q, ...to);
  s.run(12000, (t) => { if (t > 1500 && !p.there) n[Math.abs(p.x - q.x) < 32 && Math.abs(p.y - q.y) > 16 ? 0 : Math.hypot(p.x - q.x, p.y - q.y) < 60 ? 1 : 2]++; return p.there; });
  return n.map((v) => v / n.reduce((a, b) => a + b));
}
test("two together: side by side where there is room, one behind the other where not", () => {
  const wide = walked(["##############", "wwwwwwwwwwwwww", "wwwwwwwwwwwwww", "##############"], [1, 1], [13, 1], [1, 2]);
  assert.ok(wide[0] > 0.7, wide.join());
  const narrow = walked(["##############", "wwwwwwwwwwwwww", "##############"], [1, 1], [13, 1], [0, 1]);
  assert.ok(narrow[1] > 0.9, narrow.join());
  // From behind to their side, as soon as there is some; and over the street by the other lane, at the same time.
  const late = walked(["##############", "wwwwwwwwwwwwww", "wwwwwwwwwwwwww", "##############"], [1, 1], [13, 1], [0, 1]);
  assert.ok(late[0] > 0.3, late.join());
  const s = streets(["wwwwwwwwww", "....XX....", "....XX....", "wwwwwwwwww"]), p = s.put(1, 4, 0), q = s.put(2, 5, 0), over = [0, 0];
  s.citizens.pair(q, p);
  s.send(p, 4, 3); s.send(q, 4, 3);
  s.run(6000, () => { if (s.kindOf(p) === CROSS) over[0]++; if (s.kindOf(p) === CROSS && s.kindOf(q) === CROSS) over[1]++; });
  assert.ok(over[1] > over[0] * 0.7, over.join());
});

test("the first of two waits when the other is left behind, but not for ever", () => {
  const { citizens, put, send, run } = streets(["################", "wwwwwwwwwwwwwwww", "################"]), p = put(1, 5, 1), q = put(2, 0, 1);
  citizens.pair(q, p);
  send(p, 15, 1); send(q, 15, 1);
  run(1500);
  assert.ok(p.x < 32 * 7, "goes on alone");
  assert.ok(run(20000, () => p.there) > 0);
  assert.ok(q.x > 32 * 12);
  citizens.pair(q, null);
  assert.deepEqual([p.mate, q.mate, p.leads], [null, null, false]);
});

test("Kino talks with one of two: the other waits near them, off the crosswalk, looking at them; then on together", () => {
  for (const first of [true, false]) {
    const { citizens, put, send, run, kindOf } = streets(["################", "wwwwwwwwwwwwwwww", "wwwwwwwwwwwwwwww", "################"]), p = put(1, 1, 1), q = put(2, 1, 2), [one, other] = first ? [p, q] : [q, p];
    citizens.pair(q, p);
    send(p, 15, 1); send(q, 15, 2);
    run(2000);
    citizens.hold(one, "talk");
    run(1500);
    const { x, y } = other;
    run(40000);
    assert.deepEqual([other.x, other.y, other.phase], [x, y, 0], "walks on without them");
    assert.ok(Math.hypot(one.x - x, one.y - y) < 80, "too far off");
    assert.equal(other.dir, dirIndex(one.x - x, one.y - y));
    citizens.release(one);
    assert.ok(run(25000, () => p.there && q.x > 32 * 14) > 0, "never went on");
  }
  // Where a crosswalk begins they would be in everybody's way: a step off it, and not over it, however safe it gets.
  for (const [first, off] of [["wwwwwwwwww", true], ["##########", false]]) {
    let safe = false;
    const s = streets([first, "wwwwwwwwww", "....XX....", "....XX....", "wwwwwwwwww"], { mayCross: () => safe }), p = s.put(1, 3, 1), q = s.put(2, 4, 1), over = (a) => s.cell(a)[2] === "4";
    s.citizens.pair(q, p);
    s.send(p, 8, 4); s.send(q, 8, 4);
    assert.ok(s.run(5000, () => p.curb >= 0 || q.curb >= 0) >= 0, "neither gets to the kerb");
    const [one, other] = p.curb >= 0 ? [q, p] : [p, q];
    s.citizens.hold(one, "talk");
    safe = true;
    s.run(20000);
    assert.ok(!over(other) && s.kindOf(other) === WALK && other.move === 0);
    assert.equal(["4,1", "5,1"].includes(s.cell(other)), !off, s.cell(other));
    s.citizens.release(one);
    assert.ok(s.run(20000, () => over(p) && over(q)) > 0, "never crossed");
  }
  // Two on patrol have no way, only a place to stay about.
  const g = streets(Array.from({ length: 9 }, () => "wwwwwwwwwwww")), a = g.put(1, 5, 4), b = g.put(2, 6, 4);
  g.citizens.pair(b, a);
  g.citizens.keep(a, a.x, a.y, 5, 8); g.citizens.keep(b, a.x, a.y, 5, 8);
  g.citizens.hold(b, "talk");
  g.run(1500);
  const { x, y } = a;
  g.run(20000);
  assert.deepEqual([a.x, a.y], [x, y]);
});

test("over the limit whoever is out of view leaves, but not who talks with Kino nor whom they are with", () => {
  const { citizens, put, run } = streets(Array.from({ length: 6 }, () => "wwwwwwwwwwwwwwwwwwwwwwww")), all = [];
  for (let i = 0; i < 24; i++) all.push(put(i + 1, 1 + 2 * (i % 12), i < 12 ? 1 : 4));
  const [one, other] = all.slice(-2); // the first that would go
  citizens.pair(other, one);
  citizens.hold(one, "talk");
  citizens.limit = 16;
  run(100);
  assert.equal(citizens.count, 16);
  assert.deepEqual([one.id, other.id], [23, 24], "gone in the middle of a talk");
});

test("a cell is free for whoever stands in it alone", () => {
  const { citizens, put, at } = streets(straight), p = put(1, 2, 1), { x, y } = at(2, 1);
  put(2, 4, 1);
  assert.deepEqual([citizens.room(x, y), citizens.room(x, y, p), citizens.room(at(4, 1).x, y, p), citizens.room(at(3, 1).x, y, p), citizens.room(x, y - 32, p)], [false, true, false, true, false]);
});

test("only the neighbours that may fill the streets do", () => {
  const asked = [], { citizens, area } = streets(Array.from({ length: 8 }, () => "wwwwwwww"), { perSector: 3, fills: (id) => (asked.push(id), id === 1) });
  citizens.fill(area);
  assert.deepEqual([asked, citizens.count], [[0, 1, 2], citizens.count]);
  for (let i = 0; i < citizens.count; i++) assert.equal(citizens.at(i).id, 1);
});

test("whoever is out cold and left behind lies there still when somebody comes back in time", () => {
  const { citizens, put, area } = streets(straight), p = put(1, 4, 1), away = { x: 5000, y: 5000, w: 10, h: 10 };
  citizens.knockOut(p);
  citizens.update(1000, FAR, area, NOWHERE);
  const { x, y } = p;
  citizens.update(20, FAR, away, NOWHERE);
  assert.equal(citizens.count, 0);
  assert.equal(citizens.come(1, x, y), null, "on their feet");
  citizens.update(5000, FAR, area, NOWHERE);
  const q = citizens.back(1);
  assert.deepEqual([q.id, q.x, q.y, q.pose, q.energy, citizens.held(q)], [1, x, y, POSE.DOWN, 0, true]);
  assert.ok(Math.abs(q.out - (OUT_MS - 5200)) < 1000, `${q.out}`);
  for (let t = 0; t < OUT_MS; t += 100) citizens.update(100, FAR, area, NOWHERE);
  assert.ok(!citizens.held(q) && q.energy > 0);
  assert.equal(citizens.back(2), null);
});

test("nobody rests where a crosswalk begins, nor waits there for whom they are with", () => {
  const { citizens, put, at, send, run, cell } = streets(["wwwwwwww", "...XX...", "...XX...", "wwwwwwww"], { mayCross: () => false }), p = put(1, 4, 0), still = new Set();
  citizens.keep(p, at(4, 0).x, at(4, 0).y, 2, 1);
  run(120000, () => { if (p.move === 0 && p.wait > 400) still.add(cell(p)); });
  assert.ok(still.size > 1 && !still.has("3,0") && !still.has("4,0"), [...still].join(" "));
  const s = streets(["wwwwwwwwwwww", ".......XX...", ".......XX...", "wwwwwwwwwwww"]), a = s.put(1, 4, 0), b = s.put(2, 0, 0), waits = new Set();
  s.citizens.pair(b, a);
  s.send(a, 11, 0); s.send(b, 11, 0);
  s.citizens.hold(b);
  s.run(14000, () => { if (a.alone > 0 && a.move === 0 && !a.there) waits.add(s.cell(a)); });
  assert.ok(waits.size > 0 && !waits.has("7,0") && !waits.has("8,0"), [...waits].join(" "));
});

test("on their way they go through an alley where two are already, and change places at its mouth", () => {
  const { citizens, put, at, send, run } = streets(["www######www", "wwwwwwwwwwww", "www######www"]), a = put(1, 5, 1), b = put(2, 6, 1), p = put(3, 0, 1), q = put(4, 11, 1);
  for (const o of [a, b]) citizens.keep(o, at(5, 1).x, at(5, 1).y, 2, 1);
  send(p, 11, 1); send(q, 0, 1);
  assert.ok(run(30000, () => p.there && q.there) > 0, "held up at the alley");
});

test("two who are real change places at the edge of the area too", () => {
  const { citizens, put, send } = streets(["wwwwwwwwww", "##########"]), p = put(1, 2, 0), q = put(2, 6, 0), low = { x: 0, y: 0, w: 320, h: 28 }; // their row is not wholly inside
  send(p, 9, 0); send(q, 0, 0);
  let t = 0;
  const done = (o, id) => o.there || o.id !== id; // or out of the area while passing
  for (; t < 15000 && !(done(p, 1) && done(q, 2)); t += 20) citizens.update(20, FAR, low, NOWHERE);
  assert.ok(t < 15000, "face to face for good");
});

test("looking for another way they do not wander over a street", () => {
  let asked = 0;
  const { put, send, run, kindOf } = streets(["wwwwww", "..XX..", "..XX..", "wwwwww"], { mayCross: () => (asked++, asked > 70) }), p = put(1, 2, 0);
  send(p, 2, 3);
  assert.ok(run(23000, () => p.roam > 0) > 0);
  assert.ok(run(9000, () => { if (p.roam > 0) assert.equal(kindOf(p), WALK); return !(p.roam > 0); }) > 0);
});
