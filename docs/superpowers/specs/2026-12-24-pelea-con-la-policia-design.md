# The police fight him before they take him

Asked for and approved by the owner in chat on 2026-12-24. Base: `feat/persecuciones` (d3eca05) with the blows of `feat/golpes-entran`. Branch `feat/pelea-policia`.

**Why:** today an officer beside Kino for 400 ms has him: "when they are going to jail me, it is as if nothing happened". He wants the
chance to fight them, to beat one and get away, or to hit and run; they win by being two or three, and only once he is on the ground do they take him.

**What the player gets**
1. Reached on foot in a chase he is not caught: they hit him. Two at a time, three with 4 or 5 stars; the others wait close by.
2. They can be hurt and knocked out. Each fights as a stubborn neighbour. From full health: one can be beaten, two are hard, three nearly always win.
3. Whoever is knocked out is not replaced for 25 s, nor does another step into their place in that time, and the others go slower (0.75 of their step) and do not cut him off: the chance to run. It costs one star, once; blows to officers add none beyond the 3 stars a blow to an officer already gives.
4. Hitting and running works: he runs a little faster than they do, and getting away is as it was.
5. On the ground (health 0, whatever took him there) with an officer near who sees him, he is caught: today's box, with him lying there. With none near he faints and wakes at the hospital, as today.
6. He pays and gets up with 30 of health. After a night at the station, all of it, as today.
7. Held in his car they pull him out of it, and it goes on on foot.
8. A traffic stop stays quiet: walked up to and fined, no blows.

Where they cannot get to him, 10 s without moving still has him caught (as today): no perfect hiding place. A beaten officer drops no money. No weapons.

**Approaches**
- (A) `fight.mjs` with several foes: one rule for everybody, but some sixteen variables and fifteen functions made over, and the neighbours' fights, just tuned, at risk.
- (B) the officers' side in a module of its own (`cops.mjs`), as `brawls.mjs` is: `fight.mjs` only asks it what his blow did. **Picked:** the neighbours are not touched and any number can surround him.
- (C) officers as the one foe of `fight.mjs`, by turns: least code, but never two or three at once, which is what he asked for.

**Not now:** kicks or shouts of theirs, officers who give up, surrendering, new drawings.

**My calls, for him to correct:** the 25 s and the 0.75, the 30 of health, two or three at a time by stars, the others holding back while one is down.
