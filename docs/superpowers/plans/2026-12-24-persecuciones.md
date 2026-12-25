# Chases, crashes and calmer police: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** police that take their time over a fight, vehicles that are pushed by a crash, and patrol cars that ram and cut off.

**Architecture:** all game logic is pure modules (`game/*.mjs`, no DOM, no GL) wired in `game/main.js`. The push is a sliding velocity on the body of `driving.mjs`; `shove.mjs` lends
that body to the vehicle that was hit and gives it back to its lane. `cutoff.mjs` says where each patrol car heads; `emergency.mjs` finds the way as today.

**Tech stack:** plain ES modules, `node --test`. No dependencies.

**Spec:** `docs/superpowers/specs/2026-12-24-persecuciones-design.md`

## Global constraints
- Comments and names in simple English like the code around; one-line comments that say why. Lines may be long, as they are here. Text for the player `{ es, en }`.
- No allocation per frame in what runs every frame (reuse objects, as the modules do).
- Units and u/s, `dt` in ms, angles 0 up and clockwise, y down. `hx = sin(angle)`, `hy = -cos(angle)`.
- Do not touch `kino-files.json`, `kino-plugin.json` nor the signature: the lead builds. Commits as the repo's configured user, with no co-author line.
- A test that pinned the old behaviour is changed to the spec's new one, never deleted or loosened to pass. Say which in the report.
- Run the tests of the files you touch and of whoever imports them; the whole suite before the last commit of the task.

## Review focus
1. He hits a car in the middle of a junction or by a wall, where there is no lane beside it: it still ends on a lane or off the street within 30 s (Task 4).
2. He hits the same car again while it slides, or drives off in it, or it dissolves, while `shove.mjs` has it: nobody is left moving a car that is gone (Task 4).
3. Two blows, a pause of 20 s, two blows with an officer looking: two short fights, no chase (Task 1).
4. He is chased against the traffic, on the pavement or in a park, where no lane goes his way: the cutters fall back to following him (Tasks 3, 6).
5. The page is slow (dt 50 ms) at five stars: no patrol car nor pushed one goes through a wall (Tasks 2, 6).

## Waves
1, 2, 3 at once (each its own worktree) -> 4 and 5 at once -> 6 -> 7.

---

### Task 1: calls and officers that take their time

**Files:** modify `game/police.mjs`; test `test/police.test.mjs`. Not `main.js`.

**Interfaces.** Produces, exported: `FIGHT = { seen: 3000, over: 10000, call: 25, come: 30000, spread: 30001 }`, `GRAVE = { call: 50, come: 25000, spread: 20001 }`, `HEARD_MS = 10000`
(`call` in %, `come + hash % spread` ms). `report()`, `update()` and the rest keep their signatures.

- `offence(level, p)` becomes `offence(level, p, brawl)`; brawl: `what === "blow"` and not to an officer.
- Who can call: anybody awake, not an officer, within `CALL_CELLS` who sees it. The luck is one draw for each fight (the first time somebody sees it) or each grave offence, not one per person:
  `SILENT` goes.
- A fight: `{ last, seenFrom, asked }`, new when `now - last > FIGHT.over`. An officer steps in (`chase()`, with the heat it has earned) at a blow he sees with `now - seenFrom >= FIGHT.seen`; seenFrom is
  the first blow of that fight that an officer saw. Before that, uncalled, neither star nor state changes.
- `coming()`: the officers on the beat are asked only once `HEARD_MS` have gone since the call.
- What he does while state is "chase" or "coming" counts as today (worse by one, `WORSE_MS`).

- [ ] Tests first, in the file's own style (`world`, `seen`):
  - `one blow in front of an officer: nothing; still at it 3 s later: he comes` — after `w.hit(victim)`: state "calm", heat 0; blows at 1 s, 2 s: "calm"; at 3.1 s: "chase".
  - `two short fights 20 s apart are no long one` — blows at 0 and 1 s, 21 and 22 s, officer looking: "calm", heat 0.
  - `one fight in four is called in, however many see it and however many blows` — 400 seeds, 3 neighbours, 5 blows within 5 s, no officer in sight: called in 18 to 32 %.
  - `a robbery is called in half of the times, and they take 25 to 45 s; a fight 30 to 60 s` — 200 seeds: 40 to 60 %; every arrival within its bounds (+200 ms of step).
  - `an officer who passes by hears of a call after 10 s` — called, an officer put in sight at once: "coming" until 10 s, then "chase".
  - `a blow to an officer, a robbery or a run over that an officer sees: at once` — "chase" in the same call.
- [ ] Run `node --test test/police.test.mjs`: the new ones fail.
- [ ] Implement; move the existing tests that begin a chase with one blow onto a helper that begins it by the new rule (e.g. blows at 0 and 3.1 s).
- [ ] `node --test test/police.test.mjs test/police-map.test.mjs test/police-hud.test.mjs test/fight.test.mjs test/main-smoke.test.mjs` pass. Commit `feat: a fight is not always called in, and an officer steps in only when it goes on`.

### Task 2: a body that can be pushed

**Files:** create `game/impact.mjs`; modify `game/driving.mjs`; test `test/impact.test.mjs`, `test/driving.test.mjs`.

**Interfaces.** Produces:
- `impact.mjs`: `MASS = { moto: 0.35, car: 1, heavy: 4 }`, `GIVE = 0.25`, `massOf(car)` (Infinity for `car.line`),
  `impulse(car, c, by, out)` -> out `{ vx, vy, spin }`; c: `{ x, y, nx, ny, blow }`, the unit normal n from `car` towards whoever struck it; by: the striker's mass,
  `ranInto(a, b, nx, ny)` -> did a drive into b rather than b into a? n from b to a: `-(a.h * a.speed) . n >= (b.h * b.speed) . n`.
- `driving.mjs`: entries of `crashes` also have `nx, ny` (from the other car to this body); `createDriving({ grids, cars, weigh = () => Infinity, least = BLOW })`: weigh(car), the mass of
  another that will move, Infinity for one that stays; least: from how much u/s on a touch is a crash; `body.shove(vx, vy, spin)` adds to its slide; `body.sliding` (getter): does it still slide.

The arithmetic, with r from the car's middle to (x, y), k = (length^2 + width^2) / 12, arm = r x (-n) = -(rx * ny - ry * nx), m = massOf(car), e = m / (1 + arm^2 / k):
`v = (1 + GIVE) * blow * by / (by + e) * e / m`; `vx = -nx * v`, `vy = -ny * v`, `spin = arm * v / k`, spin capped at +-5 rad/s. m = Infinity: all 0.

The slide: on top of the driving in `update()`, in the same sub-steps (count the slide's speed when working out `steps`), out of walls and cars with `push()`; what goes into what it touches is
lost, and it makes no entry in `crashes` nor `hit`. It slows by 150 u/s2 and the turn by 6 rad/s2, never past 0. `enter()` and `leave()` end it.

The striker: where `weigh(car)` is finite, share = its mass / (its mass + own), and the speed after the crash is `v0 - (1 + GIVE) * blow * share * |h . n|` in the direction it had (v0: before the
touch), dazed only if that sends it back. Infinity: exactly as today, so the existing tests pass unchanged.

- [ ] Tests first:
  - impact: `straight into the back of a car at 200: it goes off at 125, without turning` (by 1, m 1: v = 1.25 * 200 / 2; spin 0); `a bike goes further than a car, a truck hardly, a TransmiKino not at all`; `on its corner it turns the way it was hit, and goes slower than hit in the middle` (both sides, sign of spin checked by turning the angle);
    `ranInto`: from behind, head on, standing.
  - driving: `pushed while it stands it slides and stops in about a second, 30 to 70 units at 125 u/s`; `pushed into a wall: never in it, at 16 and 50 ms`; `pushed and turned: angle, hx and hy agree`; `into one that moves (weigh 1) it keeps 0.3 to 0.45 of its speed; into one that stays it bounces as before`; `a crash says from which side`; `least: a touch of 10 u/s counts for one made with least 8`.
- [ ] They fail; implement; `node --test test/impact.test.mjs test/driving.test.mjs test/taking.test.mjs test/patrol.test.mjs` pass. Commit `feat: a vehicle's body can be pushed, by weight and by where it is hit`.

### Task 3: where to cut him off

**Files:** create `game/cutoff.mjs`; test `test/cutoff.test.mjs`.

**Interfaces.** Consumes `buildLanes()` (`{ nodes: [{ c, r, dir, next, prev }], at(c, r, d), cols, rows }`, DIR). Produces `ROLES = ["behind", "ahead", "left", "right", "far"]` and
`createCutoff({ lanes, tile = 32 })` -> `{ at(role, kino, out) }`; kino: `{ x, y, vx, vy }`; out gets `x, y`, the middle of a lane cell; returns false (out untouched) when there is no such point.

- "ahead": 10 cells on along the street he is on, straight on at junctions; "far": 18. Where the street ends sooner: its last cell if that is 4 cells or more from him, else false.
- "left", "right": at the first junction ahead within 14 cells with a street to that side of his heading: 5 cells into it (or as far as it goes, 2 at least).
- His street: the lane node within 2 cells whose dir is the main axis of (vx, vy); against the traffic too, by the lane beside it. None, or slower than 40 u/s: false. "behind": always false.

- [ ] Tests first, on a small grid of streets made with `buildLanes` as in `test/carhits.test.mjs`, and on the real map (`loadMap`, `laneRoad`, `busways`, as in `test/patrol.test.mjs`): `ahead and far are in front of him, on his street`; `left and right are off his street, each on its own side, for the four headings`; `a dead end, no street, standing, on the grass: none`; `on the real map, from 200 lane cells: whatever it gives is a lane cell in front of him, 0.05 ms each on average`.
- [ ] They fail; implement (walk `next` for the same dir; no search over the whole map); pass. Commit `feat: where to cut off somebody who drives away`.

### Task 4: what he runs into is pushed

**Files:** create `game/shove.mjs`, `game/lane-back.mjs`; modify `game/standing.mjs`, `game/taking.mjs`, `game/patrol.mjs` (only to use lane-back), `game/main.js` (`crash()`, the driving's `weigh`, one
update); test `test/shove.test.mjs`, `test/standing.test.mjs`, `test/taking.test.mjs`, `test/main-smoke.test.mjs`.

**Interfaces.** Consumes Task 2. Produces:
- `lane-back.mjs`: `createLaneBack({ traffic, blocked, tile })` -> `step(car, body, dt, ms, { wait, attach, strength })`: true once it is on its lane. It is `returning()` and `glide()` of patrol.mjs, moved: patrol.mjs calls it, and behaves as before.
- `shove.mjs`: `createShove({ traffic, standing, citizens, grids, others, holds, wet, tile })` -> `{ weigh(car), hit(car, c, by), has(car), update(dt, kino, view) }`. weigh: its mass if it can be pushed, else Infinity (a TransmiKino, a reserved car, a loose one it does not have, a fifth at once). hit: whether it moves.
- `standing.mjs`: `lift(t)`: off the grids, the ground and the traffic, still in `list`; the map's parked ones are put by to come back another day from where they were; `drop(t)`: it stands where it is now, `parked: false`, `locked: true` if it was parked. `taking.mjs`: `locked` is broken into like `parked`.

How it goes: a car of the traffic is `traffic.detach`ed, moved by a body of `createDriving`, its fields kept as patrol.mjs's `sync` does but with `speed` 0 (nobody is run over by it); whoever it
overlaps is moved aside with `citizens.shove`. At rest for 700 ms: lane-back, then `traffic.attach`; if `holds(car)` (carhits has called its driver out) `traffic.halt(car)` again. Not back
20 s after it stopped: out of view `traffic.remove`; in view it dissolves (`fades` of standing.mjs) and then. The water is a wall to it. One that is no longer `placed`, or no longer in `standing.list`, is let go of at once.
In `main.js` a crash with a car: `carhits.crash` as today, then `shove.hit(car, c, massOf(driving))`; `car.speed = 0` stays for those that do not move.

- [ ] Tests first (`test/shove.test.mjs`, on the streets, traffic and people of `test/carhits.test.mjs`): `run into from behind: it is pushed ahead, then drives on in its lane, the same car with its dents`; `its driver is called out: they get out once it is back in its lane`; `in the middle of a junction and against a wall: on a lane or off the street within 30 s`; `hit again while it slides: further; taken off the street meanwhile: let go`; `people beside it: nobody hurt, nobody under it`; `a parked one: moved, locked, solid where it is now and not where it was, back in its place another day`; `a truck, a TransmiKino, an ambulance`; `five at once: the fifth stays`; `100 crashes at random among 20 cars, 16 and 50 ms: none in a wall, none loose 40 s later, the traffic moves`.
- [ ] They fail; implement; the four test files and `test/patrol.test.mjs test/carhits.test.mjs test/traffic.test.mjs test/buseta.test.mjs` pass. Commit in two: the move of lane-back, and `feat: what he runs into is pushed`.

### Task 5: the chase in police.mjs

**Files:** modify `game/police.mjs`; test `test/police.test.mjs`. After Task 1.

- What an officer sees at once is seen by a patrol car too: `offence()` asks `patrolSees(at)` as `traffic()` does (for a fight, as an officer who sees it).
- The way to a point (`cost`, `reached`, `wayTo`, `costAt`) becomes a factory with two of them: to him, and to where he is running.
- In a chase, on foot, seen, faster than 60 u/s (from his own moves between updates, smoothed over 300 ms): officers with odd index in `crew` make for the point 7 cells on in the way he moves (or the nearest a person can stand, as `wayTo` finds it); within 4 cells of him, or if he stands, drives or is not seen, straight to him.

- [ ] Tests first: `run over or crashed in front of a patrol car while they are after him: a star more, once in 4 s`; `he runs down a street: one of the two follows, the other is ahead of him sooner than behind` (30 seeds: the second officer is at some time in front of him in at least half; caught at least as often as with both behind); `he stands: both come straight to him`; `the hour of play` test still passes; 2 officers cost at most twice the time of today.
- [ ] They fail; implement; `node --test test/police.test.mjs test/police-map.test.mjs` pass. Commit `feat: the officers cut him off on foot, and a patrol car sees what he does`.

### Task 6: patrol cars that ram and cut off

**Files:** modify `game/patrol.mjs`, `game/emergency.mjs`, `game/main.js`; test `test/patrol.test.mjs`, `test/emergency.test.mjs`, `test/main-smoke.test.mjs`. After 3, 4 and 5.

- `PATROLS = [0, 0, 1, 2, 3, 5]`, five `PATROL` in `extra` (main.js and the test). `PUSH = [0, 0, 1.02, 1.06, 1.1, 1.15]`. `RAM = [0, 0, 70, 85, 100, 120]`: the least blow of a ram, by heat, exported.
- `createPatrol` gets `cutoff`. Unit k that is out plays `ROLES[k]` among those out, in order; its point from `cutoff.at`, asked once a second at most and aimed at only if it moved 3 cells or more; false, not seen, standing or on foot: as today.
- Off the lane to ram from two stars on: while he drives faster than `SLOW`, a unit that sees him within 5 cells detaches, whatever lane it is in, and goes for his car (`short` 0). One ram per unit in 1.5 s; after it, it hangs back. For whoever stands or walks: as today (`BLOCK`, `FOOT`, `inPath`).
- Its body is made with `least: 8`; a touch that `ranInto` says is the patrol's: `bump(Math.max(blow, RAM[heat]), c)`, whatever his speed. `main.js` `bumped(blow, c)`: `carhits.crash` as today and `driving.shove` of the `impulse`. His own blows on a patrol car push it: `patrol.hit(car, c, by)`; `weigh` in main.js asks it too.
- `main.js` `crash()`: blow >= CRASH while `police.state === "chase"` and it is not their ram: `offence("vehicle", ...)`, also when no new dent is seen.
- `emergency.update`: one `route()` a frame at most; the others wait for the next.

- [ ] Tests first, in the sim of `test/patrol.test.mjs`, which now wears his car down as main.js does (100, `(blow - 40) * 0.3` a ram, 500 ms apart) and pushes it: `one who flees at full speed is rammed: at two stars in half of the chases, at five in nine of ten`; `at five stars his car is done for within 60 s in half of the chases`; `with two or more out they come from different sides` (in half of the chases at 4 stars two are at some time more than 90 degrees apart as seen from him, within 8 cells); `at two stars he still gets away in 40 %`; nobody run over, nothing popped, at 33 and 50 ms; `never more cars than PATROLS says and one`; emergency: `five aimed anew in the same frame: one way worked out in each`.
- [ ] They fail; implement and tune PUSH, the 5 cells and the 1.5 s only (say what they ended as); pass. Commit `feat: patrol cars ram him and cut him off, up to five of them`.

### Task 7: the lead
- [ ] Whole suite; review of the branch; `npm run build`; in the browser: a fight, a crash with each kind, a chase at 2 and at 5 stars. Then the Redmi's frames, and the owner tries it.

### Task 8: a fight is not five stars (added 2026-12-24, asked for by the owner playing 0.7.0: "getting to 5 stars was very easy, I only hit 2 people and robbed 1")

**Files:** modify `game/police.mjs` (`report()`, `offence()`); test `test/police.test.mjs`. After Task 1; at the same time as the end of Task 5, which has the chase's part of the file.

Why it climbs: with the police called or after him, every blow of level 2 seen adds a star each `WORSE_MS`, and since 0.7.0 the money of whoever he knocks out is picked up by itself and comes in as "robbed".

- Blows to anybody but an officer or a paramedic: one star; two once he has hit two different people or more within a minute. The count of three blows (`BLOWS`) goes.
- "robbed" from somebody he has hit within the last minute is part of that fight: worth two stars at most, no draw of its own, no officer at once because of it; it only counts if they have been called, are after him, or an officer has seen the fight for `FIGHT.seen`. From anybody else: grave, as now.
- Neither of the two ever adds a star by going on ("worse"), called or chased. What is grave (run over, a vehicle, a blow to an officer or a paramedic, an offence at the wheel) adds one each `WORSE_MS` as today.

- [ ] Tests first:
  - `two people beaten and robbed: two stars at most` — 60 seeds, 12 blows to each 700 ms apart, the money of both, three neighbours about, with and without an officer in sight, with him in nobody's hands (`kino.hurt`): never over 2; one person beaten and robbed: never over 2, beaten only: never over 1.
  - `the money of who he has just knocked out calls nobody` — 200 seeds, a fight that was not called, then "robbed" 2 s and 20 s later: state and heat as before it.
  - `five stars are still there for who goes on running people over as they chase him`.
- [ ] They fail; implement; adapt the tests that counted three blows to the new rule, saying which. `node --test test/police.test.mjs test/police-map.test.mjs test/purse.test.mjs test/fight.test.mjs test/main-smoke.test.mjs` pass. Commit `fix: a fight is worth two stars at most, and the money that falls in it is no robbery apart`.

### Task 9: who hits a police car has the police out of it (added 2026-12-24, the owner: "I hit a patrol car and the policeman did not get out to arrest me or to chase me")

**Files:** modify `game/carhits.mjs`, `game/main.js` (one line, where createCarhits is made); test `test/carhits.test.mjs`, `test/main-smoke.test.mjs`. After Task 5 (what is done in front of a patrol car is seen by it).

Why nothing happens: drivers.mjs gives a police car no driver (-1), and carhits.mjs tells of a blow only when there is one: it honks, and nobody reports it.

- `createCarhits` gets `struck = () => {}`: called with the car at every punch or kick of his that lands on one (not on a TransmiKino), before it wears. Nothing else in carhits.mjs changes.
- In main.js: a car of the police (`vehicle.id === "police"` or `PATROL`) that is struck: `offence("vehicle", { id: -1, x, y })` at the car. police.mjs then does the rest: the car itself sees it, so it is a chase at once, two stars, one more each 4 s of going on; the car stops (`join` of patrol.mjs) and its two officers get out.
- His own car against one of theirs is Task 6's.

- [ ] Tests first: carhits: `struck: every punch and kick on a car, with the car; not on a bus, nor in the air`. main-smoke: `he hits a police car: two officers get out of it and come after him` — calm, no stars, on foot beside an ordinary police car that stands; one punch: "chase" and 2 stars in the same second; within 5 s two officers of `police.crew` are out within 3 cells of the car; standing still he is caught within 15 s. And `a punch on somebody else's car, no police about: as before`.
- [ ] They fail; implement; `node --test test/carhits.test.mjs test/carhits-sim.test.mjs test/patrol.test.mjs test/police.test.mjs test/main-smoke.test.mjs` pass. Commit `fix: who hits a police car has its officers out and after him`.
