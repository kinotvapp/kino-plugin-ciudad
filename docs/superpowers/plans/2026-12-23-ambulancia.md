# Ambulance: plan

**Spec:** ../specs/2026-12-23-ambulancia-design.md. Method: orquestar; each lane in its own worktree from feat/ambulancia, one local commit a task, no push.

**For all:** plain ES modules, no dependencies, comments in short English saying why, line endings kept, nothing allocated every frame. Test first. Commits as
kinotvapp without any footer. `npm run build` before the commit. No task touches sheet.png, cut_cars.py, vehicles.mjs, drawCar or topdown-gl.mjs.

## Wave 1 (side by side)

### A. Guided emergency vehicle — `game/emergency.mjs`, `traffic.mjs`, `signals.mjs`; test/emergency.test.mjs
- `createTraffic({ ..., extra = [] })`: one more car per vehicle of `extra`, at the end of `cars`, `car.reserved = true`: never placed by `update`, nor taken
  off by distance; the mix of the others and their dice stay the same (test: 60 s with and without `extra` are equal while it is not placed).
- `car.steer`: null or `(entryNode) => 0 | 1 | 3 | -1`; asked by `pickMove`, and by `openBox`, `renew`, `elsewhere` before they change a move.
- `signals.favour(J, dir, tMs, dt, clear)`: as in the spec; `signals.release(J)`. `clear()`: nobody on foot on it, no bus in it.
- `createEmergency({ traffic, lanes, signals, clear, isCross, tile = 32 })` ->
  - `call(car, x, y, view) -> boolean`: placed out of `view` on a way that leads to a stop near (x, y), within 45 cells of driving; false: no way.
  - `aim(car, x, y)`: another place to go, on the way (for the patrols).
  - `leave(car)`: closes up and drives off by any way; taken off once out of the picture by 160.
  - `state(car)`: "off" | "coming" | "there" | "leaving"; `stop(car)`: { x, y, dir } where it will stand, or null. `cancel(car)`: off as soon as out of the picture.
  - `update(dt, tMs, view)`, after `traffic.update`.
- Way: backwards from the stop over `next`, junctions crossed with `signals.exitOf`; no lefts for `heavy`, no rights onto or off a `wide` street.
- Tests: real map (loadMap), 40 random kerbs: arrives at 90 % or more, median under 20 s, never in the picture when put; no two bodies overlap; nobody on
  foot and no bus is hit with 10 calls running; the lights are again on their cycle afterwards.

### B. Siren — `game/siren.mjs`, `sfx.mjs`, `test/siren.test.mjs`
- `createSiren(audio)` -> `{ set(id, { gain, pan, tone }), stop(id), stopAll() }`; oscillators, no sample. `TONES = { wail, yelp }`: { low, high, ms }.
- `sfx.siren` hands it out; silent when muted or paused, and starts again after; `gain` 0 stops its nodes. No click when it starts or ends (ramp 30 ms).

### C. The crews — `homes.json`, `tools/settle_people.mjs`, `places.mjs`, `identity.mjs`, `identity-data.mjs`, `clothes.mjs`, `talk-data.mjs`
- Section `crews`: `{ id: ["driver" | "medic", 1..4] }`, 8 people of the hospital's nurses, 1 and 2 by day, 3 and 4 by night. Only adding: every other byte of
  homes.json stays (test), and `whoIs` of everybody else stays (test over all of them).
- `places.crewOf(id)`: [role, number] or null; `places.crews()`: ids. `whoIs({ crew })`: job "ambulance-driver" or "paramedic", same shift and place.
- `UNIFORM`: rows added behind COLOURS in clothes.mjs for the crew: their skin and hair, shirt `white`, trousers `navy` as LOOKS has them. `dyeOf(look, variant, crew = false)`. Waits for feat/ropa-distinta, whose clothes.mjs it grows.
- What they say of their work in talk-data: three remarks each, both languages.

### D. The patient — `citizens.mjs`, `people.mjs`, `routines.mjs`, `routines-data.mjs`, `memory.mjs`, `describe.mjs`
- `citizens.await(p)`: who is out stays out (`p.out` never under 5 s) this update. `citizens.lift(p, by) -> boolean`: held by `by`, lying, `p.out` 0.
  `citizens.drop(p)`: out cold again where they are.
- Memory event `hospital` (added at the end), [0, 0]; `people.change(id)` -> `{ what: "ward", since, at }` for 180 to 360 minutes by a hash of id and day; routines: in the
  hospital from `since` to `at`, then home. Its own words: "En el hospital" / "In hospital". A reload keeps it.
- `people.admit(p)`: notes it and takes them off the street.

## Wave 2
### E. `game/ambulance.mjs` and its wiring in main.js, with the delivery truck for a picture; test/ambulance.test.mjs, main-smoke
- `createAmbulance({ citizens, emergency, car, places, people, siren, cast, tell })` -> `{ update(dt, { kino, clock, view, cars }), carrying(id), busy(id), state }`.
- Then I look at it in Chrome, and measure: time to get there, how many are fetched, cost of a frame.
### F. Its picture and lights, once feat/carros-brillo is in and the owner has chosen the emblem.

## Review focus
Kino drives off with it or stands in its way; it is called at night; two fall at once; the patient drove one of the cars about; the game is closed half way.
