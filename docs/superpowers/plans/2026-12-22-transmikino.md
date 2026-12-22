# TransmiKino on the main avenues

Date: 2026-12-22. The owner: "on those main avenues there is a transport service of the city of the kind of Bogotá's TransMilenio, with stations
always along the same route". Long red articulated buses on their own lanes in the middle of the avenue, stations on the median.

## The avenue with TransmiKino: 5 road cells

`sidewalk | cars -> | busway -> | median + stations | <- busway | <- cars | sidewalk`

- Avenida Caracas: today 2 + 3 + 2 cells (sidewalk, road, sidewalk); with 1 + 5 + 1 it fits between the same buildings, nothing moves,
  no plate changes; no kerb parking there. Avenida Carrera 30 (new): 2 + 1 parking + 5 + 1 parking + 2. Primera de Mayo keeps the 3-cell
  avenue with ordinary buses, as in the real city, and meets both at interchange stations.
- Spike (2026-12-22): with the cars on the two OUTER cells of a 5-cell road the traffic runs (moving 43 %, against 49 % on 3 cells;
  longest stop 56-140 s against 24 s, 3 seeds x 20 min). The stops are longer because buildSignals sees each crossing as two
  junctions, one per half. Needed: lanes.mjs takes the outer cells at width 5; signals.mjs joins both halves into one junction. To be
  measured again after that; goal: as good as 3 cells.
- The busway never conflicts with cars that turn: at 4-way junctions nobody turns left, right turns do not cross the middle. The big buses
  go with their avenue's green, so they need the light's state but no place in traffic.mjs: they are vehicles of
  game/transit.mjs, on straight lines, moved by the timetable.

## The service

- Lines: B "Caracas" (Portal Norte in Chicó - Chapinero - Centro - Restrepo - Portal Sur) and K "Carrera 30" (Chicó - Chapinero -
  Plaza de Bolívar - San Cristóbal). A feeder bus from each portal into the neighbourhood (San Cristóbal, Chicó's lake, the airport).
- Stations: on the median, 5-6 cells long, one every 3-4 blocks, named after the crossing street or the place ("Calle 13", "Plaza de
  Bolívar", "Policía Central"): platform, glass sides, long roof, turnstiles at the end by the crosswalk. Only reached by the
  crosswalk. Portals: a large roofed hall at each end, where the buses turn out of sight.
- Buses: every 3-4 game minutes at rush hours, fewer at night and on Sundays. Timetable = pure function of the clock, lights included,
  as agreed for all buses. Full at rush hours: people squeeze in.
- Kino: walks in by the turnstile, waits, boards when the doors open; the camera follows the bus; or fast travel between stations.
- Bodies: an articulated bus is two sprites (front, rear) joined at the bellows, about 5.5 cells long and 1 wide.
- Name (owner): TransmiKino, everywhere: stations, signs, people's talk. The real name is not used in the game.

## Agreed with the session "Habitantes de la ciudad"

- lanes.mjs and signals.mjs are changed here, on a branch that merges after their dodging work (tra-t1); traffic.mjs is theirs.
- Crosswalks of a 5-cell avenue: the median cell is ground id 1 (a refuge, no solids), the two cells on each side id 3: people cross in
  two goes and walk into the station from there. 3-cell avenues keep id 3 across.
- No double-parked cars and no stops of ordinary buses in the car lanes of Caracas and Carrera 30.
- The big buses are a fixed array updated in place: x, y, angle, placed, speed, vehicle.length, vehicle.width.
- Length by looks: the phone (landscape) shows about 30 x 14 cells walking, 40 x 18 running; 6-9 cells read well.

## Art (tools/cars/trunk-buses-sheet.png, 1254 x 1254, transparent, noses up)

Outlines (x, y, w, h in px): front 242,42 168x574; rear 834,46 172x572; bellows 200,852 242x186 (drawn wider than the bus: scale it to the
bus's width); feeder 832,692 176x512. At 28 units wide the front is about 96 long, the rear 93, the bellows 21 (overlapping a
little under both): some 205 units in all, 6.4 cells. The feeder is about 82 long. They move, so they belong to the sprite
sheet of the live vehicles, not to props.png.
