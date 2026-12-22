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
- The light head shows the arrow: during an arrow phase the head shows a green arrow pointing left (new sheet cell);
  stop bars of lanes that may go during the arrow show green only for left-turning cars? No: bars stay per approach and
  show green during the approach's arrow phase too, with an arrow mark (new cell). Cars choosing straight/right wait.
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
