# Side-on fights Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** punches visibly reach the other body from any approach, for Kino and between citizens.

**Architecture:** a small pure module, `game/stance.mjs`, says where to stand beside somebody and how far a blow thrusts; `fight.mjs` and `brawls.mjs` use it.
The people sheet gains the two diagonal fight views. The renderer can draw people in front of Kino. `main.js` wires it.

**Tech Stack:** plain ES modules, `node --test`, WebGL 1, Python (Pillow, numpy) for the sheets.

**Spec:** docs/superpowers/specs/2026-12-23-peleas-de-lado-design.md

## Global Constraints

- Commits as kinotvapp (already configured), NO footers of any kind, never `git add -A`, no push. LF line endings. English code and comments.
- No new dependencies. No per-frame allocation. Results may not depend on the update step (existing tests check 10 to 300 ms steps).
- Unchanged: damage, energy, blocks, REACH 34, STRIKE 30, blow times, who flees, brawls never leaving their two cells.
- Lanes do not run `npm run build` nor commit kino-files.json / kino-plugin.json, and do not touch main.js; Task 4 does.
- An existing test may change only where it pins a number this plan changes; say which and why. Never weaken one.
- Lanes run only the test files of their area, several at once in one command; the whole suite runs once, in Task 4. Commands stay near a minute.

## Review Focus

- Kino against a wall or in a one-cell alley with the foe north of him: no jitter, the blow still lands.
- The foe on the sidewalk's edge: circling never puts them in the street while Kino is on the sidewalk.
- Kino walks or is hurt in the middle of the closing step: the step ends, nothing stays held.
- Target exactly north or south (dx = 0): one side is chosen and kept, no flip-flop between frames.
- Mashing against a foe already beside him: same rhythm and balance as before.

---

### Task 1: Five fight views for citizens and police

**Files:** Modify `tools/make_citizens.py`, `game/citizens.mjs` (only `cellOf`, `mirrored` and their comment, lines 47-50), `game/uniform.mjs`, `game/sprites/README.md`;
regenerate `tools/sheets/people.png`, `people-dye.png`, `game/looks.mjs`, `game/sprites/people.webp`, `people-dye.webp`. Test: `test/citizens.test.mjs`, `test/uniform.test.mjs`, `test/vehicles.test.mjs`.

**Produces:** a person has 26 cells: 0-9 walking as today, `10 + d * 3 + pose` (d = 0..4: s, se, e, ne, n; pose guard, punch, hurt), 25 down. `cellOf(p)` for a pose:
`608 + look * 16 + (DOWN ? 15 : d * 3 + pose - 1)` with `d = dir > 4 ? 8 - dir : dir`; `mirrored` true for dir 5-7. `UNIFORMS[u].fight` has 16 entries in the same order, `fight[15]` down.

- [ ] Tests first: for dir 0..7 and poses GUARD/PUNCH/HURT the offsets are `d*3+pose-1` with d = 0,1,2,3,4,3,2,1 and mirrored only for 5, 6, 7; DOWN is 15 for every dir;
  `dutyCell` agrees for civilians and officers (KICK draws as PUNCH). `vehicles.test.mjs` checks every new cell is filled and on the feet line, as it does the old ones.
- [ ] Run them, see them fail. Then `SIDES = range(5)`, `PER_PERSON = 26`, the police count, docstrings and comments; adapt the cell arithmetic wherever 20, 19, 180, 224 or 10 cells was assumed (grep).
- [ ] `python tools/make_citizens.py`, `python tools/make_citizens.py --check`, `python tools/pack_sheets.py`, `python tools/pack_sheets.py --check`. If a size limit in the tool or a test is passed, report the size before raising it.
- [ ] Look at the new cells (render a contact sheet to a temp folder and Read it): se and ne figures face the right way, none cut at a border.
- [ ] Run citizens, uniform, vehicles, pets, police tests together; commit.

### Task 2: Stance, Kino's fight and the brawls

**Files:** Create `game/stance.mjs`, `test/stance.test.mjs`. Modify `game/fight.mjs`, `game/brawls.mjs`, `game/citizens.mjs` (only one new method beside `inStreet`); tests `test/fight.test.mjs`, `test/brawls.test.mjs`, `test/citizens.test.mjs`.

**Produces:**
```js
// stance.mjs, pure
export const GAP = 14, DEPTH = 2;          // side by side: apart left to right, and at most this much nearer the camera
export function placed(dx, dy)             // (dx, dy) from one to the other: true when 10 <= |dx| <= 20 and |dy| <= 3
export function sideOf(dx, last = 0)       // -1 or 1: the sign of dx; when |dx| < 6 it is `last`, or 1 if last is 0
export function spotBeside(x, y, dy, side, out)  // out.x = x + side * GAP, out.y = y + clamp(dy, -DEPTH, DEPTH)
export function thrust(ms, lands, total)   // 0..1: grows to 1 at `lands`, stays 1 for 50 ms, back to 0 at `total`; 0 outside
// citizens.mjs
standable(x, y, street)                    // not SOLID nor WATER; ROAD and CROSS only when `street` is true
// fight.mjs, new members
step      // { vx, vy } in u/s: how main.js must move Kino this update; the same object always; 0, 0 when he is not closing in
jab       // units, 0..6: how far his drawing goes towards `dir` (thrust * 6 while punching, * 4 while kicking); -3..0 while HURT (0 at the contact, -3 60 ms later, 0 at the end of the hurt time: stance.mjs recoil)
// on every person p: `p.jab`, the same for them (0..4), written each update while posed PUNCH or HURT by fight.mjs or brawls.mjs, 0 in any other pose
```

Kino's closing step (`fight.mjs`): when a blow starts with a target and `placed` is false, he first closes in: `busy` is true, `pose` is GUARD, facing the target, `step` heads for the spot beside
the target at 240 u/s, no further than is left. Sides tried: `sideOf`, then the other one, only if `standable(spot, citizens.inStreet at his own place)`; with none, the point on the straight line GAP away; already nearer than that: no step.
The spot follows the target. It ends on arrival (within 1 u), after 150 ms, or if he did not get nearer in an update (a wall); then the blow starts, its times as today. The blow then lands as today (AWAY).
A target gone, `reset()`, or being hurt cancels it. `swing` is still emitted at the press; `inRow`/`rush` still count from there. The update step may not change the result by more than 1 u.
If the tap falls while he is `placed`, nothing at all changes from today.

The foe: instead of walking straight up to CLOSE, goes at the same speeds to the spot beside Kino (sides as above, the chosen side kept in a variable until the other one is needed); without a free side, to GAP on the straight line.
They strike when `placed`, or in the fallback within STRIKE, or when they have been ready for 400 ms and are within STRIKE. FOLLOW rules unchanged. Being too near on the side is not a reason to step back
if `|dx| >= 12`.

Brawls: `close(dt)` moves both, half each at STEP 60, towards being beside each other: errors `ex = side * GAP - dx`, `ey = clamp(dy, -DEPTH, DEPTH) - dy`, side fixed at the start by `sideOf(dx, id parity)`;
`within` keeps each in their cell, so when one is clamped the other one closes what is left. Two people in neighbouring cells, beside, one above the other or corner to corner, must end `placed` before READY_MS.

- [ ] Tests first for `stance.mjs` (each function, limits included) and `standable`.
- [ ] Tests first for the fight: target at 30 u in each of 8 directions on open ground -> when the blow lands `placed` is true and the drawing direction is 2 or 6; the test moves Kino by `step` as main.js will. The five Review Focus lines, one test each.
  In a one-cell corridor running north-south the blow lands from the straight line, nobody inside SOLID.
- [ ] Tests first for the brawls: the three neighbour layouts end `placed`, facing 2 and 6, in their own cells; `p.jab` is 4 at the contact, negative for who is hurt, 0 on guard.
- [ ] Implement; update existing tests that pin CLOSE 24 / 26 or straight-line approach. Run stance, fight, brawls, citizens, carhits, people-runtime, police together; commit in small steps (stance, fight, brawls).

### Task 3: People in front of Kino

**Files:** Modify `game/kit/topdown-gl.mjs`; test `test/topdown-gl.test.mjs` (and `test/fake-gl.mjs` if needed).

**Produces:** `gl.person(...)` calls made AFTER `gl.hero(...)` in a frame are drawn over him; those made before, as today. Same for `gl.quad` calls made after `hero()` (the spark). No new method.
People's cast shadows and everything else as today. Without any such call the GL command sequence is identical to today's.

- [ ] Tests first, on the fake GL: draw order hero then late people then late quads, before the ghosts; nothing late -> the sequence of calls is the same as before; late ones are depth tested against the city; two frames in a row do not leak state; a frame without a hero still draws everybody.
- [ ] Implement by remembering `people.n` and `sprites.n` at `putHero`. Run topdown-gl, td-mesh, td-shadow; commit.

### Task 4: Wiring, build and looking at it (after 1-3 are merged)

**Files:** Modify `game/main.js`, `test/main-smoke.test.mjs`; then `npm run build` files.

- `fight.step` moves Kino through `moveBox(me, ..., city.footGrid)` once an update right after `fight.update`, unless knocked back, sinking or off; `kinoState.x/y` follow.
- Draw Kino at `x + DX[dir] * fight.jab`, `y + DY[dir] * jab` (unit vector of `state.dir`), people in PUNCH or HURT the same with `p.jab`; shadows stay. The camera does not move with it.
- People with `p.pose` or `p === fight.foe`, south of Kino (`p.y > kino.y`) and within KINO_SIZE of him, are queued after `drawKino`; the rest as today.
- Sparks: 4 reused `{ x, y, ms }`; on `punch`, `kick`, `hurt`, `blow` one starts at `(e.x + e.dx * 3, e.y - 8)` for punch and kick, `(e.x + e.dx * 2, e.y - 8)` for hurt and blow: at the fist, `EFFECTS.star`, 160 ms, scale 0.2 to 0.45, drawn after Kino. `punch` shakes 1.2 for 70 ms, `kick` as today; brawls do not shake.
- [ ] Tests in main-smoke: the step moves him and never into a wall; a foe south of him is queued after him, north before; sparks end.
- [ ] `npm run build`, `npm test`, `npm run validate`; screenshots of the running game: Kino against a foe from 8 directions at contact, and a brawl.
