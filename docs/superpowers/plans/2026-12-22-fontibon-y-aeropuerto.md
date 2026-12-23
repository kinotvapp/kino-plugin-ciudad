# Fontibón and the airport El Dorado

Date: 2026-12-22. Approved by the owner in chat ("below the Plaza de Bolívar a little more city, and then the airport"). It comes after
`2026-12-22-orden-de-barrios.md` and the Plaza de Bolívar. North is the left of the screen, so down is west, where Fontibón and El
Dorado lie in the real city. Growth is only downwards: new rows at the bottom, nothing shifts, no plate changes.

- **Position (checked against real coordinates, approved by the owner)**: below and to the LEFT: Fontibón below Chapinero, left of El
  Dorado and below the Carrera 30; the airport further left, below Chicó (free land: columns 2-170, rows 150-268). El Dorado comes
  down through the Centro, meets the Carrera 30 and turns left to Fontibón and the terminal.
- **Fontibón** (`barrios`: estrato 3, afueras true): 6-8 blocks of attached 2-3 floor houses and small buildings, warehouses with metal
  roofs, restaurants, shops, one hotel (`use` "hotel"), a small square with a church-less garden. Calles go on with the
  Centro's numbers, carreras go on downwards from the Plaza's.
- **Avenida El Dorado**: from the Plaza de Bolívar down to the terminal, two carriageways of 2 lanes with a green strip and palms
  between them if the lane graph takes it, otherwise 3 lanes; signs "AV EL DORADO".
- **Airport** (`barrios` "Fontibón", `civic` `use` "airport"): runway of about 120 x 5 cells left to right with centre line,
  threshold bars, numbers and edge lights; a taxiway; an apron with 4-6 parked aircraft; a terminal of about 40 x 7 cells with a
  glass roof and boarding bridges; a control tower, the tallest thing around (8 floors, glass cab); two hangars; fire engine,
  luggage carts, stairs; car park; taxi rank; bus stop. A fence with gates keeps Kino and people off the runway.
- Aircraft that take off and land come later, as live sprites.
- Sprites expected from the owner, one sheet of 3 x 2 seen from straight above, noses up: big airliner, middle airliner, light
  aircraft, airport fire engine, luggage cart with two wagons, boarding stairs. An airliner is about 7-9 cells long (220-290
  units): it needs a cell larger than the 128 px of props.png, or a sheet of its own.

## Fontibón as built (`tools/fontibon.mjs`)

- By line K, above Carrera 30, between Calle 20 and Avenida El Dorado: columns 129-229, rows 166-219. It runs last, over the finished map:
  `beforeFontibon()` in `test/pieces.mjs` gives back the city before it, byte for byte.
- One street for cars, Carrera 23 (rows 191-192): a T with Calle 20, a crossing with Calle 16 without left turns, a T with El Dorado, and
  three crosswalks without lights where the streets for people go on. Two street lamps and three parked cars (seed 7) made room for the
  junctions; the replacements follow the rules of `street-lamps.mjs` and `parked.mjs`, which take a `late` area for that.
- Buses and trucks keep out of Carrera 23 between Calle 20 and Calle 16: cars were parked before in every street it leads to there, and no
  bus gets past one. To open it to them, the ones on Calle 20 would have to go.
- Its `barrios` rects lie over the older ones, first in the layer: the first one with a cell counts. They leave out one row and two columns,
  where the corners of sectors with people are, and the hospital, so that nobody's neighbourhood changes.
