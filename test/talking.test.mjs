// talking.mjs on stand-ins: who can be talked to, the box and when it closes. What is said is talk.test.mjs's.
import test from "node:test";
import assert from "node:assert/strict";
import { DOORWAY, POSE } from "../game/citizens.mjs";
import { createTalking, HELLO } from "../game/talking.mjs";
import { createScript } from "../game/script.mjs";
import { pointers } from "../game/kit/touch.mjs";
import { fakeCtx } from "./fake-2d.mjs";
import { stationScene } from "../game/stations.mjs";
import { standIn } from "../tools/settle_people.mjs";

const LONG = "Me preocupa que Jeronimo ya no me cuente las cosas, y eso que antes hablaba hasta por los codos, imaginese usted, todas las noches en la cocina hasta tarde.";
const OPTION = "¿Y cómo hago para que me cuente las cosas otra vez, así?";

function setup({ turns = {}, make: maker, voice = {} } = {}) {
  const listeners = {};
  const target = { addEventListener: (type, f) => (listeners[type] ??= []).push(f), removeEventListener() {} };
  const person = { id: 7, x: 30, y: 0, pose: 0, sink: 0, scared: 0, out: 0, after: 0, dir: 0, by: null, move: 0 };
  let held = false, street = false, rival = -1, released = 0;
  const other = { id: 8, x: 300, y: 0, pose: 0, sink: 0, scared: 0, out: 0, after: 0, by: null }; // fights nobody unless told
  const rivals = new Map();
  const citizens = { get count() { return 2; }, at: (i) => [person, other][i], held: () => held, inStreet: () => street,
    look: (...a) => looks.push(a), room: (x, y) => room(x, y), move(q, dx, dy) { q.x += dx; q.y += dy; }, hold(q, by) { held = true; q.curb = -1; q.by = by; }, release(q) { released++; held = false; q.by = null; } };
  const city = { citizens, fight: { foe: null, busy: false }, brawls: { against: (id) => (id === person.id ? rival : rivals.get(id) ?? -1) }, purse: { bending: false },
    people: { find: (id) => [person, other].find((q) => q.id === id) ?? null, who: () => ({ id: person.id, first: "Maritza", last: "Martínez Díaz", sex: "f", spouse }), gone: () => false, facts: (...a) => (asked.push(a), ""), here: () => null, home: () => house, money: {}, did: (q) => (did.push(q.id), null) },
    pets: { list: [] }, routines: { rides: () => rider }, ride: { busy: false }, transit: { stops: [] }, presence: { time: () => own, atStop: () => waits, atStation: () => trunk } };
  const kino = { x: 0, y: 0, alive: true }, health = { value: 100 }, did = [], looks = [], asked = [], prepared = [];
  let made = 0;
  let given = null, own = 0, room = () => true, spouse = null, waits = false, trunk = false, rider = false, house = { x: 0, y: 99999 };
  let talk, said = [], left = 0;
  const open = { state: "open", line: LONG, after: null, options: [0, 1, 2, 3].map(() => ({ text: OPTION })), mood: "happy", ...turns.open };
  const make = (o) => (made++, given = o, talk = {
    turn: null,
    prepare(hello) { prepared.push(hello); },
    open() { return (this.turn = open); },
    choose(n) { said.push(n); return (this.turn = { state: "thinking", said: OPTION, options: [] }); },
    leave() { left++; return (this.turn = { state: "over", line: null, options: [] }); },
  });
  let talked = [];
  const P = pointers({ target });
  const talking = createTalking({ pointers: P, city: () => city, kino, health, memory: { records: () => talked }, clock: { ms: 0 }, lang: "es", make: maker === undefined ? make : maker, ...voice });
  const stick = { dx: 0, dy: 0, strength: 0 };
  const run = (ms, step = 50) => { for (let i = 0; i < ms; i += step) talking.update(step, stick); };
  const texts = [];
  let measured = 0;
  const ctx = fakeCtx(7);
  ctx.fillText = (s, x, y) => texts.push({ s, x, y });
  ctx.measureText = (s) => (measured++, { width: s.length * 7 });
  const draw = (w = 640, h = 360) => { texts.length = 0; talking.draw(ctx, w, h); return texts.map((x) => x.s).join(" "); };
  const tap = (x, y) => { for (const type of ["pointerdown", "pointerup"]) for (const f of listeners[type] ?? []) f({ pointerId: 1, pointerType: "touch", clientX: x, clientY: y }); };
  return { P, talking, person, other, rivals, target, listeners, city, kino, get measured() { return measured; }, get released() { return released; }, health, stick, run, draw, tap, texts, said, get talk() { return talk; }, get left() { return left; },
    did, looks, asked, prepared, get made() { return made; }, set talked(v) { talked = v; }, get given() { return given; }, set own(v) { own = v; }, set spouse(v) { spouse = v; }, set waits(v) { waits = v; }, set trunk(v) { trunk = v; }, set rider(v) { rider = v; }, set house(v) { house = v; }, set room(v) { room = v; }, set held(v) { held = v; }, set street(v) { street = v; }, set rival(v) { rival = v; } };
}

test("who can be talked to: within 120, on their feet, calm, off the street and nobody's", () => {
  const s = setup(), { talking, person, city, kino } = s;
  assert.ok(talking.can(7));
  assert.ok(!talking.can(8), "too far");
  for (const [key, value] of [["x", 121], ["sink", 0.1], ["out", 1], ["scared", 1], ["after", 1], ["pose", POSE.DOWN], ["move", DOORWAY]]) {
    const was = person[key];
    person[key] = value;
    assert.ok(!talking.can(7), key);
    person[key] = was;
  }
  for (const [set, undo] of [[() => (s.held = true), () => (s.held = false)], [() => (s.street = true), () => (s.street = false)], [() => (s.rival = 3), () => (s.rival = -1)],
    [() => (city.fight.foe = {}), () => (city.fight.foe = null)], [() => (kino.alive = false), () => (kino.alive = true)],
    [() => (city.fight.busy = true), () => (city.fight.busy = false)], [() => (city.ride.busy = true), () => (city.ride.busy = false)], [() => (city.purse.bending = true), () => (city.purse.bending = false)],
    [() => (city.taking = { busy: true }), () => (city.taking = { busy: false })], // on his way into a car; at the wheel he is not `alive` for them
    [() => (city.cops = { rival: () => person }), () => (city.cops = { rival: () => null })]]) { // an officer at him (cops.mjs)
    set();
    assert.ok(!talking.can(7));
    undo();
  }
});

test("the talk is about the moment of their day they are living, which only presence.mjs knows; when it does not, about none", () => {
  for (const own of [5000, null]) {
    const s = setup();
    s.own = own;
    s.talking.start(7);
    const { ctx } = s.given;
    assert.deepEqual([ctx.at?.(), ctx.routines], own === null ? [undefined, undefined] : [own, s.city.routines]);
    ctx.cheer({ id: 7 }, 0);
    assert.ok(s.did.includes(7), "what they really did, not what they meant to");
  }
});

test("what is seen beside them is told as it is when he comes up to them: their dog, whom they are married to, the kerb", () => {
  const seen = (change = () => {}) => { const s = setup(); s.person.curb = -1; change(s); s.talking.start(7); return s.given.ctx.beside; };
  assert.deepEqual(seen(), { dog: false, mate: false, curb: false, stop: false, station: false, homeStation: false, trunk: false, rider: false });
  assert.equal(seen((s) => (s.waits = true)).stop, true);
  assert.deepEqual([seen((s) => (s.trunk = true)).trunk, seen((s) => (s.rider = true)).rider], [true, true]);
  assert.equal(seen((s) => s.city.transit.stops.push({ x: 400, y: 0 })).station, true);
  assert.equal(seen((s) => s.city.transit.stops.push({ x: 600, y: 0 })).station, false, "too far to be here");
  assert.equal(seen((s) => { s.city.transit.stops.push({ x: 9000, y: 0 }); s.house = { x: 8000, y: 0 }; }).homeStation, true, "a few streets from their home");
  assert.equal(seen((s) => { s.city.transit.stops.push({ x: 9000, y: 0 }); s.house = { x: 7000, y: 0 }; }).homeStation, false);
  assert.equal(seen((s) => (s.person.curb = 40)).curb, true, "asked before they are held, which makes them forget it");
  assert.equal(seen((s) => { s.spouse = 8; s.other.x = 60; }).mate, true);
  assert.equal(seen((s) => { s.spouse = 8; }).mate, false, "far off");
  assert.equal(seen((s) => { s.other.x = 60; }).mate, false, "somebody else");
  for (const [dog, is] of [[{ role: "own", owner: 7, x: 40, y: 0 }, true], [{ role: "own", owner: 7, x: 300, y: 0 }, false], [{ role: "own", owner: 8, x: 40, y: 0 }, false], [{ role: "cat", owner: 7, x: 40, y: 0 }, false]]) assert.equal(seen((s) => s.city.pets.list.push(dog)).dog, is);
});

test("whom he taps within reach stops to look at him, with the button there from the tap", () => {
  const s = setup();
  s.talking.call(8);
  assert.deepEqual(s.looks, [], "too far off to notice");
  s.talking.call(7);
  assert.deepEqual(s.looks.map(([q, x, y]) => [q.id, x, y]), [[7, 0, 0]]);
  assert.ok(s.looks[0][3] >= 3000);
  for (const x of [45, 60, 119]) { s.person.x = x; assert.ok(s.talking.can(7), `${x}`); }
  s.person.x = 121;
  assert.ok(!s.talking.can(7));
});

test("the talk is made ahead at the tap, once, and the button opens that one", () => {
  const s = setup();
  s.talking.call(7);
  s.talking.call(7);
  assert.deepEqual([s.made, s.prepared, s.person.by, s.talking.on], [1, [HELLO.es], null, false]);
  s.run(7900);
  const ahead = s.talk;
  s.talking.start(7);
  assert.deepEqual([s.made, s.talk === ahead, s.left, s.talking.on], [1, true, 0, true]);
});

test("a talk made ahead is left when somebody else is tapped or 8 s go by, and a new one is made", () => {
  for (const drop of [(s) => s.talking.call(8), (s) => s.run(8100)]) {
    const s = setup();
    s.talking.call(7);
    drop(s);
    assert.equal(s.left, 1);
    s.talking.start(7);
    assert.deepEqual([s.made, s.prepared.length, s.talking.on], [2, 2, true]);
  }
});

test("nothing is made ahead for a script", () => {
  const s = setup();
  s.talking.call(7, true);
  assert.deepEqual([s.made, s.looks.length], [0, 1]);
});

test("Kino says hello before their line, also to a script", () => {
  for (const script of [false, true]) {
    const heard = [], s = setup({ voice: { onSay: (text, who) => heard.push([who, text]) } });
    s.talking.start(7, script ? story(s).script : null);
    assert.deepEqual(heard, [["kino", HELLO.es], [7, script ? "Oiga." : LONG]]);
  }
});

test("a first line still being thought of: their name and the dots, and then the line", () => {
  const s = setup({ turns: { open: { state: "thinking", line: null, options: [] } } });
  s.talking.start(7);
  s.run(50);
  assert.match(s.draw(), /^MARITZA MARTÍNEZ ?$/);
  s.run(400);
  assert.match(s.draw(), /^MARITZA MARTÍNEZ \.{1,3}$/);
  s.tap(320, 340);
  s.talk.turn = { state: "over", line: "Buenas.", after: null, options: [] };
  s.run(500);
  assert.ok(s.draw().includes("Buenas."));
});

test("from further off they come up to him, if the way is free, and the talk goes on", () => {
  const s = setup();
  s.person.x = 100;
  s.talking.start(7);
  s.run(500);
  assert.ok(s.talking.on && s.person.x > 40 && s.person.x < 100, "on their way");
  s.run(1000);
  assert.deepEqual([Math.round(s.person.x), s.talking.on], [40, true]);
  s.person.x = 75;
  s.run(50);
  assert.ok(!s.talking.on, "apart again");
});

test("who cannot come stays where they are and is heard from there; walking away still ends it", () => {
  for (const [what, stuck] of Object.entries({ "no room on the way": (s) => (s.room = (x) => x < 60 || x > 70), "no room at the end": (s) => (s.room = (x) => x > 45), "sells at a stall": (s) => (s.person.range = 0.5) })) {
    const s = setup();
    s.person.x = 100;
    stuck(s);
    s.talking.start(7);
    s.run(1500);
    assert.deepEqual([s.person.x, s.talking.on], [100, true], what);
    s.kino.x = -30;
    s.run(50);
    assert.ok(!s.talking.on, what);
  }
  const s = setup(), { script } = story(s);
  s.person.x = 100;
  s.talking.start(7, script);
  s.run(1500);
  assert.deepEqual([s.person.x, s.talking.on], [100, true], "held by the story");
});

test("a stranger's name is on the box once they have said it, and stays", () => {
  const s = setup({ turns: { open: { state: "open", line: "Buenas.", options: [{ text: OPTION }] } } });
  s.talking.start(7);
  s.talk.trust = 0;
  s.talking.stop();
  s.talking.call(7);
  s.talk.trust = 0;
  s.talking.start(7);
  s.run(100);
  assert.ok(s.draw().includes("DESCONOCIDA") && !/maritza/i.test(s.draw()));
  s.talk.turn = { state: "open", line: "Me llamo Maritza.", options: [] };
  s.run(100);
  assert.ok(s.draw().includes("MARITZA MARTÍNEZ"));
  s.talk.turn = { state: "open", line: "Pues sí.", options: [] };
  s.run(100);
  assert.ok(s.draw().includes("MARITZA MARTÍNEZ"));
});

test("whoever Kino knows, a trust of 1, the story's and a script have their name at once", () => {
  const box = (trust, change = () => {}, script = false) => {
    const s = setup({ turns: { open: { line: "Buenas." } } });
    change(s);
    if (!script) { s.talking.call(7); s.talk.trust = trust; }
    s.talking.start(7, script ? story(s).script : null);
    s.run(100);
    return s.draw();
  };
  assert.ok(box(0).includes("DESCONOCIDA") && !/maritza|martínez/i.test(box(0)));
  assert.ok(box(1).includes("MARITZA MARTÍNEZ"));
  assert.ok(box(0, (s) => (s.talked = [{ what: "talked", by: "kino", n: 9, at: 0 }])).includes("MARITZA MARTÍNEZ"), "known by the card, however angry");
  assert.ok(box(0, undefined, true).includes("MARITZA MARTÍNEZ"));
});

test("who is on top of him takes a step back, on to free pavement; who sells at a stall stays", () => {
  const gap = (s) => Math.hypot(s.person.x - s.kino.x, s.person.y - s.kino.y);
  for (const [x, y, free, to] of [[6, 2, () => true, [28, 2]], [-1, 9, () => true, [-1, 28]], [6, 2, (tx) => tx < 0, [-28, 2]], [0, 0, () => true, [28, 0]], [6, 2, () => false, [6, 2]]]) {
    const s = setup();
    s.room = free;
    s.person.x = x; s.person.y = y;
    s.talking.start(7);
    s.run(50);
    assert.ok(gap(s) < 20, "in one jump");
    s.run(1500);
    assert.deepEqual([Math.round(s.person.x), Math.round(s.person.y)], to);
    assert.ok(s.talking.on);
  }
  const s = setup();
  s.person.x = 6; s.person.range = 0.5;
  s.talking.start(7);
  s.run(1500);
  assert.equal(s.person.x, 6);
});

test("the picture is held between the two of them", () => {
  const s = setup();
  s.kino.y = 0; s.person.y = 30;
  assert.equal(s.talking.middle, 0);
  s.talking.start(7);
  assert.equal(s.talking.middle, 15);
});

test("both stand face to face, and it closes by itself when something happens", () => {
  const happenings = {
    "Kino hurt": (s) => (s.health.value = 90),
    "a fight": (s) => (s.city.fight.foe = {}),
    "a brawl of theirs": (s) => (s.rival = 3),
    "a brawl beside them": (s) => { s.other.x = 100; s.rivals.set(8, 9); },
    "Kino throws a blow": (s) => (s.city.fight.busy = true),
    "Kino bends to take": (s) => (s.city.purse.bending = true),
    "somebody else takes them": (s) => (s.person.by = "brawl"),
    "they are moved apart": (s) => (s.person.x = 200),
    "they are gone": (s) => (s.person.id = 9),
    "the page is hidden": (s) => s.talking.stop(),
  };
  for (const [what, happen] of Object.entries(happenings)) {
    const s = setup();
    s.talking.start(7);
    assert.ok(s.talking.on, what);
    assert.equal(s.person.by, "talk");
    s.run(200);
    assert.deepEqual([s.person.dir, s.talking.dir], [6, 2], "looking at each other");
    happen(s);
    s.run(50);
    assert.ok(!s.talking.on, what);
    assert.equal(s.left, 1, what);
  }
});

test("a pull of the stick leaves, once it has been let go", () => {
  const s = setup();
  s.stick.strength = 1; // still walking up to them
  s.talking.start(7);
  s.run(200);
  assert.ok(s.talking.on);
  s.stick.strength = 0; s.run(100);
  s.stick.strength = 1; s.run(50);
  assert.ok(!s.talking.on);
  assert.equal(s.person.by, null, "let go of them");
});

test("the line is typed, a tap completes it, and four thumb-sized options hold all their words", () => {
  for (const [w, h] of [[640, 360], [800, 360], [360, 640]]) {
    const s = setup();
    s.talking.start(7);
    s.run(100);
    assert.ok(s.draw(w, h).includes("MARITZA MARTÍNEZ"));
    assert.ok(!s.draw(w, h).includes("tarde."), "all at once");
    assert.equal(s.talking.buttons.length, 0);
    s.tap(w / 2, h - 100);
    s.run(300);
    const all = s.draw(w, h);
    assert.ok(all.includes(LONG), "nothing is cut");
    assert.equal(all.split(OPTION).length - 1, 4);
    assert.equal(s.talking.buttons.length, 4);
    for (const b of s.talking.buttons) assert.ok(b.h >= 44 && b.w >= 150 && b.x >= 0 && b.y >= 0 && b.x + b.w <= w && b.y + b.h <= h, `${w}x${h} ${JSON.stringify(b)}`);
    assert.ok(s.talking.lift > 0.1 && s.talking.lift < 0.4, `${s.talking.lift}`);
    const [first, second] = s.talking.buttons;
    assert.ok(second.x >= first.x + first.w || second.y >= first.y + first.h, "one on top of another");
    s.tap(second.x + 5, second.y + 5);
    assert.deepEqual(s.said, [1]);
  }
});

test("three dots only when the answer takes a while, the sign over who speaks", () => {
  const s = setup();
  s.talking.start(7);
  s.run(100);
  assert.deepEqual(s.talking.sign, { x: 30, y: 0 }, "they speak");
  s.tap(300, 300); s.run(5000);
  assert.equal(s.talking.sign, null);
  s.draw(); s.tap(s.talking.buttons[0].x + 5, s.talking.buttons[0].y + 5);
  s.run(200);
  assert.doesNotMatch(s.draw(), /(^| )\.{1,3}( |$)/, "no blink");
  s.run(200);
  assert.match(s.draw(), /(^| )\.{1,3}( |$)/);
  assert.deepEqual(s.talking.sign, { x: 0, y: 0 }, "Kino has said it");
});

test("when they go, the second line follows and it closes", () => {
  const s = setup({ turns: { open: { state: "over", line: "Bueno.", after: "Me voy, que entro a las dos.", options: [] } } });
  s.talking.start(7);
  s.run(500);
  assert.ok(s.draw().includes("Bueno."));
  s.run(3000);
  assert.ok(s.draw().includes("a las dos."));
  s.run(5000);
  assert.ok(!s.talking.on);
});

test("a brawl far from them goes on without closing it", () => {
  const s = setup();
  s.talking.start(7);
  s.rivals.set(8, 9);
  s.run(200);
  assert.ok(s.talking.on);
});

test("taken by somebody else is not released", () => {
  const s = setup();
  s.talking.start(7);
  s.person.by = "brawl";
  s.run(50);
  assert.ok(!s.talking.on);
  assert.equal(s.released, 0);
});

test("the tap that completes the line takes no option, and the box keeps its finger", () => {
  const s = setup(), claimed = [];
  s.talking.start(7);
  s.P.onDown((q) => claimed.push(!!q.claimed));
  s.run(100);
  s.tap(300, 200); // outside the box: the stick may have it
  s.draw();
  const [b] = s.talking.buttons;
  s.tap(b.x + 5, b.y + 5);
  assert.deepEqual(s.said, [], "an option taken with the line's tap");
  s.run(300);
  s.tap(b.x + 5, b.y + 5);
  assert.deepEqual(s.said, [0]);
  assert.equal(claimed.at(-1), true, "the box did not claim");
});

test("a word without end stays inside the box", () => {
  const word = "a".repeat(200);
  const s = setup({ turns: { open: { line: word, options: [{ text: "b".repeat(60) }] } } });
  s.talking.start(7);
  s.tap(5, 5);
  s.run(10000);
  s.draw(360, 640);
  for (const { s: said } of s.texts) assert.ok(said.length * 7 <= 348, `${said.length} characters in one line`);
  assert.equal(s.texts.map((x) => x.s).join("").replace(/[^a]/g, "").length >= 200, true, "cut");
});

test("repainted only when it changes, and the words are wrapped once", () => {
  const s = setup();
  assert.ok(!s.talking.dirty);
  s.talking.start(7);
  assert.ok(s.talking.dirty);
  s.draw();
  assert.ok(!s.talking.dirty);
  s.run(100);
  assert.ok(s.talking.dirty, "the line grows");
  s.tap(5, 5);
  s.draw();
  const measured = s.measured;
  assert.ok(s.measured > 0);
  s.run(1000);
  assert.ok(!s.talking.dirty, "nothing moves");
  s.draw();
  assert.equal(s.measured, measured, "wrapped again");
  s.talking.stop();
  assert.ok(s.talking.dirty, "the box has to be cleared");
});

test("the words are loaded behind: no button until they are there", async () => {
  const s = setup({ make: null });
  assert.ok(!s.talking.can(7));
  await s.talking.load();
  assert.ok(s.talking.can(7));
});

// A written conversation of two lines; ends: what onEnd was told.
function story(s) {
  const ends = [];
  s.held = true; s.person.by = "story";
  return { ends, script: createScript({ lines: [{ es: "Oiga.", en: "Hey." }, { es: "Chao.", en: "Bye." }], lang: "es", onEnd: (i) => ends.push(i) }) };
}

test("a script opens with whom the story holds, before the words are loaded, and hands them back", () => {
  const s = setup({ make: null }), { script, ends } = story(s);
  assert.ok(!s.talking.can(7), "not for a chat");
  assert.ok(s.talking.can(7, true));
  s.talking.start(7, script);
  assert.ok(s.talking.on);
  assert.equal(s.given, null);
  s.run(200);
  assert.ok(s.talking.on);
  assert.ok(s.draw().includes("MARITZA MARTÍNEZ"));
  assert.ok(s.draw().includes("Oi"));
  s.tap(5, 5); s.run(300); s.draw();
  s.tap(s.talking.buttons[0].x + 5, s.talking.buttons[0].y + 5);
  assert.deepEqual(ends, [-1]);
  s.run(10000);
  assert.ok(!s.talking.on);
  assert.deepEqual([s.person.by, s.released], ["story", 0]);
});

test("a script is not stopped by their being scared or after Kino", () => {
  for (const key of ["scared", "after"]) {
    const s = setup(), { script } = story(s);
    s.person[key] = 1;
    s.talking.start(7, script);
    s.run(200);
    assert.ok(s.talking.on, key);
  }
});

test("a script does not open with somebody down, in the street, held by others or out of reach", () => {
  for (const [what, change] of Object.entries({
    down: (s) => (s.person.pose = POSE.DOWN), water: (s) => (s.person.sink = 0.1), doorway: (s) => (s.person.move = DOORWAY), out: (s) => (s.person.out = 1),
    brawl: (s) => (s.rival = 3), street: (s) => (s.street = true), others: (s) => (s.person.by = null), far: (s) => (s.person.x = 121), busy: (s) => (s.city.ride.busy = true),
  })) {
    const s = setup(), { script } = story(s);
    change(s);
    assert.ok(!s.talking.can(7, true), what);
    s.talking.start(7, script);
    assert.ok(!s.talking.on, what);
  }
});

test("leaving a script before its end delivers nothing and they stay the story's", () => {
  for (const [what, leave] of Object.entries({ "walking off": (s) => { s.stick.strength = 0; s.run(50); s.stick.strength = 1; }, "a blow": (s) => (s.health.value = 90) })) {
    const s = setup(), { script, ends } = story(s);
    s.talking.start(7, script);
    s.run(100);
    assert.ok(s.talking.on, what);
    leave(s);
    s.run(50);
    assert.ok(!s.talking.on, what);
    script.choose(0); script.choose(0);
    assert.deepEqual([ends, s.person.by, s.released], [[], "story", 0], what);
  }
});

test("after a script a chat is as before: scared stops it, and they are released", () => {
  const s = setup(), { script } = story(s);
  s.talking.start(7, script);
  assert.ok(s.talking.on);
  s.talking.stop();
  s.held = false; s.person.by = null;
  s.talking.start(7);
  s.run(50);
  s.person.scared = 1;
  s.run(50);
  assert.deepEqual([s.talking.on, s.person.by, s.released], [false, null, 1]);
});

test("nobody is left, nor steps back, under a station's roof, where they are not seen", () => {
  const settle = (x, y, roof) => { const s = setup(); s.city.hides = roof; s.person.x = x; s.person.y = y; s.talking.start(7); s.run(3000); return [Math.round(s.person.x), Math.round(s.person.y)]; };
  assert.deepEqual(settle(6, 2, (x, y) => y > 0), [6, -28], "on top of him: to the side that is seen");
  assert.deepEqual(settle(40, 20, (x, y) => y > 10), [40, -28], "already under it, however far off");
  assert.deepEqual(settle(6, 2, (x, y) => Math.hypot(x, y) > 20), [6, 2], "seen where they are and nowhere else: they stay");
  assert.deepEqual(settle(6, 2, () => true), [28, 2], "not seen anyway: a step back all the same");
});

test("a stop on Avenida Caracas: under its roof they are not seen, further up the platform they are", () => {
  const { hides } = stationScene([{ type: "station", name: "Caracas - Calle 16", x: 7072, y: 3520, w: 192, h: 32, properties: { sign: "CL 16", road: "s" } }], standIn, { tile: 32 });
  assert.deepEqual([3504, 3528, 3536, 3545, 3560, 3568].map((y) => hides(7100, y)), [false, false, true, true, true, false]);
  assert.ok(!hides(7040, 3545), "beside it");
});

test("what is heard of a talk: each line, the option Kino picks, the after line; a skip and a close hush it", () => {
  const heard = [], s = setup({ voice: { onSay: (text, who) => heard.push([who, text]), onHush: (id) => heard.push(["hush", id]) },
    turns: { open: { options: [{ text: OPTION }] } } });
  s.talking.start(7);
  assert.deepEqual(heard.splice(0), [["kino", HELLO.es], [7, LONG]]);
  s.draw();
  s.tap(320, 340); // the line completed: hushed at once
  assert.deepEqual(heard.splice(0), [["hush", 7]]);
  s.run(300); s.draw();
  const b = s.talking.buttons[0];
  s.tap(b.x + 5, b.y + 5);
  assert.deepEqual(heard.splice(0), [["hush", 7], ["kino", OPTION]]);
  s.run(3000);
  assert.deepEqual(heard, [], "nothing sounds while they think");
  s.talk.turn = { state: "over", line: "Vea pues.", after: "Chao.", options: [] };
  s.run(100);
  assert.deepEqual(heard.splice(0), [[7, "Vea pues."]]);
  s.run(2400);
  assert.deepEqual(heard, [], "a long line is not cut");
  s.run(300);
  assert.deepEqual(heard.splice(0), [[7, "Chao."]]);
  s.talking.stop();
  assert.deepEqual(heard, [["hush", 7]]);
});

test("a line that is over waits for its voice before it goes on or closes, 6 s more at most", () => {
  for (const [after, due] of [[null, 3500], ["Chao.", 2500]]) {
    for (const [voice, waits] of [[Infinity, 6000], [due + 1000, 1000], [0, 0]]) {
      let ms = 0;
      const heard = [], s = setup({ voice: { speaking: (id) => id === 7 && ms < voice, onSay: (text, who) => who === 7 && heard.push(text) }, turns: { open: { state: "over", line: "Vea pues.", after, options: [] } } });
      s.talking.start(7);
      const moved = () => (after ? heard.length > 1 : !s.talking.on);
      while (!moved() && ms < 20000) { ms += 50; s.run(50); }
      assert.ok(Math.abs(ms - (due + waits + 150)) <= 200, `${after} ${voice}: ${ms}`); // 150: the line appearing
    }
  }
});

test("from further off too, who is under a roof is brought to where they are seen, and no walk ends under one", () => {
  const from100 = (roof, stuck = () => {}, script = false) => {
    const s = setup();
    s.city.hides = roof;
    s.person.x = 100;
    stuck(s);
    s.talking.start(7, script ? story(s).script : null);
    s.run(2500);
    assert.ok(s.talking.on);
    return [Math.round(s.person.x), Math.round(s.person.y)];
  };
  const blocked = (s) => (s.room = (x) => x < 60 || x > 70);
  assert.deepEqual(from100((x) => x > 80), [40, 0], "they come up, out from under it");
  assert.deepEqual(from100((x, y) => x > 80 && y > -10, blocked), [100, -28], "they cannot: aside, where they are seen");
  assert.deepEqual(from100((x) => x < 50), [100, 0], "seen where they are, and not where they would end: they stay");
  assert.deepEqual(from100(() => true), [100, 0], "nowhere to be seen");
  assert.deepEqual(from100((x, y) => y > -10, blocked), [100, -28]);
  assert.deepEqual(from100((x) => x > 80, undefined, true), [100, 0], "held by the story");
});

test("the story's people have their name on the box, a mission or not", () => {
  const s = setup({ voice: { named: (id) => id === 7 }, turns: { open: { line: "Buenas." } } });
  s.talking.call(7);
  s.talk.trust = 0;
  s.talking.start(7);
  s.run(100);
  assert.ok(s.draw().includes("MARITZA MARTÍNEZ"));
});

test("a talk made ahead does not outlive what happens next", () => {
  for (const [what, happen] of Object.entries({
    "an arrest or a new game": (s) => s.talking.stop(),
    "they run off scared": (s) => { s.person.scared = 1; s.run(50); s.person.scared = 0; },
  })) {
    const s = setup();
    s.talking.call(7);
    happen(s);
    assert.equal(s.left, 1, what);
    s.talking.start(7);
    assert.deepEqual([s.made, s.talking.on], [2, true], what);
  }
});

test("something noted about them since the tap: a new talk is made", () => {
  const s = setup();
  s.talked = [{ what: "talked", by: "kino", n: 1, at: 0 }];
  s.talking.call(7);
  s.talked = [{ what: "hit", by: "kino", n: 1, at: 500 }, { what: "talked", by: "kino", n: 1, at: 0 }];
  s.talking.start(7);
  assert.deepEqual([s.made, s.left, s.talking.on], [2, 1, true]);
});

test("tapped as a neighbour, then the mission's before the press: the script plays and the talk made ahead is left", () => {
  const s = setup();
  s.talking.call(7);
  const { script } = story(s);
  s.talking.start(7, script);
  s.run(200);
  assert.deepEqual([s.made, s.left, s.talking.on], [1, 1, true]);
  assert.ok(s.draw().includes("Oi"));
});

test("for the keys: -1 completes the line, a number takes that option and no other", () => {
  const s = setup();
  s.talking.start(7);
  s.talking.key(2); // before the options show: the line in full, nothing taken
  s.run(400); s.draw();
  assert.deepEqual(s.said, []);
  s.talking.key(s.talking.buttons.length); // there is no such option
  assert.equal(s.talking.on, true);
  s.talking.key(2);
  assert.deepEqual(s.said, [2]);
});

test("the one that ends the talk is told by its kind, not its place: a small square apart, with no words", () => {
  const options = [{ text: "Nos vemos.", kind: "bye" }, { text: "¿Qué tal?", kind: "ask" }, { text: "¿Y la casa?", kind: "ask" }];
  const s = setup({ turns: { open: { line: "Buenas.", options } } });
  s.talking.start(7);
  s.tap(5, 5);
  s.run(400);
  const said = s.draw(767, 361);
  assert.ok(said.includes("¿Qué tal?") && !said.includes("Nos vemos"));
  const [bye, one, two] = s.talking.buttons;
  assert.deepEqual([bye.w, bye.h], [44, 44]);
  assert.ok(one.y === two.y && one.w === two.w && bye.x >= two.x + two.w && one.x < two.x, "in one row, the door last");
  s.talking.key(0);
  assert.deepEqual(s.said, [0], "the keys go by the number of the option");
});

test("a filled heart beats for a moment, and only repaints meanwhile; not with reduced motion", () => {
  for (const [still, beats] of [[false, true], [true, false]]) {
    const s = setup({ voice: { still: () => still }, turns: { open: { line: "Buenas.", options: [{ text: OPTION }] } } });
    s.talking.call(7);
    s.talk.trust = 0;
    s.talking.start(7);
    s.run(1000);
    s.draw();
    s.talk.trust = 1;
    s.run(50);
    assert.ok(s.talking.dirty, "the heart fills");
    s.draw();
    s.run(50);
    assert.equal(s.talking.dirty, beats);
    s.run(600); s.draw(); s.run(200);
    assert.ok(!s.talking.dirty, "still again");
  }
});

test("a stranger's box: a name not yet said is not on it, in either language", () => {
  for (const [lang, name] of [["es", "DESCONOCIDA"], ["en", "STRANGER"]]) {
    globalThis.kino = { device: { lang } };
    const s = setup({ voice: { lang }, turns: { open: { line: "Buenas.", options: [{ text: "..." }] } } });
    s.talking.call(7);
    s.talk.trust = 0;
    s.talking.start(7);
    s.run(500);
    assert.equal(s.draw(), `${name} Buenas. ...`);
    delete globalThis.kino;
  }
});
