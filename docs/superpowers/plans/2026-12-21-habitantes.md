# Citizens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fill the whole city with varied people who walk, stop and dodge Kino, at no visible frame cost.

**Architecture:** A Python tool bakes Kino and 60 ready-made looks into one sheet, so all characters stay in one draw call. A pure module (`game/citizens.mjs`) recycles 64 objects around the camera; a hash of each 8x8-tile sector decides who lives there. `main.js` only wires map, citizens and renderer.

**Tech Stack:** Vanilla ES modules, WebGL 1, `node --test`, Python 3 with Pillow and numpy (no scipy).

**Spec:** `docs/2026-12-21-habitantes-design.md`

## Global Constraints

- Branch `feat/habitantes`. Commits as `kinotvapp <332969319+kinotvapp@users.noreply.github.com>` (already the repo config), **no** Co-Authored-By or any other footer. No remote, no push.
- Never `git add -A`: `tools/maps/bogota_centro_3km*` and `tools/maps/centro_bogota_osm.json` are the owner's and stay untracked.
- Code, comments, commits in English. Visible text through `t({ es, en })`.
- No new dependencies. No per-frame allocation in game code.
- After any change under `game/`, run `npm run build` and commit `kino-files.json` with it.
- Units: 32 per tile; times in ms; speeds in units/s. Screen y grows downward.
- Direction index everywhere (from `walker.mjs`): 0 s, 1 se, 2 e, 3 ne, 4 n, 5 no, 6 o, 7 so.
- Redmi (serial 985cd717) is shared: respect `~/.claude/redmi-985cd717.lock` and `~/.claude/kino-deploy.lock`; never `push --watch`.

## Review Focus

1. Kino stands still beside someone: they carry on, no jitter or NaN. (Task 4)
2. Someone boxed in by buildings when Kino runs at them: they stay put; Kino passes. (Task 4)
3. A home on a single isolated walkable cell: the person stands there, no endless loop. (Task 4)
4. The camera area reaches past the map edge, or is larger than the map: no out-of-range reads. (Task 4)
5. A long frame (500 ms): nobody jumps through a building. (Task 4)

---

### Task 1: Crosswalks that connect the sidewalks

**Files:** Modify `tools/make_city.mjs`, `test/city-map.test.mjs`; regenerate `game/assets/city.tmj`, `game/assets/city.tsj`, `tools/city-tiles.png`.

**Interfaces:** Produces ground ids 0 asphalt, 1 sidewalk, 2 grass, 3 crosswalk (unchanged), with crosswalks now crossing each street next to a junction.

- [ ] **Step 1: Tests.** Add `"sidewalks and crosswalks form one connected area"`: flood fill (4 neighbours) over cells with ground id 1 or 3 and no building; assert one component. Add `"streets and buildings did not move"`: the set of cells with id 0 or 3, and the `buildings` array, equal those of the current generator (store a sha256 of each as constants, computed **before** editing the generator). In `"ground tile ids through the real kit"` the spawn cell is now id `0`.
- [ ] **Step 2:** `node --test test/city-map.test.mjs`. Expected: the connectivity and spawn assertions FAIL, the hash test passes.
- [ ] **Step 3:** In `makeCity`: a cell in both a vertical and a horizontal street is ASPHALT. A cell in only a vertical street is CROSSWALK when its row is `s - 1` or `s + 2` for a horizontal street starting at `s`; same with axes swapped. Do not change the number or order of `rnd()` calls.
- [ ] **Step 4:** `node tools/make_city.mjs && npm run build && npm test`. Expected: all pass.
- [ ] **Step 5:** Commit `fix(map): crosswalks join the sidewalks around each junction`.

### Task 2: The people sheet

**Files:** Create `tools/make_citizens.py`, `tools/citizens/{body-1,body-2,body-3,body-4,heads-1}.png`, `game/sprites/people.png`. Copy `game/sprites/kino.png` to `tools/kino/kino-sheet.png`, point `OUT` in `tools/cut_kino.py` at the copy and update `game/sprites/README.md`. The original stays until Task 5, because the game still loads it.

Sources, in `C:/Users/User/.claude/uploads/2b36ab99-5022-4e55-889b-5dd8c208873c/`: `3f4fba7c-image.png` body-1 (T-shirt, trousers), `4464f187-image.png` body-2 (dress), `36b47f47-image.png` body-3 (skirt), `9ecd0cbd-image.png` body-4 (shorts), `147808b1-image.png` heads-1.

**Interfaces:** Produces `game/sprites/people.png`, 2048x1280 RGBA, 32 cols x 20 rows of 64 px, cells numbered `i = row * 32 + col`:
- Kino: `i = dir * 5 + frame` (0-39), pixels identical to `kino-sheet.png`.
- Look `L` (0-59): `i = 40 + L * 10 + d * 2 + step`, `d` 0 s, 1 se, 2 e, 3 ne, 4 n; `step` 0 idle, 1 step.

- [ ] **Step 1:** Write `--check`, in the style of `cut_kino.py`: size is 2048x1280; no empty cell; Kino's 40 cells equal the source; every people cell has its feet at y 60 +-1 and touches no cell border; no opaque pixel is still a marker colour (within 12 per channel of #FFD800, #E00000, #00C800 or #0050FF); the 60 idle-s cells are pairwise different.
- [ ] **Step 2:** `python tools/make_citizens.py --check`. Expected: FAIL (no sheet yet).
- [ ] **Step 3:** Build the sheet. Decisions already proven in a trial:
  - Cut each sheet by equal grid (bodies 5x3, heads 5x4; use body rows 1 and 2 only). Alpha >= 200 becomes 255, the rest 0. Crop to rows/columns with more than 3 opaque pixels.
  - Neck x = middle of the opaque span 8 px below the body's top. Head scaled 0.92, centred on the neck, its bottom 42 px below the body's top, drawn over the body.
  - Recolour before scaling, only pixels with saturation > 0.45 and max channel > 25. Yellow: `r > 1.8b, g > 0.5r, r > 0.8g`. Red: `r > 2g, r > 2b`. Green: `g > 1.5r, g > 1.5b`. Blue: `b > 1.5r, b > 1.3g`. New colour = palette x (max channel / ref), ref 255, 224, 185, 255.
  - Look `L` uses body `L % 4` and head `(L // 4) % 4`; colours from `random.Random(7)`. At least 4 skin tones from very light to very dark, 5 hair, 7 top, 4 bottom colours. The cap (head row 4) takes a top colour instead of a hair colour.
  - One scale for all looks so the tallest is 60 px; centre on the neck unless that would touch a border.
- [ ] **Step 4:** `python tools/make_citizens.py --check`. Expected: `check ok`. Look at the PNG: heads attached, five facings right.
- [ ] **Step 5:** `npm run build && npm test`, then commit `feat(art): people sheet built from interchangeable parts`.

### Task 3: Mirrored sprites and a larger batch

**Files:** Modify `game/kit/topdown-gl.mjs`, `test/topdown-gl.test.mjs`.

**Interfaces:** Produces `sprite(x, y, z, w, h, col, row, mirror = false)`; up to 128 sprites per frame. Vertex order and winding unchanged; `mirror` only swaps `u0` and `u1`.

- [ ] **Step 1: Tests.** `"mirror swaps u and keeps positions"`: queue the same sprite without and with `true`; vertex x, y, z, v are equal, `u` of vertices 0 and 1 are exchanged. Change the cap test: 140 queued sprites draw `128 * 6` indices (and its index-buffer lookup to `128 * 6`).
- [ ] **Step 2:** `node --test test/topdown-gl.test.mjs`. Expected: those two FAIL.
- [ ] **Step 3:** Implement; `MAX_SPRITES = 128`.
- [ ] **Step 4:** `npm run build && npm test`. Expected: all pass. Commit `feat(kit): mirrored sprites, 128 per batch`.

### Task 4: Citizens logic

**Files:** Create `game/citizens.mjs`, `test/citizens.test.mjs`.

**Interfaces:**
- `KIND = { SOLID: 0, ROAD: 1, WALK: 2, CROSS: 3 }`
- `cityKinds(map) -> Uint8Array(cols * rows)`. Building, or ground tile with property `solid` → SOLID; ground ids 1, 2, 5 → WALK; 3 → CROSS; others → ROAD.
- `createCitizens({ cols, rows, kinds, tile = 32, looks = 60, max = 64, perSector = 3, seed = 1 })` returns:
  - `fill(area)`: activates every home inside `area`, visible or not.
  - `update(dtMs, kino, area, view)`: `kino = { x, y, vx, vy, running }` (centre); `area`, `view` = `{ x, y, w, h }` in units.
  - `order(kino) -> Array`: reused array with the active people plus the `kino` object, larger `y` first.
  - `limit` (get/set, clamped 16..max; lowering it removes nobody), `count`.
- Person: `{ x, y, z, dir, phase, look, id }`; `z` is 12, up to 20 mid-jump; `phase` 0 when still, else 0-3 at 6 per second.
- `cellOf(p) -> int` (Task 2 numbering, step = `phase & 1`) and `mirrored(p) -> bool`: true for `dir > 4` (drawn from `d = 8 - dir`), and for `dir` 0 or 4 at `phase` 3.

Behaviour:
- **Homes.** Sector = 8x8 tiles, `perSector` slots, `id = sectorIndex * perSector + slot`. An integer hash of `(seed, id)` gives look, pace (30-50 units/s), offset within the cell (+-6 on each axis) and up to 8 candidate cells in the sector; the first WALK cell is home, none means nobody. A `Uint8Array` marks active ids.
- **Recycling.** Every 250 ms, activate homes whose spot (cell centre plus offset) is inside `area` and outside `view` while `count < limit`. Every update, free people outside `area`.
- **Walking.** From cell centre (plus offset) to a neighbouring cell centre, never past it in one update. Next cell among 8 neighbours of kind WALK or CROSS; a diagonal also needs both cells beside it to be WALK or CROSS. Weights relative to the current heading: straight 10, 45 and 90 degrees 2 each, backwards only if nothing else. On reaching a WALK cell, 1 in 20 chance to stop 1-4 s; never on CROSS. Randomness is integer state on the person.
- **Dodging.** When Kino moves (speed > 0), the person is ahead (dot > 0), within 40 units (72 if running) and within 20 units of his line: go to the centre of an adjacent cell of the cell they are in. Try the side of his line they are already on, then the other side, along the axis most perpendicular to his velocity; only non-SOLID cells; neither free → no dodge. Speed 90, or 220 with the `z` jump if running. No second dodge until the first ends.
- **Back from the road.** On a ROAD cell, step to the non-SOLID orthogonal neighbour closest to the last WALK or CROSS cell they stood on.

- [ ] **Step 1: Tests**, on small hand-written grids and on `city.tmj` through `loadTiled` (loader as in `city-map.test.mjs`):
  - `"same seed, same neighbours"`: two instances filled with the same area have equal id/look/x/y; filling, moving the area far away, then back gives the same ids and looks.
  - `"stays off buildings and roads"`: city map, Kino far away, 60 s in 16 ms steps: every person's cell is WALK or CROSS at every step.
  - `"appears only off screen, never over the limit"`: move the view 160 units/s across the city for 30 s; each id active now but not in the previous step is outside `view`; `count <= 64`.
  - `"lowering the limit removes nobody at once"`: `limit = 16` keeps `count`; after moving away it falls to <= 16.
  - `"steps aside"`: open WALK plaza, Kino walking straight at a person: distance to his line ends >= 20. Same running, with `z > 12` at some step and back to 12 after.
  - `"returns from the road"`: one-tile sidewalk beside a road, dodge onto it: back on WALK within 5 s.
  - `"poses"`: `cellOf` for look 2, dir 6, phase 1 = `40 + 20 + 4 + 1`, mirrored; dir 0 phase 3 mirrored, phase 1 not; dir 1 phase 3 not mirrored.
  - `"order"`: descending y, Kino included, same array object on each call.
  - Review Focus: `"Kino standing still changes nothing"` (same trajectory as with Kino far away, all finite); `"boxed in stays put"` (1-wide corridor between buildings, Kino running along it: never on SOLID); `"single-cell home"` (stands 10 s); `"area beyond the map edge"` (area from -1000 with size 5000 on the 64x64 city: no throw, everyone inside the map); `"500 ms steps never enter a building"` (60 s with Kino running through the crowd).
- [ ] **Step 2:** `node --test test/citizens.test.mjs`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `game/citizens.mjs`. All person objects are created once.
- [ ] **Step 4:** `npm run build && npm test`. Expected: all pass. Commit `feat: citizens who live in fixed sectors and dodge Kino`.

### Task 5: People in the game

**Files:** Modify `game/main.js`; delete `game/sprites/kino.png`.

**Interfaces:** Consumes Tasks 2-4 and `groundRect(out, x, y, z, fov, aspect)` from `kit/td-math.mjs`.

- [ ] **Step 1:** Load `sprites/people.png` instead of `kino.png`; `gl.setSprites(img, 32, 20)`. After the map loads: `createCitizens({ cols, rows, kinds: cityKinds(map) })`, then `fill(area)`.
- [ ] **Step 2:** Each update, after `w.step(dt)`: refresh two reused rects and call `citizens.update`. `view` = `groundRect` at `camZ`, grown 32 per side; `area` = `groundRect` at `Z_RUN`, grown 128 per side; aspect = `kino.device.width / kino.device.height`.
- [ ] **Step 3:** Draw by walking `citizens.order(kinoState)`: Kino 32x32 at z 12 with cell `state.dir * 5 + state.frame`; people 36x36 at `p.z` with `cellOf(p)` and `mirrored(p)`. `col = i % 32`, `row = i / 32 | 0`.
- [ ] **Step 4:** Slow-frame rule: active while `scale > 0.5` **or** `citizens.limit > 16`; when it fires, lower the scale as today and set `limit = Math.floor(limit * 0.75)`. HUD line gains `t({ es: "gente", en: "people" })` and `citizens.count`; widen its background to fit.
- [ ] **Step 5:** `npm run build && npm test && npm run validate`. Expected: all exit 0.
- [ ] **Step 6:** Serve `game/` locally and open `index.html?autostart&hud` in Chrome. Expected: people on sidewalks and crosswalks, varied, facing where they walk, nobody popping in, Kino overlapping them correctly, no console errors.
- [ ] **Step 7:** Commit `feat: the city has people`.

### Task 6: On the Redmi

**Files:** Create `docs/2026-12-21-habitantes-perf.md`; screenshots in `docs/shots/`.

- [ ] **Step 1:** Check both locks, take the Redmi lock. If Kino's developer mode is off, stop and ask the owner.
- [ ] **Step 2:** `npm run push -- --device 985cd717`. HUD on. Measure 30 s walking and 30 s running in the same streets, once with people and once with `max: 0` passed locally (not committed).
- [ ] **Step 3:** Record fps, p50, p95, draw calls, tris, scale and people for the four runs. Pass: with people, p95 is within 1 ms of the empty city. If not, report what costs the time before changing anything.
- [ ] **Step 4:** Screenshots walking and running. Reinstall the committed build. Release the lock. Commit `docs: citizens on the Redmi`.
