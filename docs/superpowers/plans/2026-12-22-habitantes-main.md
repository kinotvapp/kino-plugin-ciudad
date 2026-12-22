# Citizens on main 0.1.1: plan addendum

Replaces Tasks 5-6 of `2026-12-21-habitantes.md` now that main has cars, traffic lights, its own city and a depth-less
sprite pass. Tasks 1, 3 and 5 were redone by main or are ported below. Owner decisions (2026-12-21): people drawn "a bit
from above" (variant A), a ground shadow for everyone, a lean like the buildings.

## Global constraints

Those of the first plan (commits as kinotvapp without footer, never `git add -A`, English code, no dependencies, no
per-frame allocation, LF line endings), plus: do not change traffic, signals, health, sound or Kino's behaviour. Lanes run
in parallel: only the last task runs `npm run build` and commits `kino-files.json` and `kino-plugin.json`. Nobody publishes.

### Task 1: The sheet, seen a bit from above

**Files:** `tools/make_citizens.py`, `game/sprites/people.png`.

- The sheet holds people only: 2048x1216, 32 cols x 19 rows of 64 px, cell `look * 10 + d * 2 + step` (0-599); the last
  8 cells stay empty. Kino stays in `sheet.png`; drop all Kino code and `KINO` from the tool.
- In `assemble`: body height x0.74 (width unchanged), head x1.05, head bottom 62 px below the squashed body's top, drawn over
  the body. One scale for all; tallest figure 60 px, feet at y 60 (+-1); every figure off the cell borders.
- Save as a palette PNG with alpha (256 colours, no dithering), as `tools/cut_cars.py` does for `sheet.png`. Alpha stays 0 or
  255. Skin tones must stay clearly distinct.
- `--check` updated: new size, cells 600-607 empty, all others filled, feet, borders, marker colours, 60 different idle-s cells,
  file under 900 KB, and the committed file equals a fresh build.

### Task 2: The people pass in the renderer

**Files:** `game/kit/topdown-gl.mjs`, `test/topdown-gl.test.mjs`, `game/city-art.mjs`, `test/city-art.test.mjs`.

- `setPeople(img, cols, rows)`: a third texture (NEAREST, clamp, no mipmaps, like the sprite sheet), rebuilt after a context
  loss, freed by `destroy`.
- `person(x, y, z, size, col, row, mirror = false, lean = 0)`: queues a square ground quad centred on (x, y). Its lower edge (larger
  y) is at `z`, its upper edge at `z + lean`; `mirror` swaps u. Up to 64 per frame, own preallocated batch.
- `shadow(x, y, w, h)`: queues an ellipse at z 1. Up to 65 per frame. Drawn as black at 0.3 alpha, no texture: in the
  one shader program, `aShade < 0` means shadow, uv runs 0..1 over the quad and pixels outside the circle are discarded.
- Draw order: chunks, then shadows (depth test on, depth writes off, blending on), then people (depth test on, blending off),
  then the existing sprite batch exactly as today. A pass with nothing queued issues no call. State is restored after each pass.
- `paintAtlas` also returns `crossV`, the crosswalk with vertical stripes, not part of `ground`; and `isVerticalStreet(idAt, c, r)`:
  true when, going left or right past crosswalk cells (id 3), the first other ground id is 1. Do not disturb the existing cells, `props` or `trim`.
- Tests (fake GL): order of the passes and their state; lean and mirror vertex data; winding survives culling; caps; nothing queued
  means today's call count; context restore; no typed arrays made per frame; existing tests unchanged.

### Task 3: People who look before crossing

**Files:** `game/citizens.mjs`, `test/citizens.test.mjs`; create `game/crossing.mjs`, `test/crossing.test.mjs`.

- `cellOf(p)` = `look * 10 + d * 2 + (phase & 1)` (no Kino cells any more).
- `createCitizens` takes `mayCross = () => true`, called as `mayCross(c, r)` before a person standing on WALK heads for a CROSS
  cell. False: they stand facing the crosswalk and ask again every 300 ms; after 4 s they choose another way (never that
  cell in that choice). A dodge ignores it.
- On a CROSS cell people keep their heading while the next cell that way is WALK or CROSS, so they cross without turning.
- Dodging, fixed after the final review (people cut across in front of Kino when a wall was on their side). `off` = distance from
  the person to Kino's line. In this order: the cell on their own side if WALK or CROSS; the opposite cell if WALK or CROSS and
  `off <= 8`; the cell on their own side if ROAD; otherwise tuck: move inside their own cell to 11 units from its centre, on
  their own side, and wait there while Kino is still in reach and coming. Nobody more than 8 units to one side ever crosses
  his line. In a one-cell alley they tuck as well: update the test "boxed in stays put" to "stays in their own cell".
  Tests: never crosses when 8 or more to one side with a wall there; between two walls, two cells wide, with Kino
  running up the middle, nobody dodges three times or more in a second.
- `createCrossing({ lanes, signals, cols, rows, isCross }) -> { safe(c, r, cars, clock) -> bool }`. The strip of a CROSS cell is the
  run of CROSS cells across its street (perpendicular to the lanes there), precomputed once. Safe when both hold:
  1. every stop node whose lane runs through the strip is red (state 2, straight and left) now and at `clock + 2500` (plus 32/30 s
     for each cell of the strip beyond two);
  2. no placed car overlaps the strip, and no placed car moving at 5 u/s or more has a strip cell among its next route nodes
     (`car.to`, then `car.ahead`) within `speed * 2.5 + length / 2 + 32` units along the route.
  Read `game/traffic.mjs`, `game/lanes.mjs` and `game/signals.mjs` for the real fields; change none of them. No allocation in `safe`.
- Tests: waits while a car approaches on green; crosses on red with cars halted at the line; refuses when red is about to end; refuses
  a car turning into the strip, ignores one driving away; waiting gives up after 4 s; no turning on a crosswalk; with real
  traffic on `city.tmj` for 3 simulated minutes, people do cross, and overlaps between a placed moving car (`carOverlaps` from
  `hit.mjs`, 8x8 box) and a person who entered through `mayCross` stay at 0 (report the number if it cannot be 0). Keep each test
  file under 20 s.

### Task 4: Wiring

**Files:** `game/main.js`, `game/sprites/README.md`, `game/walker.mjs` (untouched unless needed), then build files.

- Load `people.png`, `setPeople(img, 32, 19)`; `createCitizens` with `cityKinds(map)` and `mayCross` from `createCrossing`; `fill` once after
  the first camera position is known.
- Per update, after traffic: Kino as `{ x, y, vx, vy, running }` at his centre (velocity 0 while knocked back or switched off).
  `view` = the camera rect (`cam`, centred on `cam.x, cam.y`) grown 48 per side; `area` = the rect of the camera at `Z_RUN`, centred the
  same, grown 128 per side.
- Draw: shadows for everyone and for Kino (none for Kino while `health.blink`), then people in `order()`, all at `kinoDrawSize(camZ)`,
  z `p.z - 8`, lean `LEAN = 12`; the shadow sits under the feet (`y + size * 0.44`, about 0.62 x 0.26 of the size) and does not
  rise in a jump. Kino's own sprite is drawn exactly as today.
- Crosswalk cells on vertical streets use `atlas.crossV`.
- On a device size change, refresh the rects and call `citizens.fill(area)`.
- When the resolution scale changes, `citizens.limit = Math.round(64 * scaler.scale)`. HUD line shows the people count.
- `npm run build`, `npm test`, `npm run validate`. Then the leader checks browser and Redmi (with and without people).
