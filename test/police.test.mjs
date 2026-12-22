import test from "node:test";
import assert from "node:assert/strict";
import { KIND, POSE, createCitizens } from "../game/citizens.mjs";
import { createFight } from "../game/fight.mjs";
import { createMoney } from "../game/money.mjs";
import { createMemory } from "../game/memory.mjs";
import { describe } from "../game/describe.mjs";
import { createPolice, crookedOf, CATCH, RUN_SPEED, POLICE_PACE } from "../game/police.mjs";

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

function world({ seed = 1, dt = 100, posts = [at(34, 50), at(36, 50), at(50, 34), at(50, 36), at(18, 34), at(34, 18)], kino = at(34, 34) } = {}) {
  const citizens = createCitizens({ cols: COLS, rows: COLS, kinds: KINDS, perSector: 0, max: 64, seed });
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
    const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.ceil(d / 16);
    for (let i = 1; i < n; i++) if (citizens.kindAt(a.x + (b.x - a.x) * i / n, a.y + (b.y - a.y) * i / n) === KIND.SOLID) return false;
    return w.seeing(a, b);
  };
  w.find = (id) => { for (let i = 0; i < citizens.count; i++) if (citizens.at(i).id === id) return citizens.at(i); return null; };
  w.officers = OFFICERS.slice(0, posts.length);
  const officers = () => w.officers.map((id, i) => { const p = w.find(id); return { id, x: p?.x ?? posts[i].x, y: p?.y ?? posts[i].y, partner: OFFICERS[i ^ 1], place: null }; });
  w.police = createPolice({ officers, citizens, see, seed, money, station: at(10, 7), stop: (p) => w.fight?.foe === p && w.fight.reset(), tell: (what, p, by) => w.told.push([what, p.id, by]) });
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
    let goal = null, last = -1, from = null;
    const dice = () => (rng = (rng * 48271) % 2147483647);
    return () => {
      const k = w.kino, c = Math.floor(k.x / TILE), r = Math.floor(k.y / TILE);
      if (!goal || Math.hypot(goal.x - k.x, goal.y - k.y) < speed * dt / 1000 + 1 || Math.hypot(goal.x - k.x, goal.y - k.y) > 2 * TILE) {
        const ways = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dc, dr], d) => ({ d, c: c + dc, r: r + dr })).filter((n) => n.c > 0 && n.r > 0 && n.c < COLS - 1 && n.r < COLS - 1 && KINDS[n.r * COLS + n.c] !== KIND.SOLID);
        const on = ways.find((n) => n.d === last);
        let way = on && dice() % 100 < 80 ? on : ways[dice() % ways.length];
        // Who runs keeps to a heading away from them, but 3 corners in 10 he takes any way. The share that gets away hangs on
        // this: about 1 % with every corner at random, 99 % with 1 in 10, 92 % with 1 in 5, 50 % with 1 in 3.
        const cops = w.mine();
        if (!cops.length) from = null;
        else from ??= { x: k.x, y: k.y, ux: 0, uy: 0 };
        if (from && !from.ux && !from.uy) {
          const d = Math.hypot(k.x - cops[0].x, k.y - cops[0].y) || 1;
          from.ux = (k.x - cops[0].x) / d; from.uy = (k.y - cops[0].y) / d;
        }
        if (speed === RUN_SPEED && cops.length && dice() % 100 >= 30) {
          let best = -Infinity;
          for (const n of ways) {
            const p = at(n.c, n.r), near = Math.min(...cops.map((o) => Math.hypot(o.x - p.x, o.y - p.y)));
            const score = Math.min(near, 160) + ((p.x - k.x) * from.ux + (p.y - k.y) * from.uy) * 2 - ((n.d ^ 1) === last ? 40 : 0) + dice() % 24;
            if (score > best) { best = score; way = n; }
          }
        }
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

// Somebody beside Kino who is hit, and an officer a few cells up the same street.
function seen(o = {}) {
  const w = world(o);
  w.victim = w.put(900, at(34, 34), 60000);
  w.cop = w.put(1, at(34, 39), 60000);
  w.run(100);
  return w;
}

test("an officer who sees a blow comes at once, shouting; a player who stands is caught", () => {
  const w = seen();
  assert.equal(w.police.state, "calm");
  w.hit(w.victim);
  assert.equal(w.police.state, "chase");
  assert.equal(w.police.heat, 1);
  w.step();
  assert.deepEqual(w.police.say, { es: "¡Alto!", en: "Stop!" });
  assert.equal(w.cop.by, "police");
  const took = w.run(20000, () => w.police.state === "caught");
  assert.ok(took < 10000, `${took} ms`);
  const offer = w.police.offer;
  assert.ok(OFFICERS.includes(offer.officer));
  assert.equal(offer.crooked, crookedOf(offer.officer, 1));
  assert.deepEqual([offer.price, offer.canPay], [60000, true]); // 30 % of 200.000
  assert.ok(Math.hypot(w.find(offer.officer).x - w.kino.x, w.find(offer.officer).y - w.kino.y) <= CATCH.near);
});

test("caught only after 400 ms beside him, and never while he is hurt", () => {
  const w = seen();
  w.hit(w.victim);
  w.kino.hurt = true;
  w.run(20000);
  assert.equal(w.police.state, "chase");
  w.kino.hurt = false;
  assert.ok(w.run(2000, () => w.police.state === "caught") >= 400);
});

test("defending himself is no offence, and nobody who was not offended against is after him", () => {
  const w = seen();
  w.police.report({ what: "attack", p: w.victim });
  w.hit(w.victim);
  w.run(30000);
  assert.deepEqual([w.police.state, w.police.heat, w.mine().length], ["calm", 0, 0]);
});

test("an attack after Kino hit them does not undo it", () => {
  const w = seen();
  w.hit(w.victim);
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

test("a neighbour calls: a pair comes 12 to 20 s later, from out of view", () => {
  let called = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const w = world({ seed, posts: [at(10, 10), at(12, 10)] });
    const victim = w.put(900 + seed, at(34, 34), 90000);
    w.run(100);
    w.hit(victim);
    if (w.police.state === "calm") continue;
    called++;
    assert.equal(w.police.state, "coming");
    let came = 0;
    for (let t = 100; t <= 25000 && !came; t += 100) {
      w.step();
      const mine = w.mine();
      if (mine.length) {
        came = t;
        for (const p of mine) assert.ok(p.x < w.view.x || p.x > w.view.x + w.view.w || p.y < w.view.y || p.y > w.view.y + w.view.h, "popped up in view");
        assert.equal(mine.length, 2);
      }
    }
    assert.ok(came >= 12000 && came <= 20100, `${came} ms`);
    assert.notEqual(w.run(30000, () => w.police.state === "caught"), Infinity, "they never got to him");
  }
  assert.ok(called >= 4, `${called} of 12 called`);
});

test("about 30 % do not call", () => {
  let called = 0;
  for (let id = 0; id < 200; id++) {
    const w = world({ posts: [at(10, 10)] });
    const victim = w.put(1000 + id, at(34, 34), 90000);
    w.run(100);
    w.hit(victim);
    if (w.police.state === "coming") called++;
  }
  assert.ok(called > 120 && called < 160, `${called} of 200`);
});

test("heat: one for a blow, two for three in a minute or a robbery, three for an officer; two officers, up to four", () => {
  const w = seen();
  w.kino.hurt = true; // not caught meanwhile
  w.hit(w.victim); w.hit(w.victim);
  assert.equal(w.police.heat, 1);
  w.hit(w.victim);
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
  w.hit(w.victim);
  w.hit(w.victim); w.hit(w.victim);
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
  w.hit(w.victim);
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
  w.hit(w.victim);
  w.officers = [1];
  w.step();
  w.citizens.hold(w.cop); // run over
  w.run(200);
  assert.equal(w.cop.by, null);
  assert.equal(w.police.state, "calm");
  const c = seen();
  c.hit(c.victim);
  c.run(20000, () => c.police.state === "caught");
  for (const p of c.mine()) c.citizens.hold(p);
  c.step();
  assert.notEqual(c.police.state, "caught");
  assert.equal(c.police.offer, null);
});

test("Kino switched off or under water: it is over", () => {
  const w = seen();
  w.hit(w.victim);
  w.kino.alive = false;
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
    w.hit(w.victim);
    w.run(20000, () => w.police.state === "caught");
    assert.equal(w.police.state, "caught");
    return w;
  }
  assert.fail("no such officer");
}

const total = (w, ids) => w.money.wallet.balance + ids.reduce((sum, id) => sum + w.money.savings(w.person(id)), 0);

test("the crooked one takes the money and lets him go; both remember it, and who saw it", () => {
  const w = caught(true), before = total(w, [1]);
  const r = w.police.answer("pay");
  assert.deepEqual(r, { free: true, officer: 1, paid: 60000 });
  assert.equal(total(w, [1]), before);
  assert.equal(w.money.wallet.balance, 140000);
  assert.deepEqual([w.police.state, w.police.heat, w.mine().length, w.police.offer], ["calm", 0, 0, null]);
  assert.deepEqual(w.told.filter(([what]) => what === "bribed").map(([, id]) => id).sort(), [1, 900]);
});

test("the price: a share by what he did, at least $ 20.000, and who has not enough goes to the station", () => {
  const poor = caught(true, { before: (w) => w.money.wallet.pay(185000, "x") });
  assert.deepEqual([poor.police.offer.price, poor.police.offer.canPay], [20000, false]);
  assert.ok(poor.police.answer("pay").station);
  assert.equal(poor.money.wallet.balance, 15000);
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
    let since = -1, started = 0, ended = 0, sightAt = -1, last = "calm";
    for (let t = 0; t < 3600000 / (dt < 30 ? 4 : 1); t += dt) {
      if (w.police.state === "caught") {
        const whom = 1000 + started, round = [...OFFICERS, ...Array.from({ length: started + 1 }, (_, i) => 1000 + i)], before = total(w, round);
        w.money.rob(w.person(whom));
        const r = w.police.answer(w.police.offer.crooked ? "pay" : "go");
        assert.equal(total(w, round), before);
        assert.ok(r.free || r.station);
        if (!r.free) w.clock.ms = r.station.until;
      } else walk();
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
        if (victim && cop) w.hit(victim);
      }
      w.step();
      const s = w.police.state;
      assert.ok(["calm", "coming", "chase", "caught"].includes(s), s);
      if (s !== "calm" && since < 0) { since = t; started++; sightAt = -1; }
      if (s === "chase" && sightAt < 0) sightAt = t;
      if (s === "caught" && last !== "caught" && sightAt >= 0) { const k = running ? "run" : "walk"; rates[k][0]++; rates[k][1]++; if (!running) rates.walk[2] = Math.max(rates.walk[2], t - sightAt); }
      if (s === "calm" && since >= 0) { ended++; if (last !== "caught" && sightAt >= 0) rates[running ? "run" : "walk"][1]++; since = -1; }
      assert.ok(since < 0 || t - since < 20100 + 90000 + 4100, "a chase with no end");
      if (s === "calm") assert.ok(w.mine().length <= 1, "held while calm");
      last = s;
    }
    assert.ok(started > 3 && started - ended <= 1, `${started} ${ended}`);
  }
  const share = (k) => rates[k][0] / rates[k][1];
  console.log(`walking caught ${rates.walk[0]}/${rates.walk[1]}, slowest ${Math.round(rates.walk[2])} ms; running caught ${rates.run[0]}/${rates.run[1]}`);
  assert.ok(share("walk") > 0.95 && rates.walk[2] < 20000);
  assert.ok(1 - share("run") >= 0.6 && 1 - share("run") <= 0.8, `got away ${1 - share("run")}`);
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
  w.hit(victim);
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
  w.hit(w.victim);
  w.run(2000);
  assert.equal(w.cop.by, "brawl");
});

test("no chase goes on for ever: after 90 s they give up though they see him", () => {
  const w = seen();
  w.kino.hurt = true; // never caught
  w.hit(w.victim);
  w.run(89000);
  assert.equal(w.police.state, "chase");
  w.run(6000);
  assert.equal(w.police.state, "calm");
});
