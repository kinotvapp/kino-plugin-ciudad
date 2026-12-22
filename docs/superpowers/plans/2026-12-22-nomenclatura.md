# Street names and house plates

Date: 2026-12-22. Approved by the owner in chat. Every citizen will get a home and an address (another branch), and the bus
stops need names. Colombian style: carreras run north-south and grow westwards, calles run east-west and grow
northwards; numbers start at 10 so that later neighbourhoods get lower numbers, Sur or Este, and no plate ever changes.

## Names

- "Avenida Circunvalar": the ring road, all four sides.
- N-S streets of the city by their first column: 145 Carrera 10, 126 Carrera 11, 107 Carrera 12, 91 Carrera 13, 75 Carrera 14,
  56 "Avenida Kino" (counts as 15), 38 Carrera 16, 20 Carrera 17. Carreras 11 and 16 keep their name in the green zone.
- E-W streets by their first row: 107 Calle 10, 94 Calle 11, 82 Calle 12, 70 Calle 13, 55 "Avenida de la Plaza" (counts as 14),
  42 Calle 15, 30 Calle 16, 16 Calle 17. Calles 12 and 16 keep their name over the creek up to the dirt street.
- Green zone: its winding street is "Diagonal del Lago"; its footpaths are "Paseo de los Pinos", "Paseo del Guayacán" and
  so on, a tree or flower each; the path round the lake is "Paseo del Lago".
- Ladera: the dirt street is "Transversal de la Loma"; alleys "Callejón La Esperanza", "Callejón El Mirador" ...; stairs
  "Escaleras de la Virgen" ...: a list of warm, ordinary names, each used once. A named alley is a straight run of alley
  cells at least 3 long (a bend starts another); shorter bits take the name of the run they touch. Footpaths over the creek:
  "Paseo de la Quebrada", "Paseo del Puente".

## Plates

- `<street> # <cross>-<metres>`: the street the door faces; the number of the crossing street from which the metres are
  counted (the lower-numbered one next to the door); metres from that corner to the door, 32 units = 3 m, rounded.
  Calles: even on the north side, odd on the south; carreras: even on the west side, odd on the east. Two doors that come out equal
  on one side move to the next free number of the same parity.
- An avenue is written by its name, and by its number when it is the crossing street: "Calle 13 # 15-20",
  "Avenida Kino # 13-08". Two digits for the metres at least. The Circunvalar as crossing street: use 9 on the east side,
  18 on the west, 9 on the south (as calle), 18 on the north.
- Streets without crossings in between (Diagonal, Transversal, callejones, escaleras, paseos): "Diagonal del Lago # 24",
  "Callejón La Esperanza # 6": numbered along the street from its start, even and odd sides, metres as above.
- All plates are unique in the whole map.

## Data in `city.tmj`

- New object layer `streets` (after `props`): one object per straight stretch; `name` = full name, `type` = kind: calle, carrera, avenida,
  diagonal, transversal, callejon, escalera, paseo; the rectangle covers the road or alley cells of the stretch (sidewalks not
  included); `number` int where it has one, `short` string for signs ("CL 16", "KR 11", "AV KINO"). Paseos are polylines.
- `houses` objects: new string property `plate`.
- New object layer `doors`: for each building of the old city that touches a sidewalk (shops included), one point object of
  type "door" on the sidewalk cell in front of its door, properties `plate`, `x0`, `y0`, `w`, `h` (the building's
  rectangle in px), `face` "n" | "s" | "e" | "w", and `shop` (kind) when it is one. The door goes on the building's front:
  the shop's awning side if any, else the longest side on a street.
- `props` layer: "sign" point objects at street corners (one per junction, on a sidewalk cell 1-2 cells away from the
  corner so that it does not cover the traffic light), property `lines` "CL 16|KR 11"; at the start of the
  Diagonal, the Transversal and a few alleys a single line with a short name (at most 12 characters: "LA ESPERANZA").
- Nothing else in the map changes: same cells, same objects, same ids for the existing ones.
- `tools/plates.json` (committed): id-free list of `x,y -> plate` for every house and door; the generator's test fails if
  an existing plate changes, so later work cannot renumber anybody by accident.

## Drawing (`game/houses.mjs`, `game/city-art.mjs`)

- "sign": green Bogotá-style plates with a white border and white block letters, one or two stacked, on a thin grey post;
  about 40 units wide; drawn upright as a decal, never solid. Letters come from a small pixel font drawn with the rect
  painter (A-Z, 0-9, space); each distinct line is painted once into the free part of the atlas extension (x >= 1024,
  y < 1024). Readable on a phone at walking height.
- "door" objects and the `streets` layer draw nothing.

The street name on screen when Kino turns into a street needs main.js: later, after the fights branch lands.
