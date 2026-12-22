# Public buildings, and La Candelaria

Date: 2026-12-22. Approved by the owner in chat, with a photo of a colonial street as the guide for La Candelaria. Read first
`2026-12-22-nomenclatura.md`, `2026-12-22-ladera.md` and `2026-12-22-barrio-verde.md`: the same rules for props, covers, plates,
signs, streams and the atlas. Growth only to the south here: no existing cell, object, id or plate changes, except where
part A says so (trees and lot contents on its sites).

## Part A: public buildings

| Building | Site (cells) | Shape | `use` |
|---|---|---|---|
| Hospital Kino | cols 81-92, rows 111-114, front "n" on Calle 10 | 12 x 4, 4 floors, white; one end 2 floors with a helipad | hospital |
| Colegio San Cristóbal | in cols 173-179, rows 86-92, front to the sidewalk of Calle 12 | L or U, 2 floors, with a yard and a small court | school |
| Colegio del Centro | the building-site lot at 41,85 (5 x 5), whose mixer and walls go | 5 x 3, 3 floors, yard of 5 x 2 | school |
| Plaza de Mercado | the food lot at 14,36 (5 x 5), its carts and tables stay round it if they fit | open hall: 5 x 3 of coloured awnings on posts over stalls, not a solid block; one small building for the door | market |
| Puesto de Salud San Cristóbal | the clearing at 208,23 (3 x 3) | 2 x 2 or 3 x 2, 1 floor, white | health-post |

| Estación Central de Policía | at the foot of Avenida Kino, where it ends on Calle 10: between the houses at cols 47-50 and 61-65, so cols 52-59, rows 111-117: forecourt in rows 111-112, building behind it, front "n" | a landmark, the most visible building of the city after the cathedral: main block 8 x 4, 4 floors, white with wide green bands on roof edge and walls; a central tower of 6 floors with a blue and red beacon; a very large star sign on the roof; a forecourt open to the avenue with 4-5 parked patrol cars and two motorbikes, flag, barrier and lamps | police |
| CAI Restrepo, CAI San Cristóbal | a free sidewalk-side corner of the Restrepo park; a clearing by the dirt street | small 2 x 2 posts, 1 floor, white and green, one patrol motorbike | police-post |

- New layer `civic` (last): one object per building, type = its `use`, the building's rectangle(s) as objects of the same
  `name`, properties `floors`, `front`, `part` ("main", "wing", "helipad", "yard", "hall").
- Building cells use the existing building tiles. One "door" object each in the `doors` layer, with `plate`, `use` and `name`;
  plates by the usual rule and added to plates.json. Sidewalk cells before each door stay clear.
- Trees, bushes and rocks on the hospital's and the school's sites are taken away; nothing else there.
- Drawing: roof signs like the shops' (hospital: white with a red cross; health post: white with a green cross; school: book
  or cap on blue; market: basket of fruit on orange; police: a white star on green), larger for the hospital; white walls for hospital and health
  post; helipad: grey slab with a white circle and H; market hall: striped awnings of several colours, raised, with crates
  of fruit under the edges; school court: lines on a "cement" cover.

## Part B: La Candelaria (new rows 168-223, columns 0-165)

- The map becomes 224 x 224. Columns 166-223 of the new rows are woods with the creek going on to the south edge (closed
  by the building ring as everywhere). The Circunvalar's south side stays where it is.
- Two or three streets come down from it and close loops with right-angle bends, as in the green zone: few junctions, 2 wide.
  Numbers: calles "Calle 1 Sur", "Calle 2 Sur" ... growing southwards; carreras keep the numbers of the streets they continue.
  Many blocks are crossed by narrow lanes for people only (`type` "callejon"), with the old street names of Bogotá in new
  combinations: "Calle del Embudo", "Calle de las Culebras", "Calle del Farol", "Calle de la Fatiga", "Calle del Silencio".
- Cobbles everywhere: "cover" with `surface` "cobble" on every road cell of the new streets and on the lanes, "slab" (warm
  reddish stone) on their sidewalks. Ground ids as usual under them.
- About 110-140 colonial houses in the `houses` layer, wall to wall along the streets, 1-2 floors: property `style` "colonial",
  `color` = the colour of base and woodwork (0-7), `front`, `balcony` bool (2-floor ones), and for the large ones `court`: the
  house is a ring of buildings round an open patio of 2x2 to 4x3 cells (patio cells carry no building; ground id 7; reached
  through a 1-cell passage or closed). Rear yards closed by white walls with a tile cap ("wall" with `style` "colonial"), many with
  bougainvillea.
- **Plaza de Bolívar** (asked for by the owner: big, near the centre): the first thing one meets coming down from the city, on
  the north side of the zone. At least 26 x 20 cells paved with the same "cobble" as the streets (owner), crossed by bands of "slab" that
  lead to the middle and frame the square, the biggest open space of the map. In the centre the statue on a stepped base. Round it: on the east
  the Catedral (nave about 7 x 12, 3 floors, tile gable, two towers of 5 floors in front, each with a small dome, the bell
  in its yard; `use` "church"); on the south the Capitolio (about 16 x 5, 3 floors, stone, a row of columns in front; `use`
  "congress"); on the west the Alcaldía (about 5 x 14, 3 floors, long balconies; `use` "city-hall"); the north side is open to
  the street. Lanterns round the edge, many pigeons, a few craft stalls, carts and photographers (easels) near the edges, the
  middle free: people cross it on foot, no cars.
- A smaller square with the stone fountain, café tables and craft stalls ("Plazoleta de los Faroles", about 9 x 8). A round little square ("El Chorro") where lanes meet, with the well,
  an easel or two and people's space. Museum and library: two large court houses with a roof sign (`civic`, `use` "museum",
  "library"); the church has `use` "church".
- 6-8 shops of the existing kinds with sober awnings, two cafés with tables outside.
- Props: fountain-stone, lantern (many, by the façades), well, cafe-table, crafts, geraniums (many, by doors and in
  patios), bell, easel, and the old ones. "flag" objects on some façades.
- `barrios`: { name "La Candelaria", rect below Chicó, estrato 3, afueras true }; San Cristóbal's rectangle grows south.
- Drawing: colonial house = white walls with a stone or coloured base; clay tile gable or hip roofs whose eaves stand out
  about 5 units over the sidewalk with a dark line of beam ends below; wooden balcony (a box about 6 deep, dark brown, with
  rails) at the second floor on the front; dark wooden doors; court houses: the four roofs slope and meet at their
  corners. New cells: cobble (rounded river stones, beige, grey and rose with thin dark joints and a little moss, no two
  alike in a cell, seamless), slab, white wall with base, wood, tile cap, bougainvillea, flag.

## Order

Names first (feat/nomenclatura). Then part A and the drawing of both parts at once; part B's map last. Public transport
after both, so that its routes pass by all of them.

## Positions after the reorder and a check against the real map (owner, 2026-12-22) - these replace the sites above

North is the left of the screen, up is east (the hills). Canvas 400 x 272, city at +176 / +56 (tools/layout.mjs). The owner compared
the arrangement with real coordinates and approved: the Plaza de Bolívar lies BETWEEN La Candelaria (above) and the Centro (below).

- **Site of part B**: the free land above the city, rows 1-55, from about column 200 to column 300 (centred on the Centro, columns
  215-282). The Plaza de Bolívar near the bottom, right above the city's top street (Circunvalar, rows 59-60), open to it on that side
  and centred on Avenida El Dorado or one street to its right; La Candelaria above it and on both sides, up to about row 3.
  The rest of the strip stays woods (the hills): denser towards the top edge.
- The Catedral stands on the plaza's upper side (east, as in reality), the Capitolio on its right side (south), the Alcaldía on the left
  side; the lower side stays open to the street.
- Streets: up-down ones continue calles of the city (Calle 11 ... 16 and El Dorado) and are calles; left-right ones are carreras 9, 8,
  7 ... upwards. Lanes for people have old names as said. Two or three of them for cars, the rest on foot.
- `barrios`: "La Candelaria", rectangle columns 200-300, rows 0-57; the others give up that part of theirs.
- Part A: hospital and school sites move to the land below the city (rows 168-220): Hospital Kino below Chapinero, facing
  the city's south street (Carrera 17); police station on the corner of El Dorado and the Carrera 30 (rows 222-228), above the
  30 and right of El Dorado, 12 x 5, facing the 30, its tower at the corner. The other sites are the same cells, shifted.
