# Kino Ciudad — car routes audit (read-only)

Repo: C:/dev/kino-ciudad-main. Started at 54f069b, finished at **1e8d123** (Z_RUN 1066 → 900). God-mode sims (whole map, no camera) don't depend on the camera. Camera-tour sims and the box-rule analysis were rerun at 1e8d123.
Scratch harness: C:/Users/User/AppData/Local/Temp/claude/s/641519486511/scratchpad/routes/ (harness.mjs, sim.mjs, trace.mjs, cover.mjs, graph.mjs, overlap.mjs, m-cur.mjs / m-fix.mjs, pin2-cur.mjs / pin2-fix.mjs, traffic-fix.mjs = traffic.mjs with the one-line fix below).

Sim setup: the real city.tmj (112x112, 35 junctions, all 4-way and signalled, 2592 lane nodes), STEP 16 ms, 10 min per run.
- **god**: keepR 1e9, so cars live forever; 20/40/60/80/120 cars, seeds 1–6.
- **tour**: the camera follows a Kino who walks/runs between random sidewalk points, with the radii main.js uses (1.5/1.1 x halfDiag), in landscape 2400x1080, portrait 1080x2400 and 4:3.
- Body checks sample the oriented body every 4 u against cell classes: lane / road-no-lane / sidewalk-grass-plaza / building.

## Ranked findings (what a player notices most first)

### 1. Junction box keeps only the centre out: long vehicles stop with their tail in the junction. This is the root cause of the new traffic-sim failure
- **Failing test:** `real city, seed 1, 20 cars` → `car-frames stopped inside a junction 98 !== 0` (test/traffic-sim.test.mjs:111).
  - It is one event: car 17, a buseta at cell (58,83), heading north. It crept and stood for 1.55 s with its tail ~3 u past the junction edge (row 85).
  - The queue ahead of it: car 9, a sedan stopped at (58,81) behind car 15, a buseta held at red at the stop line (58,77).
  - car 17 was blocked by car 9 (blk=9, not held by a light). All three cars were placed 11–30 s earlier, 674 u from the camera.
  - So this is **not** a re-placement bug, and no leader vanished. Changing the radii only reshuffled the rng, which exposed a latent bug.
- **Root cause:** traffic.mjs:91 `exitCells = ceil((L/2 + GAP)/tile)`. The box holds 2 cells after the junction for a buseta or truck.
  - That keeps the **centre** out, as the comment at :90 says. The test, since af6a9aa ("body-sampled junction test"), checks nose and tail (±(L/2−2)).
  - A follower stops GAP behind a stopped car beyond the held cells. So it needs L+GAP of free road after the junction, not L/2+GAP.
  - The cells beyond the box are plain lane cells, never contested (:73-:84), so nothing else stops the bus from entering.
- **Latent, not caused by the radii:**

  | Code | Z_RUN | Cars | Seeds | Runs with stopped-in-junction > 0 |
  |---|---|---|---|---|
  | current | 1066 (old) | 20/40 | 1–8 | 0/16 |
  | current | 1066 (old) | 60 | 11–16 | **4/6** (139–522 frames) |
  | current | 900 | 20/40 | 1–8 | **2/16** (s1 n20: 98, s5 n40: 133) |
  | current | 900 | 60 | 11–16 | **3/6** (up to 1138 frames) |
- **Fix (one line):** traffic.mjs:91 → `const exitCells = (v) => Math.ceil((v.length + GAP) / tile);`. This gives bus 4, truck 3, car 3 and moto 2 cells. `most` (:94) and the contested exit run (:104) follow it automatically.
  - Why it is enough: those cells are contested, so no car can sit in them. Cars never reverse, so a leader's tail is always beyond them.
- **Verified with scratchpad traffic-fix.mjs (same matrix):**
  - 0 failures out of 44 runs: seeds 1–8 x 20/40 cars and seeds 11–16 x 60 cars, at both Z_RUN 1066 and 900.
  - 0 overlaps, 0 red entries, 0 breaker fires, 0 banned turns.
  - Moving fraction unchanged (0.436–0.469; current code 0.443–0.475). Max wait 16.8–18.6 s, the same as now.
  - The repo's test/traffic.test.mjs (13 tests) passes against the fixed copy.
  - Side effect, desirable: with the straight exit full, the box re-draws the route (:222) and the car turns right instead of blocking.
- **Risk:** low.
  - More contested cells after each junction (4 instead of 2) means slightly fewer cars admitted per green.
  - PLAN=24 still covers the longest box: up to 8 cells (:194) + ≤3 junction cells + 4 exit cells.
  - The `out < need` shortcut (:201) never triggers on this map (blocks ≥ 8 cells).
- **Pin tests:**
  1. **Deterministic, in test/traffic.test.mjs:**
     - Setup: lattice(2,10,30) with signals; clock frozen at a green moment for the stop node `at(14,13,2)`.
     - Park a lead car (cruise 0) at (14,19) with y = 19*T+16+18, so its tail is 8 u into row 18. The room after the junction is then 88 u, less than a bus's L+GAP of 105 u.
     - Put a bus at `at(14,6,2)`. For 12 s, assert that no frame has the bus at speed ≤20 with its centre, nose or tail on a junction cell.
     - Measured in pin2-curb.mjs / pin2-fixb.mjs over seeds 1–30: current code **fails in every run where the bus goes straight** (15/30, 540–573 frames each). The fix gives 0/30 (the bus turns right instead).
  2. **Stress:** add a 60-car count to traffic-sim, or seeds 11 and 14, which fail today at both zooms. Current code: 139 and 71/1138 frames.

### 2. Turns are a pivot at the cell centre at full speed (path is a hard L)
- **Path:** the position follows straight segments between node centres. A turn is a same-cell link (lanes.mjs:59-62), so the velocity direction changes 90° in one frame at the cell centre.
- **Heading:** it eases with `1-exp(-dt/150ms - moved/8u)` (traffic.mjs:4, :424).
  - Trace of a taxi turning right at 158 u/s (trace.mjs): +31°, 20°, 13°, 9°, 6° per frame. About 95 % of the turn takes 6 frames (~100 ms, ~15 u of travel), with up to 39–46° of slip (body vs motion).
  - All sims: max Δheading 31–34°/frame (p99 30°), slip p99 42°, max 65°.
- **No slowdown for turns:** speed at the turn node is p50 147 u/s, max 185 (cruise 135–187). A right turn at ~50 km/h with zero radius reads as a "flick".
- **Good news:** right turns never put a body over the sidewalk. In every run the after-right max depth is 0 u for every vehicle, including the buseta and the truck: the pivot sits at the near-side turn cell and stays inside the 2x2/2x3 junction square.
- **Fix (lowest risk first):**
  - (a) **Turn speed cap.** In `update`, if a non-straight link lies within braking distance, use `target = min(target, sqrt(V_TURN² + 2·BRAKE·d))`, with V_TURN ≈ 60 u/s.
    - It is pure slowing, so overlaps, red entries and the box rule stay safe. It costs a little throughput.
    - It roughly halves the per-frame rotation on its own, because the decay is distance-based.
  - (b) **Raise TURN_LEN from 8 to ~16–20 together with (a).**
    - `swingMask` (:15-33) already integrates `exp(-s/TURN_LEN)`, so the reserved sweep cells grow with it. The safety stays modelled, but slightly more cells get held per turn.
    - Re-run the sidewalk-depth sim: slip and the tail swing grow.
  - (c) **Arc (bigger change).** Move along a quadratic Bézier from the entry edge midpoint, through the turn cell centre, to the exit edge midpoint, with heading = tangent.
    - A radius-16 arc around the inner kerb corner provably keeps a ≤30 u wide body off the corner, since the inner side stays ≥1 u from it.
    - But `swingMask` must be re-derived for the arc, and hit.mjs uses car.x/y. Medium risk.
- **Pin:** a traffic test that measures |Δangle| per 16 ms frame ≤ ~12° and the speed at turn nodes ≤ V_TURN+5. Keep traffic-sim green (overlaps / stoppedInJunction / maxWait / moving ≥ 0.4).

### 3. U-turns at the map edge: a square "hop" at cruise speed, over the edge sidewalk (Kino can be hit there)
- **Where:** all 12 streets run edge to edge and end at the E sidewalk row (tools/make_city.mjs:31-40, :52-57). That gives **24 dead ends**. lanes.mjs:63-69 turns them around onto the opposite lane 1 cell (64 u on the avenue) to the driver's left.
- **How it looks** (trace, buseta at (2,44)→(2,45)): the bus drives at cruise to the end cell centre, snaps 90° left (~26°/frame), drives 32 u sideways, then snaps 90° left again. Speed at the U-turn: p50 145–152 u/s, max 185.
- **Body over the sidewalk** (all runs, max depth into non-road cells):
  - cars 11.2 u, SUV 13, truck 23.4, buseta 28.3.
  - Just approaching the end cell, the nose overhangs the edge sidewalk by 8 u (cars), 21 u (truck) and 26.7 u (buseta), which leaves the buseta ~5 u from the ring building wall.
  - Every intrusion above 2 u in every run is U-turn related (straight-line and right-turn intrusion = 0).
  - The E row is walkable sidewalk, so a car can hit Kino on a sidewalk there (hit.mjs carOverlaps uses the body).
- **Frequency:**
  - god, 20 cars: 217–254 U-turns per 10 min (~1.1–1.3 per car-minute), about 1 link in 100.
  - tour: 24–344 per 10 min, seen only when Kino is near the edge.
  - It is frequent because cars go straight 50 % at every light and never turn left, so they keep running into the edge.
- **Fix:**
  - **Recommended:** a perimeter road in make_city. Turn the E row/column (or a new ring inside it) into 2-wide asphalt, so every street end becomes a T junction (3 approaches → signal, right turns only) and the corners become unsignalled bends.
    - This removes all dead ends: no U-turns, no overhang, no sidewalk hits.
    - Risk: medium. Regenerate city.tmj, then update city-map.test / spawn. Re-check strong connectivity with graph.mjs: today there is 1 SCC under the turn ban.
  - **Interim, code only:**
    - (i) Treat a U-turn like a turn for the speed cap in #2a, with V ≈ 40 u/s.
    - (ii) Stop the lane where the nose stays on road: end the dead-end node `ceil((maxLen/2 − 16)/32)` = 1 cell earlier for the buseta (it overhangs 26.7 u at the end cell centre). Or let only cars U-turn and route heavies away. This reduces the overhang but cannot remove the sideways hop.
- **Pin:** a city test that samples car bodies every frame of a god-mode sim and asserts no sample sits more than 2 u inside a sidewalk or building cell (depth metric in sim.mjs `depthAt`). Today it fails only at U-turns.

### 4. Pop-in on narrow screens, and half the fleet missing in portrait
- **Ring margin:** placement uses a ring starting at 1.1·halfDiag (main.js:165-166), so the margin is 0.1·halfDiag. The longest body's half-diagonal is ~45 u. Bus margins at 1e8d123:

  | Screen | Walk | Run |
  |---|---|---|
  | landscape | +8 u | +26 u |
  | 4:3 | −9 u | +3 u |
  | portrait | −21 u | −13 u |
- **Measured pop-ins:**
  - landscape: 0 of ~8700 placements (closest 25 u off-screen).
  - portrait: 1 of 4744 (−1.9 u, i.e. the body visibly on screen) at 1e8d123, and 3 of 4512 (up to −10.9 u) at 54f069b.
  - The camera shake (±6 u) eats into the margin further.
- **Removal:** never visible (removeInView 0 in all runs).
- **Portrait only places ~10 of 20 cars** (avgPlaced 9.8–10.1, landscape 19.7): the 1.1–1.5·halfDiag ring around a 197x439 view is too thin to pass the spacing check.
- **Fix:** in main.js:166, use `place = halfDiag + 64` (body half-diagonal + shake + margin) and `keep = Math.max(1.5 * halfDiag, place + 320)`. Risk: low (traffic.mjs unchanged).
- **Pin:**
  - In traffic-sim, add a portrait run (1080/2400 aspect) with a check that no placement's body bbox intersects the view rect.
  - Also assert mean placed cars ≥ 0.9·count.
  - Keep the test radii derived the same way as main.js.

### 5. Final-frame "snap stop"
- traffic.mjs:398 sets `speed = 0` when a car reaches `to` with nres 0.
- The brake target there is `sqrt(2·BRAKE·dTo)` with no one-frame anticipation (:387), so the last frame drops from ~42–51 u/s to 0. The deceleration is ~2800 u/s² against BRAKE 400. This happens mostly to motorbikes.
- Counted 20–400 times per 10 min depending on density. It is a small visible jerk, worse at 30 fps (MAX_DT 100).
- **Fix:** at :387, use `r = Math.max(0, Math.min(r, dTo - car.speed * dt))`. Risk: low (it brakes earlier, never later).
- **Pin:** count frames where speed drops by more than BRAKE·dt + 1 in traffic-sim and assert 0.

### 6. Spawns: never in a junction, but a few start sideways
- spawnInJ = 0 in all runs (noSpawn works). No spawns sit in a queue or at a stop line (QUEUE check).
- **Sideways starts:** 0.1–1 % of placements land on a dead-end U-turn node (tour: 1–43 per 10 min). The car then starts facing perpendicular to the street and hops sideways.
  - These are off-screen today, but at a clamped camera near the edge they sit just outside the view.
- **Fix:** in createTraffic, mark `noSpawn` for nodes whose only next is a U-turn and for that link's target. Risk: low. This becomes moot if #3's ring road lands.
- **Pin:** a placement test asserting `linkType(from,to) !== 'uturn'` at every spawn.

### 7. Route variety, coverage and loops: fine
- **Connectivity:** strongly connected under the left-turn ban (one SCC of 2592 nodes; graph.mjs).
- **Links:** straight 2568, right 140, left 140, U-turn 24. No junction lane is left with only a left/U option (`lightLeftOnly` = 0), so the `pickAtLight` fallback at traffic.mjs:292 is never used here.
- **Coverage** (god, 20+40+60 cars, 10 min each, pooled): all 2592 nodes visited. Per lane run the min visits are 46–79, mean 57, so the extremes differ ~1.7x and no street is starved.
- **Loops:** a car revisiting the same node within 20 s (circling one block) happens in 0.15–0.9 % of revisits. It is random 50/50, so no permanent loop is possible.
- **Design note a player may notice:** this map has no unsignalled junctions, so **nobody ever turns left anywhere**. Traffic only goes straight, turns right, or U-turns at the edge.
- **Robustness suggestion:** turn the fallback's "none in our maps" (traffic.mjs:292) into a build-time assertion in signals/lanes tests: every lane node in a junction has a straight or right exit.

### 8. Stuck states: none found
- 0 breaker fires and 0 red entries in every run, up to 120 cars (god) and 40 (tour). Every node has a next (pruning), and the plan is always 24 long.
- The longest stops are red waits of 11–15.5 s, plus one reservation wait of 16.2 s at 120 cars. All are under cycle + 10 s.
- Overlaps: 0 at 20/40/80 cars. At 120 cars the one hit is a measurement artefact (two unplaced cars at −1e9).
- The only body-in-junction stop is #1.

### 9. Minor / for the record
- **Churn:** in a moving-camera session cars are recycled constantly (~2000 placements per 10 min with 20 cars, mean life ~6 s). Players rarely see a long route, so route quality matters most within ~1 screen.
- **Angle:** `car.angle` is never wrapped (values like 630° seen). It is harmless (sin/cos), but wrap it if anything ever compares angles.

## Suggested order
1. #1 (one line, fixes the red test).
2. #5 and #6 (one line each).
3. #4 (main.js radii).
4. #2a turn speed cap, then TURN_LEN.
5. #3 ring road in make_city (largest; removes U-turns entirely).
