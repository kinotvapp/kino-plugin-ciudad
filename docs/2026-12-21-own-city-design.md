# Kino Ciudad: our own city map, short design

Date: 2026-12-21. Status: approved by the owner in chat ("si vamos").

## Why

The OpenStreetMap map of Bogotá looks crammed: OSM fills each block with tiny footprints of mixed heights on a 3 m
grid, and the 38.59° rotation turns many streets into staircases, so only 52 % of the asphalt carries traffic. The
owner asked for a map we make ourselves instead. Everything else (traffic, hits, health, Kino) stays.

## What

- A generated city "with a Bogotá feel", same size as now: 112 x 112 tiles of 3 m (336 m), tile = 32 units.
- Straight street grid: 2-lane streets (2 tiles of asphalt) with a 1-tile sidewalk on each side; one north-south and one
  east-west avenue (3 tiles of asphalt, 2-tile sidewalks). Crosswalks on the approaches to every junction. Every
  street is straight so the lane graph covers it (target: at least 90 % of asphalt cells hold a lane node).
- Blocks smaller than real ones so one or two fit on screen: about 14 x 10 tiles of buildings inside the sidewalks.
- Each block is split into rectangular buildings (recursive splits), each with one height and one style, so buildings
  read as separate; some lots become patios (lot or grass ground). Low brick houses (2-3 floors, the brick style)
  towards the edges, taller buildings (up to 8 floors) towards the centre.
- One park block (grass, trees, plaza paths) and one plaza block (plaza paving, like Plaza de Bolívar).
- An outer ring of buildings closes the map, as before. Spawn on a sidewalk near the centre, never on a lane.
- Deterministic generator with a fixed seed; output uses the same 40-tile tileset as the Bogotá map (ground ids 0-7,
  buildings 8-39 carrying floors 1-8, style 0-3, solid), so the game code reads it unchanged.
- Camera option B: a narrower field of view (36° instead of 60°) with the camera raised so the same ground shows;
  walls lean much less. Near/far planes follow.

## Non-goals

- Street names, landmarks copied from real places, traffic lights, divided avenues with one-way carriageways.
- Changing traffic, hits, health or the renderer.

## Approaches

(a) Generate the city in code (picked): exact control of straight streets and clean buildings, tunable, tiny diff.
(b) Hand-draw it in Tiled: full control but slow and hard to keep consistent with the lane rules.
(c) Clean the OSM map in the converter: keeps real Bogotá but the staircase streets and footprint noise remain.

## Left to the builder

Exact block sizes, split rules, height gradient, park and plaza placement, crosswalk details, final camera heights
(tuned on the Redmi).

The OpenStreetMap converter and its maps stay in `tools/`; the Bogotá assets leave `game/` (no dead weight in the
plugin).
