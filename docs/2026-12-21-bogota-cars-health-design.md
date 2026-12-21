# Kino Ciudad: Bogotá, traffic and health, design

Date: 2026-12-21. Status: draft for the owner's approval. Builds on `docs/2026-12-21-kino-ciudad-design.md` (the
walking city, approved and shipped on main at d2ffd89).

## Intent

The owner wants the experiment to feel like a real city: walk central Bogotá (the OpenStreetMap map another session
converted), with cars driving the streets. Cars do not avoid Kino: a car that hits him pushes him and takes health,
shown in a health meter on screen. It stays a private proof of concept to see how far the engine goes, phone only
(the Redmi, landscape), with performance first and as much of our SDK reused as possible.

The owner's words: cars "push or run over Kino" (option 2), "Kino pierde vida y vamos a poner ese marcador de vida".
For health at zero the owner took the recommendation: Kino "switches off" and comes back on the nearest sidewalk.

## Goals

- Bogotá 300 m (`tools/maps/bogota_centro.tmj` on `feat/osm2tiled`, 1a8ff64) replaces the generated city as the map.
- Real-ish scale: the map is 3 m per tile; buildings, Kino and cars are sized to that.
- Traffic: cars drive the streets on the right-hand lane, turn at junctions, brake behind other cars.
- Cars hit Kino: knockback, health loss by speed, a short invulnerability, a hit flash.
- Health meter: a TV-battery bar with Kino's face, top left, always visible while walking.
- Health at zero: Kino switches off (static, fade to black), reappears on the nearest sidewalk with full health.
- Still 60 fps on the Redmi at the highest camera with traffic on screen.

## Non-goals

- Kino driving or entering cars, pedestrians, police chases, missions, money, sound.
- Traffic lights, lane changes, overtaking, parking, car damage or car-to-car crashes.
- The 3 km map (1008x1008): deferred; it needs streaming chunks and a lane graph built per region.
- Rotating the map back to true north: the converter already aligns the street grid to the tile axes (38.59°).

## Anti-goals (a failure even if it works)

- Dropping below 60 fps on the Redmi, or the resolution governor stepping down during normal play.
- Cars clipping through buildings or driving on sidewalks, or Kino getting knocked into a wall and stuck inside it.
- Getting killed in a loop: hit again the moment he respawns, or pinned by a stopped car with no way out.
- Copying anything from GTA 2 beyond the genre and the camera idea.

## Constraints

- Work only in the worktree `C:/dev/kino-ciudad-main` (branch main). `C:/dev/kino-ciudad` is the OSM session's checkout;
  never switch its branch. Merge `feat/osm2tiled` into main (the OSM session was told we would).
- Commits as kinotvapp, no Co-Authored-By footer. Local repo, no remote.
- The game folder is the plugin page and has no network: the map and tileset are copied into `game/assets/`.
- Every user-visible text through `t({es, en})`; code, comments and docs in English.
- OpenStreetMap data is ODbL: the title screen shows "© OpenStreetMap contributors".
- Existing modules keep their contracts: `td-mesh`, `topdown-gl`, `collide`, `walker`, `res-scale`, `td-math`.
- Redmi: lock `~/.claude/redmi-985cd717.lock`, check `~/.claude/kino-deploy.lock` first.

## The map as it is (measured)

- 112x112 tiles, 32 units per tile, 3 m per tile, so 1 m = 10.67 units. Spawn (40, 56). Outer ring of 2-floor buildings.
- Tileset of 40 tiles: ground ids 0-7 (0 asphalt, 1 sidewalk, 2 grass, 3 crosswalk, 4 water solid, 5 plaza, 6 trees,
  7 lot); buildings 8-39 carry `floors` (1-8), `style` (0-3) and `solid` as tile properties, the same property names
  the game already reads.
- Ground use: lot 74 %, asphalt 10 %, sidewalk 10 %, grass 4 %, crosswalk 1.5 %. Buildings cover 27 % of the cells,
  mostly 1-3 floors, 179 cells at 8 floors.
- Streets are 2 or 3 tiles wide (6-9 m) almost everywhere; a few wide roads and plazas exist.
- Lots are walkable ground (a parking or bare-ground texture), not solid.

## Approaches considered

**Car sprites.** (a) Rotated quads in the existing sprite batch: each car is 4 corners computed on the CPU from its
centre, size and angle; turns are smooth; no new draw call if cars share the sprite texture. (b) Pre-rotated frames
(4 or 8 headings) baked into the sheet: no rotation code, but cars snap at turns and the sheet grows 4-8x.
**Picked (a):** smooth turns at nearly no cost; the batch already builds quads on the CPU.

**Traffic model.** (a) A lane graph built once at load from the road cells: street segments between junctions get one
lane per direction on the right-hand side; junctions link incoming lanes to outgoing ones; cars follow lanes at a
cruise speed. (b) Cars as free agents steering on a flow field over the road cells. (c) Fixed loops traced by hand.
**Picked (a):** cars stay in lane by construction, braking is a look-ahead on the same lane, and it scales to any OSM
map without hand work. (b) drifts onto sidewalks at junctions; (c) does not survive a new map.

**Collision with Kino.** (a) Car as an oriented box against Kino's box, resolved by the game (knockback through the
existing `moveBox`, so walls still stop him). (b) Put cars into the solid grid. **Picked (a):** cars move every frame
and are not grid aligned; the grid stays static.

## Design

### World scale and look

- Floor height becomes one tile (32 units, 3 m). Walls stay one quad per floor.
- Kino is drawn about 2 m tall (a light game exaggeration so he reads on a phone), collision box about 0.8 m.
- Car sizes in metres, length x width: sedan, taxi, police 4.5 x 1.8; SUV 4.8 x 1.9; buseta 8 x 2.3; delivery truck
  7 x 2.3; motorbike 2.1 x 0.8. Each sprite is drawn at its real length and keeps the sheet's aspect for the width,
  clamped to the lane width.
- The articulated bus from the sheet is left out: at 18 m it cannot turn on 2-3 tile streets.
- The sheet is `tools/cars/vehicles-sheet.png` (untracked; commit it with the cutting tool): 2172x724 RGBA, transparent,
  ten top-down vehicles in one row, front pointing up. Measured boxes (x0-x1, y0-y1 in px): taxi 21-221, 210-581;
  red sedan 234-432, 211-581; blue sedan 445-643, 211-580; silver sedan 654-850, 212-581; black SUV 858-1085, 196-599;
  buseta 1110-1315, 109-662; articulated bus 1350-1524, 44-697 (left out); motorbike 1557-1717, 261-559; delivery truck
  1737-1933, 202-622; police car 1959-2157, 213-584. A tool cuts them into game sprites (as `tools/cut_kino.py` did
  for Kino).
- Camera heights are retuned for the new scale so one block shows while walking and about two while running (start
  near z 420 walking and 650 running; final values from Redmi previews). The near plane must stay below the camera
  minus the tallest roof (8 floors = 256 units).
- Walk and run speeds are retuned to the new scale (start near 60 and 120 units/s); cars cruise faster than Kino runs.
- Atlas: new ground cells for water, plaza, trees (a canopy texture, flat) and lot. Roads stay plain asphalt; the
  converter's crosswalk cells keep the crosswalk texture.

### Traffic

- At load, the road cells (asphalt and crosswalk with no building) become a lane graph. In the converted map the streets
  are axis aligned (the converter rotated the grid), so a run-based scan is enough; cells that do not fit a straight run
  of width 2-3 (plazas, odd blobs) carry no traffic, and lane islands too small to hold a car loop are dropped. Target
  (my call): at least 70 % of the asphalt cells under a lane. A cell run of width 2 gets one
  lane per direction; width 3 also two lanes (the middle cell unused); wider roads get two lanes along their centre
  line. Dead ends and runs too short for a car are dropped.
- Driving is on the right. Cars pick the next lane at a junction at random from a seeded generator (straight, left or
  right; U-turns only at dead ends that survive the filter).
- A car keeps a gap to the car ahead in its path (same lane or inside the junction it is entering) and brakes to hold
  it; cars never brake for Kino.
- A fixed pool of 20-40 cars lives near the camera: a car that leaves a radius around the camera is moved to a lane
  just outside the visible area. Nothing simulates far away.
- Vehicle mix from the sheet: mostly sedans, taxis and SUVs; few busetas, trucks, motorbikes and one police car.

### Hits, health and the switch-off

- Health is 0-100 and starts full. A car whose oriented box overlaps Kino's box hits him when it moves faster than a
  small threshold; below that the car only pushes him out of its box (a stopped car blocks him like a wall).
- Damage grows with the car's speed and its size class (a bus hurts more than a motorbike); a fast sedan takes about a
  third of the bar.
- The hit test is a car's oriented box against Kino's axis-aligned box (headings are axis aligned except mid-turn).
- Knockback: a short impulse along the car's heading plus a sideways push away from the car's centre line, moved
  through `moveBox` so walls stop it. A small camera shake and a white flash on Kino mark the hit.
- After a hit Kino cannot be hit again for about 1 s; he blinks during it.
- Regeneration: after about 4 s with no hit, health climbs slowly back to full.
- If Kino ends up overlapping a car he cannot be pushed out of (pinned against a wall), he is moved to the nearest free
  walkable cell clear of cars (my call).
- At zero: input stops, Kino's sprite and the screen fill with TV static, then a fade to black (about 1 s); Kino
  reappears on the nearest sidewalk cell, preferring one with no lane beside it (searched outward; the map spawn if none), full health, with about 2 s of invulnerability,
  and the screen fades back in. No menu, no lives.

### Health meter (HUD)

- Top left, always visible in the play scene: Kino's face (cut from his front-facing idle frame) and a battery-shaped
  bar with a nub on the right. Green over 50 %, yellow over 25 %, red below; it blinks white during the invulnerable time.
- Drawn on the `#ui` canvas, repainted only when its value or blink state changes.
- The debug HUD toggle stays on the top-left corner; the fps lines move below the meter.

```
 ┌─────────────────────────────┐
 │ (o_o) ▕██████████░░░░░░▏▌   │   top left
 └─────────────────────────────┘
```

### SDK reuse

The kit's `loadTiled` reads the Bogotá map as is; `cameraFx` gives the hit shake if it fits our camera, otherwise a
few lines in the game; `scenes` keeps title and play; the fade uses the kit's fade transition style where it fits;
`fpsMeter` and the resolution governor stay. New code only where the kit has nothing: sprite rotation in
`topdown-gl`, the lane graph and traffic, car-Kino hits and the health meter.

## Verification

- Unit tests for the lane graph (right-hand lanes on a 2-wide and a 3-wide street, junction links, no lane over a
  building or sidewalk), car following (gap kept, no overlap on one lane), the hit (damage by speed, invulnerability,
  knockback blocked by a wall), regeneration and the respawn cell choice.
- Headless Chrome previews of Bogotá with traffic, sent to the owner as the work goes.
- Redmi run with the HUD on: fps, p95, draw calls and triangles at walking and running height in the densest area
  with cars on screen; numbers added to `docs/2026-12-21-perf.md`.

## Left to the builder

- Exact camera heights, speeds, damage numbers, gap distance and pool size, tuned from previews and the Redmi.
- How cars share a texture with Kino (one combined sprite sheet built at load, or a second sheet and one more draw call).
- Whether cars draw flat with the depth test on (hidden behind leaning walls) or like Kino on top.
- Raising the sprite batch cap (64 today) and adding an angle to sprites are fine: `topdown-gl` keeps its existing
  calls working, it may grow new ones.
- The OSM credit on the title screen can be a second small label or corner text.
- The lane-graph data layout.
