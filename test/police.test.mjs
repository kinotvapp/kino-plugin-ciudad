import test from "node:test";
import assert from "node:assert/strict";
import { KIND, POSE, createCitizens } from "../game/citizens.mjs";
import { createFight } from "../game/fight.mjs";
import { createMoney } from "../game/money.mjs";
import { createMemory } from "../game/memory.mjs";
import { describe } from "../game/describe.mjs";
import { createPolice, crookedOf, CATCH, FINE, PULL, RUN_SPEED, POLICE_PACE, FIGHT, GRAVE, HEARD_MS, FIGHTERS, LULL_MS, FELL_CELLS } from "../game/police.mjs";

const TILE = 32, DAY = 1_440_000, COLS = 328;
// Blocks of 4 x 4 houses, a sidewalk around each, streets two cells wide.
const bandOf = (i) => { const m = i % 8; return m < 2 ? 0 : m === 2 || m === 7 ? 1 : 2; };
const KINDS = Uint8Array.from({ length: COLS * COLS }, (_, i) => {
  const c = bandOf(i % COLS), r = bandOf(Math.floor(i / COLS));
  return !c || !r ? KIND.ROAD : c === 1 || r === 1 ? KIND.WALK : KIND.SOLID;
});
const at = (c, r) => ({ x: (c + 0.5) * TILE, y: (r + 0.5) * TILE });
const OFFICERS = [1, 2, 3, 4, 5, 6];
const START = 36 * DAY / 100;

function world({ seed = 1, dt = 100, posts = [at(34, 50), at(36, 50), at(50, 34), at(50, 36), at(18, 34), at(34, 18)], kino = at(34, 34), stop, kinds = KINDS } = {}) {
  const citizens = createCitizens({ cols: COLS, rows: COLS, kinds, perSector: 0, max: 64, seed });
  const clock = { ms: 9 * 60000, skipTo(to) { if (to > this.ms) this.ms = to; } };
  const person = (id) => ({ id, lives: { stratum: 3 }, job: {} });
  const money = createMoney({ storage: { get: async () => null, set: async () => {} }, now: () => clock.ms, start: 200000, person });
  const w = { citizens, clock, money, person, told: [], appeared: [], says: 0 };
  w.kino = { x: kino.x, y: kino.y, vx: 0, vy: 0, running: false, alive: true, hurt: false, dir: 0 };
  w.view = { x: 0, y: 0, w: 640, h: 360 };
  w.area = { x: 0, y: 0, w: 896, h: 616 };
  w.margin = 128;
  w.look = () => { w.view.x = w.kino.x - 320; w.view.y = w.kino.y - 180; Object.assign(w.area, { x: w.view.x - w.margin, y: w.view.y - w.margin, w: 640 + 2 * w.margin, h: 360 + 2 * w.margin }); };
  w.look();
  w.seeing = () => true;
  const see = (a, b) => {
    if (w.through) return true;
    const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.ceil(d / 16);
    for (let i = 1; i < n; i++) if (citizens.kindAt(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n) === KIND.SOLID) return false;
    return w.seeing(a, b);
  };
  w.find = (id) => { for (let i = 0; i < citizens.count; i++) if (citizens.at(i).id === id) return citizens.at(i); return null; };
  w.officers = OFFICERS.slice(0, posts.length);
  const officers = () => w.officers.map((id, i) => { const p = w.stale ? null : w.find(id); return { id, x: p?.x ?? posts[i].x, y: p?.y ?? posts[i].y, partner: OFFICERS[i ^ 1], place: null }; });
  w.patrol = false; // a police car that sees
  // w.again(n): the same streets with police who remember nothing, on another seed (a world is slow to build).
  w.again = (n) => (w.police = createPolice({ officers, citizens, see, seed: n, money, patrolSees: () => w.patrol, station: at(10, 7), stop: stop ?? ((p) => w.fight?.foe === p && w.fight.reset()), tell: (what, p, by) => w.told.push([what, p.id, by]) }));
  w.again(seed);
  // Puts somebody in the streets: a neighbour, or an officer on his beat.
  w.put = (id, spot, stand = 0) => { const p = citizens.arrive(id, spot.x, spot.y); assert.ok(p, `${id} could not be put`); if (stand) p.wait = stand; return p; };
  const env = { kino: w.kino, clock, view: w.view, cars: [] };
  w.env = env;
  w.step = () => {
    w.look();
    clock.ms += dt;
    citizens.update(dt, w.kino, w.area, w.view);
    w.police.update(dt, env);
    if (w.police.say) w.says++;
  };
  w.run = (ms, until) => {
    for (let t = 0; t < ms; t += dt) { w.step(); if (until?.()) return t + dt; }
    return until ? Infinity : ms;
  };
  w.hit = (p) => w.police.report({ what: "blow", p });
  w.mine = () => { const out = []; for (let i = 0; i < citizens.count; i++) if (citizens.at(i).by === "police") out.push(citizens.at(i)); return out; };
  // Kino walks or runs along the sidewalks.
  w.walker = (speed, rng = seed * 7919 + 1) => {
    let goal = null, last = -1;
    const dice = () => (rng = (rng * 48271) % 2147483647);
    return () => {
      const k = w.kino, c = Math.floor(k.x / TILE), r = Math.floor(k.y / TILE);
      if (!goal || Math.hypot(goal.x - k.x, goal.y - k.y) < speed * dt / 1000 + 1 || Math.hypot(goal.x - k.x, goal.y - k.y) > 2 * TILE) {
        const ways = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dc, dr], d) => ({ d, c: c + dc, r: r + dr })).filter((n) => n.c > 0 && n.r > 0 && n.c < COLS - 1 && n.r < COLS - 1 && KINDS[n.r * COLS + n.c] !== KIND.SOLID);
        const on = ways.find((n) => n.d === last);
        const way = on && dice() % 100 < 80 ? on : ways[dice() % ways.length];
        last = way.d; goal = at(way.c, way.r);
      }
      const dx = goal.x - k.x, dy = goal.y - k.y, d = Math.hypot(dx, dy) || 1, step = Math.min(d, speed * dt / 1000);
      k.x += dx / d * step; k.y += dy / d * step; k.vx = dx / d * speed; k.vy = dy / d * speed;
    };
  };
  return w;
}

const see = (w, to) => {
  const d = Math.hypot(to.x - w.kino.x, to.y - w.kino.y), n = Math.ceil(d / 16);
  for (let i = 1; i < n; i++) if (w.citizens.kindAt(w.kino.x + (to.x - w.kino.x) * i / n, w.kino.y + (to.y - w.kino.y) * i / n) === KIND.SOLID) return false;
  return true;
};

// The fight without cops.mjs: once somebody has had `fights` for 400 ms he is on the ground; true once they have caught him, and he is himself
// again. It fails if they have him without that (the 10 s of standing still).
function beaten(w) {
  let since = null;
  return () => {
    if (w.police.state === "caught") {
      assert.ok(!w.kino.alive, "caught without a fight");
      w.kino.alive = true;
      return true;
    }
    if (w.police.crew.some((m) => m.fights)) since ??= w.clock.ms;
    if (since !== null && w.clock.ms - since >= 400) w.kino.alive = false;
    return false;
  };
}

// Somebody beside Kino who is hit, and an officer a few cells up the same street.
function seen(o = {}) {
  const w = world(o);
  w.victim = w.put(900, at(34, 34), 60000);
  w.cop = w.put(1, at(34, 39), 60000);
  w.run(100);
  return w;
}

// A fight that goes on under an officer's eyes: a blow, and another 3,1 s later, when he steps in.
const fought = (w, p) => { w.hit(p); w.run(3100); w.hit(p); };

// Somebody else than the one beside him: two different people hit are two stars.
const other = (w) => ({ id: 901, x: w.kino.x, y: w.kino.y });
// A robbery that somebody calls in: the first seed whose draw does.
const calledIn = (w, p) => { for (let n = 1; n <= 40 && w.police.state !== "coming"; n++) { w.again(n); w.police.report({ what: "robbed", p }); } };

test("an officer who sees a fight go on comes, shouting; a player who stands is beaten and caught", () => {
  const w = seen();
  assert.equal(w.police.state, "calm");
  fought(w, w.victim);
  assert.equal(w.police.state, "chase");
  assert.equal(w.police.heat, 1);
  w.step();
  assert.deepEqual(w.police.say, { es: "¡Alto!", en: "Stop!" });
  assert.equal(w.cop.by, "police");
  const took = w.run(20000, beaten(w));
  assert.ok(took < 10000, `${took} ms`);
  const offer = w.police.offer;
  assert.ok(OFFICERS.includes(offer.officer));
  assert.equal(offer.crooked, crookedOf(offer.officer, 1));
  assert.deepEqual([offer.price, offer.canPay], [40000, true]); // 20 % of 200.000
  assert.ok(Math.hypot(w.find(offer.officer).x - w.kino.x, w.find(offer.officer).y - w.kino.y) <= CATCH.near);
});

test("beside him and on his feet he is never caught, hurt or not; once on the ground he is", () => {
  const w = seen();
  fought(w, w.victim);
  w.kino.hurt = true;
  w.run(20000);
  assert.equal(w.police.state, "chase");
  w.kino.hurt = false;
  w.run(5000);
  assert.equal(w.police.state, "chase");
  assert.ok(w.run(2000, beaten(w)) >= 400);
  assert.equal(w.police.state, "caught");
});

test("defending himself is no offence, and nobody who was not offended against is after him", () => {
  const w = seen();
  w.police.report({ what: "attack", p: w.victim });
  fought(w, w.victim);
  w.run(30000);
  assert.deepEqual([w.police.state, w.police.heat, w.mine().length], ["calm", 0, 0]);
});

test("an attack after Kino hit them does not undo it", () => {
  const w = seen();
  fought(w, w.victim);
  w.police.report({ what: "attack", p: w.victim });
  assert.equal(w.police.heat, 1);
});

test("nobody sees it: nothing happens", () => {
  const w = world({ posts: [at(10, 10)] });
  const victim = w.put(900, at(34, 34));
  victim.pose = POSE.DOWN; victim.energy = 0;
  w.citizens.knockOut(victim);
  w.police.report({ what: "robbed", p: victim });
  w.run(30000);
  assert.deepEqual([w.police.state, w.police.heat], ["calm", 0]);
});

test("a neighbour calls: a pair comes 30 to 60 s later, from out of view", () => {
  let called = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const w = world({ seed, posts: [at(10, 10), at(12, 10)] });
    const victim = w.put(900 + seed, at(34, 34), 90000);
    w.run(100);
    w.hit(victim);
    if (w.police.state === "calm") continue;
    called++;
    assert.equal(w.police.state, "coming");
    let came = 0;
    for (let t = 100; t <= 65000 && !came; t += 100) {
      w.step();
      const mine = w.mine();
      if (mine.length) {
        came = t;
        for (const p of mine) assert.ok(p.x < w.view.x || p.x > w.view.x + w.view.w || p.y < w.view.y || p.y > w.view.y + w.view.h, "popped up in view");
        assert.equal(mine.length, 2);
      }
    }
    assert.ok(came >= 30000 && came <= 60200, `${came} ms`);
    assert.notEqual(w.run(30000, beaten(w)), Infinity, "they never got to him");
  }
  assert.ok(called >= 4, `${called} of 40 called`);
});

test("about three in four do not call over a fight", () => {
  let called = 0;
  const w = world({ posts: [at(10, 10)] });
  const victim = w.put(1000, at(34, 34), 900000);
  w.run(100);
  for (let seed = 1; seed <= 200; seed++) {
    w.again(seed);
    w.hit(victim);
    if (w.police.state === "coming") called++;
  }
  assert.ok(called > 30 && called < 70, `${called} of 200`);
});

test("heat: one for a blow, two for two people in a minute or a robbery, three for an officer; two officers, up to four", () => {
  const w = seen();
  w.kino.hurt = true; // not caught meanwhile
  fought(w, w.victim);
  assert.equal(w.police.heat, 1);
  w.hit(w.victim);
  assert.equal(w.police.heat, 1, "the same one again");
  w.hit(other(w));
  assert.equal(w.police.heat, 2);
  w.run(2000);
  assert.ok(w.mine().length <= 2);
  assert.ok(w.police.untouchable(1) && w.police.untouchable(6) && !w.police.untouchable(900));
  w.hit(w.cop);
  assert.equal(w.police.heat, 3);
  w.run(200);
  assert.equal(w.mine().length, 4);
  const r = seen();
  r.police.report({ what: "robbed", p: r.victim });
  assert.equal(r.police.heat, 2);
});

test("far away they look around, give up and let everybody go; the heat falls a step a game hour", () => {
  const w = seen();
  fought(w, w.victim);
  w.hit(other(w));
  w.run(500);
  w.margin = 3000; // nobody dropped with the streets left behind
  Object.assign(w.kino, at(66, 66));
  w.run(3000);
  assert.equal(w.police.state, "chase");
  w.run(2000);
  assert.deepEqual([w.police.state, w.mine().length, w.police.heat], ["calm", 0, 2]);
  w.run(61000);
  assert.equal(w.police.heat, 1);
  w.run(61000);
  assert.equal(w.police.heat, 0);
});

test("10 s out of sight of all of them ends the chase", () => {
  const w = seen();
  fought(w, w.victim);
  w.run(100);
  w.seeing = () => false;
  w.kino.hurt = true;
  assert.equal(w.police.state, "chase");
  w.run(9000);
  assert.equal(w.police.state, "chase");
  w.run(6000);
  assert.equal(w.police.state, "calm");
});

test("whoever takes an officer from them ends it cleanly, caught or not", () => {
  const w = seen();
  fought(w, w.victim);
  w.officers = [1];
  w.step();
  w.citizens.hold(w.cop); // run over
  w.run(200);
  assert.equal(w.cop.by, null);
  assert.deepEqual([w.police.state, w.police.crew.length], ["chase", 0]); // he was seen a moment ago: the next is on his way
  w.run(15000);
  assert.equal(w.police.state, "calm");
  const c = seen();
  fought(c, c.victim);
  c.run(20000, beaten(c));
  for (const p of c.mine()) c.citizens.hold(p);
  c.step();
  assert.notEqual(c.police.state, "caught");
  assert.equal(c.police.offer, null);
});

test("both officers lost at once while he is caught, whichever of them caught him: it ends", () => {
  for (const near of [0, 1]) {
    const w = world();
    w.victim = w.put(900, at(34, 34), 60000);
    w.put(OFFICERS[near], at(34, 37), 60000);
    w.put(OFFICERS[1 - near], at(34, 41), 60000);
    w.run(100);
    fought(w, w.victim);
    w.run(2000, () => w.police.state === "chase");
    const [p, q] = [near, 1 - near].map((i) => w.find(OFFICERS[i])); // they change places on the way: the other one gets there first
    [p.x, p.y, q.x, q.y] = [q.x, q.y, p.x, p.y];
    w.run(20000, beaten(w));
    assert.equal(w.police.offer?.officer, q.id);
    assert.equal(w.mine().length, 2);
    for (const p of w.mine()) w.citizens.hold(p); // a car over both
    w.step();
    assert.deepEqual([w.police.state, w.police.offer, w.mine().length], ["calm", null, 0]);
  }
});

test("Kino switched off or under water: it is over", () => {
  const w = seen();
  fought(w, w.victim);
  w.kino.alive = false;
  w.kino.wet = true;
  w.step();
  assert.deepEqual([w.police.state, w.mine().length], ["calm", 0]);
});

// Caught with an officer of the given kind.
function caught(crooked, o = {}) {
  for (let seed = 1; seed < 40; seed++) {
    const w = seen({ seed, ...o });
    if (crookedOf(1, seed) !== crooked) continue;
    w.officers = [1];
    o.before?.(w);
    fought(w, w.victim);
    w.run(20000, beaten(w));
    assert.equal(w.police.state, "caught");
    return w;
  }
  assert.fail("no such officer");
}

const total = (w, ids) => w.money.wallet.balance + ids.reduce((sum, id) => sum + w.money.savings(w.person(id)), 0);

test("the crooked one takes the money and lets him go; both remember it, and who saw it", () => {
  const w = caught(true), before = total(w, [1]);
  const r = w.police.answer("pay");
  assert.deepEqual(r, { free: true, officer: 1, paid: 40000 });
  assert.equal(total(w, [1]), before);
  assert.equal(w.money.wallet.balance, 160000);
  assert.deepEqual([w.police.state, w.police.heat, w.mine().length, w.police.offer], ["calm", 0, 0, null]);
  assert.deepEqual(w.told.filter(([what]) => what.includes("brib")).map(([what, id]) => `${what} ${id}`).sort(), ["bribed 900", "took_bribe 1"]);
});

test("the price: a share by what he did, at least $ 5.000, and who has not enough goes to the station", () => {
  const poor = caught(true, { before: (w) => w.money.wallet.pay(196000, "x") });
  assert.deepEqual([poor.police.offer.price, poor.police.offer.canPay], [5000, false]);
  assert.ok(poor.police.answer("pay").station);
  assert.equal(poor.money.wallet.balance, 4000);
});

test("the honest one is offended by money and takes him; the station is at 7:00 of the next day", () => {
  const w = caught(false);
  const r = w.police.answer("offer");
  assert.equal(r.offended, true);
  assert.deepEqual(r.station, { until: DAY + 7 * 60000, x: at(10, 7).x, y: at(10, 7).y, returned: [] });
  assert.equal(w.money.wallet.balance, 200000);
  assert.deepEqual([w.police.state, w.police.heat, w.mine().length], ["calm", 0, 0]);
  assert.ok(w.told.some(([what, id]) => what === "arrested" && id === 900), "the victim hears of it");
});

test("what he robbed that day goes back at the station, and the city has the same money", () => {
  let before = 0, took = 0;
  const w = caught(false, {
    before: (w) => {
      before = total(w, [1, 900, 901]);
      took = w.money.rob(w.person(900)) + w.money.rob(w.person(901));
      w.police.report({ what: "robbed", p: w.victim });
    },
  });
  const { station } = w.police.answer("go");
  assert.equal(station.returned.reduce((sum, r) => sum + r.amount, 0), took);
  assert.equal(total(w, [1, 900, 901]), before);
  assert.equal(w.money.wallet.balance, 200000);
  assert.equal(w.money.robbed(900), null);
});

test("the angry one who came for him is taken away out of view and kept until 7:00", () => {
  const w = seen();
  w.police.report({ what: "attack", p: w.victim });
  assert.equal(w.police.state, "calm");
  let held = false, gone = false;
  for (let t = 0; t < 40000 && !gone; t += 100) {
    w.step();
    held ||= w.victim.by === "police";
    gone = w.find(900) === null;
    if (gone) assert.ok(w.victim.x < w.view.x || w.victim.x > w.view.x + w.view.w || w.victim.y < w.view.y || w.victim.y > w.view.y + w.view.h, "vanished in view");
  }
  assert.ok(held && gone);
  assert.ok(w.police.detained(900));
  assert.equal(w.mine().length, 0);
  assert.equal(w.citizens.arrive(900, at(34, 34).x, at(34, 34).y), null);
  w.clock.ms = DAY + 7 * 60000;
  w.step();
  assert.ok(!w.police.detained(900));
});

test("fight: a blow to an officer is stopped; no energy lost, no foe, and the police hear of it", () => {
  const citizens = createCitizens({ cols: COLS, rows: COLS, kinds: KINDS, perSector: 0, seed: 1 }), told = [];
  const fight = createFight({ citizens, hitKino: () => true, untouchable: (id) => id === 1, tell: (what, p) => told.push([what, p.id]) });
  const cop = citizens.arrive(1, at(34, 34).x, at(34, 34).y);
  cop.wait = 9000;
  const kino = { x: cop.x, y: cop.y + 20, vx: 0, vy: 0, running: false, alive: true, dir: 4 };
  for (let n = 0; n < 6; n++) {
    fight.punch();
    for (let t = 0; t < 500; t += 20) fight.update(20, kino);
  }
  assert.deepEqual([cop.energy, cop.pose, fight.foe], [100, POSE.NONE, null]);
  assert.equal(told.filter(([what]) => what === "hit").length, 6);
});

test("an hour of play: one end to every chase, nobody held for ever, one state at a time, no money made or lost", () => {
  const rates = { walk: [0, 0, 0], run: [0, 0] };
  for (const dt of [16.7, 33, 100]) for (const seed of [1, 2, 3]) {
    const w = world({ dt, seed, kino: at(162, 162), posts: [at(162, 178), at(164, 178), at(178, 162), at(178, 164), at(146, 162), at(162, 146)] }), running = seed !== 1, speed = running ? RUN_SPEED : 60, walk = w.walker(speed);
    w.money.wallet.earn(1000000, "x");
    let down = 0, brawl = null, since = -1, started = 0, ended = 0, sightAt = -1, found = false, last = "calm";
    for (let t = 0; t < 3600000 / (dt < 30 ? 4 : 1); t += dt) {
      if (w.police.state === "caught") {
        const whom = 1000 + started, round = [...OFFICERS, ...Array.from({ length: started + 1 }, (_, i) => 1000 + i)], before = total(w, round);
        w.money.rob(w.person(whom));
        const r = w.police.answer(w.police.offer.crooked ? "pay" : "go");
        assert.equal(total(w, round), before);
        assert.ok(r.free || r.station);
        if (!r.free) w.clock.ms = r.station.until;
        w.kino.alive = true; down = 0;
      } else if (w.kino.alive) walk();
      // Every second until somebody is after him: an officer steps in once it has gone on for 3 s.
      if (brawl && (brawl.ms += dt) >= 1000) { brawl.ms -= 1000; w.hit(brawl.p); if (w.police.state !== "calm" && w.police.state !== "coming" || (brawl.left -= 1) <= 0) brawl = null; }
      if (w.police.state === "calm" && t % 40000 < dt) {
        // A blow with an officer in sight, a few cells off, away from the edge of this small city.
        if (Math.hypot(w.kino.x - at(162, 162).x, w.kino.y - at(162, 162).y) > 1600) Object.assign(w.kino, at(162, 162));
        const c = Math.floor(w.kino.x / TILE), r = Math.floor(w.kino.y / TILE);
        let victim = w.find(900);
        if (!victim || Math.hypot(victim.x - w.kino.x, victim.y - w.kino.y) > 100) {
          w.citizens.hold(victim ?? (victim = w.citizens.arrive(900, w.kino.x, w.kino.y)) ?? {});
          if (victim) { victim.x = w.kino.x; victim.y = w.kino.y; w.citizens.release(victim); }
        }
        // An officer 3 to 8 cells off in the same street.
        const cop = w.find(1) ?? (() => {
          const n = 3 + (started * 5 + seed) % 6;
          for (const [dc, dr] of [[n, 0], [-n, 0], [0, n], [0, -n]]) if (KINDS[(r + dr) * COLS + c + dc] === KIND.WALK && see(w, at(c + dc, r + dr))) return w.citizens.arrive(1, at(c + dc, r + dr).x, at(c + dc, r + dr).y);
        })();
        if (victim && cop) brawl = { p: victim, ms: 1000, left: 5 };
      }
      w.step();
      // Without cops.mjs: fought for 400 ms he is on the ground.
      if (w.police.state === "chase") { if (w.police.crew.some((m) => m.fights) && (down += dt) >= 400) w.kino.alive = false; }
      else if (w.police.state !== "caught") { down = 0; w.kino.alive = true; }
      const s = w.police.state;
      assert.ok(["calm", "coming", "chase", "caught"].includes(s), s);
      if (s !== "calm" && since < 0) { since = t; started++; sightAt = -1; found = false; }
      if (s === "chase" && sightAt < 0) sightAt = t;
      // Called to where it happened, they may find nobody there: such a chase says nothing of who walks or runs from them.
      if (s === "chase") found ||= sightAt === t && last !== "coming" || w.police.crew.some((m) => Math.hypot(m.p.x - w.kino.x, m.p.y - w.kino.y) <= 9 * TILE && see(w, m.p));
      if (s === "caught" && last !== "caught" && sightAt >= 0) { const k = running ? "run" : "walk"; rates[k][0]++; rates[k][1]++; if (!running) rates.walk[2] = Math.max(rates.walk[2], t - sightAt); }
      if (s === "calm" && since >= 0) { ended++; if (last !== "caught" && found) rates[running ? "run" : "walk"][1]++; since = -1; }
      assert.ok(since < 0 || t - since < 60200 + 90000 + 4100, "a chase with no end");
      if (s === "calm") assert.ok(w.mine().length <= 1, "held while calm");
      last = s;
    }
    assert.ok(started > 3 && started - ended <= 1, `${started} ${ended}`);
  }
  const share = (k) => rates[k][0] / rates[k][1];
  console.log(`walking caught ${rates.walk[0]}/${rates.walk[1]}, slowest ${Math.round(rates.walk[2])} ms; running caught ${rates.run[0]}/${rates.run[1]} (escapes: police-map.test.mjs)`);
  assert.ok(share("walk") > 0.95 && rates.walk[2] < 20000);
  assert.ok(POLICE_PACE === 0.92);
});

test("calm costs nothing: nobody is asked for", () => {
  let asked = 0;
  const citizens = createCitizens({ cols: COLS, rows: COLS, kinds: KINDS, perSector: 0, seed: 1 });
  const police = createPolice({ officers: () => (asked++, []), citizens, see: () => true, seed: 1, money: {}, station: at(1, 1), tell: () => {} });
  const env = { kino: { x: 0, y: 0, alive: true }, clock: { ms: 0 }, view: { x: 0, y: 0, w: 1, h: 1 }, cars: [] };
  for (let i = 0; i < 1000; i++) police.update(16, env);
  assert.equal(asked, 0);
});

test("they do not step off the sidewalk in front of a moving car", () => {
  const w = world();
  const victim = w.put(900, at(34, 34), 90000);
  w.put(1, at(34, 31), 90000);
  w.officers = [1];
  w.kino.hurt = true;
  w.env.cars = [{ placed: true, speed: 100, x: at(34, 33).x, y: 33 * TILE, hx: 1, hy: 0, vehicle: { length: 40, width: 20 } }];
  w.run(100);
  fought(w, victim);
  const cop = w.find(1);
  w.run(3000);
  assert.equal(w.police.state, "chase");
  assert.ok(cop.y < 32 * TILE, `${cop.y} is in the street`);
  w.env.cars = [];
  w.run(3000);
  assert.ok(cop.y > 34 * TILE - 16, `${cop.y} never crossed`);
});

test("what they remember of the police is told in both languages", () => {
  const memory = createMemory({ storage: {}, now: () => 0 });
  memory.note(1, "arrested"); memory.note(1, "bribed");
  const told = (lang) => describe({ id: 1 }, { who: { first: "Ana", last: "Ruiz", sex: "f" }, memory }, lang).facts;
  for (const line of ["Supo que a Kino lo agarraron", "Vio que un policía le recibió plata a Kino"]) assert.ok(told("es").includes(line), line);
  for (const line of ["She heard Kino was caught", "She saw an officer take money from Kino"]) assert.ok(told("en").includes(line), line);
});

test("his victims hear of the arrest though they are long gone", () => {
  const w = caught(false, { before: (w) => w.police.report({ what: "robbed", p: { id: 950, x: at(34, 34).x, y: at(34, 34).y } }) });
  w.police.answer("go");
  assert.ok(w.told.some(([what, id]) => what === "arrested" && id === 950));
});

test("an officer somebody else holds is left to them", () => {
  const w = seen();
  w.officers = [1];
  w.citizens.hold(w.cop, "brawl");
  fought(w, w.victim);
  w.run(2000);
  assert.equal(w.cop.by, "brawl");
});

test("no chase goes on for ever: after 90 s they give up though they see him", () => {
  const w = seen();
  w.kino.wet = true; // nobody fights him there
  fought(w, w.victim);
  w.run(89000);
  assert.equal(w.police.state, "chase");
  w.run(6000);
  assert.equal(w.police.state, "calm");
});

// Round 2: what the review found.
const outside = (w, p) => p.x < w.view.x || p.x > w.view.x + w.view.w || p.y < w.view.y || p.y > w.view.y + w.view.h;

test("full streets: an officer brought in out of view is not sent home again", () => {
  const w = world();
  for (let i = 0; i < 16; i++) w.put(900 + i, at(30 + i % 8, 34 + 8 * Math.floor(i / 8)), 90000);
  w.citizens.limit = 16;
  w.officers = [1];
  w.run(100);
  calledIn(w, w.find(900));
  assert.equal(w.police.state, "coming");
  w.run(46000);
  assert.ok(w.find(1), "dropped for being over the limit");
});

test("the angry one is taken though Kino never moves, wherever the edge of the view falls", () => {
  for (let off = 0; off < 32; off += 3) {
    const w = seen({ dt: 16.7, kino: { x: at(34, 34).x + off, y: at(34, 34).y + off } });
    w.police.report({ what: "attack", p: w.victim });
    w.run(45000);
    assert.ok(w.police.detained(900), `let go at offset ${off * 7}`);
  }
});

test("defending himself: a blow to the officer who steps in, or to the one being taken, is no offence", () => {
  const w = seen();
  w.police.report({ what: "attack", p: w.victim });
  w.run(200);
  assert.equal(w.cop.by, "police");
  w.hit(w.cop);
  w.hit(w.victim);
  assert.deepEqual([w.police.state, w.police.heat], ["calm", 0]);
});

test("he asks for whoever is being taken to be let go", () => {
  const stopped = [];
  const w = seen({ stop: (p) => stopped.push(p.id) });
  w.police.report({ what: "attack", p: w.victim });
  w.run(20000, () => stopped.length > 0);
  assert.equal(stopped[0], 900);
});

test("the next 7:00, also after midnight; the taken one is back in the streets by then and not before", () => {
  const w = caught(false);
  w.clock.ms = DAY + 2 * 60000; // 2 in the night
  w.step();
  assert.equal(w.police.answer("go").station.until, DAY + 7 * 60000);
  const j = seen();
  j.police.report({ what: "attack", p: j.victim });
  j.run(45000);
  assert.ok(j.police.detained(900));
  assert.equal(j.citizens.arrive(900, at(34, 34).x, at(34, 34).y), null);
  j.clock.skipTo(DAY + 7 * 60000);
  j.step();
  assert.ok(!j.police.detained(900) && j.citizens.arrive(900, at(34, 34).x, at(34, 34).y));
});

test("a bribe starts the count of whom he has hit again", () => {
  const w = caught(true);
  w.police.report({ what: "robbed", p: w.victim });
  w.hit(w.victim); w.hit(other(w));
  w.citizens.hold(w.victim, "test"); // the officer let go walks past: the victim is not to step aside, out of sight
  w.police.answer("pay");
  fought(w, w.victim);
  assert.equal(w.police.heat, 1);
});

test("a blow nobody sees counts for nothing, chase or not", () => {
  const w = seen();
  w.kino.hurt = true;
  fought(w, w.victim);
  w.run(200);
  w.seeing = () => false;
  w.hit(w.victim); w.hit(w.victim);
  w.hit({ id: 777, x: at(60, 60).x, y: at(60, 60).y });
  assert.equal(w.police.heat, 1);
});

test("an officer on the floor sees nothing", () => {
  const w = seen();
  w.officers = [1];
  w.citizens.knockOut(w.cop);
  fought(w, w.victim);
  assert.notEqual(w.police.state, "chase");
});

test("they come from near: within 22 cells and inside the streets of the camera", () => {
  let came = 0;
  for (let seed = 1; seed <= 24; seed++) {
    const w = world({ seed, posts: [at(10, 10), at(12, 10)] });
    w.put(900 + seed, at(34, 34), 90000);
    w.run(100);
    w.police.report({ what: "robbed", p: w.find(900 + seed) });
    w.run(46000, () => w.mine().length);
    for (const p of w.mine()) {
      came++;
      assert.ok(Math.hypot(p.x - w.kino.x, p.y - w.kino.y) <= 22 * TILE);
      assert.ok(p.x >= w.area.x && p.x <= w.area.x + w.area.w && p.y >= w.area.y && p.y <= w.area.y + w.area.h);
    }
  }
  assert.ok(came > 0, "nobody came");
});

test("where they cannot reach him they stand, shout, and after 10 s have him at 60", () => {
  const w = seen();
  w.officers = [1];
  w.run(100);
  Object.assign(w.kino, at(35, 35)); // a yard: nobody but him gets in
  w.kino.x += 12; w.kino.y += 12;
  w.through = true; // seen over a low wall
  fought(w, w.victim);
  const cop = w.find(1);
  w.run(8000);
  const d = Math.hypot(cop.x - w.kino.x, cop.y - w.kino.y);
  assert.ok(d > 30 && d <= CATCH.far, `${d} u away`);
  assert.equal(w.police.state, "chase");
  assert.ok(w.run(12000, () => w.police.state === "caught") < 9000);
});

test("a pair does not walk one on top of the other", () => {
  const w = seen();
  w.put(2, at(34, 39), 60000);
  w.officers = [1, 2];
  w.kino.hurt = true;
  fought(w, w.victim);
  w.run(1000);
  let on = 0, n = 0;
  for (let t = 0; t < 6000; t += 100) { w.step(); const [a, b] = w.mine(); n++; if (Math.hypot(a.x - b.x, a.y - b.y) < 12) on++; }
  assert.ok(on < n / 20, `${on} of ${n}`);
});

test("they look before every cell of street, and cut no corner of it", () => {
  const w = world();
  w.put(900, at(34, 34), 90000);
  const cop = w.put(1, at(31, 31), 90000);
  w.officers = [1];
  w.kino.hurt = true;
  w.run(100);
  fought(w, w.find(900));
  for (let t = 0; t < 8000; t += 100) {
    w.step();
    const c = Math.floor(cop.x / TILE), r = Math.floor(cop.y / TILE);
    assert.ok(KINDS[r * COLS + c] !== KIND.SOLID);
  }
});

test("the officer who takes a bribe can still pay his supper, and remembers it as his own", () => {
  const w = caught(true);
  w.police.answer("pay");
  assert.equal(w.money.missed(w.person(1), { at: w.clock.ms + 60000, price: 1000 }), false);
  assert.deepEqual(w.told.filter(([what]) => what === "took_bribe").map(([, id]) => id), [1]);
  assert.deepEqual(w.told.filter(([what]) => what === "bribed").map(([, id]) => id), [900]);
});

test("losing the one who caught him while another stands by: the offer goes, the chase goes on", () => {
  const w = seen();
  w.put(2, at(34, 39), 60000);
  w.officers = [1, 2];
  fought(w, w.victim);
  w.run(20000, beaten(w));
  w.citizens.hold(w.find(w.police.offer.officer));
  w.step();
  assert.deepEqual([w.police.state, w.police.offer], ["chase", null]);
});

test("a blow to an officer is an offence even if he had gone for Kino first", () => {
  const w = seen();
  w.police.report({ what: "attack", p: w.cop });
  w.hit(w.cop);
  assert.equal(w.police.heat, 3);
});

test("after the station the count of whom he has hit and who started what are forgotten", () => {
  const w = caught(false);
  w.hit(other(w));
  w.citizens.hold(w.victim, "test"); // the officer let go walks past: the victim is not to step aside, out of sight
  w.police.answer("go");
  Object.assign(w.kino, at(34, 34));
  w.run(1000);
  w.cop.x = w.victim.x; w.cop.y = w.victim.y + 100;
  w.officers = [1];
  fought(w, w.victim);
  assert.equal(w.police.heat, 1);
});

test("the heat does not fall while they are after him", () => {
  const w = seen();
  w.kino.hurt = true;
  fought(w, w.victim);
  w.run(75000);
  assert.deepEqual([w.police.state, w.police.heat], ["chase", 1]);
});

test("a chase starting, the one being taken is let be", () => {
  const w = seen();
  w.put(901, at(34, 35), 60000);
  w.officers = [1];
  w.police.report({ what: "attack", p: w.victim });
  w.run(200);
  w.police.report({ what: "robbed", p: w.find(901) });
  const { x, y } = w.cop;
  w.run(1000);
  assert.equal(w.police.state, "chase");
  assert.ok(Math.hypot(w.cop.x - x, w.cop.y - y) > 30, "the officer is still busy with the other");
});

test("an officer does not call: he sees or he does not", () => {
  const w = world();
  const victim = w.put(900, at(34, 34), 90000);
  victim.energy = 0;
  w.citizens.knockOut(victim);
  w.put(1, at(34, 39), 90000);
  w.officers = [1];
  w.seeing = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 1; // only what is under their nose
  w.run(100);
  let called = 0;
  for (let n = 0; n < 5; n++) { w.police.report({ what: "robbed", p: victim }); called += w.police.state !== "calm"; }
  assert.equal(called, 0);
});

test("an officer on the floor is not taken for work", () => {
  const w = seen();
  w.officers = [1];
  fought(w, w.victim);
  w.citizens.knockOut(w.cop);
  w.cop.by = null;
  w.run(500);
  assert.equal(w.mine().length, 0);
});

test("gone from where they were called to before they arrive: nobody comes", () => {
  const w = world({ posts: [at(10, 10), at(12, 10)] });
  w.put(900, at(34, 34), 90000);
  w.run(100);
  calledIn(w, w.find(900));
  assert.equal(w.police.state, "coming");
  Object.assign(w.kino, at(60, 60));
  w.run(46000);
  assert.deepEqual([w.police.state, w.mine().length], ["calm", 0]);
});

test("out of sight they go to where he was last seen", () => {
  const w = seen();
  w.officers = [1];
  w.kino.hurt = true;
  fought(w, w.victim);
  w.run(100);
  const last = { x: w.kino.x, y: w.kino.y };
  w.seeing = () => false;
  Object.assign(w.kino, at(34, 30));
  w.run(5000);
  const cop = w.find(1);
  assert.ok(Math.hypot(cop.x - last.x, cop.y - last.y) < 48, `${Math.round(cop.y)}`);
});

test("an officer in somebody else's hands does not call either", () => {
  const w = world();
  const victim = w.put(900, at(34, 34), 90000);
  victim.energy = 0;
  w.citizens.knockOut(victim);
  w.citizens.hold(w.put(1, at(34, 37)), "brawl");
  w.officers = [1];
  w.run(100);
  w.police.report({ what: "robbed", p: victim });
  assert.equal(w.police.state, "calm");
});

// A square with a piece of street in it.
const square = (street) => Uint8Array.from({ length: COLS * COLS }, (_, i) => street(i % COLS, Math.floor(i / COLS)) ?? KIND.WALK);

test("they wait for a car at a crosswalk too", () => {
  const w = world({ kinds: square((c, r) => r === 32 || r === 33 ? KIND.CROSS : undefined) });
  w.put(900, at(34, 34), 90000);
  const cop = w.put(1, at(34, 31), 90000);
  w.officers = [1];
  w.kino.hurt = true;
  w.env.cars = [{ placed: true, speed: 100, x: at(34, 33).x, y: 33 * TILE, hx: 1, hy: 0, vehicle: { length: 400, width: 20 } }];
  w.run(100);
  fought(w, w.find(900));
  w.run(3000);
  assert.ok(cop.y < 32 * TILE, `${cop.y} is on the crosswalk`);
});

test("they cut no corner of the street", () => {
  const w = world({ kinds: square((c, r) => c === 32 && r === 31 ? KIND.ROAD : undefined) });
  w.put(900, at(34, 34), 90000);
  const cop = w.put(1, at(31, 31), 90000);
  w.officers = [1];
  w.kino.hurt = true;
  w.run(100);
  fought(w, w.find(900));
  let c = 31, r = 31;
  for (let t = 0; t < 4000; t += 100) {
    w.step();
    const c2 = Math.floor(cop.x / TILE), r2 = Math.floor(cop.y / TILE);
    if (c2 !== c && r2 !== r) assert.ok(!(c2 === 32 && r === 31) && !(c === 32 && r2 === 31), `cut from ${c},${r} to ${c2},${r2}`);
    assert.ok(!(c2 === 32 && r2 === 31), "stepped on it");
    c = c2; r = r2;
  }
  assert.ok(c >= 33 && r >= 33, `${c},${r}`);
});

test("four of them do not pile up", () => {
  const w = seen();
  for (const id of [2, 3, 4]) w.put(id, at(34, 39), 60000);
  w.officers = [1, 2, 3, 4];
  w.kino.hurt = true;
  w.hit(w.cop);
  w.run(1500);
  let on = 0, n = 0;
  for (let t = 0; t < 5000; t += 100) {
    w.step();
    const m = w.mine();
    for (let i = 0; i < m.length; i++) for (let j = 0; j < i; j++) { n++; if (Math.hypot(m[i].x - m[j].x, m[i].y - m[j].y) < 8) on++; }
  }
  assert.ok(n > 200 && on < n / 10, `${on} of ${n}`);
});

test("what he does at the wheel: a dent or a theft, and running somebody over, are heat 2; an officer run over, 3", () => {
  for (const [what, id, heat] of [["vehicle", -1, 2], ["run_over", 900, 2], ["run_over", 1, 3]]) {
    const w = seen();
    w.police.report({ what, p: { x: w.victim.x, y: w.victim.y, id } });
    assert.deepEqual([w.police.heat, w.police.state], [heat, "chase"], `${what} ${id}`);
  }
});

test("at the wheel he is caught only when he stands; hidden on a bus nobody sees him; out of their streets the chase goes on 10 s", () => {
  for (const [more, caught] of [[{ car: true, rolling: true }, false], [{ hidden: true }, false], [{ car: true, rolling: false }, true]]) {
    const w = seen();
    fought(w, w.victim);
    Object.assign(w.kino, more);
    w.run(8000);
    assert.equal(w.police.state === "caught", caught, JSON.stringify(more));
  }
  const w = seen();
  fought(w, w.victim);
  w.run(500);
  w.officers = []; // nobody else on duty to make up for those left behind
  Object.assign(w.kino, { car: true, rolling: true, x: w.kino.x + 40 * TILE });
  w.run(9000);
  assert.equal(w.police.state, "chase", "driven off, 10 s");
  w.run(8000);
  assert.equal(w.police.state, "calm");
});

test("nobody is brought in where the streets do not reach: he would be gone at the next step", () => {
  const w = seen();
  w.env.area = w.area; w.margin = 40;
  w.police.alarm(2, w.kino);
  w.run(2000);
  assert.ok(w.mine().length >= 1 && w.police.crew.every((m) => m.p.x >= w.area.x && m.p.x <= w.area.x + w.area.w && m.p.y >= w.area.y && m.p.y <= w.area.y + w.area.h));
  assert.notEqual(w.police.state, "calm");
});

test("who comes is the officer who is there, whatever his post says", () => {
  const w = world({ posts: [at(200, 200), at(200, 200), at(36, 42), at(36, 42)] });
  const cop = w.put(1, at(34, 39), 60000), victim = w.put(900, at(34, 34), 60000), list = w.police;
  w.stale = true;
  w.run(100);
  fought(w, victim);
  w.run(100);
  assert.ok(list.crew.some((m) => m.p === cop), list.crew.map((m) => m.id).join());
});

test("restore: the heat he left with, and nothing else; rubbish is nothing", () => {
  for (const [kept, heat] of [[2, 2], [3, 3], [9, 0], [-1, 0], [1.5, 0], [NaN, 0]]) {
    const w = world();
    w.police.restore(kept);
    assert.deepEqual([w.police.heat, w.police.state], [heat, "calm"], `${kept}`);
  }
});

test("what he goes on doing while they are after him makes it worse, one step at a time, up to five; then nobody takes money", () => {
  const w = seen();
  w.kino.hurt = true; // not caught meanwhile
  const dent = () => w.police.report({ what: "vehicle", p: { x: w.kino.x, y: w.kino.y, id: -1 } });
  dent(); dent();
  assert.equal(w.police.heat, 2, "at once it counts once");
  for (const heat of [3, 4, 5, 5]) { w.run(4100); assert.equal(w.police.state, "chase"); dent(); assert.equal(w.police.heat, heat); }
  w.kino.hurt = false;
  w.run(60000, beaten(w));
  assert.deepEqual([w.police.state, w.police.offer?.crooked], ["caught", false]);
});

// At the wheel, seen by the officer up the street.
function driver(o) {
  const w = seen(o);
  Object.assign(w.kino, { car: true, rolling: true });
  return w;
}
const wrong = (w, kind = "red") => w.police.traffic({ x: w.kino.x, y: w.kino.y }, kind);

test("a red light nobody of theirs sees is nothing; a neighbour does not call for that", () => {
  const w = world();
  w.put(900, at(34, 34), 60000);
  w.run(100);
  assert.equal(wrong(w), false);
  assert.deepEqual([w.police.state, w.police.heat], ["calm", 0]);
  w.patrol = true;
  assert.equal(wrong(w), true);
  assert.deepEqual([w.police.state, w.police.heat], ["pull", 1]);
});

test("the first small one: one star, told to pull over; if he stands, a fine, and paying it ends it", () => {
  const w = driver();
  assert.ok(wrong(w));
  assert.deepEqual([w.police.state, w.police.heat], ["pull", 1]);
  w.step();
  assert.equal(w.police.say.en, "Pull over!");
  w.run(2000);
  w.kino.rolling = false;
  assert.ok(w.run(PULL.most, () => w.police.state === "caught") < 15000);
  assert.deepEqual([w.police.offer.fine, w.police.offer.kind, w.police.offer.price, w.police.offer.canPay], [true, "red", FINE, true]);
  const had = w.money.wallet.balance, out = w.police.answer("pay");
  assert.deepEqual([out.free, out.paid, out.station], [true, FINE, undefined]);
  assert.deepEqual([w.money.wallet.balance, w.police.state, w.police.heat], [had - FINE, "calm", 0]);
  assert.equal(w.mine().length, 0);
});

test("with no money for it he gets a warning", () => {
  const w = driver();
  w.money.wallet.pay(w.money.wallet.balance, "x");
  wrong(w, "pavement");
  w.kino.rolling = false;
  w.run(PULL.most, () => w.police.state === "caught");
  assert.equal(w.police.offer.canPay, false);
  assert.deepEqual([w.police.answer("warn").paid, w.police.state, w.police.heat], [0, "calm", 0]);
});

test("if he does not stop within 6 s, or goes off, or drives off from the fine: a chase, two stars", () => {
  const w = driver();
  wrong(w);
  w.run(PULL.ms - 200);
  assert.equal(w.police.state, "pull");
  w.run(400);
  assert.deepEqual([w.police.state, w.police.heat], ["chase", 2]);

  const off = driver();
  wrong(off);
  off.kino.rolling = false;
  off.run(200);
  Object.assign(off.kino, { rolling: true, x: off.kino.x + 8 * TILE });
  off.step();
  assert.deepEqual([off.police.state, off.police.heat], ["chase", 2]);

  const paid = driver();
  wrong(paid);
  paid.kino.rolling = false;
  paid.run(PULL.most, () => paid.police.state === "caught");
  assert.equal(paid.police.answer("run").ran, true);
  assert.deepEqual([paid.police.state, paid.police.heat], ["chase", 2]);
  paid.run(4000);
  assert.equal(paid.police.state, "chase", "he has a moment to get away");
  paid.run(20000, () => paid.police.state === "caught");
  assert.ok(paid.police.state !== "caught" || !paid.police.offer.fine, "no second fine");
});

test("while they are after him each wrong seen is a star more, once in 4 s", () => {
  const w = driver();
  wrong(w);
  assert.equal(wrong(w, "pavement"), false, "not at once");
  w.run(2500);
  wrong(w, "pavement");
  assert.deepEqual([w.police.state, w.police.heat], ["chase", 2]);
  wrong(w);
  assert.equal(w.police.heat, 2);
  w.run(4100);
  w.patrol = true;
  wrong(w);
  assert.equal(w.police.heat, 3);
});

test("officers get out of a car at its doors, only two, only while they are after him", () => {
  const w = world(), doors = [at(34, 35), at(34, 33)];
  assert.equal(w.police.dismount(doors), 0);
  w.police.alarm(2, w.kino);
  Object.assign(w.kino, { car: true });
  w.police.update(100, w.env);
  const before = w.police.crew.length, out = w.police.dismount(doors);
  assert.ok(out >= 1 && out <= 2 && w.police.crew.length === before + out, `${out}`);
});

test("he drives off in a patrol car: four stars at least and a chase at once, seen by nobody", () => {
  for (const [stars, after] of [[0, 4], [2, 4], [5, 5]]) {
    const w = world({ posts: [] });
    w.seeing = () => false;
    if (stars) w.police.alarm(stars, w.kino);
    w.police.report({ what: "patrol_car", p: { id: -1, x: w.kino.x, y: w.kino.y } });
    assert.deepEqual([w.police.state, w.police.heat], ["chase", after]);
  }
});

test("a blow at the door of a patrol car with its officers in: one to an officer, though who he is is not known yet", () => {
  const w = world({ posts: [] });
  w.patrol = true; // their own car sees it
  w.police.report({ what: "blow", p: { id: -1, x: w.kino.x, y: w.kino.y, officer: true } });
  assert.deepEqual([w.police.state, w.police.heat], ["chase", 3]);
});

test("a patrol car that sees him keeps the chase on; lost by all, it ends", () => {
  const w = world({ posts: [] });
  Object.assign(w.kino, { car: true, rolling: true });
  w.police.alarm(2, w.kino);
  w.env.kino.spotted = w.env.kino.patrolled = true;
  w.run(30000);
  assert.equal(w.police.state, "chase");
  w.env.kino.spotted = false;
  w.run(9000);
  assert.equal(w.police.state, "chase");
  w.run(8000);
  assert.equal(w.police.state, "calm");
});

test("fainted while they are after him, nobody near: the chase ends, the heat is kept, and nothing starts again where he wakes", () => {
  const w = seen();
  fought(w, w.victim);
  w.run(500);
  assert.equal(w.police.state, "chase");
  w.seeing = () => false;
  w.kino.alive = false;
  w.run(1500);
  w.seeing = () => true;
  assert.deepEqual([w.police.state, w.police.heat, w.mine().length], ["calm", 1, 0]);
  Object.assign(w.kino, at(162, 162), { alive: true });
  w.run(20000);
  assert.deepEqual([w.police.state, w.police.heat, w.police.say], ["calm", 1, null]);
});

test("gone into a building: they go to where they last saw him, look round and go; out before that, they see him again", () => {
  const w = seen();
  fought(w, w.victim);
  w.run(500);
  Object.assign(w.kino, { hidden: true, indoors: true });
  w.run(8000);
  assert.equal(w.police.state, "chase");
  w.run(10000);
  assert.deepEqual([w.police.state, w.police.heat, w.mine().length], ["calm", 1, 0]);

  const early = seen();
  fought(early, early.victim);
  early.run(500);
  Object.assign(early.kino, { hidden: true, indoors: true });
  early.run(3000);
  Object.assign(early.kino, { hidden: false, indoors: false });
  early.run(10000, beaten(early));
  assert.equal(early.police.state, "caught");
});

test("an officer right by him is told, and one further off is not", () => {
  const w = seen(); // the officer is five cells up the street
  assert.equal(w.police.officerNear(w.kino, 3), false);
  assert.equal(w.police.officerNear(w.kino, 6), true);
});

test("out of sight while a film ran: nobody is after him, and the stars are those so long leaves", () => {
  for (const [minutes, left] of [[30, 3], [70, 2], [130, 1], [400, 0], [Infinity, 0]]) {
    const w = seen();
    w.police.alarm(3, w.kino);
    w.run(500);
    w.police.slip(minutes * 1000);
    assert.deepEqual([w.police.state, w.police.heat, w.mine().length], ["calm", left, 0], `${minutes} min`);
  }
});

test("a wanted man is recognised by an officer or a police car that sees him for 0.6 s: not at one star, nor hidden", () => {
  for (const [heat, hidden, state] of [[1, false, "calm"], [2, false, "chase"], [5, false, "chase"], [5, true, "calm"]]) {
    const w = seen();
    w.police.restore(heat);
    w.kino.hidden = hidden;
    w.run(400);
    assert.equal(w.police.state, "calm", "at once");
    w.run(600);
    assert.equal(w.police.state, state, `${heat} ${hidden}`);
  }
  const w = world({ posts: [] });
  w.police.restore(4);
  w.run(2000);
  assert.equal(w.police.state, "calm", "nobody sees him");
  w.patrol = true;
  w.env.kino.spotted = true;
  w.run(800);
  assert.deepEqual([w.police.state, w.police.heat], ["chase", 4]);
});

test("after they lose him he is let be for 8 s, and until he has been out of sight", () => {
  const w = world({ posts: [] });
  w.patrol = true;
  w.police.restore(3);
  w.run(800);
  assert.equal(w.police.state, "chase");
  w.run(20000, () => w.police.state === "calm"); // nothing keeps it on: the car says it does not see him to the chase
  assert.equal(w.police.state, "calm");
  w.run(30000);
  assert.equal(w.police.state, "calm", "never out of sight");
  w.patrol = false;
  w.run(200);
  w.patrol = true;
  w.run(2000);
  assert.equal(w.police.state, "chase");

  const soon = world({ posts: [] });
  soon.patrol = true;
  soon.police.restore(3);
  soon.run(800);
  soon.run(20000, () => soon.police.state === "calm");
  soon.patrol = false;
  soon.run(200);
  soon.patrol = true;
  soon.run(7000);
  assert.equal(soon.police.state, "calm", "within the truce");
  soon.run(2000);
  assert.equal(soon.police.state, "chase");
});

// Only the officer sees: no neighbour to call.
const officerOnly = () => { const w = seen(); w.seeing = (a) => a.id === 1; return w; };

test("one blow in front of an officer: nothing; still at it 3 s later: he comes", () => {
  const w = officerOnly();
  w.hit(w.victim);
  assert.deepEqual([w.police.state, w.police.heat], ["calm", 0]);
  for (let n = 0; n < 2; n++) {
    w.run(1000);
    w.hit(w.victim);
    assert.equal(w.police.state, "calm", `${n + 1} s`);
  }
  w.run(1100);
  w.hit(w.victim);
  assert.equal(w.police.state, "chase");
});

test("two short fights 20 s apart are no long one", () => {
  const w = officerOnly();
  for (const wait of [0, 1000, 20000, 1000]) { w.run(wait); w.hit(w.victim); }
  assert.deepEqual([w.police.state, w.police.heat], ["calm", 0]);
});

// Three neighbours around him and no officer in sight.
function street(seed = 1, stand = 90000) {
  const w = world({ seed, posts: [at(10, 10), at(12, 10)] });
  w.victim = w.put(900, at(34, 34), stand);
  w.put(901, at(34, 35), stand);
  w.put(902, at(34, 33), stand);
  w.run(100);
  return w;
}

test("one fight in four is called in, however many see it and however many blows", () => {
  let called = 0;
  const w = street();
  for (let seed = 1; seed <= 400; seed++) {
    w.again(seed);
    for (let n = 0; n < 5; n++) { w.hit(w.victim); w.run(1000); }
    called += w.police.state === "coming";
  }
  assert.ok(called >= 72 && called <= 128, `${called} of 400`);
  assert.deepEqual(FIGHT, { seen: 3000, over: 10000, call: 25, come: 30000, spread: 30001 });
});

test("a robbery is called in half of the times, and they take 25 to 45 s; a fight 30 to 60 s", () => {
  for (const [what, low, high, from, to] of [["robbed", 80, 120, 25000, 45200], ["blow", 30, 70, 30000, 60200]]) {
    let called = 0;
    const w = street(1, 1e9);
    for (let seed = 1; seed <= 200; seed++) {
      w.again(seed);
      w.police.report({ what, p: w.victim });
      if (w.police.state !== "coming") continue;
      called++;
      const came = w.run(to + 1000, () => w.mine().length);
      assert.ok(came >= from && came <= to, `${what}: ${came} ms`);
      const mine = w.mine();
      w.police.slip(0);
      for (const p of mine) w.citizens.dismiss(p, 0);
    }
    assert.ok(called >= low && called <= high, `${what}: ${called} of 200`);
  }
  assert.deepEqual(GRAVE, { call: 50, come: 25000, spread: 20001 });
});

test("an officer who passes by hears of a call after 10 s", () => {
  let seed = 0, w;
  do { w = street(++seed); w.police.report({ what: "robbed", p: w.victim }); } while (w.police.state !== "coming" && seed < 40);
  w.put(1, at(34, 39), 90000);
  w.officers = [1];
  w.run(HEARD_MS - 100);
  assert.equal(w.police.state, "coming");
  w.run(200);
  assert.equal(w.police.state, "chase");
});

test("a blow to an officer, a robbery or a run over that an officer sees: at once", () => {
  for (const [what, who] of [["blow", "cop"], ["robbed", "victim"], ["run_over", "victim"], ["medic", "victim"], ["vehicle", "victim"]]) {
    const w = officerOnly();
    w.police.report({ what, p: w[who] });
    assert.equal(w.police.state, "chase", what);
  }
});

test("a fight already called in: the officer in sight still waits his 3 s, though the heat goes up", () => {
  let seed = 0, w;
  do { w = seen({ seed: ++seed }); w.hit(w.victim); } while (w.police.state !== "coming" && seed < 60);
  w.seeing = (a) => a.id === 1; // from here on only the officer sees
  for (let n = 1; n <= 2; n++) {
    w.run(1000);
    w.hit(n === 1 ? w.victim : other(w));
    assert.equal(w.police.state, "coming", `${n} s`);
  }
  assert.equal(w.police.heat, 2, "two people");
  w.run(1100);
  w.hit(w.victim);
  assert.equal(w.police.state, "chase");
});

test("the same seed and the same fight at another time of the city: called in some times and not others", () => {
  const w = street(1, 1e9);
  let called = 0;
  for (let n = 0; n < 60; n++) {
    w.again(1);
    w.clock.ms += 7919;
    w.run(100);
    w.hit(w.victim);
    called += w.police.state === "coming";
  }
  assert.ok(called > 0 && called < 60, `${called} of 60`);
});

test("run over or crashed in front of a patrol car while they are after him: a star more, once in 4 s", () => {
  const w = world({ posts: [at(10, 10), at(12, 10)] });
  const hit = (what) => w.police.report({ what, p: { x: w.kino.x, y: w.kino.y, id: what === "vehicle" ? -1 : 950 } });
  w.police.alarm(2, w.kino);
  w.kino.hurt = true;
  w.env.kino.spotted = w.env.kino.patrolled = true;
  w.run(100);
  assert.equal(w.police.state, "chase");
  w.seeing = () => false; // neither the officers who came nor anybody else: only the patrol car
  hit("run_over");
  assert.equal(w.police.heat, 2, "nobody of theirs sees it");
  w.patrol = true;
  hit("run_over");
  assert.equal(w.police.heat, 3);
  w.run(2000);
  hit("vehicle");
  assert.equal(w.police.heat, 3, "not twice in 4 s");
  w.run(2100);
  hit("vehicle");
  assert.equal(w.police.heat, 4);
});

test("a patrol car that sees a fight waits its 3 s, as an officer does", () => {
  const w = world({ posts: [at(10, 10)] });
  const victim = w.put(900, at(34, 34), 90000);
  w.run(100);
  w.patrol = true;
  w.hit(victim);
  assert.notEqual(w.police.state, "chase", "not at the first blow");
  fought(w, victim);
  assert.equal(w.police.state, "chase");
});

// Along the sidewalks and never back: a corner one time in four.
function runner(w, seed) {
  let rng = seed * 7919 + 1, way = 0, goal = null;
  const dice = (n) => (rng = (rng * 48271) % 2147483647) % n, ways = [[0, -1], [1, 0], [0, 1], [-1, 0]], k = w.kino;
  return () => {
    for (let left = RUN_SPEED / 10; left > 0;) {
      if (!goal) {
        const c = Math.floor(k.x / TILE), r = Math.floor(k.y / TILE), kind = (d) => KINDS[(r + ways[d][1]) * COLS + c + ways[d][0]];
        const turns = [(way + 1) % 4, (way + 3) % 4].filter((d) => kind(d) === KIND.WALK);
        if (turns.length && (dice(100) < 25 || kind(way) === KIND.SOLID)) way = turns[dice(turns.length)];
        goal = at(c + ways[way][0], r + ways[way][1]);
      }
      const d = Math.hypot(goal.x - k.x, goal.y - k.y), step = Math.min(d, left);
      if (d > 0) { k.x += (goal.x - k.x) / d * step; k.y += (goal.y - k.y) / d * step; }
      left -= step;
      if (step >= d) goal = null;
    }
  };
}

// One officer behind him, the other on a street beside, about level; he runs, seen all along (as by a patrol car).
function flight(seed, { car = false, ms = 30000 } = {}) {
  let rng = (seed * 48271) % 2147483647;
  const dice = (n) => (rng = (rng * 48271) % 2147483647) % n;
  const w = world({ seed, kino: at(98, 162), posts: [at(98, 200), at(98, 202)] });
  w.put(1, at(98, 166 + dice(4)), 600000);
  w.put(2, at([95, 103, 90][dice(3)], 160 + dice(7)), 600000);
  w.officers = [1, 2];
  w.police.alarm(2, w.kino);
  Object.assign(w.env.kino, { spotted: true, patrolled: true, car, rolling: car });
  // What the police look at to find their way: what it costs.
  let looked = 0, updates = 0, counting = false;
  const kindAt = w.citizens.kindAt, update = w.police.update;
  w.citizens.kindAt = (x, y) => { if (counting) looked++; return kindAt(x, y); };
  w.police.update = (dt, env) => { updates++; counting = true; update(dt, env); counting = false; };
  const move = runner(w, seed), k = w.kino;
  let ahead = false, caught = false, fought = 0;
  for (let t = 0; t < ms && !caught; t += 100) {
    const x = k.x, y = k.y, m = w.police.crew[1];
    move();
    w.step();
    if (t >= 4000 && m && (m.p.x - k.x) * (k.x - x) + (m.p.y - k.y) * (k.y - y) > 0) ahead = true; // after the start, where he was put
    if (w.police.crew.some((c) => c.fights)) fought += 100;
    caught = fought >= 400 || w.police.drags; // reached
  }
  return { w, ahead, caught, looked, updates };
}

test("he runs down a street: one of the two follows, the other is ahead of him sooner than behind", () => {
  let front = 0, caught = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const f = flight(seed);
    front += f.ahead; caught += f.caught;
  }
  console.log(`cut off: the second ahead of him in ${front}/30, caught ${caught}/30`);
  assert.ok(front >= 15, `ahead in ${front} of 30`);
  assert.ok(caught >= 12, `caught ${caught}`); // with both behind, the same seeds: ahead in 13, caught 12
});

test("cutting him off, two officers look at no more than twice what two behind him do", () => {
  // At the wheel they both go straight to him.
  let cut = 0, behind = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const a = flight(seed), b = flight(seed, { car: true });
    cut += a.looked / a.updates; behind += b.looked / b.updates;
  }
  console.log(`cut off: looked at ${(cut / behind).toFixed(2)} times as much`);
  assert.ok(cut <= 2 * behind, `${cut / behind}`);
});

test("he stands: both come straight to him", () => {
  let tried = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const { w, caught } = flight(seed, { ms: 5000 });
    if (caught) continue;
    tried++;
    w.kino.hurt = true; // not caught meanwhile
    const far = () => w.police.crew.map((m) => Math.hypot(m.p.x - w.kino.x, m.p.y - w.kino.y));
    w.run(1500); // the police take a moment to see that he has stopped
    let was = far();
    for (let t = 0; t < 4000 && Math.max(...was) > 80; t += 500) {
      w.run(500);
      const now = far();
      for (let i = 0; i < now.length; i++) assert.ok(now[i] < was[i] || now[i] <= 48, `seed ${seed}: officer ${i} at ${Math.round(now[i])}, was ${Math.round(was[i])}`);
      was = now;
    }
    w.run(6000);
    assert.ok(far().every((d) => d <= CATCH.far), `seed ${seed}: ${far().map(Math.round)}`);
  }
  assert.ok(tried >= 6, `${tried}`);
});

// Up a long straight street, two officers behind him on it and two more on duty at their post. Every update is looked over: who came, who went, how far each one moved.
function straight(seed) {
  let rng = (seed * 48271) % 2147483647;
  const dice = (n) => (rng = (rng * 48271) % 2147483647) % n;
  const w = world({ seed, kino: at(98, 162), posts: [at(98, 200), at(98, 202), at(98, 204), at(98, 206)] });
  w.put(1, at(98, 165 + dice(3)), 600000);
  w.put(2, at(98, 169 + dice(4)), 600000);
  w.police.alarm(2, w.kino);
  const k = w.kino, wrong = [], dt = 100, pace = POLICE_PACE * RUN_SPEED * dt / 1000 + 0.01;
  const shows = (p) => p.x >= w.view.x - 16 && p.x <= w.view.x + w.view.w + 16 && p.y >= w.view.y - 16 && p.y <= w.view.y + w.view.h + 16;
  let was = new Map(w.mine().concat(w.find(1), w.find(2)).map((p) => [p.id, { x: p.x, y: p.y }])), ahead = false, changed = false, had = 0, short = false;
  for (let t = 0; t < 20000 && w.police.state !== "caught"; t += dt) {
    k.y -= RUN_SPEED * dt / 1000;
    w.step();
    const now = new Map();
    for (let i = 0; i < w.citizens.count; i++) {
      const p = w.citizens.at(i);
      if (!OFFICERS.includes(p.id)) continue;
      if (now.has(p.id)) wrong.push(`${t}: ${p.id} twice`);
      now.set(p.id, { x: p.x, y: p.y });
    }
    for (const [id, p] of now) {
      const old = was.get(id), put = !old || Math.hypot(p.x - old.x, p.y - old.y) > pace;
      if (put && (shows(p) || old && shows(old))) wrong.push(`${t}: ${id} put in the picture`);
    }
    for (const [id, p] of was) if (!now.has(id) && shows(p)) wrong.push(`${t}: ${id} gone from the picture`);
    for (const m of w.police.crew) ahead ||= m.p.y < k.y && shows(m.p);
    // Made up for: after one was missing, there are more again.
    changed ||= short && w.police.crew.length > had;
    short ||= w.police.crew.length < had;
    had = w.police.crew.length;
    was = now;
  }
  return { w, ahead, wrong, changed };
}
const straights = [];
const straightRuns = () => { if (!straights.length) for (let seed = 1; seed <= 30; seed++) straights.push(straight(seed)); return straights; };

test("he runs down a long straight street: within 20 s one of them is ahead of him, in the picture", () => {
  const ahead = straightRuns().filter((r) => r.ahead).length;
  console.log(`ahead of him in the picture: ${ahead}/30`);
  assert.ok(ahead >= 21, `${ahead} of 30`);
});

test("who is brought in, or in anew, does so out of the picture", () => {
  for (const [i, r] of straightRuns().entries()) assert.deepEqual(r.wrong.filter((s) => !s.endsWith("twice")), [], `seed ${i + 1}`);
});

test("nobody is left behind held", () => {
  let changed = 0;
  for (const [i, r] of straightRuns().entries()) {
    const { w, wrong } = r;
    changed += r.changed;
    assert.deepEqual(wrong.filter((s) => s.endsWith("twice")), [], `seed ${i + 1}`);
    Object.assign(w.kino, { alive: false, wet: true });
    w.step();
    assert.equal(w.mine().length, 0, `seed ${i + 1}`);
  }
  assert.ok(changed > 0, "nobody was ever made up for");
});

// A chase he stands in, seen as by a patrol car, with more officers on duty than those after him.
function standing(heat) {
  const w = world({ posts: [at(34, 38), at(36, 34), at(50, 34), at(50, 36), at(18, 34), at(34, 18)] });
  w.kino.hurt = true; // never caught
  w.police.alarm(heat, w.kino);
  w.env.kino.spotted = w.env.kino.patrolled = true;
  w.run(2000);
  return w;
}
// The streets let go of one of them.
const drop = (w, m = w.police.crew[0]) => w.citizens.dismiss(m.p, 0);
const inPicture = (w, p) => p.x >= w.view.x && p.x <= w.view.x + w.view.w && p.y >= w.view.y && p.y <= w.view.y + w.view.h;

test("whoever the streets drop is replaced while they are after him", () => {
  for (const [heat, count, every] of [[2, 2, 3000], [3, 4, 2000]]) {
    const w = standing(heat);
    assert.equal(w.police.crew.length, count);
    drop(w);
    let was = new Set(w.mine().map((p) => p.id));
    const took = w.run(20000, () => {
      for (const p of w.mine()) assert.ok(was.has(p.id) || !inPicture(w, p), `${p.id} appears in the picture`);
      was = new Set(w.mine().map((p) => p.id));
      return w.police.crew.length === count;
    });
    assert.ok(took >= every - 100 && took <= every + 1000, `heat ${heat}: ${took} ms`);
  }
});

test("nobody left, seen a second ago: the chase goes on; unseen for 10 s it is lost", () => {
  const w = standing(2);
  w.officers = []; // nobody else to send
  w.env.kino.spotted = w.env.kino.patrolled = false;
  w.seeing = () => false;
  for (const m of w.police.crew) drop(w, m);
  w.run(9800);
  assert.deepEqual([w.police.state, w.police.crew.length], ["chase", 0]);
  w.run(5000);
  assert.equal(w.police.state, "calm");
});

test("after so long out of sight nobody more comes in", () => {
  const w = standing(2);
  w.env.kino.spotted = w.env.kino.patrolled = false;
  w.seeing = () => false;
  w.run(8000);
  drop(w); // to be made up for 3 s later, when he has not been seen for 11 s
  w.run(20000, () => (assert.ok(w.police.crew.length <= 1, "one more came"), w.police.state === "calm"));
  assert.equal(w.police.state, "calm");
});

test("two people beaten and robbed: two stars at most", () => {
  const w = street(1, 1e9), cop = at(34, 39);
  const victims = [w.victim, w.find(901)];
  w.kino.hurt = true; // in nobody's hands, to the end of it
  // beaten: how many; robbed: whether their money is picked up. The most stars seen over the 60 seeds.
  const most = (beaten, robbed, officer) => {
    let top = 0;
    for (let seed = 1; seed <= 60; seed++) {
      for (const p of w.mine()) w.citizens.dismiss(p, 0);
      if (w.find(1)) w.citizens.dismiss(w.find(1), 0);
      w.officers = officer ? [1] : [];
      if (officer) w.put(1, cop, 1e9);
      w.again(seed);
      const some = victims.slice(0, beaten), look = () => { top = Math.max(top, w.police.heat); };
      for (let n = 0; n < 12; n++) for (const p of some) { w.hit(p); look(); w.run(700, look); }
      if (robbed) for (const p of some) { w.police.report({ what: "robbed", p }); look(); w.run(2000, look); }
      w.run(5000, look);
    }
    return top;
  };
  for (const officer of [false, true]) {
    assert.equal(most(1, false, officer), 1, `one beaten, officer ${officer}`);
    assert.equal(most(1, true, officer), 2, `one beaten and robbed, officer ${officer}`);
    assert.equal(most(2, false, officer), 2, `two beaten, officer ${officer}`);
    assert.equal(most(2, true, officer), 2, `two beaten and robbed, officer ${officer}`);
  }
});

test("the money of who he has just knocked out calls nobody", () => {
  const w = street(1, 1e9);
  let quiet = 0;
  for (const officer of [false, true]) {
    w.officers = officer ? [1] : [];
    if (officer) w.put(1, at(34, 39), 1e9);
    for (let seed = 1; seed <= 200; seed++) {
      w.again(seed);
      w.hit(w.victim);
      if (w.police.state !== "calm") continue;
      quiet++;
      for (const wait of [2000, 18000]) {
        w.run(wait);
        w.police.report({ what: "robbed", p: w.victim });
        assert.deepEqual([w.police.state, w.police.heat], ["calm", 0], `seed ${seed}, officer ${officer}`);
      }
    }
  }
  assert.ok(quiet > 200, `${quiet} fights nobody called in`);
});

test("five stars are still there for who goes on running people over as they chase him", () => {
  const w = world({ posts: [at(10, 10), at(12, 10)] });
  w.police.alarm(2, w.kino);
  w.kino.hurt = true;
  w.env.kino.spotted = w.env.kino.patrolled = true;
  w.patrol = true;
  w.run(100);
  for (let n = 0; n < 3; n++) { w.police.report({ what: "run_over", p: { id: 950 + n, x: w.kino.x, y: w.kino.y } }); w.run(4100); }
  assert.deepEqual([w.police.state, w.police.heat], ["chase", 5]);
});

test("the money of a fight he has paid for is no robbery", () => {
  const rob = (w) => w.police.report({ what: "robbed", p: w.victim });
  const bribed = caught(true);
  bribed.police.answer("pay");
  rob(bribed);
  assert.deepEqual([bribed.police.state, bribed.police.heat], ["calm", 0], "bribed");
  const taken = caught(false);
  taken.police.answer("go");
  rob(taken);
  assert.deepEqual([taken.police.state, taken.police.heat], ["calm", 0], "the station");
  const gone = officerOnly();
  gone.hit(gone.victim);
  gone.police.slip(0);
  rob(gone);
  assert.deepEqual([gone.police.state, gone.police.heat], ["calm", 0], "slipped");
});

test("robbing one who had come for him does not make them count among those he has hit", () => {
  const w = officerOnly(), b = w.put(901, at(34, 35), 1e9);
  w.officers = [];
  w.police.report({ what: "attack", p: w.victim });
  w.hit(w.victim);
  w.police.report({ what: "robbed", p: w.victim });
  w.officers = [1];
  fought(w, b);
  assert.equal(w.police.heat, 1);
});

test("the money of a fight never brings an officer", () => {
  for (const wait of [2900, 3100, 9000]) {
    const w = officerOnly();
    w.hit(w.victim);
    w.run(1400);
    w.hit(w.victim); // knocked out
    w.run(wait - 1400);
    w.police.report({ what: "robbed", p: w.victim });
    assert.deepEqual([w.police.state, w.police.heat], ["calm", 0], `${wait} ms`);
  }
});

test("money taken 59 s after the blow is part of the fight, 61 s after it is a robbery", () => {
  for (const [wait, state, heat] of [[59000, "calm", 0], [61000, "chase", 2]]) {
    const w = officerOnly();
    w.victim.wait = w.cop.wait = 1e9;
    w.hit(w.victim);
    w.run(wait);
    w.police.report({ what: "robbed", p: w.victim });
    assert.deepEqual([w.police.state, w.police.heat], [state, heat], `${wait} ms`);
  }
});

test("a fight and its money while they are after him for something else add nothing", () => {
  const w = officerOnly();
  w.kino.hurt = true;
  w.police.report({ what: "run_over", p: { id: 950, x: w.kino.x, y: w.kino.y } });
  w.run(4100);
  assert.deepEqual([w.police.state, w.police.heat], ["chase", 2]);
  w.hit(w.victim);
  w.police.report({ what: "robbed", p: w.victim });
  assert.deepEqual([w.police.state, w.police.heat], ["chase", 2]);
});

// Up a street with two after him, and then nobody sees him: he goes straight on, or round the corner. The camera is held where it was, so that all that can
// differ between the two is what they know of him. Who comes: one in the place of one gone, and two more for two stars more.
function lost(seed, way) {
  const w = world({ seed, kino: at(98, 162), posts: [at(98, 200), at(98, 202), at(98, 204), at(98, 206)] });
  w.put(1, at(98, 165), 600000);
  w.put(2, at(98, 170), 600000);
  w.officers = [1, 2];
  w.env.area = w.area;
  w.police.alarm(2, w.kino);
  const k = w.kino, step = RUN_SPEED / 10, shows = (p) => p.x >= w.view.x && p.x <= w.view.x + w.view.w && p.y >= w.view.y && p.y <= w.view.y + w.view.h;
  for (let t = 0; t < 3000 + seed % 5 * 100; t += 100) { k.y -= step; w.step(); }
  w.seeing = () => false;
  w.look = () => {};
  w.officers = [1, 2, 3, 4];
  w.citizens.dismiss(w.police.crew[0].p, 0);
  const last = { ...w.police.trail }, came = [];
  let was = new Map(w.mine().map((p) => [p.id, { x: p.x, y: p.y }]));
  for (let t = 0; t < 8000 && w.police.state === "chase"; t += 100) {
    if (t === 1000) w.police.restore(4);
    k.x += way[0] * step; k.y += way[1] * step;
    w.step();
    for (const p of w.mine()) {
      const old = was.get(p.id);
      if (old && Math.hypot(p.x - old.x, p.y - old.y) < step) continue;
      assert.ok(!shows(p), `seed ${seed}: ${p.id} put in the picture`);
      came.push({ id: p.id, t, x: p.x, y: p.y, cuts: w.police.crew.find((m) => m.p === p).cuts });
    }
    was = new Map(w.mine().map((p) => [p.id, { x: p.x, y: p.y }]));
  }
  return { came, last };
}

test("unseen, who comes goes by where he was last seen heading, never by where he is", () => {
  let came = 0, cutting = 0;
  for (let seed = 1; seed <= 30; seed++) {
    const on = lost(seed, [0, -1]), round = lost(seed, [1, 0]);
    assert.deepEqual(round.came, on.came, `seed ${seed}`);
    came += on.came.length;
    for (const p of on.came.filter((p) => p.cuts)) { cutting++; assert.ok(p.y < on.last.y - 2 * TILE, `seed ${seed}: ${p.id} to cut him off, not on the way he was going`); }
  }
  assert.ok(came >= 60, `${came} came`);
  assert.ok(cutting >= 30, `${cutting} of ${came} to cut him off`);
});

test("what they tell each other by radio: him while seen, then on the way he was going for so long, whatever he does", () => {
  for (const [car, speed, ms] of [[false, RUN_SPEED, 3000], [true, 200, 5000]]) {
    const w = world({ posts: [at(10, 10), at(12, 10)], kino: at(98, 162) });
    w.police.alarm(2, w.kino);
    w.kino.hurt = true; // never caught
    Object.assign(w.env.kino, { car, rolling: car, spotted: true, patrolled: true });
    const k = w.kino, guess = w.police.guess, step = speed / 10;
    for (let t = 0; t < 3000; t += 100) { k.y -= step; w.step(); }
    assert.equal(w.police.guess, guess, "one object, kept");
    assert.deepEqual([guess.x, guess.y, guess.vx], [k.x, k.y, 0]);
    assert.ok(Math.abs(guess.vy + speed) < 1, `${guess.vy}`);
    w.env.kino.spotted = false;
    w.seeing = () => false;
    const last = { x: k.x, y: k.y }, vy = guess.vy;
    for (let t = 100; t <= ms + 2000; t += 100) {
      k.x += step; // round the corner: nothing of it reaches them
      w.step();
      assert.deepEqual([guess.x, guess.vx, guess.vy], [last.x, 0, vy], `${t} ms`);
      assert.ok(Math.abs(guess.y - (last.y + vy * Math.min(t, ms) / 1000)) < 1e-6, `car ${car}, ${t} ms: ${last.y - guess.y}`);
    }
    w.env.kino.spotted = true; // seen again, standing
    for (let t = 0; t < 3000; t += 100) w.step();
    assert.deepEqual([guess.x, guess.y, guess.vx, guess.vy], [k.x, k.y, 0, 0]);
  }
});

// Up a street with one after him from behind and one to cut him off, both put where the test says.
function upStreet(seed, behind, cutter) {
  const w = world({ seed, kino: at(98, 162), posts: [at(98, 200), at(98, 202)] });
  w.put(1, at(98, behind), 600000);
  w.put(2, at(98, cutter), 600000);
  w.officers = [1, 2];
  w.police.alarm(2, w.kino);
  w.kino.hurt = true; // never caught
  Object.assign(w.env.kino, { spotted: true, patrolled: true });
  w.run_up = (ms) => { for (let t = 0; t < ms; t += 100) { w.kino.y -= RUN_SPEED / 10; w.step(); } };
  return w;
}

test("who cuts him off and finds nobody where he was taken to be stands there, without going to and fro", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const w = upStreet(seed, 165, 144 + seed % 8);
    w.run_up(3000);
    w.env.kino.spotted = false;
    w.seeing = () => false;
    w.look = () => {}; // the streets stay: nobody is dropped
    const m = w.police.crew.find((c) => c.cuts);
    let was = Infinity, way = 0, turns = 0;
    for (let t = 0; t < 8000; t += 100) {
      w.kino.x += RUN_SPEED / 10;
      w.step();
      const d = Math.hypot(m.p.x - w.police.guess.x, m.p.y - w.police.guess.y), now = d > was + 1 ? 1 : d < was - 1 ? -1 : 0;
      if (t >= 3000 && now) { turns += way && now !== way; way = now; } // from when the guess stands still
      was = d;
    }
    assert.ok(turns <= 1, `seed ${seed}: ${turns} turns`);
  }
});

test("a chase that begins with nobody after him: the partner comes up from behind the first", () => {
  const w = world({ kino: at(98, 162), posts: [at(98, 166), at(98, 130)] });
  w.put(1, at(98, 166), 600000);
  w.officers = [1, 2];
  w.run(100);
  w.police.report({ what: "robbed", p: { id: 950, x: w.kino.x, y: w.kino.y } });
  assert.deepEqual([w.police.state, w.police.crew.length], ["chase", 0]);
  w.run(100);
  assert.equal(w.police.crew.length, 2);
  for (const m of w.police.crew) assert.ok(m.p.y > w.kino.y, `${m.id} at ${Math.round(m.p.y - w.kino.y)}: the far side of him`);
});

test("who is called goes to where it happened: walked off round a corner, he is not found", () => {
  let tried = 0;
  for (let seed = 1; seed <= 30 && tried < 8; seed++) {
    const w = street(seed);
    calledIn(w, w.victim);
    if (w.police.state !== "coming") continue;
    tried++;
    const scene = { x: w.victim.x, y: w.victim.y }, stars = w.police.heat;
    Object.assign(w.kino, at(42, 43)); // 12 cells off, a block between
    w.run(46000, () => w.police.state === "chase");
    let near = Infinity;
    w.run(30000, () => {
      for (const m of w.police.crew) near = Math.min(near, Math.hypot(m.p.x - scene.x, m.p.y - scene.y));
      return w.police.state === "calm";
    });
    assert.ok(near <= 3 * TILE, `seed ${seed}: no nearer than ${Math.round(near)} to the scene`);
    assert.deepEqual([w.police.state, w.police.heat], ["calm", stars], `seed ${seed}`);
  }
  assert.ok(tried >= 8, `${tried}`);
});

test("the one behind is let go of after 3 s on end of it, not added up over several sightings", () => {
  const w = upStreet(1, 164, 180); // out of the picture behind him
  w.margin = 3000; // the streets keep him however far behind he falls
  const m = () => w.police.crew.find((c) => c.id === 2);
  const cutter = (w.run_up(100), m());
  assert.ok(cutter?.cuts);
  w.run_up(2400);
  w.env.kino.spotted = false;
  w.seeing = () => false;
  w.run_up(1000);
  w.env.kino.spotted = true;
  w.seeing = () => true;
  w.run_up(2400);
  assert.equal(m(), cutter, "let go of");
  w.run_up(2000);
  assert.notEqual(m(), cutter, "never let go of");
});

test("a crash told twice in one update is one draw: called in half of the times", () => {
  const w = world(), witness = w.put(900, at(34, 34), 60000), p = { id: -1, x: w.kino.x, y: w.kino.y };
  w.run(100);
  assert.ok(witness);
  let called = 0;
  for (let seed = 1; seed <= 400; seed++) {
    w.again(seed);
    w.police.report({ what: "vehicle", p });
    const once = w.police.state;
    w.police.report({ what: "vehicle", p });
    assert.equal(w.police.state, once, `${seed}: the second one changes nothing`);
    if (once === "coming") called++;
  }
  assert.ok(called >= 168 && called <= 232, `${called} of 400`);
});

test("told twice in one update, first where it is only witnessed, then where they see it: the seen one counts", () => {
  const w = world(), witness = w.put(900, at(34, 34), 60000), p = { id: -1, x: w.kino.x, y: w.kino.y };
  w.run(100);
  assert.ok(witness);
  for (let seed = 1; seed <= 20; seed++) {
    w.again(seed);
    w.patrol = false;
    w.police.report({ what: "vehicle", p });
    w.patrol = true;
    w.police.report({ what: "vehicle", p });
    assert.equal(w.police.state, "chase", `${seed}`);
  }
});

// Four on duty beside the one he hits.
function four() {
  const w = seen();
  for (const id of [2, 3, 4]) w.put(id, at(34, 39), 60000);
  w.officers = [1, 2, 3, 4];
  return w;
}
const fighting = (w) => w.police.crew.filter((m) => m.fights);
const away = (w, m) => Math.hypot(m.p.x - w.kino.x, m.p.y - w.kino.y);

test("beside him on foot nobody is caught: two fight, the others stop 44 away; three with four stars", () => {
  assert.deepEqual([FIGHTERS, LULL_MS, FELL_CELLS], [[0, 2, 2, 2, 3, 3], 25000, 6]);
  const w = four();
  w.hit(w.cop);
  for (const [stars, n] of [[3, 2], [4, 3]]) {
    w.police.restore(stars);
    w.run(8000);
    assert.deepEqual([w.police.state, w.police.offer, w.police.crew.length, fighting(w).length], ["chase", null, 4, n]);
    for (const m of w.police.crew) assert.ok(m.fights ? away(w, m) <= 42 : away(w, m) >= 43.5, `${m.id} at ${away(w, m)}, fights ${m.fights}`);
  }
});

test("on the ground with an officer near who sees him: caught, with the nearest; run over with them near, too; with none within six cells, or in the water, they let him go", () => {
  const down = (more, before) => {
    const w = seen();
    w.put(2, at(34, 37), 60000);
    w.officers = [1, 2];
    fought(w, w.victim);
    w.run(100);
    before?.(w);
    Object.assign(w.kino, { alive: false }, more);
    w.step();
    return w;
  };
  for (const more of [{}, { hurt: true }]) {
    const w = down(more);
    assert.deepEqual([w.police.state, w.police.offer?.officer], ["caught", 2]);
    w.run(1000);
    assert.equal(w.police.state, "caught", "it holds with him on the ground");
  }
  for (const w of [down({ wet: true }), down({}, (w) => { for (const m of w.police.crew) m.p.y = w.kino.y + (FELL_CELLS + 1) * TILE; }), down({}, (w) => { w.seeing = () => false; })])
    assert.deepEqual([w.police.state, w.police.offer, w.mine().length], ["calm", null, 0]);
});

test("he stands and fights for a minute: never caught for not moving", () => {
  const w = seen();
  fought(w, w.victim);
  w.run(60000, () => (assert.notEqual(w.police.state, "caught"), false));
  assert.equal(w.police.state, "chase");
  assert.ok(fighting(w).length);
});

test("one knocked out: nobody new for the lull, one fewer fights, one star more; both out, nobody fights and they still follow him", () => {
  const w = four();
  w.officers = [1, 2];
  fought(w, w.victim);
  w.run(3000);
  assert.deepEqual([w.police.heat, fighting(w).length, w.police.lull], [1, 2, 0]);
  w.officers = [1, 2, 3, 4];
  const [gone] = w.police.crew;
  w.police.report({ what: "felled", p: gone.p });
  w.citizens.dismiss(gone.p, 0);
  assert.deepEqual([w.police.heat, w.police.lull], [2, 1]);
  w.run(LULL_MS - 200, () => (assert.ok(w.police.crew.length === 1 && fighting(w).length <= 1, "one came in his place"), false));
  w.run(6000);
  assert.deepEqual([w.police.lull, w.police.crew.length], [0, 2]);

  const both = four();
  both.officers = [1, 2];
  fought(both, both.victim);
  both.run(3000);
  for (const m of both.police.crew) both.police.report({ what: "felled", p: m.p });
  both.kino.y += 3 * TILE; // along the pavement: across a street they would come right up to him to get off it
  both.run(4000, () => (assert.equal(fighting(both).length, 0), false));
  assert.equal(both.police.state, "chase");
  for (const m of both.police.crew) assert.ok(away(both, m) >= 43.5 && away(both, m) < 56, `${away(both, m)}`);
  for (let n = 0; n < 5; n++) both.police.report({ what: "felled", p: both.police.crew[0].p });
  assert.equal(both.police.heat, 5);
  both.police.slip(0);
  assert.equal(both.police.lull, 0);
});

test("blows to officers: three stars and no more, however many", () => {
  const w = seen();
  fought(w, w.victim);
  w.run(500);
  for (let n = 0; n < 6; n++) { w.hit(w.cop); w.run(4100); assert.equal(w.police.heat, 3); }
  w.police.restore(5);
  w.hit(w.cop);
  assert.equal(w.police.heat, 5);
});

test("in a car that stands: drags, once; still in it 2 s later, caught; if he drives off, neither", () => {
  const stopped = () => {
    const w = seen();
    fought(w, w.victim);
    w.run(100);
    w.officers = [1];
    Object.assign(w.kino, { car: true, rolling: false });
    assert.notEqual(w.run(10000, () => w.police.drags), Infinity);
    assert.equal(w.police.state, "chase");
    return w;
  };
  const w = stopped();
  w.run(1900, () => (assert.equal(w.police.drags, false, "twice"), false));
  assert.equal(w.police.state, "chase");
  w.run(200);
  assert.equal(w.police.state, "caught");

  const off = stopped();
  off.run(1000);
  Object.assign(off.kino, { rolling: true, x: off.kino.x + 8 * TILE });
  off.run(3000, () => (assert.equal(off.police.drags, false), false));
  assert.equal(off.police.state, "chase");
  off.kino.rolling = false;
  assert.notEqual(off.run(10000, () => off.police.drags), Infinity, "it starts over");
  assert.equal(off.police.state, "chase");
});

test("the first one knocked out leaves a place empty, though the star it costs would give one more", () => {
  const w = four(), down = () => {
    const [m] = fighting(w);
    w.hit(m.p);
    w.citizens.knockOut(m.p);
    w.police.report({ what: "felled", p: m.p });
  };
  w.hit(w.cop);
  w.run(8000);
  assert.deepEqual([w.police.heat, fighting(w).length], [3, 2]);
  down();
  assert.equal(w.police.heat, 4);
  w.run(100);
  w.run(5000, () => {
    assert.equal(fighting(w).length, 1);
    for (const m of w.police.crew) assert.ok(m.fights || away(w, m) >= 43.5, `${m.id} at ${away(w, m)}`);
    return false;
  });
  down();
  w.run(100);
  w.run(LULL_MS - 5500, () => (assert.equal(fighting(w).length, 0), false)); // until the first of the two is over
  w.run(LULL_MS);
  assert.equal(w.police.lull, 0);
  assert.ok(fighting(w).length && fighting(w).length === Math.min(FIGHTERS[w.police.heat], w.police.crew.length), `${fighting(w).length} of ${w.police.crew.length}`);
});

test("nobody gives up in the middle of the fight; once it is over the 90 s count again", () => {
  const w = seen();
  fought(w, w.victim);
  w.run(120000);
  assert.equal(w.police.state, "chase");
  assert.ok(fighting(w).length);
  w.kino.wet = true;
  w.run(5000);
  assert.equal(w.police.state, "calm");
});

test("in the water nobody fights him; run over, they do", () => {
  const w = seen();
  fought(w, w.victim);
  w.kino.wet = true;
  w.run(8000, () => (assert.equal(fighting(w).length, 0), false));
  assert.equal(w.police.state, "chase");
  Object.assign(w.kino, { wet: false, hurt: true });
  w.run(1000);
  assert.ok(fighting(w).length);
});

test("when they get to him in his car what they had waited is forgotten: out of it he is not caught on the spot", () => {
  // The officer is kept a few units off, where only the 10 s of standing still have him.
  const stuck = () => {
    const w = seen();
    w.officers = [1];
    fought(w, w.victim);
    w.run(100);
    Object.assign(w.kino, { car: true, rolling: false });
    w.pin = () => { w.cop.x = w.kino.x; w.cop.y = w.kino.y + 45; return false; };
    w.pin();
    assert.notEqual(w.run(15000, () => (w.pin(), w.police.drags)), Infinity);
    return w;
  };
  const out = stuck();
  out.kino.car = false;
  out.pin();
  out.run(1000, out.pin);
  assert.equal(out.police.state, "chase");

  const held = stuck();
  held.run(1900, held.pin);
  assert.equal(held.police.state, "chase");
  held.run(200, held.pin);
  assert.equal(held.police.state, "caught");
});

test("whoever waits for their turn waits on the pavement, not in the street they came across", () => {
  const w = world();
  [33, 34, 35, 36].forEach((r, i) => w.put(i + 1, at(31, r), 60000)); // over the street from him
  w.officers = [1, 2, 3, 4];
  w.run(100);
  w.hit(w.find(1));
  w.run(8000);
  const waiting = w.police.crew.filter((m) => !m.fights);
  assert.ok(waiting.length >= 2, `${waiting.length} waiting`);
  for (const m of waiting) assert.equal(w.citizens.kindAt(m.p.x, m.p.y), KIND.WALK, `${m.id} at ${Math.round(m.p.x - w.kino.x)},${Math.round(m.p.y - w.kino.y)}`);
});

test("with one of them down he gains on them: 100 u more in 5 s straight on", () => {
  const run = (knocked) => {
    const w = upStreet(1, 165, 168);
    w.run_up(1000);
    if (knocked) w.police.report({ what: "felled", p: w.police.crew[0].p });
    w.run_up(5000);
    return Math.min(...w.police.crew.map((m) => away(w, m)));
  };
  const usual = run(false), gained = run(true) - usual;
  assert.ok(gained >= 100, `${Math.round(gained)} u more than ${Math.round(usual)}`);
});

test("while one is down nobody makes for the point ahead of him; after it they do again", () => {
  const w = upStreet(1, 165, 150);
  w.margin = 3000; // nobody dropped with the streets left behind
  w.run_up(1000);
  const cutter = w.police.crew.find((m) => m.cuts);
  // Put ahead of him, short of that point: one who cuts him off goes on to it, away from him; one who follows comes back at him.
  const way = () => {
    Object.assign(cutter.p, { x: w.kino.x, y: w.kino.y - 170 });
    const { y } = cutter.p;
    w.run_up(100);
    return Math.sign(cutter.p.y - y);
  };
  assert.equal(way(), -1);
  w.police.report({ what: "felled", p: w.police.crew.find((m) => m !== cutter).p });
  assert.equal(way(), 1);
  w.run_up(LULL_MS);
  assert.equal(w.police.lull, 0);
  assert.equal(way(), -1);
});
