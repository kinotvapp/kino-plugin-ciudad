# Requirements: OSM city maps for Kino Ciudad

What the OSM → Tiled converter (osm2tiled.py) must output so Kino Ciudad's engine can load a real city directly and
run it smoothly on a mid-range Android phone. Status: proposal, 2026-12-21.

## How the engine reads a map (fixed, do not change)

- Tiled JSON map (.tmj) + external tileset (.tsj), orthogonal, not infinite, loaded with the kit's `loadTiled`.
- Two tile layers, read cell by cell:
  - `ground`: what the floor looks like.
  - `buildings`: one tile per building cell; the engine extrudes it as a 3D block of `floors` floors.
- Object layers are ignored by the game (they only cost download and parse time).
- The engine builds the 3D city in 16 x 16-tile chunks and draws only the chunks on screen.

## 1. Area and size

- Square area around `--center lat,lon` with `--size` in metres.
- First test map: **300 x 300 m**. Later maps up to 3 x 3 km.
- Width and height in tiles must be a **multiple of 16** (round up).

## 2. Scale

- **3 m per tile** (one car lane ≈ one tile; Kino ≈ one tile wide). Parameter `--tile-m 3`.
- `tilewidth` = `tileheight` = **32** (engine units; not real pixels).

## 3. Rotate the street grid onto the axes (most important optimisation)

- Central Bogotá's grid runs at an angle to north. A grid-based 3D engine draws diagonal streets and buildings as
  staircases, which looks bad and multiplies geometry.
- Add `--rotate auto|<degrees>`: `auto` finds the dominant street bearing (length-weighted histogram of road segment
  angles, folded to 0-90°) and rotates every geometry by minus that angle around the centre before rasterising.
- Store the angle used in a map property `rotationDeg` (float).

## 4. Tileset (one external .tsj, firstgid 1, gid = id + 1, gid 0 = empty)

| id | name | layer | properties |
|---|---|---|---|
| 0 | asphalt (street) | ground | — |
| 1 | sidewalk | ground | — |
| 2 | grass / park | ground | — |
| 3 | crosswalk | ground | — |
| 4 | water | ground | `solid: true` (bool) |
| 5 | plaza / pedestrian street | ground | — |
| 6 | trees / forest floor | ground | — |
| 7 | bare lot (unbuilt land) | ground | — |
| 8-15 | building, 1-8 floors (id - 7) | buildings | `floors` (int), `style` (int 0-3), `solid: true` (bool) |

- Tileset image: any flat-colour PNG with those 16 cells (8 columns x 2 rows, 32 px), only for editing in Tiled; the game
  paints its own textures.

## 5. Ground layer rules

- **Every cell has a ground tile** (no gid 0).
- Roads: rasterise each road polyline with its width (`ancho_m`, else a default per `highway` type), **at least 2 tiles
  wide**. Footways and pedestrian areas → 5.
- Sidewalk (1): a 1-tile band along every road edge that touches a block.
- Crosswalk (3): where two roads cross, the road cells in line with the sidewalks around the junction.
- Parks → 2, woods → 6, water → 4, everything else unbuilt → 7.

## 6. Buildings layer rules

- A cell is a building if more than half of it lies inside a building polygon.
- `floors`: `building:levels` if present, clamped to 1-8 (taller towers are capped at 8 in this proof of concept).
  Otherwise a default per `building` type (house 2, residential/apartments 4, commercial/retail 3, office 6,
  church/cathedral 4, industrial/warehouse 2, other 3), plus a deterministic ±1 jitter from the OSM id. One building gets
  the same floors on all its cells.
- `style` 0-3 from use: 0 residential, 1 commercial/retail, 2 office/institutional, 3 industrial/other.
- Optional `--fill-blocks`: OSM often misses buildings. For a city block (area enclosed by roads) whose unbuilt share is
  over 60%, fill it with deterministic low buildings (1-3 floors, style 0), leaving a 1-tile sidewalk ring and some lots.
  Mark those tiles' buildings as filled in a map property `filledBlocks` (int count).

## 7. Edges, spawn, metadata

- The **outer ring** of the map (first and last row and column) is buildings, so Kino cannot leave the map.
- Map properties: `spawnCol`, `spawnRow` (int): a road or plaza cell near the centre whose 4 neighbours are not solid.
- Keep the attribution property `fuente` ("© OpenStreetMap contributors (ODbL)"), `centro`, `metros_por_tile`,
  `rotationDeg`.

## 8. Size and format

- Tile layer data: `"encoding": "base64", "compression": "zlib"` (the kit decodes it). Plain arrays only for maps up to
  128 x 128.
- **No object layers** in the game map. If useful, write them to a separate `<name>_vectors.json` (street names for
  labels later, tree points).
- Budget: under 1 MB for 300 x 300 m, under 4 MB for 3 x 3 km.
- Deterministic: the same input JSON and flags give a byte-identical map.

## 9. Files to export

Run with the flags above (first test: `--size 300 --tile-m 3 --rotate auto`, plus `--fill-blocks` if possible) and write:

- `<name>.tmj`: the game map (sections 4-8).
- `<name>.tsj`: the external tileset of section 4.
- `<name>_tiles.png`: the flat-colour editor image of the 16 tiles.
- `<name>_preview.png`: the mockup again, rendered from the FINAL rotated grid (not from the raw OSM vectors), one
  colour per ground id and buildings shaded darker with more floors, so we can see exactly what the game will load.
- `<name>_vectors.json` (optional): street names and tree points.

## 10. Self-check (the converter runs it and fails loudly)

- Width and height are multiples of 16; tilewidth/tileheight are 32.
- Every ground cell non-empty; every gid in range; building gids only in `buildings`.
- The outer ring is all buildings; the spawn cell and its 4 neighbours are not solid.
- Floors 1-8, style 0-3, `solid: true` on building and water tiles.
- Prints: size, share of each ground type, building cells, floors histogram, file size.

## What we change on the game side (not the converter's job)

- Add atlas textures for ids 4-7.
- Pull the camera further out for a 3 m tile, and build only the chunks near Kino for maps larger than about
  256 x 256 tiles.
