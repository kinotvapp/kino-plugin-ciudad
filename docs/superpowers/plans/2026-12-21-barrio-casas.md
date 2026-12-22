# Barrio: a neighbourhood of houses east of the city

Date: 2026-12-21. Approved by the owner in chat: a working-class Bogotá barrio (narrow attached houses, 1-2 floors,
clay gable roofs and flat roofs with water tanks), back patios, a central park with a small football court and a
playground, corner shops. It sits east of the city and continues its streets. The rest of the city stays as it is.

Tile = 32 world units (3 m), one floor = 32. North is up; the camera looks straight down and never rotates. The art
is seen slightly from the front, so props are always drawn upright, never rotated (the bike, tank and pot may be).
Kino is always drawn on top of everything; that is accepted.

Approaches: (a) houses as extruded boxes in the baked mesh, props as baked flat quads in the same atlas (picked: no
extra draw calls); (b) houses as sprites (no 3D lean, heavy textures); (c) props in the sprite batch (its 128 limit
is already shared by cars and lights).

## Contract between the tasks

### Map (`tools/make_city.mjs` -> `game/assets/city.tmj`)

- W = 168 columns, N = 112 rows (56 new columns on the east). The city part (columns 0..106) keeps its ground,
  buildings, shops and spawn. The old east ring road (columns 107, 108) becomes an ordinary 2-wide street; the old
  east edge and building ring go; the new ring road, 2-deep edge sidewalk and building ring close the map at the
  new east side with the same rules (aprons, no crosswalk at bends).
- East-west streets and the avenue continue through the barrio on the same rows. The barrio has 3 block columns
  (interiors about 15, 15, 14 wide) separated by 2-wide streets, with 1-wide block sidewalks.
- Everything new uses its own random stream(s); the city's stream must see the same sequence of calls as today.
- One block near the middle of the barrio is the park; all others are houses.
- Houses: 3-4 cells wide, attached side by side along the north and south sidewalks of each block, 3-4 cells deep,
  with the patios (at least 2 cells deep in total) in the middle strip. 1 or 2 floors. Building tiles use the
  existing 40-tile set (`8 + style * 8 + floors`), so the tileset does not change.
- Patio cells have ground id 7 (LOT), never GRASS: citizens walk on grass and must not live in patios.
- About 6-8 corner houses are shops: objects in the existing `shops` layer (tienda, panaderia, drogueria), same
  properties as today. A shop's house is 2 floors with a flat roof.
- New object layer `houses` (id 4), one object per barrio house (shops included): type "house", px rectangle,
  properties: `floors` int, `color` int 0-7, `roof` "gable" | "flat", `tiles` int 0-2 (roof tile colour),
  `ridge` "x" | "y" (the ridge runs along x or y; use the direction that keeps the slope facing the street: "x"),
  `front` "n" | "s" (the street side), `garage` bool.
- New object layer `props` (id 5): type = a prop id from the table below; x, y = px CENTRE of the footprint, stored as
  a Tiled point object (`point: true`, width and height 0); optional int property `variant`.
  Also in this layer, px rectangles (normal Tiled rectangles, x, y = top left):
  - type "patio": property `surface` "grass" | "tile" | "earth". One per house, covering its patio cells.
  - type "wall": a thin low wall, 4 units thick, between patios and across the open block ends. Every patio must be
    reachable by Kino (an 8x8 box) from a sidewalk: leave gaps of at least 20 units.
  - type "court": the football court in the park, about 9x6 cells, long side east-west.
- Props never overlap each other, walls or buildings (use the footprint sizes), never stand on road or crosswalk, and
  no SOLID prop stands on a sidewalk (ground id 1). The park has grass, plaza paths, trees round it, benches, slide,
  swing, bins, and goals. We only own the front view of the goal, so one goal stands at the NORTH end of a court whose
  long side is then north-south if the block allows; otherwise place it at the north side, centred. Keep it simple.
- Roof tanks: prop "tank" may be placed on flat-roof houses that are not shops, with int property `z` = roof height
  (floors * 32). Without `z` a prop stands on the ground.

### Props (`tools/cut_props.py` -> `game/sprites/props.png` + `game/props.mjs`)

| id | from | size in world units (w of the art; h follows the art) | variants | solid footprint |
|---|---|---|---|---|
| tree | yard 0,0 | 64 | dark green, yellow (guayacán), purple | trunk 10x8 at the bottom |
| tree-small | yard 0,1 | 44 | light green, green, pink | trunk 8x6 at the bottom |
| bush | yard 0,2 | 26 | pink, yellow, white, red flowers | none |
| pot | yard 0,3 | 14 | 1 | none |
| clothesline | yard 1,0 | 46 | 3 clothes palettes | none |
| tank | yard 1,1 | 22 | blue, black | full base |
| doghouse | yard 1,2 | 22 | red, blue, green | base |
| table | yard 1,3 | 34 | white, red | table top |
| bin | street 0,0 | 14 | green, blue | base |
| bench | street 0,1 | 30 | 1 | seat |
| bike | street 0,2 | 20 tall | red, blue, green | none |
| slide | street 1,0 | 48 tall | 1 | base |
| swing | street 1,1 | 50 | 1 | none |
| goal | street 1,2 | 56 | 1 | none |

- Sheets: `tools/props/yard-sheet.png` (4 columns x 2 rows), `tools/props/street-sheet.png` (3 x 2). Keep alpha >= 200
  only (the second sheet has a glow). Recolour by hue ranges; outlines, trunks and whites stay.
- `props.png` is 1024 wide, 128 px cells (120 px of art, 4 px transparent gutter), 8 columns, at most 8 rows.
- `game/props.mjs` (generated): `export const PROPS = { <id>: { w, h, solid: { dx, dy, w, h } | null, cells: [n, ...] } }`
  with w, h = world size of the drawn quad's ART box (the quad covers the art's box, centred on x, y), `solid` =
  footprint relative to the centre, `cells` = one entry per variant: `{ u0, v0, u1, v1 }` in px of props.png, tight to the art.

### Atlas (`game/city-art.mjs`)

- `paintAtlas(ctx, size = 1024, height = size)`: v is normalised by `height`; the game calls it with a 1024x2048
  canvas. The upper 1024 px hold the painted cells (42 used today; no old cell moves), the lower 1024 px are for
  props.png, drawn by main.js at y = 1024.
- New painted cells, returned as: `houseWalls` [8] (bright Bogotá facade colours, windows with white bars),
  `houseRoofs` [3] (clay tile red, brown, ochre; seamless), `door`, `garage`, `fence` (low brick wall),
  `patios` { grass, tile, earth } , `court`, `line` (white).

### Mesh (`game/kit/td-mesh.mjs`)

- `buildingAt` may return `gable: true`: no flat roof, no parapet, no roof detail on that cell.
- New option `gables: [{ x0, y0, x1, y1, z, h, ridge: "x" | "y", roof, wall }]`: two slopes and two triangular ends. The
  slope uv repeats per tile (split per tile), shades differ per slope so the ridge reads.
- New option `decals: [{ x0, y0, x1, y1, z, uv }]`: one upward quad each, in the chunk holding its centre; chunk rects
  grow as they do for boxes.
- A parapet run must not merge across houses with a different trim (already so); a low house next to a gabled
  neighbour of the same height gets no parapet between them.

### Game (`game/houses.mjs`, `game/collide.mjs`, `game/main.js`)

- `houses.mjs`, pure: `houseScene(objects, atlas, PROPS, { tile, floorH })` returns `{ houseAt(c, r), boxes, decals, gables,
  solids }`: `houseAt` overrides wall, roof and trim (and `gable`) of building cells; doors and garages are thin
  boxes on the `front` side; walls are boxes 14 high; patio, court and court lines are decals near the ground;
  ground props are decals drawn by depth: z grows slightly with y so a nearer prop covers a farther one, below 64.
- `collide.mjs`: the grid takes optional `rects` ([{ x, y, w, h }], bucketed per cell). `moveBox` stops flush against
  them with the same per-axis rule; no allocation per move; grids without rects behave exactly as today. A box that
  already overlaps a rect can always leave it.
- `main.js`: minimal diff (the citizens branch edits this file too). Load props.png, 1024x2048 atlas canvas, wire
  houseScene. Maps without the new layers keep working.

## Tasks (one worktree, disjoint files, run at the same time)

1. Map: `tools/make_city.mjs`, `game/assets/city.tmj`, `test/city-map.test.mjs`, and only the size assumptions in other
   tests that load the map (lanes, signals, light-cull, traffic-sim, citizens, city-art's map test).
2. Props: `tools/cut_props.py`, `game/sprites/props.png`, `game/props.mjs`, `test/props.test.mjs`.
3. Atlas and mesh: `game/city-art.mjs`, `game/kit/td-mesh.mjs`, `test/td-mesh.test.mjs`, new `test/barrio-art.test.mjs`.
4. Game: `game/houses.mjs`, `game/collide.mjs`, `game/main.js`, `test/houses.test.mjs`, `test/collide.test.mjs`.

Then the lead merges the parts, rebuilds `kino-files.json`, runs every test and checks it on screen.

## Known limit

Citizens treat park grass as walkable and do not know about props, so once they are wired in they may walk through a
park bench or tree trunk. Settle it when the citizens branch lands.
