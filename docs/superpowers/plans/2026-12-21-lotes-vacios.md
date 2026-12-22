# Filling the empty lots of the city

Date: 2026-12-21. The owner saw many empty green areas and was shown this split; they sent the art without changes.
Builds on `2026-12-21-barrio-casas.md` (read it for the props layer, the atlas and the mesh rules). Same rules: props
upright, Kino drawn on top, everything baked in the static mesh (no extra draw calls), Maps without it keep working.

## What goes where (city columns 0..106, seed 7: 16 grass and 20 earth lots, gas stations excluded)

| Use | About | Prefers | Contents |
|---|---|---|---|
| pocket park | 10 | grass | trees, bushes, bench, lamp, bin; sometimes slide or swing; a sleeping dog or a cat in some |
| parking | 9 | earth | asphalt, white bay lines, 2-4 parked cars or motorbikes, a small booth where it fits |
| food court | 5 | any | food cart, 1-3 parasol tables, bin; tile floor |
| building site | 5 | earth | mixer, low walls half built, open towards the sidewalk |
| outdoor gym | 3 | grass | 2-4 machines, bench, lamp |
| community garden | 3 | any | soil beds with rows of lettuces, a tank or doghouse |
| trees only | the lots with no sidewalk side | - | trees and bushes |

Also: the plaza block (12x9, about col 78, row 60) gets the statue at its centre, two fountains or one, lamps, benches round
the edge, food carts, pigeons. The city park keeps its trees and paths and gains benches, bushes, lamps, one slide and
one swing. The barrio court gains the second goal at its south side and a ball; some barrio patios may show a dog or cat.
A use's count follows from the number of lots of the seed; every use appears at least once. Neighbouring lots should not
repeat the same use when avoidable.

## Contract

### New prop ids (`game/props.mjs`), sheets `tools/props/plaza-sheet.png` (4x2) and `tools/props/pets-sheet.png` (3x2)

| id | from (col,row) | size | variants | solid |
|---|---|---|---|---|
| fountain | plaza 0,0 | 72 w | 1 | the basin (not the jet) |
| statue | plaza 1,0 | 44 w | stone, bronze-green | the pedestal (lower part) |
| cart | plaza 2,0 | 34 w | 3 umbrella palettes | the cart body (lower part) |
| parasol | plaza 3,0 | 46 w | red, blue, green (white panels stay) | the table |
| pigeons | plaza 0,1 | 24 w | 1 | none |
| gym | plaza 1,1 | 24 w | yellow-blue, green-blue | lower half |
| mixer | plaza 2,1 | 42 w | 1 | full |
| lettuce | plaza 3,1 | 11 w | green, purple | none |
| goal-back | pets 0,0 | 56 w | 1, stored flipped upside down: net to the south, opening to the north | none |
| dog | pets 1,0 | 18 w | brown, dark, golden | none |
| cat | pets 2,0 | 11 w | grey, orange, black | none |
| moto | pets 0,1 | 25 h | red, blue, black | full |
| ball | pets 1,1 | 7 w | 1 | none |
| lamp | pets 2,1 | 44 h | 1 | base of the post only (off centre: the post is on the right) |
| car | tools/cars/vehicles-sheet.png | 48 h | sedan-red, sedan-blue, sedan-silver, taxi, suv-black (source boxes: TABLE of tools/cut_cars.py) | full |

Existing ids keep their cells and sizes. At most 64 cells in all. The pets sheet has a glow: alpha >= 200 only.

### Map (`props` layer of `city.tmj`)

- Props as today: point objects, centre, optional `variant`. No solid prop on a sidewalk, no overlaps.
- "patio" rectangles take two new `surface` values: "asphalt" and "soil".
- New rectangle types: "stripe" (a white painted line, w or h = 2) and "booth" (a small solid hut, about 28x28).
- "wall" as today.
- The ground layer, the buildings and the shops do not change at all, nor do the existing barrio props except the
  additions above. New random stream.
- Every lot with a sidewalk side stays enterable by Kino from that sidewalk.

### Game

- `houses.mjs`: "stripe" -> decal with `atlas.line` just above the patio decals; "booth" -> box 24 high, side
  `atlas.houseWalls[0]`, top `atlas.roof[3]`, plus its rect in `solids`; `atlas.patios` gains `asphalt` (the existing
  asphalt ground cell) and `soil` (dark furrows, a new 56 px mini cell).

## Tasks (one worktree, disjoint files, at the same time)

1. Props: `tools/cut_props.py`, `game/sprites/props.png`, `game/props.mjs`, `test/props.test.mjs`.
2. Map: `tools/make_city.mjs`, `game/assets/city.tmj`, `test/city-map.test.mjs`.
3. Game: `game/houses.mjs`, `game/city-art.mjs`, `test/houses.test.mjs`, `test/barrio-art.test.mjs`.

## Known limit

Citizens (not merged yet) walk on grass and plaza cells and do not know about props: their merge must mark cells with a
solid footprint as not walkable.
