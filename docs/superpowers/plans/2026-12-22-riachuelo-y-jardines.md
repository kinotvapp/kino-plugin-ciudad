# A stream with a bridge, and garden props for the green neighbourhood

Date: 2026-12-22. The owner was told where each new sprite would go (pines in the woods, palms by the lake and the pools,
mailboxes in front of the houses, grills on the terraces, ducks on the water, rocks on the shore, and a stream leaving the
lake with a footpath over it on the bridge) and sent the art. Builds on `2026-12-22-barrio-verde.md`; same rules.

## Contract

### New prop ids: `tools/props/garden-sheet.png`, 4 columns x 2 rows

| id | from (col,row) | width in world units | variants | solid |
|---|---|---|---|---|
| pine | 0,0 | 50 | dark green, lighter blue-green | trunk 8x7 at the bottom |
| palm | 1,0 | 52 | 1 | trunk 9x7 at the bottom |
| mailbox | 2,0 | 14 | red, blue, green | post base only, 4x4 |
| grill | 3,0 | 18 | 1 | full lower half |
| pool | 0,1 | 92 | 1 | full |
| bridge | 1,1 | 96 | 1 | none (drawn by the "bridge" object, never as a point prop) |
| duck | 2,1 | 13 | yellow, white, brown | none |
| rock | 3,1 | 30 | grey, warm grey | full lower two thirds |

- `game/sprites/props.png` becomes 2048 wide (still at most 1024 high): existing cells keep their px place, new cells go
  from x = 1024. u, v in `props.mjs` stay in px of props.png, so houses.mjs maps them as today and main.js does not
  change. Keep the PNG small; existing props must look the same as now.

### Map objects (`props` layer)

- "stream": `polyline` (as "path": points relative to x, y, smooth, sampled every 24-48 units) with int `width` (36-44).
  It leaves the lake on its south-east side, winds south and ends in a small pond: the pond is one or two "lake"
  circles (`ellipse`, 110-170 units) of its own in the meadow or woods. It never crosses a street, house, drive or
  sidewalk. It crosses at least one footpath, where the path runs east-west.
- "bridge": a rectangle on whole cells, 3 wide x 2 high, on each crossing, covering the stream's width with land at both
  ends; its cells are ground id 2 (its corners show under the art); the footpath meets both ends. Sprite: centred on the rectangle, 96 wide, height by
  the art.
- Every cell whose centre is inside the stream, the pond or the lake is ground id 4, except jetties and bridges.
- New point props where the table of the owner's message says: about a third of the wood trees become pines; 6-10 palms by
  the lake shore and the pools; a mailbox beside the drive or door path of most houses, on the garden side of the
  sidewalk; grills on many terraces; 8-12 pools in back gardens big enough, some with a palm or a table by them; 6-9
  ducks on the lake and 2-3 on the pond (fully over water, away from jetties, bridges and shore); 10-16 rocks along
  the shores and in the woods, off paths.
- Nothing outside the green zone changes: rows 0..108 identical in every layer. Inside the zone streets, houses, paths and
  the lake keep their place; trees and garden props may be re-dealt.

### Game (`game/houses.mjs`)

- "stream": sand and water discs along the polyline, at the lake's heights (sand 0.2, water 0.55), sand about 6 wider on
  each side; it joins the lake and the pond with no visible seam.
- `water` covers the stream too, as tightly as the lake, with jetty and bridge rectangles cut out exactly.
- "bridge": a decal with the bridge art at z 0.85.
- `duck` props are drawn at z 0.9, under the shadows; other props as today.

## Tasks (one worktree, disjoint files, at the same time)

1. Art and game: `tools/cut_props.py`, `game/sprites/props.png`, `game/props.mjs`, `game/houses.mjs`, `test/props.test.mjs`,
   `test/houses.test.mjs`.
2. Map: `tools/make_city.mjs`, `game/assets/city.tmj`, `test/city-map.test.mjs`.
