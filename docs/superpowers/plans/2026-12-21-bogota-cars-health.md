# Bogotá, traffic and health Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kino walks the OpenStreetMap map of central Bogotá at real scale; cars drive the streets, hit him, and he loses health shown in a battery meter; at zero he switches off and comes back on a sidewalk.

**Architecture:** The game stays a Kino `screen.web` plugin with our WebGL renderer. New pure modules (lane graph, traffic, health and hits) carry the logic with node tests; `game/main.js` wires them. The renderer grows one call (a rotated, shaded quad); Kino and the cars share one sprite sheet so traffic adds no draw call.

**Tech Stack:** plain ES modules, WebGL 1, node:test, Python + Pillow for the sprite tools, the Kino game kit in `game/kit`.

**Spec:** `docs/2026-12-21-bogota-cars-health-design.md` (builds on `docs/2026-12-21-kino-ciudad-design.md`).

## Global Constraints

- Work only in `C:/dev/kino-ciudad-main` (branch main). Never switch the branch of `C:/dev/kino-ciudad` (another session's checkout).
- Commits as kinotvapp (`332969319+kinotvapp@users.noreply.github.com`), no Co-Authored-By footer. Stage only files you touched; never `git add -A`.
- Code, comments, docs and commit messages in English. Every user-visible text through `t({ es, en })`.
- The game folder has no network: everything it loads lives under `game/`. After changing files under `game/`, run `npm run build` and commit the regenerated `kino-files.json` and `kino-plugin.json`.
- Scale: 3 m per tile, tile = 32 units, so 1 m = 10.67 units. Floor height = 32 units.
- Existing calls keep working: `createTopdown` (all current methods), `buildChunks`, `moveBox`/`solidGrid`, `createWalker`, `createScaler`, `clampCamera`.
- Performance: nothing allocates per frame in draw paths; traffic is O(cars²) with at most 40 cars; the target stays 60 fps on the Redmi.
- Test command: `npm test` (all of `test/*.test.mjs`). Every task ends with the whole suite green.

## Review Focus

1. Kino pinned between a moving car and a wall: he must not end inside the wall or inside the car; he is moved to the nearest free walkable cell (Task 6 test `unpin`).
2. Respawn with no sidewalk nearby (plaza, map edge): falls back to the map spawn, never a building or a lane cell (Task 6 test `respawn fallback`).
3. Two cars hitting Kino in the same frame: one hit, one damage (Task 6 test `one hit per invulnerable window`).
4. Camera near the map edge where few lane cells are in range: placing cars must end (bounded tries) and may place fewer cars (Task 5 test `placement gives up`).
5. The page paused or left mid switch-off: Kino respawns exactly once, health is full after (Task 6 test `switch-off respawns once`).

---

### Task 1: Bogotá is the map

**Files:**
- Merge: branch `feat/osm2tiled` into main (brings `tools/osm2tiled.py`, `tools/maps/bogota_centro.*`, `test/osm-map.test.mjs`)
- Create: `game/assets/bogota_centro.tmj`, `game/assets/bogota_centro.tsj` (copies of `tools/maps/` ones)
- Create: `test/bogota-map.test.mjs`
- Modify: `game/city-art.mjs` (ground cells 4-7), `test/city-art.test.mjs`, `game/main.js`
- Delete: `game/assets/city.tmj`, `game/assets/city.tsj`, `tools/make_city.mjs`, `test/city-map.test.mjs`

**Interfaces:**
- Produces: `paintAtlas(ctx, size)` returns `ground` with 8 rects indexed by ground tile id (0 asphalt, 1 sidewalk, 2 grass, 3 crosswalk, 4 water, 5 plaza, 6 trees, 7 lot); other fields unchanged.
- Produces in main.js: constants `TILE = 32`, `FLOOR_H = 32`, `KINO_SIZE = 22` (drawn), `KINO_BOX = 8` (collision), `Z_WALK = 420`, `Z_RUN = 650`, walker speeds `walkSpeed: 60, runSpeed: 120`. Values are starting points; the controller retunes them from previews.

- [ ] **Step 1:** `git merge --no-ff feat/osm2tiled -m "merge: OpenStreetMap converter and the Bogotá map"` (the branch has one commit past main's ancestor; resolve nothing by guessing: stop and report on any conflict).
- [ ] **Step 2: Write the failing tests.** `test/bogota-map.test.mjs` loads `game/assets/bogota_centro.tmj` through the real kit (`loadTiled` with `loadJson` from disk and `loadImage: async () => null`, as `test/osm-map.test.mjs` does) and asserts: 112x112; every cell has a ground tile with id 0-7; every building tile has integer `floors` 1-8, `style` 0-3 and `solid === true`; ground id 4 (water) is solid; the spawn cell (`spawnCol` 40, `spawnRow` 56) has no building and non-solid ground; the map property `fuente` contains `OpenStreetMap`. In `test/city-art.test.mjs` change the count assertion to `a.ground.length === 8` (the overlap and inside-0..1 checks then cover the new cells).
- [ ] **Step 3:** Run `npm test`; expected FAIL (missing asset, ground length 4).
- [ ] **Step 4: Implement.** Copy the two map files into `game/assets/` unchanged (the tsj keeps its `image` field; the game passes a null image loader). Add four ground cells to `GROUND` in `city-art.mjs` in the same painted style: water (blue with light ripples), plaza (light paving stones), trees (dark green canopy blobs on grass, flat), lot (packed earth/gravel tan, matching the map preview's tan). In `main.js`: load `assets/bogota_centro.tmj`; `floorH: FLOOR_H`; Kino drawn `KINO_SIZE` square at z 12 and collision box `KINO_BOX` square centred on the spawn cell; `createWalker({ walkSpeed: 60, runSpeed: 120 })`; the camera constants above. Check `NEAR` in `topdown-gl.mjs` stays below `Z_WALK - 8 * FLOOR_H` (= 164); FAR must exceed `Z_RUN` + margin (raise FAR to 900 if it is 700). Title menu: add a small label `t({ es: "Mapa © OpenStreetMap contributors", en: "Map © OpenStreetMap contributors" })` under the buttons (or as corner text if the menu cannot size a small label). Delete the old generated city files listed above and any import of them.
- [ ] **Step 5:** `npm test` passes; `npm run build`; `npm run validate` passes.
- [ ] **Step 6:** Commit `feat: walk central Bogotá (OpenStreetMap) at real scale`.

### Task 2: Rotated, shaded quads in the renderer

**Files:**
- Modify: `game/kit/topdown-gl.mjs`
- Test: `test/topdown-gl.test.mjs` (uses `test/fake-gl.mjs`)

**Interfaces:**
- Produces: `quad(x, y, z, w, h, u0, v0, u1, v1, angle = 0, shade = 1)` on the object `createTopdown` returns. A ground-parallel quad centred on (x, y) at height z; `h` is the length along the sprite's up (v0 edge = front), `w` across. `angle` in radians turns the sprite clockwise on screen from facing up (−y): heading east (+x) = π/2, south = π, west = 3π/2; a heading vector (hx, hy) maps to `Math.atan2(hx, -hy)`. `shade` goes to the existing shade attribute (above 1 brightens toward white).
- Produces: `sprite(x, y, z, w, h, col, row, shade = 1)` (new optional last argument). `MAX_SPRITES` becomes 128. Quads and sprites share the one batch and draw in call order (later on top), depth test off as today.

- [ ] **Step 1: Write the failing tests:** `quad at angle 0 spans w along x and h along y` (corners at x ± w/2, y ± h/2; v0 on the −y edge); `quad at π/2 swaps the extents` (a 10x40 quad at (100, 50) has x extent 100 ± 20 and y extent 50 ± 5, and its v0 edge is on the +x side); `shade reaches the vertex` (all four shade floats equal the argument); `128 sprites fit, the 129th is dropped` (stats.tris after draw = 256 for the batch); `sprite and quad share one draw call`.
- [ ] **Step 2:** `npm test` fails on the new tests.
- [ ] **Step 3: Implement** `quad` with the corner rotation done on the CPU (no allocation; precompute cos/sin once per call) and the same winding as `sprite` for every angle (rotation keeps winding). Update the file header comment's list of methods.
- [ ] **Step 4:** `npm test` passes; `npm run build`.
- [ ] **Step 5:** Commit `feat(kit): rotated and shaded quads in the top-down renderer`.

### Task 3: Vehicle sprites and the shared sheet

**Files:**
- Commit: `tools/cars/vehicles-sheet.png` (the owner's art, already in the worktree)
- Move: `game/sprites/kino.png` → `tools/kino/kino-sheet.png`; update `OUT` in `tools/cut_kino.py`
- Create: `tools/cut_cars.py`, `game/sprites/sheet.png` (generated), `game/vehicles.mjs` (generated)
- Test: `test/vehicles.test.mjs`
- Modify: `game/main.js` (load `sprites/sheet.png`, `gl.setSprites(sheet, 16, 8)`)

**Interfaces:**
- Produces `game/sprites/sheet.png`: 1024x512 RGBA. Kino's 5x8 grid of 64 px cells at (0, 0) exactly as in kino-sheet.png, so `sprite(..., col, row)` with `setSprites(img, 16, 8)` still addresses Kino. Vehicles packed from x = 320 rightwards, each in a 64x192 px slot (front up), scaled to fit inside 60x184 keeping aspect, centred, 2 px transparent gutter.
- Produces `game/vehicles.mjs`: `export const VEHICLES` = array of `{ id, kind, u0, v0, u1, v1, length, width, weight }` where uv is normalised to the 1024x512 sheet around the vehicle's opaque pixels, `length`/`width` in world units, `kind` one of `"car" | "moto" | "heavy"`, `weight` the spawn weight. Also `export const SHEET = { w: 1024, h: 512, cols: 16, rows: 8 }`.
- Vehicle table (source box in the owner sheet x0-x1, y0-y1; length m; kind; weight): taxi 21-221, 210-581, 4.5, car, 4; red sedan 234-432, 211-581, 4.5, car, 3; blue sedan 445-643, 211-580, 4.5, car, 3; silver sedan 654-850, 212-581, 4.5, car, 3; black SUV 858-1085, 196-599, 4.8, car, 2; buseta 1110-1315, 109-662, 8, heavy, 1; motorbike 1557-1717, 261-559, 2.1, moto, 2; delivery truck 1737-1933, 202-622, 7, heavy, 1; police car 1959-2157, 213-584, 4.5, car, 1. The articulated bus (1350-1524) is not cut. World length = metres x 32 / 3; width = length x (box width / box height), capped at 30 units.

- [ ] **Step 1: Write the failing test** `test/vehicles.test.mjs`: 9 vehicles, ids unique, no `articulated`; every uv inside 0..1 with u0 ≥ 320/1024 and v1 ≤ 192/512; uv rects do not overlap; length > width for all but none wider than 30; taxi length ≈ 48 (±0.5); sheet.png header reads 1024x512 (parse the PNG IHDR bytes with node:fs).
- [ ] **Step 2:** `npm test` fails.
- [ ] **Step 3:** Write `tools/cut_cars.py` (Pillow, like cut_kino.py, with a `--check` flag that verifies the outputs exist and match) that writes both generated files; run it; move kino.png as listed and fix cut_kino.py's output path; switch main.js to the sheet.
- [ ] **Step 4:** `npm test` passes; `npm run build`.
- [ ] **Step 5:** Commit `feat(art): vehicles cut from the owner's sheet into one sprite sheet with Kino`.

### Task 4: Lane graph

**Files:**
- Create: `game/lanes.mjs`, `test/lanes.test.mjs`

**Interfaces:**
- Produces: `DIR = [[0, -1], [1, 0], [0, 1], [-1, 0]]` (0 north, 1 east, 2 south, 3 west); `buildLanes(cols, rows, isRoad) -> { nodes, at }` where `isRoad(c, r)` is true for asphalt or crosswalk cells with no building; `nodes[i] = { c, r, dir, next: number[], prev: number[] }`; `at(c, r, dir)` returns the node index or -1. Also `laneCells(lanes) -> Uint8Array(cols * rows)` with 1 on every cell that holds a node.

Algorithm (the tests do not determine it):
1. For each road cell measure its horizontal run (contiguous road cells in its row) width `wH` and its vertical run length `wV`, and its index inside the horizontal run.
2. A cell is a **vertical-street** cell when `2 <= wH <= 8` and `wV >= 2 * wH + 2`; then the lane columns of its cross-section are indexes `0` and `wH - 1` when `wH <= 3`, else `floor(wH / 2) - 1` and `floor(wH / 2)`. Right-hand traffic: the west lane column drives south (dir 2), the east one north (dir 0). Horizontal streets are the same rule transposed: the north lane row drives west (3), the south one east (1).
3. Junction extension: from every lane cell whose next cell in its direction is a road cell with no node of that direction, keep stepping forward through road cells, adding nodes of that direction, up to 8 cells; stop at the first cell that already has a node of that direction (joined) or a non-road cell (the run will be pruned if it dead-ends).
4. Links: `next` of node (c, r, d) holds node (c + dx, r + dy, d) if it exists (straight) and every node (c, r, d') on the same cell with d' perpendicular to d (a turn); never d' opposite. `prev` is the inverse.
5. Dead ends turn around: a node with no `next` links to the nearest node of the opposite direction found by stepping to the driver's left across its cross-section (up to 8 cells; e.g. a southbound node at (c, r) looks at (c+1, r), (c+2, r)…, for a northbound node). Recompute `prev`. Then prune repeatedly every node still lacking `next` or `prev`.

- [ ] **Step 1: Write the failing tests** on small synthetic grids (build `isRoad` from ASCII maps in the test): `2-wide street ring: west column drives south, east column north`; `3-wide street: middle column has no node`; `5-wide road: lanes on the two centre columns`; `plus junction of two 2-wide streets: a southbound car can go straight, turn right (west) and turn left (east), never U-turn`; `dead-end street turns around onto the opposite lane`; `every node has next and prev and sits on a road cell`; and on the real map (load `game/assets/bogota_centro.tmj` through the kit as in Task 1): `Bogotá: at least 50% of asphalt cells hold a node and no node is on a building, sidewalk or lot cell`.
- [ ] **Step 2:** `npm test` fails.
- [ ] **Step 3:** Implement `game/lanes.mjs` as above (runs at load only; allocation is fine).
- [ ] **Step 4:** `npm test` passes. If Bogotá coverage is under 70%, report the measured value and the cell patterns that miss (do not lower the threshold yourself).
- [ ] **Step 5:** Commit `feat: lane graph from the map's road cells`.

### Task 5: Traffic

**Files:**
- Create: `game/traffic.mjs`, `test/traffic.test.mjs`

**Interfaces:**
- Consumes: `buildLanes`/`DIR` (Task 4), `VEHICLES` (Task 3; tests may pass their own small table).
- Produces: `createTraffic({ lanes, tile, vehicles, count = 30, seed = 1 }) -> { cars, update(dt, camX, camY, keepR, placeR) }`. `cars[i] = { x, y, angle, speed, vehicle, hx, hy }` (world centre, render angle per Task 2's convention, speed in units/s, unit heading). `update` takes dt in ms. Cars farther than `keepR` from (camX, camY) are moved to a random lane node at distance between `placeR` and `keepR`; a placement needs a clear gap of one car length plus 16 units to every other car and gives up after 20 tries (the car waits for the next update).
- Constants: cruise speed by kind `car 150, moto 170, heavy 110` units/s (each car ±10% from the seed); accel 120 units/s², brake 400 units/s²; gap `GAP = 20` units bumper to bumper; turn choice at a node with several `next`: straight 50%, the rest split evenly; angle eases to the heading with a 150 ms time constant.
- Movement: a car travels from its node's cell centre toward the next node's cell centre; a turn (same cell, new direction) changes heading at the centre. Following: the leader is the nearest car whose centre is ahead within `length + GAP + speed²/(2·brake)` along the heading and within half a tile sideways; the car brakes to stop `GAP` behind the leader's rear. Cars never look at Kino. One seeded PRNG (mulberry32 or similar) drives every random choice; no `Math.random`.

- [ ] **Step 1: Write the failing tests** on a synthetic ring of 2-wide streets with a junction: `deterministic for a seed` (two runs, same positions after 30 s); `cars stay on lane cells` (every car centre over 60 s of 16 ms steps lies in a cell from `laneCells`); `follower keeps the gap behind a stopped car` (set the leader's cruise to 0; after 10 s the follower's bumper gap is ≥ GAP − 2 and no two cars overlap); `cars turn at junctions` (over 60 s at least one car changes heading by 90°); `placement gives up` (keepR around a spot with 3 lane cells and count 30: update returns, fewer than 30 cars are within keepR, no exception). Not tested but required: update creates no objects per frame (reuse the car objects).
- [ ] **Step 2:** `npm test` fails.
- [ ] **Step 3:** Implement `game/traffic.mjs`.
- [ ] **Step 4:** `npm test` passes.
- [ ] **Step 5:** Commit `feat: traffic that follows lanes and keeps its distance`.

### Task 6: Hits, health and the switch-off

**Files:**
- Create: `game/health.mjs`, `game/hit.mjs`, `test/health.test.mjs`, `test/hit.test.mjs`

**Interfaces:**
- Consumes: `moveBox`, `isSolidCell` (collide.mjs).
- Produces in `hit.mjs`:
  - `carOverlaps(car, box) -> boolean`: the car's oriented box (centre, `vehicle.length` along heading, `vehicle.width` across) against the axis-aligned `box = { x, y, w, h }` (separating axis test, 4 axes).
  - `hitDamage(speed, kind) -> number`: 0 below `HIT_MIN_SPEED = 20`; else `round(min(speed / 150, 1.3) * 30 * F)` with F car 1, moto 0.6, heavy 1.5, and at least 5.
  - `knockback(car, box) -> { vx, vy }`: car heading × speed × 0.8 plus 120 units/s sideways, away from the car's centre line.
  - `pushOut(car, box, grid)`: moves the box out of the car along the shortest side via `moveBox`; returns false when walls keep it overlapping.
  - `nearestFree(grid, box, isClear, maxR = 6) -> boolean`: moves the box to the centre of the nearest non-solid cell where `isClear(c, r)` holds, ring by ring; false if none within maxR.
  - `respawnCell(cols, rows, from, isSidewalk, isNearLane, spawn) -> { c, r }`: breadth-first from `from` within 40 cells: the nearest sidewalk cell with no lane cell among its 4 neighbours; else the nearest sidewalk cell; else `spawn`.
- Produces in `health.mjs`: `createHealth({ max = 100, invulnMs = 1000, regenDelayMs = 4000, regenPerS = 8, offMs = 1000, respawnInvulnMs = 2000 })` returning `{ value, max, invulnerable, phase, hit(damage) -> boolean, update(dt) -> "respawn" | null, blink }`. `phase` is `"alive"`, `"off"` (static and fade, input ignored, lasts offMs) or back to alive; `update` returns `"respawn"` exactly once at the end of `off`, refills health and starts respawnInvulnMs. `blink` toggles every 100 ms while invulnerable (for the HUD and Kino's sprite).

- [ ] **Step 1: Write the failing tests.** hit.mjs: overlap true/false for an axis-aligned car and for a car at 45°; `hitDamage(150, "car") === 30`, `hitDamage(10, "car") === 0`, heavy > car > moto at the same speed, minimum 5; knockback points along the heading and away from the centre line on each side; `unpin`: a box between a car and a wall where `pushOut` fails, then `nearestFree` lands it on a non-solid cell that does not overlap the car; `respawn prefers a sidewalk cell with no lane beside it`, `respawn takes a sidewalk beside a lane when that is all there is`; `respawn fallback`: no sidewalk in range returns the spawn. health.mjs: `one hit per invulnerable window` (two hit() calls in the same frame: one returns true, value drops once); regen waits 4 s then climbs at 8/s up to max; `switch-off respawns once` (hit to zero, then updates totalling 3 s in uneven steps, including one 600 ms step: exactly one "respawn", value back to 100, invulnerable for 2 s after); hits during `off` do nothing.
- [ ] **Step 2:** `npm test` fails.
- [ ] **Step 3:** Implement both modules (pure; no DOM).
- [ ] **Step 4:** `npm test` passes.
- [ ] **Step 5:** Commit `feat: car hits, health with regeneration, and the switch-off`.

### Task 7: Wire traffic, hits and the health meter into the game

**Files:**
- Create: `game/health-hud.mjs`, `test/health-hud.test.mjs`
- Modify: `game/main.js`

**Interfaces:**
- Consumes everything above.
- Produces: `drawHealthMeter(ctx, x, y, value, max, face, blink)` in `health-hud.mjs`: draws Kino's face (an image or canvas, drawn 20x20) then a battery 60x16 with a 3x8 nub on the right, filled left to right with `value / max`; fill colour `#4caf50` above 50 %, `#f5c518` above 25 %, `#e53935` otherwise; when `blink` is true the fill is `#ffffff`. `meterKey(value, max, blink)` returns a string that changes only when what the meter shows changes (rounded percentage, colour, blink).

- [ ] **Step 1: Write the failing tests** with a recording fake 2D context: fill colours at 80, 40, 10 of 100 and with blink; the fill width is proportional to the value; `meterKey` equal for 80.2 and 80.4, different for 80 and 79 and for blink on/off.
- [ ] **Step 2:** `npm test` fails.
- [ ] **Step 3: Implement** `health-hud.mjs`, then in `main.js`:
  - At load: `buildLanes` from the map (road = ground id 0 or 3 and no building), `createTraffic({ count: 30 })`, `createHealth()`; cut Kino's face once from sheet cell (0, 0) into a small canvas.
  - Each update while `phase === "alive"`: walker from the joystick (ignored while a knockback is active, 250 ms, velocity decaying), `moveBox`, traffic update with keepR = 1.5 × the visible half-diagonal and placeR = 1.1 × it; for each car overlapping Kino: if `hitDamage > 0` and `health.hit(dmg)` start the knockback and a 200 ms camera shake (amplitude 6 units, a few lines in main.js unless the kit's `cameraFx` fits the topdown camera directly); then `pushOut`, falling back to `nearestFree` when it returns false.
  - `health.update` every frame; on `"respawn"` move Kino to `respawnCell` (from his cell; sidewalk = ground id 1; near lane from `laneCells`).
  - Draw: cars as `gl.quad` at z 2 with their vehicle uv, angle and size, before Kino; Kino's sprite with shade 2.5 for the first 100 ms after a hit and hidden on `blink` frames while invulnerable.
  - During `off`: on `#ui`, TV static (four 160x90 noise canvases made at load, one per frame, scaled to the view, alpha rising to 0.9 in the first half) then a black fade to opaque; after respawn a 300 ms fade back in.
  - HUD: the meter at (6, 6) in view units every frame the play scene shows; repaint `#ui` only when `meterKey` changes, the joystick or debug HUD shows, or the switch-off runs. The debug HUD toggle stays on the top-left 48 px corner; the fps lines move to y 28.
- [ ] **Step 4:** `npm test` passes; `npm run build`; open `game/index.html?autostart&hud` in headless Chrome (served from the worktree root) and report that cars move and the meter draws; the controller makes the previews for the owner.
- [ ] **Step 5:** Commit `feat: traffic, hits and the health meter in the city`.

### Task 8: On the Redmi (controller)

- [ ] Check `~/.claude/kino-deploy.lock`; take `~/.claude/redmi-985cd717.lock`; `ADB=<sdk adb> npm run push -- --device 985cd717`; open Kino Ciudad, HUD on.
- [ ] Measure fps, p50, p95, draw calls, triangles and scale standing and running in the densest blocks with cars on screen; get hit by a car and switched off once; screenshots to `docs/shots/redmi-bogota-*.png`; add the rows to `docs/2026-12-21-perf.md`; retune camera, speeds or damage if the previews or the device ask for it; release the lock; commit `docs(perf): Bogotá with traffic on the Redmi`.
