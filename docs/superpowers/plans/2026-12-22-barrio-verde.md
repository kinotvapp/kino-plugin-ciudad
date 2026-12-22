# A green residential neighbourhood south of the city

Date: 2026-12-22. Approved by the owner in chat: enlarge the map with a big green area to the south, over the full width;
about 60 detached houses with gardens, garages and a car in the drive; few quiet streets with right-angle bends; winding
footpaths for people with lamps and benches; small woods, flowers and a lake in the centre. Residential only: no shops.
More than half of the ground stays green. The owner may bring eight more sprites later (pine, palm, mailbox, grill, small
pool, wooden bridge, duck, big rock); nothing here waits for them.

Reuse first: read `2026-12-21-barrio-casas.md` and `2026-12-21-lotes-vacios.md` for the layers, props, atlas and mesh rules.
Tile = 32 units. The art is always upright. Everything is baked into the static mesh: no extra draw calls.

## Approaches

(a) Streets on the grid, footpaths and lake as smooth shapes drawn over the ground (picked): traffic works unchanged and
the paths can wind. (b) Paths and lake on the tile grid: simple, but staircases. (c) Curved streets: the lane graph and the
car bodies only know straight lanes and right-angle turns.

## Contract

### Map (`tools/make_city.mjs` -> `city.tmj`)

- 168 columns x 168 rows: 56 new rows south. Rows 0..106 keep ground, buildings, shops, houses, props and spawn exactly;
  only crosswalk and apron cells beside the old south ring road (rows 107, 108) may differ. That road becomes an ordinary
  street; the old south edge and building ring go; the ring road, 2-deep edge sidewalk and building ring close the map at
  the new south edge with the same rules as today. New random stream(s).
- Streets inside the zone: 2 wide, 1-cell sidewalk on both sides, crosswalks before junctions as everywhere. 2 or 3
  connectors from the old south road to the new one, continuing existing streets, and one winding east-west residential
  street that goes round the lake with right-angle bends (at least 4 cells between bends). No dead ends. Bends that are not
  junctions get aprons (flipped asphalt) where a long body overhangs, like the ring corners.
- Ground ids: open lawn, gardens and woods are id 6 (painted as grass, closed to people). Id 2 (grass, open to people) lies
  only under the footpaths (every cell a path covers, and connected to a sidewalk at both ends) and on one or two meadows
  the paths cross. Id 5 is not needed. No water tiles: the lake is an object (below) over id 6 cells.
- About 60 houses in the `houses` layer, same type and properties as today, detached: 4-6 cells wide, 4-5 deep, at least 2
  cells of green between neighbours, set back 1-3 cells from the sidewalk, `front` "n" or "s" facing its street, mostly
  gable, `ridge` "x" or "y", 1-2 floors, mostly with `garage`. Building tiles as today.
- New or existing objects in the `props` layer:
  - "patio" rects as drives (`surface` "tile" or "asphalt", 1 cell wide, from the garage door to the sidewalk) and as a
    small terrace behind some houses. The garage door is centred at 68 % of the house's width; its drive lines up with it.
    About half the drives hold a parked `car` or `moto`.
  - "path": `polyline` (points relative to x, y; a smooth curve sampled every 24-48 units) with int property `width`
    (28-36). Paths wind, link streets with the lake shore, circle the lake and cross the woods. They do not cross a
    street, a house, a drive or the lake.
  - "lake": one object per circle, `ellipse: true` with width = height (px top left as Tiled does); 5-9 overlapping
    circles of 180-420 units make one irregular lake of roughly 20 x 12 cells near the middle of the zone.
  - props as today: garden table, clothesline, doghouse, bushes, pots, trees, slide or swing in a few gardens; benches,
    lamps and bins beside the paths, not on them; woods of `tree` and `tree-small`; some dogs, cats and pigeons.
- Same rules as before: prop art never overlaps other prop art, walls or buildings; no solid on a sidewalk or on a path.

### Game

- Atlas canvas grows to 2048 x 2048. `paintAtlas(ctx, size, height, width = size)`: u is normalised by `width`; the 64 old
  cells keep their pixel place (x < 1024). New painted cells go from x = 1024, y < 1024. The quarter at (1024, 1024) stays
  free for a second props sheet.
- New cells: `disc.path` (light earth), `disc.sand`, `disc.water` (flat colours, full circle in the cell, transparent
  outside; no texture, because discs overlap at one height) and `ripple` (a few light strokes, transparent).
- `houses.mjs`:
  - "path": discs of diameter `width` every ~8 units along the polyline.
  - "lake": for each circle a sand disc (about 10 units wider all round) and a water disc above it, plus a few ripples
    placed from a hash of the position. Heights: patios 0.5, sand and path below water, all under 1.5 so the shadows of
    people (check `shadow` in topdown-gl.mjs) and cars still draw right.
  - The lake blocks Kino at the water's edge: solids are horizontal strips 8 units high covering the union of circles,
    merged per strip.
- `main.js`: the wider canvas only. Maps without the new objects keep working.

## Tasks (one worktree, disjoint files, at the same time)

1. Map: `tools/make_city.mjs`, `game/assets/city.tmj`, `test/city-map.test.mjs`, and only the size or index assumptions
   of other tests that load the map.
2. Game: `game/city-art.mjs`, `game/houses.mjs`, `game/main.js`, `test/houses.test.mjs`, `test/barrio-art.test.mjs`,
   and `test/city-art.test.mjs` for the new signature.

Then the lead merges, rebuilds `kino-files.json`, runs everything, checks on screen and measures on the Redmi.
