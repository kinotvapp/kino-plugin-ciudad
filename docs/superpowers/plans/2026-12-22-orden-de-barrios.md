# The neighbourhoods in the order of the real Bogotá (north to the left)

Date: 2026-12-22. Asked for and confirmed by the owner in chat, left to right: Chicó, Chapinero, Centro, Restrepo, San Cristóbal; La
Candelaria above the Centro and the Plaza de Bolívar below it. It is done now, before any name or plate is on main: every
plate changes once, here, and never again.

```
            |               | LA CANDELARIA |            |
   woods    |    woods      |    (new)      |   woods    |
  ----------+---------------+---------------+------------+----  SAN
   CHICÓ    |  CHAPINERO    |    CENTRO     |  RESTREPO  |    CRISTÓBAL
  ----------+---------------+---------------+------------+----  (full
   woods    |  hospital,    | PLAZA DE      |   woods    |     height of
            |  station      | BOLÍVAR (new) |            |     the city part)
```

## This plan: only the move (La Candelaria, the Plaza and the public buildings follow in their own plans)

- "Old map" = the map of feat/nomenclatura before naming (224 x 168): city columns 0..167 rows 0..111, green zone rows 109..167
  columns 0..165, ladera columns 166..223 full height.
- New canvas: a block of 172 columns on the left and 56 rows on top. So the old city's cell (c, r) goes to (c + 172, r + 56), the
  ladera's too. The canvas is 396 x 224. Constants, not magic numbers: other plans build on them.
- **Chicó** (old rows 107..167, columns 0..165: its houses, lake, stream, pond, paths, props, streets, all exactly as they are to
  each other) moves as one piece to the left block, columns 2..167 or so, vertically centred beside Chapinero (its middle
  row near the city's middle row). It keeps a ring street of its own: its north side is a copy of the old street of
  rows 107-108 with sidewalks on both sides, joined at the corners by right-angle bends with their aprons.
- Three streets join Chicó's east side with Chapinero's west side, continuing three existing calles of the city; 2 wide with
  sidewalks, crosswalks and lights by the usual rules, over a green strip of a few cells.
- **The city** keeps everything in place. Its south street (old rows 107-108) loses the two connectors and paths that led to
  Chicó: it becomes an ordinary ring side again (crosswalks, aprons and lights by the rules).
- **The land that is left** (above the city, below it, above and below Chicó) is lawn and woods, ground id 6, with clumps of
  trees, pines, bushes and rocks: denser far from the streets, sparse where La Candelaria (above the Centro) and the
  Plaza de Bolívar and the public buildings (below Calle 10) will stand: leave rows of about 4 cells of bare lawn beside those
  streets. San Cristóbal's part above and below its old height: woods with the creek going on to both edges.
- The building ring closes the whole new canvas at its edges.
- Spawn stays at the same corner of the city.
- How: run the existing passes as they are (same seeds, same random streams), then compose: move regions of cells and
  objects, patch the seams, then derive junction crosswalks and aprons where a seam changed. No pass is rewritten; new
  land uses its own stream.

## Names (tools/street-names.mjs)

- The old city is now two neighbourhoods divided by Avenida Kino: "Chapinero" west of it, "Centro" east of it (to Carrera 12's
  east side, where Restrepo begins as today). Avenida Kino's own doors go to the side they are on.
- `barrios` in order: Chicó (6, afueras true), Chapinero (4, false), Centro (3, false), Restrepo (2, false), San Cristóbal (1, true). Woods
  above and below belong to the neighbourhood beside them; La Candelaria and the Plaza get theirs later.
- The city's numbers stay: carreras 10-17 westwards, calles 10-17 northwards, Avenida Circunvalar round it. West of it, in Chicó: its
  N-S streets go on with Carrera 19, 20, 21 ... westwards; the three joining streets keep their calle's name into
  Chicó as far as they run straight; its ring is "Avenida Chicó"; "Diagonal del Lago" and the paseos keep their names.
- Later: La Candelaria's calles go on from 18 northwards; below Calle 10 they go down: 9, 8, 7. So numbers are anchored to
  streets of the city, not counted from an edge of the map.
- plates.json is written anew once. After this branch lands it is frozen for good.

## Checks

- One-off: inside each moved piece every cell and every object equals the old one after the shift, except on listed seam
  cells; counts of houses, props, shops unchanged; 499 houses.
- All existing map tests, adapted by offsets through shared constants (test helpers may export them), never by dropping an
  assertion: say so if one cannot hold.
- Lanes strongly connected over all neighbourhoods; buses can leave every lane; people's net connected inside each neighbourhood
  and from Chicó to Chapinero along the joining streets.
- traffic-sim: spots chosen again in each part; run time at or below today's.

## Later plan: Parque San Cristóbal (owner, 2026-12-22)

Below San Cristóbal, about 50 x 40 cells, `barrios` San Cristóbal, name on signs "PQ SAN CRISTOBAL". A people's park for the whole
south: an oval cycling track (velodrome) as its landmark, two football courts and a basketball one, a big playground (slides,
swings), outdoor gym, a skate square of cement, food carts and tables, benches, lamps, pigeons, a small pond, wide winding
paths under trees, two gates towards San Cristóbal's lowest street and one with a bus stop. No cars inside.
