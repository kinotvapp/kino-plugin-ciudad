# The ambulance

Asked for by the owner (2026-12-23) and approved in the chat: whoever is left without health, by whatever hand, is fetched by an ambulance. Two
people of the city work in it, one driving and one nursing. Not part of 0.2.0 unless he says so.

## What is seen
1. Somebody is out cold (`p.out > 0`): beaten by Kino or by a neighbour, or run over by any car. Who sees it calls an ambulance.
2. It comes from out of the picture along the lanes, siren and lights on, usually within 20 s. Lights turn green before it; cars ahead hurry on.
3. It stops on the lane nearest to them. The nurse and the driver get out, walk to them, lift them and carry them to its back doors.
4. It drives off. They are at the hospital for 3 to 6 hours of the game, then at home, and they remember it. Kept over a reload.

One ambulance, one patient at a time, the nearest to Kino first. The rest wait their turn on the ground, 90 s at most; then they get up as today.

## Not this
- The drowned: nobody to fetch. Kino himself: he wakes up somewhere else, as today.
- People of the running mission (`story.isCast`): they get up as today, or the mission would hang.
- Nobody dies of it. No stretcher is drawn. An ambulance nobody needs is not seen about.
- Where no lane comes within 12 cells of them on foot (a big park): they get up as today.

## Approaches
- **Drives there for real (picked)**: a car of traffic.mjs with somewhere to go. More work; it is what looks real.
- Appears round the corner: quick, and looks false. Turned down.
- Red lights: driving through them would run people and the buses over, for neither knows of the junctions' reservations. **Picked: the junction gives it
  green.** Every light is read through `lamp()` of signals.mjs, so shifting the junction's own clock is seen alike by cars, buses, people and the drawing.

## Parts
| part | file | says nothing of |
|---|---|---|
| Guided emergency vehicle: way, green lights, stop, wait, leave | `emergency.mjs`, hooks in `traffic.mjs`, `signals.mjs` | ambulances: the patrol cars will use it |
| Siren made by code, its tone a parameter | `siren.mjs`, `sfx.mjs` | who sounds it |
| Who works in it, and what they wear | `homes.json` (`crews`), `places`, `identity`, `clothes.mjs` | when they are called |
| Patient: stays down, is carried, hospital, memory | `citizens`, `people`, `routines`, `memory`, `describe` | how they are fetched |
| The call, from the fall to the door closing | `ambulance.mjs`, `main.js` | |
| Its picture, on the delivery truck | `cut_cars.py`, sheet, shine | waits for feat/carros-brillo |

## Rules that keep the city whole
- **Green lights**: only the junction it comes to next, from 8 cells off. The clock of the junction jumps only over what is left of a green or of a red for
  all, never over a yellow or the clearing after it; and not while anybody is on its crosswalks or a bus is in it. Its own green is held 12 s at most.
- It never drives through anything: the reservations of traffic.mjs hold for it as for all.
- **Lost or stuck**: 40 s without getting there, or 8 s without moving away from a light: that trip is called off out of the picture, and tried once more.
- **Taking them**: `hold()` stands somebody who is out up again. They are taken with one new call which leaves them lying; let go, they are out again.
- **Always an end**: whatever stops a rescue (Kino far away, a blow to the crew, prison, a trip) leaves the patient either in hospital, when already
  carried, or on the ground as before; and the crew in the street as anybody.
- The crew hit: police level 2. One of them out cold: the other crew comes, for them first.
- Crews are chosen once from those who already work at the hospital, adding a section to homes.json: nobody else changes name, home or job. Two crews by
  day and two by night. At work and not called, they are inside the hospital, as today.
- On a slow device nothing of this costs a frame more than 1 ms.

## Open
- The emblem on its roof: the owner asked for a red cross. It is protected by law; a blue star or a green cross was drawn for him to choose.
