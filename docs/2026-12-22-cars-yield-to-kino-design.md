# Kino Ciudad: cars brake for Kino and honk, short design

Date: 2026-12-22. Status: owner request in chat: "me puse al frente de un carro y me atropelló, no me pitó. Debería
atropellarme solo si no alcanza a frenar; si el auto está parado o a poca velocidad, para y me pita".

Replaces the earlier rule "cars never brake for Kino" (docs/2026-12-21-bogota-cars-health-design.md).

## Rules

- A car treats Kino as an obstacle when Kino's box overlaps the car's path corridor ahead (its lane / planned route,
  half a lane wide on each side of the centre line, from its nose up to its stopping distance plus GAP). Kino on the
  sidewalk beside the road (his whole box off the lane cells) is not in the corridor; with part of his box on a lane cell
  he is.
- If the car can stop before Kino with its normal braking (BRAKE, the same exact per-frame stop rule as at lights), it
  brakes and stops GAP behind Kino, and stays stopped while Kino is in the corridor; it moves on when Kino leaves.
- If it cannot stop in time it brakes as hard as it can; the hit (softer) still happens. Once braking for Kino a car
  never lets go of the brake while he is in its corridor, even if he walks toward it.
- A moving car's side hitting Kino is still a hit.
- Honk: a car stopped by Kino honks after ~0.7 s slow (under 20 u/s), then every ~3 s while still blocked (the global horn rate limit
  still applies; heavy -> bus horn, moto -> moto horn).
- A car stopped by Kino is not part of a gridlock: its breaker clock does not run for that wait; reservations are kept.
  A car already inside a junction when Kino steps in waits there; the "no car stopped in a junction" safety check
  excludes waits caused by Kino.

## Acceptance

Unit/lattice tests: a car approaching Kino from afar stops GAP behind him and honks; when Kino leaves it moves on; a car
that cannot stop hits him; Kino on the sidewalk never stops a car; side impacts still hit. The full sim matrix keeps
every safety criterion (Kino placed away from roads there), and a new sim with Kino standing in a lane for a minute
shows 0 overlaps, 0 breaker fires and traffic recovering after he leaves.
