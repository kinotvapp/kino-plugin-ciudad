# Kino Ciudad: traffic lights, short design

Date: 2026-12-21. Status: approved by the owner in chat, with "que sea bien robusto" (make it very robust).

## Why

Cars currently share junctions through cell reservations plus a 3 s gridlock breaker, so they sometimes overlap. The
owner wants a traffic-light system, and wants it robust: no overlaps, no red-light running, no jams.

## What

- A traffic light at every junction of the city (map-agnostic: junctions are found from the lane graph).
- Phases (ruling after Task 2's simulations): two phases per junction, north-south then east-west, with LEFT TURNS
  BANNED at signalled junctions (cars go straight or turn right; common in Bogotá). Opposite straight movements and
  right turns never cross, so the junction stays conflict-free by construction while each direction gets twice the
  green. Per phase: green 8 s, yellow 2 s, all-red 1 s (cycle 22 s). The first design (one approach at a time, 5 s of
  green in a 32 s cycle) was safe but cars moved only 22-28 % of the time. Each junction starts at its own offset.
- Cars stop at the stop line (the lane node before the first crosswalk or junction cell of their approach) on red, and
  on yellow when they can still stop comfortably; a car already past the point of no return on yellow continues.
- Box rule: even on green a car enters the junction only if it can reserve the cells up to the first cell after the
  junction on its path (it never stops inside the junction).
- The existing reservations stay as a second safety layer. The gridlock breaker goes from 3 s to a last resort of 20 s;
  tests assert it never fires in the simulations below.
- Look: a small traffic-light head on a pole at each junction corner, lamp lit in the current colour, plus a coloured
  stop bar across each approach lane (red, yellow or green) so the state reads on a phone. Drawn as quads in the existing
  sprite batch: no new draw call.
- Kino ignores lights; cars still never brake for Kino. Crossing while his street has red is the safe moment.

## Robustness acceptance (tests)

- 10 simulated minutes on the real city with 40 cars and with 20 cars, 16 ms steps, several seeds: zero car-car
  overlaps, zero red-light entries, no car waits longer than one cycle plus 10 s, at least 40 % of car-frames moving, no left turn at a signalled junction,
  breaker never fires.
- Every junction has 3-4 approaches, every lane node entering a junction from outside is a stop node.

## Non-goals

Pedestrian signals or penalties for Kino, turn arrows, sensors, sound.

## Approaches

(a) One approach green at a time (the first try, replaced): conflict-free by construction. (b) Two phases (both directions of an axis, picked)
with yielding left turns: shorter waits but left-turn conflicts need gap logic, the fragile part. (c) No lights, better
reservations: does not give the owner the lights.
