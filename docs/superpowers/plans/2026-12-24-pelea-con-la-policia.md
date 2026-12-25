# The police fight him: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** officers who reach Kino in a chase on foot fight him, two or three at a time; only once he is on the ground is he caught.

**Architecture:** `police.mjs` decides which officers may fight and when he is caught; the new `cops.mjs` moves, poses and strikes with those officers and says what his blows do to them; `fight.mjs` keeps Kino's own blows and asks `cops.mjs` about officers. `main.js` wires them. Neighbours' fights do not change.

**Tech stack:** plain JavaScript modules, `node:test`. No dependencies.

**Spec:** `docs/superpowers/specs/2026-12-24-pelea-con-la-policia-design.md`

## Global constraints

- Two officers hit him at a time; three with 4 or 5 stars. `FIGHTERS = [0, 2, 2, 2, 3, 3]` by heat.
- One knocked out: for 25000 ms he is not replaced, one fewer may fight, all go at 0.75 of their step and nobody cuts him off.
- Knocking one out: +1 star, `MOST_WANTED` at most. A blow to an officer during a chase: 3 stars at least, never more than he had.
- Caught only when `kino.alive` is false in state "chase", on foot, not in the water, with an officer of `crew` awake within 6 cells who sees him. Else what happens today.
- The traffic stop (state "pull") does not change at all.
- Paying gets him up with 30 of health; the station, with all of it.
- `police.state`, `police.offer`, `police.answer(pay | go | offer | warn | run)` and `game/police-hud.mjs` do not change: another session is redrawing that box.
- No allocation per frame; comments in English, only for the why, in the voice of the file; no new files but `game/cops.mjs` and `test/cops.test.mjs`.
- Commits as `kinotvapp` (already this repo's config), with no co-author line. Never push.
- Do not run `test/main-smoke.test.mjs` unless the task says so (it takes 4 minutes and over 4 GB).

## Review focus

- He stands and fights for more than 10 s: the "cannot be reached" rule must not catch him in the middle of it (Task 2).
- An officer is hurt or knocked out by a car, or thrown in the lake, in the middle of the fight: he leaves the fight, nothing stays posed or held (Tasks 1, 2).
- He is knocked down by two at once, or by a neighbour or a car with officers beside him: caught once, one box (Tasks 2, 4).
- He pays or wakes in the morning: on his feet, the fainting does not go on to the hospital (Tasks 3, 4).
- He gets on a bus, into a shop or into a car in the middle of the fight: the officers stop posing and go on as today (Tasks 1, 2, 4).

---

### Task 1: The officers' side of the fight

**Files:** create `game/cops.mjs`, `test/cops.test.mjs`. Read first: `game/stance.mjs`, `game/brawls.mjs`, `fightBack`, `blocks`, `jabOf` and `land` in `game/fight.mjs`. Touch nothing else.

**Interfaces**
- Consumes: `citizens` (`move(p, dx, dy, street)`, `standable(x, y, street)`, `inStreet(p)`, `held(p)`, `knockOut(p)`), `POSE`, `random`, `hash`, `stand` of `citizens.mjs`; `BODY, GAP, DEPTH, spotBeside, thrust, recoil` of `stance.mjs`; `dirIndex` of `walker.mjs`. `crew` items `{ id, p, fights }`: `fights` true while this officer may hit him.
- Produces:
```js
/** hitKino(damage, p): takes his health, false when he cannot be hurt now; flinch(dx, dy): he is thrown, the unit vector of the push. */
export function createCops({ citizens, hitKino, flinch, seed = 1 })
// -> {
//   events, count,            // as fight.mjs: { type: "hurt", x, y, dx, dy, who, says: "" }, records reused; x, y where Kino is
//   takes(p): boolean,        // is p one of the crew given to the last update, awake? Then his blows hurt them
//   blow(p, damage, rush): "block" | "hurt" | "down",  // his blow has landed on p; rush 0 to 1: how fast he strikes (fight.mjs)
//   rival(x, y): person | null,  // the nearest who is fighting him, for his guard
//   update(dt, kino, crew),   // after police.update; kino { x, y, vx, vy, alive }
//   reset() }                 // everybody out of their pose, now
```

**Rules**
- Never calls `citizens.hold` or `release`: they stay `police.mjs`'s (`p.by === "police"`). Only `p.pose`, `p.dir`, `p.jab`, `p.blowMs` and `citizens.move`.
- New to the crew: `p.energy = 100`, first blow after 500 ms.
- With `fights`: on guard facing him, `stand(p)`, going to their place at 90 u/s: the first to the side he is on, the second to the other side, the third in front (south, `GAP` below him); a place that cannot be stood on is not gone to. They never leave the pavement for the street unless he is in it.
- Blow: 180 ms, lands at 120 if he is within 34 u; begins within 30 u, `GAP_MS = 1500` + up to 500 after the last of theirs. `DAMAGE = 14`. Two blows of different officers never land within `APART_MS = 500` of each other: the later one waits to begin. Landed: `hitKino(DAMAGE, p)`; when it returns true, the event and `flinch`.
- `blow()`: on guard they stop 35 % at rush 0 to 80 % at rush 1, never more than two in a row, and never the one that finishes them. "block": 1 of energy, and they answer at once with their own blow, if `APART_MS` allows it. "hurt": `damage` of energy, `POSE.HURT` for 200 ms, their blow cancelled. "down": energy 0, `citizens.knockOut(p)`.
- `jab` and `blowMs` as `jabOf` in `fight.mjs` gives them for a punch, a hurt one, and one who answers a stopped blow. They do not kick.
- Not `fights`, and not hurt: `POSE.NONE` once, and not touched again. Gone from the crew, recycled (`p.id` changed) or `!kino.alive`: forgotten, and out of the pose if still held by "police".

- [ ] Tests first (`test/cops.test.mjs`), on an open floor as `world()` of `test/fight.test.mjs` makes, steps of 10 ms, officers held with `citizens.hold(p, "police")`:
  - "two at once stand one on each side of him, and the third in front": after 1500 ms, `dx` of the first two of opposite signs and `|dx|` within 1 of `GAP`; the third `dy` within 1 of `GAP`.
  - "their blows land at 120 ms for 14, and never two within 500 ms": 20 s with three; every gap between hits >= 500, and more hits with three than with one.
  - "his blow hurts an officer, who may stop it, never three in a row; the last one knocks them out": `blow(p, 11, 1)` until "down"; most "block" in a row is 2; then `p.out > 0`, `takes(p) === false`.
  - "a stopped blow is answered; one that hurts cancels theirs".
  - "hurt, they stand up on guard after 200 ms, still held by the police": `p.by === "police"` throughout.
  - "off the fight, gone from the crew, recycled, or with him on the ground, nobody is left in a pose" (four cases).
  - "an officer run over in the middle of it (`citizens.knockOut` from outside) is dropped and the others go on".
  - "they never step off the pavement after him, nor into the water".
  - "the same at 60 and 25 frames a second": hits in 60 s differ by less than 10 %.
- [ ] Run `node --test test/cops.test.mjs`: fails, no module. Implement. Run again: passes.
- [ ] Commit: `feat: the officers' side of a fight with Kino (cops.mjs)`

### Task 2: The police fight, and take him only from the ground

**Files:** modify `game/police.mjs`, `test/police.test.mjs`, `test/police-map.test.mjs`, `test/patrol.test.mjs`. Touch nothing else.

**Interfaces**
- Consumes: `kino.wet` (new in `update`'s env, absent means false): he is in the water.
- Produces: `crew[i].fights` (boolean); `police.drags` (true only in the update in which they get to him in his standing car: the caller puts him out of it); `police.lull` (how many were knocked out in the last 25 s); `report({ what: "felled", p })`; `export const FIGHTERS, LULL_MS, LULL_PACE, FELL_CELLS`.

**Rules**
- `chasing()`: on foot, seen, not hidden, an officer `fights` from 30 u until 42 u. At most `FIGHTERS[heat]` of them; while some are out, as many as the stars before the first of them allowed, less `lull` (never under 0: the star of a knock-out must not let another in): those already fighting first, then the nearest. One who has no place among them stops at 44 u instead of `STOP_AT`. Whoever `fights`, or is in a pose other than NONE, is not walked by `police.mjs`.
- `had()` stays for `pulling()`. In `chasing()`, on foot: near him is no catch; only `CATCH.wait` ms without moving more than `CATCH.still` with nobody fighting him and an officer who has a place among the fighters and cannot get nearer than 30 u: `caught(m)` as today.
- In his car, standing: what caught him today (`had`) sets `drags` instead. Still in it, and standing, 2000 ms later (there is no room to get out): `caught(m)`, as today. If he drives off, it starts over.
- `update()` with `!kino.alive`: state "caught" goes on (`holding()`); state "chase", not `kino.car`, not `kino.wet`, an officer of `crew` awake, within `FELL_CELLS = 6` cells who sees him: `caught()` with the nearest; else `lose()` as today.
- `report`: "blow" to an officer in state "chase": heat `max(3, heat)`, `unseen = 0`, no "worse". "felled": heat + 1 up to `MOST_WANTED`, one more in the lull. `makeUp()` and the `send()` of `chasing()` do nothing while `lull > 0`.
- The lull ends one by one, 25000 ms after each was knocked out, and at `end()`. While it lasts the step of all is `LULL_PACE = 0.75` of what it would be, and the `cuts` follow him straight like the others.

- [ ] Tests first. In `test/police.test.mjs` a helper plays the fight without `cops.mjs`: `beaten(w)`, given to `w.run` as part of `until`, sets `w.kino.alive = false` once somebody has had `fights` for 400 ms. Tests that ran until "caught" beside him use it and keep what they assert afterwards. New tests:
  - "beside him on foot nobody is caught: two fight, the others stop 44 away; three with four stars".
  - "on the ground with an officer near who sees him: caught, with the nearest; run over with them near, too; with none within six cells, or in the water, they let him go".
  - "he stands and fights for a minute: never caught for not moving".
  - "where they cannot reach him: caught after 10 s, as before" (the test at `:607`).
  - "one knocked out: nobody new for 25 s, one fewer fights, one star more; both out, nobody fights and they still follow him".
  - "blows to officers: three stars and no more, however many".
  - "in a car that stands: `drags`, once; still in it 2 s later, caught; if he drives off, neither".
  - "a traffic stop: as it was", unchanged tests at `:906`, `:922`, `:932` pass untouched.
  - `test/police.test.mjs:999` keeps its meaning only for nobody near.
- [ ] `test/police-map.test.mjs` and `test/patrol.test.mjs`: "caught" becomes "reached" (somebody `fights` for 400 ms, or `drags`), same shares.
- [ ] Run each file alone (`patrol` takes over two minutes: in the background, or by `--test-name-pattern`). All pass.
- [ ] Commit: `feat: the police fight him and take him only from the ground`

### Task 3: His blows on officers, and getting up

**Files:** modify `game/fight.mjs`, `test/fight.test.mjs`, `game/health.mjs`, `test/health.test.mjs`. Touch nothing else.

**Interfaces**
- Produces: `createFight({ ..., officers = null })`, `officers: { takes(p), blow(p, damage, rush), rival(x, y) }` as Task 1 gives them; `fight.flinch(dx, dy)`: he is hurt 250 ms, his blow cancelled, as by a foe's blow (the code of `fightBack` made shared); `health.rise(n)`: from "off" to "alive" with `n`, 2000 ms invulnerable; `health.restore()` also leaves him "alive".

**Rules**
- `land()`, before the `untouchable` check: `officers?.takes(p)` -> `officers.blow(p, damage, rush)`. "block": the event and `tell("hit", p)`, as today for an officer. "hurt": event of the blow with `who`, `says: ""`, `tell("hit", p)`, `push()` by `back`. "down": the same without the push, then `emit("down", ...)` and `tell("lost_to_kino", p)`. All three show his energy in the bar. Never `takeOn`, never `hold`.
- `untouchable` stops no blow on somebody lying there: an officer on the ground can be stamped on.
- On guard and facing: with no foe, `officers.rival(kx, ky)` within `ON_GUARD` does what the foe does for `pose` and `dir`, and for whom he hits first.

- [ ] Tests first: "his blows on an officer who fights him: what `officers.blow` says is what is told and heard" (three results, `foe` stays null, `p.by` stays "police"); "an officer on his beat still stops the blow"; "an officer out cold can be stamped on"; "on guard facing the nearest officer who fights him"; "flinch: hurt 250 ms, his blow cancelled"; in `health.test.mjs`: "rise: from the ground, with what he is given, and no faint goes on"; "restore from the ground too".
- [ ] Run `node --test test/fight.test.mjs test/health.test.mjs`: the new ones fail. Implement. All pass.
- [ ] Commit: `feat: Kino's blows reach officers who fight him; getting up from the ground`

### Task 4: Wiring, and the whole game

**Depends on 1, 2 and 3.**

**Files:** modify `game/main.js`, `test/main-smoke.test.mjs`, `docs/superpowers/plans/2026-12-22-fichas.md` (lines 196, 431, 438, 443: a note that this replaces them), `docs/superpowers/plans/2026-12-22-peleas.md` ("As built").

**Rules**
- `cops = createCops({ citizens, hitKino, flinch: (dx, dy) => fight.flinch(dx, dy) })`, given to `createFight` as `officers`; `cops.update(dt, kinoState, police.state === "chase" ? police.crew : [])` right after `police.update` in `policing()` (one empty array, kept), its events through `onFight`. `hitKino(damage, p = city.fight.foe)` tells `beat_kino` of `p`.
- `copEnv.kino.wet = dip.sinking`. `police.drags`: `city.taking.press()`, which gets him out of the car he drives.
- `tell`: `lost_to_kino` by him of an officer reports "felled".
- `arrest()`: `cops.reset()`, `offT = 0`. `answered()` that sets him free: `health.rise(30)` if he is "off". `release()`: `health.restore()` is enough.
- In a chase, `fight.foe` null and somebody fighting him: shops, cinema, buses and taking a car are refused as with a foe (`fight.foe || cops.rival(...)`, in one helper).

- [ ] Smoke tests: `:1741`, `:2277`, `:2403`, `:2482` as `test/police.test.mjs` had to change; new: "chased on foot: they hit him, he falls, the box opens with him lying there; he pays and is on his feet with 30" and "he knocks one out, runs, and gets away". The clock does not run while the box is open.
- [ ] Run `node --max-old-space-size=8192 --test test/main-smoke.test.mjs` once, with 8 GB free. All pass.
- [ ] Commit: `feat: a chase on foot is a fight`

### Task 5: How hard, and how it looks (leader)

- [ ] A scratch duel with the real `cops.mjs`, `fight.mjs`, `health.mjs`, tapping every 180, 500 and 1000 ms, 200 fights each, from full health: against one, Kino wins 55 to 80 %; two, 15 to 40 %; three, under 10 %. Only `DAMAGE`, `GAP_MS`, `APART_MS` and the blocks of `cops.mjs` are moved. A test keeps the shares.
- [ ] Frame by frame in the real game, by day: two and three officers around him, one knocked out, him on the ground with the box.
- [ ] Whole suite, then a review of the whole branch.
