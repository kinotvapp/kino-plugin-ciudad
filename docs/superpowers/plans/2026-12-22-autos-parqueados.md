# Cars parked along the streets

Date: 2026-12-22. The owner: "in Bogotá it is very common to see cars parked in the streets". After the reorder of the
neighbourhoods; new neighbourhoods (Fontibón, La Candelaria's edge) are built with it from the start.

- Where: a kerb lane one cell wide where the sidewalk is two cells wide (both avenues and the outer side of the Circunvalar: about
  700 cells in the present city). The cell beside the road becomes ground id 7 with a "cover" of asphalt (dirt or cobble where the
  street has it), so traffic is untouched, people keep the inner sidewalk cell, and Kino can squeeze between cars. Not within 3
  cells of a junction, a crosswalk, a bus stop, a door with `use`, or a street sign.
- Streets with one-cell sidewalks (Restrepo, Chicó, San Cristóbal): no kerb lane. Restrepo: here and there a motorbike or a car half
  up on the sidewalk only where people's way stays open; San Cristóbal: a few cars and many motorbikes on yards beside the dirt
  street; Chicó keeps its cars in the drives.
- How full: Centro and Chapinero 60-70 % of the bays, Fontibón 50 %, fewer at the Circunvalar (30 %). In runs with gaps, now and
  then two gaps together. Mostly cars, some taxis and motorbikes; one or two double-parked with their lights on are for later.
- Along left-right streets cars lie on their side: `decals` in td-mesh.mjs get an optional `turn` (quarter turns of the uv), props a
  `turn` property, and the solid footprint turns with it. No new art.
- Cost: about 350-450 more decals over the whole map, at most 25 on screen.
- Later, with public transport: some of them could leave and arrive.

## Dodging (owner, 2026-12-22; given to the session "Habitantes de la ciudad")

A moving car that finds one stopped in its lane (double-parked, taxi, bus at a stop) goes round it when the other lane is
free, and waits when it is not. The map gives the double-parked cars as `props` with `double` true: one or two per
neighbourhood, never near junctions, only once the dodging works.
