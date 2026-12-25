# Map, Minimap and Guide Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A round minimap top right that opens a full map of the city, where a place, a mission or any point is chosen, and golden arrows on the ground lead there, on foot or at the wheel.

**Architecture:** The city's map is one picture baked by a tool. `guide.mjs` (pure) finds the ways and follows him; `map-marks.mjs` knows the places and draws their signs; `minimap.mjs` paints on a canvas of its own between the city and `#ui`; `city-map.mjs` is the full screen map on `#ui`, with the world still. `main.js` only wires them.

**Tech Stack:** Plain ES modules, 2D canvas, the game's WebGL renderer, `node --test`; Python with numpy and Pillow for the tool. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-24-mapa-y-minimapa-design.md` (approved by the owner on 2026-12-24). Look: `docs/arte/mapa.jpg`; the mockup's own code, for tones and shapes, is in `C:/Users/User/Documents/kino-mapa/fuente` (`map.js`, `ui.js`, `s2.html`, `s4.html`).

## Before Task 1

`main` must hold `feat/sonidos-juntos` (files to spare of the 200) and `feat/hud-dorado` (the new top left corner). Then `git merge main` into `feat/mapa`. Check: `npm run build` lists 185 files or fewer.

Tasks 1, 2-3 and 4 touch different files and may go in parallel; 5, 6, 7, 8 go in order.

## Global Constraints

- Branch `feat/mapa`, worktree `C:/dev/kino-ciudad-mapa`. No push, no merge to `main`, no release without the owner's yes.
- Commits as `kinotvapp <332969319+kinotvapp@users.noreply.github.com>`, with no co-author line. `npm run build` before each commit that touches `game/`.
- 58 fps or more and p95 under 20 ms on the Redmi, against 0.12.1 in the same session. No way-finding holds a frame over 4 ms on it.
- At most 191 sprites a frame (`free` in `main.js`): the arrows on the ground take at most 14 and are counted in `room`.
- The map's picture: 16 MB at most once decoded (2400 x 1632), loaded after the city is alive.
- Every text in `{ es, en }`, through `t()`. Look from `ui-look.mjs`. Never a red cross.
- Touch targets of 44 css px or more. Works at 640x360 and 800x360. Inside Kino and on the web, one code.
- `shopping.mjs`, `movies.mjs`, `address-panel.mjs` and `homes.json` are not touched. In `main.js`, loose lines only.
- No objects made per frame in what runs while walking. Units: 32 a cell, 32 = 3 m. Angles as in `driving.mjs`: 0 up, clockwise.

## Review Focus

1. He asks for a way from a closed yard, a lawn, a car park or the middle of the street: the way starts where he can really step, and never goes through a wall (Task 2).
2. He faints, is arrested, travels or comes out of the cinema with a way on: it is worked out at once from the new place, and "Llegó" is not said (Task 3).
3. He opens the map with the thumb still on the stick, and lifts it while the map is up: he does not walk off by himself when it closes (Task 7).
4. The map's picture does not load, or is slow: the minimap and the map work over a plain background, with ways and marks (Task 5).
5. The mission's next person walks about: the way follows them without being worked out every frame (Task 3).

---

### Task 1: The map's picture

**Files:** Create `tools/make_map.py`, `tools/map-picture.sha256`, `game/sprites/map.webp`. Modify `game/sprites/README.md` (one line). Test `test/map-picture.test.mjs`.

**Interfaces:** Produces `sprites/map.webp`: 2400 x 1632, 6 px a cell, cell (0, 0) top left, no text and no marks on it.

- [ ] **Step 1: Write the failing test.** `test/map-picture.test.mjs`: sha256 of `JSON.stringify([ground.data, buildings.data, avenues, busways])` from `game/assets/city.tmj` equals `tools/map-picture.sha256`, where avenues are `[x, y, width, height]` of the `streets` objects of type `avenida` and busways those of the `transit` objects of type `busway`. Message on failure: `the city changed: run python tools/make_map.py`. A second test reads the size out of the WebP header: 2400 x 1632.
- [ ] **Step 2: Run it.** `node --test test/map-picture.test.mjs`. Expected: FAIL, no such file.
- [ ] **Step 3: Write `tools/make_map.py`** (`--check`: only compares the hash). It paints in this order, each class of cells enlarged, blurred and cut at half so that its corners are round (`shape()` in the mockup's `map.js`), with the `noche` tones there: land, blocks, gardens, parks (ground id 2), plazas (5), water (4), alleys (7), buildings with shade and edge, streets (0, 3), avenues, and in red the two TransmiKino lines: the Caracas busway and the two kerb lanes of Avenida Carrera 30 between its portals (`transit` stops of line K). It writes the picture as WebP, quality 90, and the hash.
- [ ] **Step 4: Run the tool and the test; look at the picture.** `python tools/make_map.py && node --test test/map-picture.test.mjs`. Expected: PASS, the file under 150 KB, both red lines there, no broken street.
- [ ] **Step 5: Commit.** `feat: a picture of the whole city from above, made from its map`

### Task 2: Ways, on foot and at the wheel

**Files:** Create `game/guide.mjs`. Test `test/guide.test.mjs`.

**Interfaces:**
- Consumes: `ways.ask(a, b, who, onFoot)`, `KIND`, `lanes.nodes[i] = { c, r, dir, next }`.
- Produces: `createPaths({ cols, rows, kinds, ways, lanes, open, tile = 32 })` → `{ snap(x, y), ask(from, to, driving) }`.
  - `open(c, r)`: may Kino step on that cell. `from`: `{ x, y, angle }`. `to`: `{ x, y, box? }`, `box` `{ x0, y0, x1, y1 }`.
  - `snap` → `{ x, y }`, the middle of the nearest cell people walk on that is joined to the rest of the city, or null.
  - `ask` → `{ run(nodes) → done, route }`, as `ways.ask`. `route`: `{ points: [{ x, y, s }], length }` or null; only ends and corners, `s` the units from the start.

- [ ] **Step 1: Write the failing tests**, on the real city (`loadMap`, `walkKindsOf` of `tools/settle_people.mjs`; `buildLanes(cols, rows, laneRoad(map), busways(map))`; `m = (route) => route.length * 3 / 32`; `mid(c, r)`, the middle of a cell):
  - `on foot from don Carlos to doña Esperanza`: (230,66) to (377,129): `m` between 690 and 760; every cell gone over is `WALK` or `CROSS`.
  - `at the wheel from the plaza to San Cristóbal`: from (267,118) with angle π to (377,129): `m` between 850 and 960; each cell to the next is a link of `lanes` (never the wrong way).
  - `at the wheel it sets off the way the car points`: from (267,118) with angle π the second point has a greater y than the first.
  - `from a yard`: a town made by hand of 7 x 5 cells, a yard closed by walls but for one gap: all the points before the pavement are on `open` cells and the way goes out by the gap.
  - `a car in a car park or against the traffic starts at the nearest lane`: never null, and the first point within 8 cells of the car.
  - `to the middle of the lake and to a roof`: not null; it ends on a `WALK` cell.
  - `it stops at the edge of a park`: to a place with `box`, the last point is inside the box and the one 32 units before it is not.
  - `little by little it is the same`: `run(200)` until done gives the same points as `run(Infinity)`, for both kinds of way.
  - `nowhere to go from`: `open` always false and he is off the pavement: `run` returns true and `route` is null.
- [ ] **Step 2: Run them.** `node --test test/guide.test.mjs`. Expected: FAIL, no module.
- [ ] **Step 3: Write `createPaths`.** On foot: from his cell a breadth-first search over `open` cells to the first joined `WALK` cell (400 cells at most), its corners before those of `ways.ask(..., 0, true)`; cut at the first cell inside `box`. At the wheel: A* over `lanes.nodes`, Manhattan guess, a cell costs 1 and a turn 3 more, with a binary heap and a pause every `nodes` popped. It starts at the node with the least `cells away + 4 * quarter turns from the car's angle`, within 8 cells, or the nearest one if there is none; it ends at any node no more than 1 cell further from `to` than the nearest. The joined cells: one flood over `WALK` and `CROSS` from the largest group, made at the first question.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat: ways for him, on foot from wherever he stands and at the wheel by the lanes`

### Task 3: The guide that follows him

**Files:** Modify `game/guide.mjs`. Test `test/guide.test.mjs`.

**Interfaces:**
- Consumes: `createPaths`.
- Produces: `createGuide({ paths })` → `{ to, route, at, left, turn, version, set(place), drop(), update(dt, me, mission), along(s, out) }` and `wayMarks(guide, driving, out) → n`.
  - `place`: `{ x, y, name: { es, en }, box?, mission? }`; `mission` true when it is the mission's own mark. `to`: the place it leads to, or null.
  - `me`: `{ x, y, angle, driving, away }`, `away`: on a bus, travelling, indoors, fainted or caught. `mission`: `{ id, x, y, name }` or null; `id` is `"<mission>.<step>"`.
  - `update` → `"there"` once when a chosen place is reached, else null. `at`: units gone along `route`. `left`: units to go, in a straight line while there is no route. `turn`: the angle he will take at the next corner, or that of the last stretch; null without a route. `version` grows with each new route.
  - `wayMarks` fills `out` (14 `{ x, y, angle }`, reused) with the arrows ahead of him.

- [ ] **Step 1: Write the failing tests**, with a `paths` made by hand that counts its questions:
  - `a chosen place wins over the mission, and the mission comes back when it is reached or dropped`.
  - `dropping the mission's way keeps it off until its next step`: `drop()` with nothing chosen → `to` null; the same `id` → still null; another `id` → there again. `set({ ..., mission: true })` puts it back too.
  - `there at 160 units, or once inside the box`: at 161 null, at 160 `"there"`, once; never for the mission's.
  - `a little aside is not astray`: 3 cells off on foot for 5 s: no new question. 5 cells off for 700 ms: one. Never two within 1000 ms.
  - `getting into the car and out of it asks at once`, and the old route is gone the same update.
  - `put elsewhere (over 320 units in one update) asks at once, and is not "there"` even when he lands within 160 of the place.
  - `away: no route, no questions, not there`; back: asks once.
  - `the mission's person walks about`: the target moving 1 cell a second for 10 s: 5 questions at most; standing still: 1.
  - `the arrows stay put on the ground`: the marks for two places of his 10 units apart on one straight stretch are the same points but for the first; 14 at most; none nearer than 18 units on foot or 30 at the wheel; 22 and 40 apart.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Write `createGuide` and `wayMarks`.** `THERE = 160`, astray 4 cells on foot and 6 at the wheel for `OFF_MS = 700`, `AGAIN_MS = 1000`, `NODES = 800` a frame. A moved target asks again after 2 cells. `at` is looked for only in the 40 cells ahead of the last one. The arrows are counted back from the route's end, so a new route to the same place leaves them where they were.
- [ ] **Step 4: Run them.** Expected: PASS.
- [ ] **Step 5: Commit.** `feat: a guide that keeps to where he goes, on foot, at the wheel and after a bus`

### Task 4: The places and their signs

**Files:** Create `game/map-marks.mjs`. Modify `game/places.mjs` (in `workplaces()`, a landmark also carries `box: { x0, y0, x1, y1 }`, grown by its `rad`). Test `test/map-marks.test.mjs`.

**Interfaces:** Produces:
- `FILTERS`: 6 of `{ id, name: { es, en }, sign, kinds }`, in the spec's order and with its table of kinds: `shops` Tiendas/Shops, `food` Comida/Food, `health` Salud/Health, `transit` Transporte/Transport, `parks` Parques/Parks, `more` Más/More.
- `sitesOf({ places, objects })` → `[{ id, kind, name, zone, x, y, box, rank }]`; stations and portals of the map have kind `station`.
- `spread(sites, k, gap)` → those that fit, by `rank` and then by order, none nearer than `gap` view units at `k` units a cell.
- `signPictures({ canvas, atlas, make })` → `Map` kind → a 48 x 48 canvas; `canvas` is the atlas's.
- `drawSign(ctx, picture, x, y, s)`, `drawMission(ctx, x, y, s, main)`, `drawPin(ctx, x, y, s)`, `drawMe(ctx, x, y, s, angle)`, `drawWay(ctx, route, from, toMap, w)`; `toMap(x, y, out)`.

- [ ] **Step 1: Write the failing tests:**
  - `every place of the table is there, and no other`: the kinds of `sitesOf` are those of `FILTERS` that the city has; no stall, playground, gym, jetty, warehouse or building.
  - `a park, a plaza, a lake or a station is told once`: for the kinds park, plaza, court, lake and station, `name.es + zone` is unique; 11 stations.
  - `the largest piece is the one kept` (by `cells`), and it has a `box`.
  - `everything has its name in both languages and a sign`: `signPictures` has every kind.
  - `the hospital's is the street's`: the source rect asked of `drawImage` for `hospital` is `atlas.civic.signs.hospital`, for `health-post` `civic.signs.health`, for both polices `civic.signs.police`, for `market` `civic.signs.market`, for `school` and `library` `civic.signs.school`, for `museum` `atlas.temple`.
  - `every place can be reached`: `paths.ask` from the spawn on foot, and at the wheel from the lane nearest to it, gives a route to each.
  - `spread`: no two nearer than `gap`; with `k` twice as large there are no fewer.
- [ ] **Step 2: Run them.** `node --test test/map-marks.test.mjs`. Expected: FAIL.
- [ ] **Step 3: Write the module.** `rank`: hospital, police, station, cine, church, congress, city-hall, museum, hotel, gasolinera, banco, market, super, library, school, health-post, police-post, iglesia, park, plaza, lake, court, drogueria, taller, panaderia, corrientazo, tienda. Drawn by code, in the style of `SIGNS` of `city-art.mjs` (white frame, one colour, one large white figure): park (tree, `#2e7d43`), plaza (fountain, `#8a6b45`), court (ball, `#2e7d43`), lake (waves, `#1f69b3`), station (bus, `#d3222a`), church (Latin cross, `#5b4a8a`), congress and city-hall (columns, `#17245c`), hotel (bed, `#7a4a28`). Missions, pin and Kino's arrow: shapes and tones of the mockup's `ui.js`.
- [ ] **Step 4: Run them, and those of the places.** `node --test test/map-marks.test.mjs test/places.test.mjs`. Expected: PASS.
- [ ] **Step 5: Commit.** `feat: the city's places for a map, each once and with its street sign`

### Task 5: The minimap, and the mission's way on it

**Files:** Create `game/minimap.mjs`. Modify `game/index.html` (`<canvas id="mini">` between the two; `#mini{z-index:1}`), `game/main.js`, `game/story.mjs`, `game/story-hud.mjs`, `game/street-pill.mjs`, `game/ride.mjs`. Tests `test/minimap.test.mjs`, `test/story.test.mjs`, `test/story-hud.test.mjs`, `test/ride.test.mjs`, `test/main-smoke.test.mjs`.

**Interfaces:**
- Consumes: Tasks 1 to 4.
- Produces:
  - `createMinimap({ canvas, lang })` → `{ picture, layout(view, dpr), hit(x, y), show(on), update(now, state) }`; `picture` is set when it arrives.
    `state`: `{ x, y, angle, driving, guide, sites, signs, missions: [{ x, y, main }], box: { lines: [string], metres, turn, carrying } | null, key: string | null }`.
  - `story.offered` → `{ id, name, who }` of the mission offered, or null.
  - `storyHud`'s state takes `guided` (boolean) in place of painting the goal.
  - in `main.js`: `guide`, `sites`, `signs`, `miniOn()` and `missionsNow()` → `[{ id, name, who: { es, en }, x, y, main: true, active }]`, for Task 7.

- [ ] **Step 1: Write the failing tests:**
  - minimap: `it stands top right`: at a view of 800 x 360 the circle is 104 across, 8 from the top and the right; the box under it from y 118, 140 wide, and neither goes under y 192 with two lines and what he carries.
  - minimap: `it paints only when something moved`: the same state twice → one painting; 1 device px of movement → another, but never two within 50 ms.
  - minimap: `without its picture`: `update` paints the background, the way and the marks, and does not throw.
  - minimap: `what is beyond the edge`: the destination and the missions stay on the rim, in their direction; a shop beyond is not drawn.
  - minimap: `metres`: 1004 units → "90 m"; 40 units → "10 m"; never "0 m".
  - story: `offered`: with nothing active it is `{ id: "mandado", name, who: 2416 }`; once accepted, null.
  - story-hud: the goal is no longer painted; with `guided` there is no arrow on the edge, but the mark over the person stays; without it the arrow is there, as before, and never over x > view - 156 with y < 170.
  - ride: on the bus the button to get off is over the fist (y = H - 46 - 76) whichever side he boarded by; on the platform nothing moves.
  - smoke: from the start the arrow leads to don Carlos and there are no marks on the ground; "El mandado" accepted → `guide.to.mission` is true and the box says its goal; on a platform `#mini` is hidden.
- [ ] **Step 2: Run them.** `node --test test/minimap.test.mjs test/story.test.mjs test/story-hud.test.mjs test/ride.test.mjs test/main-smoke.test.mjs`. Expected: the new ones FAIL.
- [ ] **Step 3: Write `minimap.mjs`.** Turned by `TURNED`; 2.6 units a cell on foot and 1.9 at the wheel, eased; gold ring, "N" at the left of the rim; the box with the glass of `ui-look.mjs`, its arrow at `turn + TURNED`. Circle and box are cleared and painted apart, the box only when its words or its arrow change.
- [ ] **Step 4: Wire it.** In `main.js`: `createPaths` and `createGuide` once the ways are made, with `open` from `city.footGrid`; `sprites/map.webp` through `picture()` once the city is alive, a failure only reported; `guide.update` after `ride.update`, with `away` when on a bus, travelling, indoors, fainted or caught; `"there"` → the box says "Llegó"/"You have arrived" for 2 s and `sfx.play("blip")`. `miniOn()`: `canAct()`, no talk, no film, not on a platform (`ride.platform`). The mission's way follows the person when they are in the streets, as `tellStory` does. `street-pill.mjs`: `GOAL = 156`.
- [ ] **Step 5: Run the same tests.** Expected: PASS.
- [ ] **Step 6: Look at it** in a browser at 800x360 and 640x360, by day and by night, on foot and with `?drive=taxi`. Nothing overlaps.
- [ ] **Step 7: Commit.** `feat: a minimap top right, with the way of the mission and what is left of it`

### Task 6: Golden arrows on the ground

**Files:** Modify `game/map-marks.mjs` (`ARROW`, `arrowPicture(canvas)`), `game/main.js`. Tests `test/map-marks.test.mjs`, `test/main-smoke.test.mjs`.

**Interfaces:** Consumes `wayMarks`, `gl.stamp`, `gl.quad`. Produces `ARROW = { x: 192, y: 320, w: 64, h: 64 }`, a free place of the sprite sheet.

- [ ] **Step 1: Write the failing tests:** the 64 x 64 px of `ARROW` are empty in `tools/sheets/sheet.png` (read with `test/png.mjs`) and clear of `PICTURE` of `purse.mjs`; in the smoke test, with the mission on, between 1 and 14 quads with the arrow's uv are queued before the first `shadow()`, and none on the bus or indoors.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Draw them** right after `city.purse.ground(...)`: a golden chevron with a dark rim, solid (what is less than half opaque is thrown away), 13 units on foot and 22 at the wheel, shade 1.5 from 18 to 6 h and 1 by day, `z` 2. Each one takes 1 from `room`.
- [ ] **Step 4: Run them.** Expected: PASS. Look at it: under people, cars and roofs, as clear at 21 h as at 10 h.
- [ ] **Step 5: Commit.** `feat: golden arrows on the ground, the way to where he goes`

### Task 7: The map

**Files:** Create `game/city-map.mjs`. Modify `game/main.js`, `game/device.mjs` (`KeyM: "map"`), `game/browser.mjs` (`onWheel(f)`: `f(deltaY, x, y)`, page coordinates as `page()` gives them). Tests `test/city-map.test.mjs`, `test/device.test.mjs`, `test/main-smoke.test.mjs`.

**Interfaces:**
- Consumes: everything above.
- Produces: `createCityMap({ sites, signs, zones, places, paths, guide, cols, rows, lang })` → `{ on, dirty, picture, open(me, missions, keys), close(), down(x, y, id), move(x, y, id), up(id), wheel(dy, x, y), key(name), update(dt, push), draw(ctx, viewW, viewH, px) }`; `px`: view units a css px takes, as `shopping.draw` has it.

- [ ] **Step 1: Write the failing tests** (a drawn 2D context as `test/fake-2d.mjs`):
  - `it opens on him, at 3 units a cell`; the least zoom shows the whole city, the most is 9 units a cell; dragging never leaves the city's edge inside the view when it is larger than it.
  - `two fingers bring it nearer about the point between them`; the wheel, about the mouse; + and − about the middle.
  - `a tap chooses, a drag does not`: a finger that moved over 8 css px chooses nothing. The nearest mark within 22 css px, the missions first; else the point itself, through `paths.snap`, with the name of its street (`places.whereIs`) or of its neighbourhood.
  - `the box below`: name, neighbourhood, "210 m a pie" or "210 m en carro" once `paths.ask` is done, and "…" until then.
  - `Llévame fixes it and closes`; on what is already the destination it says "Quitar" and drops it. In English "Take me there" and "Remove".
  - `one filter at a time`: on, all of its places (gap 18) and no others; again, off, a bit of all (gap 26). Names from 6 units a cell on.
  - `the missions`: "PRINCIPAL" with the one offered or on, its person and its metres; no "SECUNDARIAS" while no mission has `main: false`; with one, it is there, with its turquoise mark.
  - `closing by the X, back or M changes no destination`.
  - `at 640 wide the filters are signs alone`, but for the one that is on; every target is 44 css px or more.
  - device: `keyName("KeyM") === "map"`.
  - smoke: a tap on the minimap opens it and Kino does not move; with it open for 60 frames `clock.ms`, the police and the cars stand still; the stick held when it opened and let go while it was open → strength 0 on closing, and he stays where he was; the page resized with it open does not throw; Back closes it and does not go to the title.
- [ ] **Step 2: Run them.** `node --test test/city-map.test.mjs test/device.test.mjs test/main-smoke.test.mjs`. Expected: the new ones FAIL.
- [ ] **Step 3: Write `city-map.mjs`**, laid out as the second panel of `docs/arte/mapa.jpg`: the neighbourhoods' names in gold capitals (`zones`), under the marks and never two over each other; missions at (12, 12), 186 wide; filters from x 212, with only their sign when the view is under 760 wide; the box centred below, 360 wide at most; X, + and − and "N" at the right. It paints only when `dirty`. Held keys move it 300 units a second.
- [ ] **Step 4: Wire it.** The first `P.onDown` gives it every finger while it is on, and opens it on `minimap.hit` when `miniOn()`; `play.update` and `play.draw` leave after its own while it is on (the world and the GL picture stand still, the engine's sound stops), and on closing `lastDraw = 0`, `uiDirty = true` and `scaler.hold()`. `play.key`: `"map"` opens and closes; while on, 1 to 6 are the filters and `"act"` the golden button. `play.input` "b" closes it first. With a keyboard each button shows its key, and the minimap "M".
- [ ] **Step 5: Run the same tests, then all of them.** `npm test`. Expected: PASS.
- [ ] **Step 6: Look at it** at 640x360, 800x360 and 1600x900, in both languages.
- [ ] **Step 7: Commit.** `feat: the map of the city: its places, its missions, and take me there`

### Task 8: On the Redmi

**Files:** Modify `docs/2026-12-21-perf.md` (a table of what was measured); others only if a measure asks for it.

- [ ] **Step 1: Measure** against 0.12.1 in the same session, phone under 40 °C, one script at a time: 873x393 at 2.75, 10 s moving at each of `hour=10&at=205,137`, `hour=20.5&at=240,140`, `hour=12&at=191,97` and `hour=12&drive=taxi`, with a way on; fps, p95, `gpuclk`, `gpu_busy_percentage`, and the longest frame while a new way is worked out. Expected: 58 fps or more, p95 under 20 ms, no frame over 4 ms more than without a way.
- [ ] **Step 2: If it falls short,** in this order, measuring after each: the minimap at 10 paintings a second; its signs only on foot; 8 arrows.
- [ ] **Step 3: The soft band.** Only if step 1 passed as it was: a golden glow under each arrow with `gl.light(x, y, 1, ...)`. Measure again; it stays only if step 1 still passes. Otherwise the arrows go alone, as the spec allows.
- [ ] **Step 4: Run everything.** `npm test && npm run build && npm run validate`. Expected: PASS, under 200 files.
- [ ] **Step 5: Commit, and give the owner a link to try it.** `docs(perf): the minimap and the way on the Redmi`. He goes to three places he does not know, one by car, unaided; he also sees the signs drawn by code.
