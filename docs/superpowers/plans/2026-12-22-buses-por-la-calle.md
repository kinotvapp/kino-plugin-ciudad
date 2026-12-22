# Buses in the street: the TransmiKino dual on Avenida Caracas, ordinary buses, the feeder

Date: 2026-12-22. The owner chose (option A): on Avenida Caracas the TransmiKino is a SHORT red bus that drives among the cars and
stops at roofed stops on the pavement, like Bogotá's dual buses on Carrera Séptima. The avenue is not widened, no pavement gets
narrower. The same machinery serves the ordinary buses and San Cristóbal's feeder later.

## Lines
- C (TransmiKino dual, red): Avenida Caracas from Chapinero through the Centro to Restrepo and back, turning by ordinary streets.
  It meets K (Carrera 30) by a stop within a block of a K station, or by its own loop down one calle: fare paid once within 60 game minutes.
- Later: the green feeder of San Cristóbal (stops in 2026-12-22-buses-san-cristobal.md), ordinary buses (Primera de Mayo, El Dorado).

## Map
- Stops: about every 2 blocks per direction, kerb side of the travel direction, at least 5 cells after a junction and 4 before the next stop
  line, not in front of a door or stall. A shelter that leaves the walking row free (2 cells: people wait in the row by the kerb, 4 to 6
  cells long, walkers use the other one); point `stop` in the layer `transit` with `name`, `kind` "transmikino", `lines` "C", `wait`, plus `dir`.
- Additions only; homes.json, plates and older ids stay.

## Running
- Off screen a bus is a timetable (a pure function of the clock); near the camera it is a car of traffic.mjs with a fixed route, so
  lights, queues, yielding and going round work by themselves. It halts at a stop with traffic.halt, others go round or wait.
- traffic.mjs needs: a vehicle put on a given lane node with a route (list of nodes, repeated) that it keeps; a way to ask how far along the
  route it is; it is not recycled by the ring but handed back. That file is the citizens' session's: asked for there.
- Kino boards at the stop as on line K (game/ride.mjs): same buttons, `openAt(stop)`; the camera follows. Fast travel lists C's stops too.
