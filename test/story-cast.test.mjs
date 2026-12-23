import test from "node:test";
import assert from "node:assert/strict";
import { createStoryCast } from "../game/story-cast.mjs";

const AREA = { x: 0, y: 0, w: 1000, h: 1000 }, FAR = { x: 5000, y: 5000, w: 1000, h: 1000 };
// The streets and presence.summon as they answer: false in view unless `fresh`, or in somebody else's hands.
function world(target, people = []) {
  const w = { people, calls: [], inView: false, room: true, story: { target } };
  const citizens = {
    get count() { return people.length; }, at: (i) => people[i],
    held: (p) => !!p.held, inStreet: (p) => !!p.street,
    hold(p, by) { p.held = true; p.by = by; }, release(p) { p.held = false; p.by = null; },
  };
  const summon = (id, x, y, by, fresh) => {
    w.calls.push([id, x, y, by]);
    let p = people.find((q) => q.id === id);
    if (p?.held || (!p && (!w.room || (w.inView && !fresh)))) return false;
    if (!p) people.push(p = { id, x, y });
    citizens.hold(p, by);
    return true;
  };
  w.cast = createStoryCast({ citizens, summon, story: w.story });
  w.who = (id) => people.find((p) => p.id === id);
  return w;
}
const carlos = () => ({ id: 7, x: 500, y: 500, person: true });

test("not in the streets: they turn up at their spot once it is near, and stay", () => {
  const w = world(carlos());
  assert.equal(w.cast.update(16, FAR), null);
  assert.equal(w.calls.length, 0, "his spot is far: nobody is asked for");
  w.cast.update(16, AREA);
  assert.deepEqual(w.calls, [[7, 500, 500, "story"]]);
  assert.equal(w.cast.update(16, AREA), w.who(7));
  for (let i = 0; i < 100; i++) w.cast.update(16, AREA);
  assert.equal(w.calls.length, 1, "asked for once");
});

test("no room for them: tried again, not every frame", () => {
  const w = world(carlos());
  w.room = false;
  for (let i = 0; i < 63; i++) w.cast.update(16, AREA); // a second
  assert.ok(w.calls.length >= 3 && w.calls.length <= 5, `${w.calls.length} tries`);
  w.room = true;
  for (let i = 0; i < 20; i++) w.cast.update(16, AREA);
  assert.equal(w.who(7).by, "story");
});

test("reopened in front of them: there at once with the screen black, never out of nowhere", () => {
  const w = world(carlos());
  w.inView = true;
  w.cast.update(16, AREA);
  assert.equal(w.who(7), undefined);
  w.cast.update(16, AREA, true); // right after a refused try, too
  assert.equal(w.who(7).by, "story");
});

test("their spot stays in view: after three seconds they are there all the same, and leaving starts the count again", () => {
  const w = world(carlos());
  w.inView = true;
  const seconds = (n, area) => { for (let i = 0; i < n * 62.5; i++) w.cast.update(16, area); };
  seconds(2, AREA);
  seconds(1, FAR);
  seconds(2, AREA);
  assert.equal(w.who(7), undefined);
  seconds(2, AREA);
  assert.equal(w.who(7).by, "story");
});

test("in the streets already: they wait where they are, even far from their spot", () => {
  const p = { id: 7, x: 90, y: 80 }, w = world(carlos(), [p]);
  assert.equal(w.cast.update(16, FAR), p);
  assert.deepEqual([p.by, p.x, p.y], ["story", 90, 80]);
});

test("crossing the street, running away, after Kino or leaving: first they finish", () => {
  for (const busy of [{ street: true }, { scared: 900 }, { after: 900 }, { gone: true }]) {
    const p = { id: 7, x: 90, y: 80, ...busy }, w = world(carlos(), [p]);
    assert.equal(w.cast.update(16, AREA), p);
    assert.ok(!p.held);
    p.street = p.gone = false; p.scared = p.after = 0;
    w.cast.update(16, AREA);
    assert.equal(p.by, "story");
  }
});

test("in somebody else's hands: left alone", () => {
  for (const by of ["talk", "out", null]) {
    const p = { id: 7, x: 90, y: 80, held: true, by }, w = world(carlos(), [p]);
    assert.equal(w.cast.update(300, AREA), p);
    assert.deepEqual([p.held, p.by, w.calls.length], [true, by, 0]);
  }
});

test("their part is over: let go, once they are done talking", () => {
  const p = { id: 7, x: 90, y: 80 }, q = { id: 8, x: 60, y: 60, held: true, by: "police" }, w = world(carlos(), [p, q]);
  w.cast.update(16, AREA);
  p.by = "talk"; // the talk that ends their part
  w.story.target = { id: -1, x: 1, y: 1, person: false };
  assert.equal(w.cast.update(16, AREA), null);
  assert.equal(p.held, true);
  p.by = "story"; // talking.stop gives them back
  w.cast.update(16, AREA);
  assert.equal(p.held, false);
  assert.deepEqual([q.held, q.by], [true, "police"], "nobody else's");
  w.story.target = null;
  assert.equal(w.cast.update(16, AREA), null);
});
