# Kino Ciudad: protected left-turn arrows, short design

Date: 2026-12-22. Status: owner asked for left turns with a green arrow ("continúa con esos" after I listed it), and for
robust routes. It also fixes the closed outer ring lane found in the routes review (entry/exit only by a left turn at a
T light, which is banned today).

## What

- Left turns are allowed at signalled junctions, but only on their own protected arrow phase: no left turn ever crosses
  oncoming traffic that has green.
- 4-way junctions, cycle: N-S straight/right (green 8 s, yellow 2 s, all-red 1 s), N-S left arrow (4 s, yellow 2 s,
  all-red 1 s), E-W straight/right (same), E-W left arrow (same). Cycle 36 s. Both opposing lefts of an axis run
  together; the box rule (all-or-nothing reservation of the whole path) keeps them from meeting in the junction.
- T-junctions: the through axis gets straight/right; then the through direction whose left leads into the stem gets its
  arrow; then the stem gets its own phase (left and right). Same timings.
- U-turns stay banned at lights.
- The light head shows the arrow: during an arrow phase the head shows a green (then yellow) arrow pointing left (new
  sheet cells). The stop bar of that approach shows an arrow mark in the same colour. Cars that chose straight/right
  keep waiting during the arrow.
- Route choice at a light: straight 40 %, right 30 %, left 30 % (where available). A car picks its movement before the
  stop line and waits for the matching phase.

## Robustness acceptance

Same sims as before (seeds 1-3 x 20/40 cars x 10 min): 0 overlaps, 0 red entries (a car entering on a phase that does
not allow its movement counts as red), 0 breaker fires, 0 bodies stopped in a junction, 0 U-turns at lights, 0 snaps,
0 off-road corners, max wait < cycle + 10 s = 46 s, moving fraction >= 0.4. New: the graph of allowed movements is
strongly connected (every lane node can reach every other), and the outer ring lane gets cars entering and leaving.

## Approaches

(a) Protected arrows on fixed timing (picked): conflict-free with the box rule, timing stays a pure function of time.
(b) Permissive lefts that yield to oncoming traffic: shorter cycles but gap acceptance is the fragile part.
(c) Arrows only when a car waits (actuated): better flow, but the light state would depend on traffic, harder to test.

## Ruling (after the first implementation)

Arrows only at T junctions. At 4-way junctions the two opposing lefts need each other's first cell on this grid, so a
shared 4 s arrow lets one through and starves the other; with arrows on every 4-way the sims measured moving 0.31-0.36
and waits up to 55 s. 4-way junctions keep the two-phase 22 s cycle (straight and right only, no left or U-turn); T
junctions keep the three phases above (29 s). Max wait is bounded per junction kind: its cycle + 10 s (4-way 32 s, T
39 s). Buses and trucks never turn left (their tight left curve swings over the sidewalk corner), so they can
neither enter nor leave the outer ring lane (only a left at a T does); they are never placed on it. A left or straight
move whose green goes by with its way out blocked is given up for another move at the next red. A vehicle-actuated
arrow is the future option for 4-way junctions.
