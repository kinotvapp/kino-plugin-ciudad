# Citizens: people living in Kino Ciudad

Date: 2026-12-21. Status: approved by the owner on 2026-12-21. Extends `2026-12-21-kino-ciudad-design.md`, where pedestrians
were a non-goal of the first PoC.
The sheet, drawing, limits and crossing were replaced by `docs/superpowers/plans/2026-12-22-habitantes-main.md`.

## Intent

Bring the city to life with many different people, everywhere in the city, without costing frame time. They are simple
characters made of interchangeable parts (owner's idea). Performance stays a first-class requirement.

## Goals

1. People on the sidewalks of the whole map, whatever its size (64x64 today, 3 km of Bogotá later).
2. About 60 different looks from 4 bodies x 4 heads x skin, hair, top and bottom colours.
3. They walk on sidewalks, cross at crosswalks, stop now and then, each at their own pace.
4. When Kino walks at them they step aside; when he runs they jump out of the way.
5. Each part of the city has its own fixed neighbours: come back and the same people live there.

## Non-goals

Dialogue, missions, greeting, combat, cars, sound, people avoiding each other, remembering where a person was left,
loading the 3 km map in the game.

## Anti-goals

- Simulating or storing people nobody can see.
- People popping in or out on screen, or walking through buildings.
- Dropping below the frame rate the empty city has on the Redmi.

## Approaches

| | Approach | Trade-off |
|---|---|---|
| A | Everyone exists; GPU instancing | Drawing is already one call; the CPU would move thousands of unseen people |
| B | Fixed pool, random look on reuse | Cheapest, but walk round the block and everyone is someone else |
| **C (chosen by the owner)** | **Fixed pool, neighbours decided by a per-sector seed** | Costs about the same as B; a returning person restarts at their home spot |

## Design

### Art: `tools/make_citizens.py`

- Input: the five ChatGPT sheets, kept in `tools/citizens/` (`body-1..4.png`, `heads-1.png`).
- Cuts by grid, keeps alpha >= 200 (drops the glow), puts the head on the neck, recolours the marker colours
  (yellow skin, red hair/cap, green top, blue bottom).
- Output: one sheet, `game/sprites/people.png`, 2048x1280 (about 10 MB on the GPU): 32x20 cells of 64 px. It holds
  Kino's 40 cells plus 60 looks x 10 cells (idle and step, for s, se, e, ne, n). Kino and people share it, so all
  characters stay in one draw call.
- The other three directions are the same cells mirrored. Kino is never mirrored.
- Row 3 of the bodies repeats row 2's leading leg, so it is not used. Facing s/n, the second step is the mirrored step;
  in the other directions the walk alternates step and idle.

### Renderer: `game/kit/topdown-gl.mjs`

- `sprite()` gains an optional mirror flag (swaps u). `MAX_SPRITES` goes from 64 to 128.
- All characters lie at the same height, where the first one drawn wins, so the game queues them front to back
  (larger y first), Kino included.

### People: `game/citizens.mjs` (pure logic, no DOM or GL)

- The map is split into 8x8-tile sectors. A seed from the sector's coordinates always gives the same neighbours:
  up to 3 people, each with a look, a home cell and a pace. Nothing is stored for them.
- A pool of 64 reused objects. A person appears when their home enters the area around the camera, only while it is off
  screen, and is recycled once they leave that area. On entering the game the area is filled at once.
- The area is sized for the running camera, so nobody pops in when the camera climbs.
- Estimate: about 30 people on screen while running, 10-15 while walking. Density is one constant.
- Movement goes cell to cell: walkable is sidewalk, crosswalk, plaza or grass with no building. At each cell they
  mostly keep going, sometimes turn or stop, and turn back at a dead end. No pathfinding, no physics bodies.
- Dodging: only against Kino. They step sideways off his line, faster and from further away if he runs, never into a
  building. They may land on the street and then return to the nearest walkable cell. Kino is never blocked.
- No allocation per frame.

### Map fix: `tools/make_city.mjs`

Found while checking: in the 64x64 city crosswalks are painted in the middle of junctions and do not touch the
sidewalks, so its walkable cells form 67 separate islands and nobody could cross. The generator will paint them on the
street cells in line with the sidewalks around each junction, as `osm-map-requirements.md` already asks; streets and
buildings do not move. The Bogotá map is mostly connected already (1646 of 1900 cells).

### Performance guard

- The existing slow-frame rule (p95 over 22 ms for 2 s) also cuts the limit of people by a quarter, down to 16. People
  already on screen are not removed; the count falls as they leave.
- The HUD shows the number of active people.

## Testing

- Node: same seed gives the same neighbours; everyone stays on allowed cells; nobody appears on screen; the pool never
  exceeds its limit; dodging moves away from Kino and never into a building; mirrored sprites swap u; in the city all
  sidewalks connect. Existing map tests are updated for the new crosswalks.
- Python: the sheet has the expected size and no empty cells.
- Redmi: fps, p95 and draw calls walking and running, with and without people, plus screenshots.

## Left to the builder

Speeds, stop times, dodge distances, exact sprite size, palettes.
