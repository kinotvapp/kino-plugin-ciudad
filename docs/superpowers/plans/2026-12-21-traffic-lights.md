# Traffic lights Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Traffic lights at every junction that cars obey, conflict-free and jam-free, drawn on screen without extra draw calls.

**Architecture:** A pure `game/signals.mjs` derives junctions and stop nodes from the lane graph and answers each approach's light state for a time; `game/traffic.mjs` treats red/yellow stop lines as obstacles and applies a box rule; `main.js` draws heads and stop bars from new sheet cells.

**Tech Stack:** ES modules, node:test, Pillow (sheet tool).

**Spec:** `docs/2026-12-21-traffic-lights-design.md`

## Global Constraints

- Worktree `C:/dev/kino-ciudad-main`, branch main; commits as kinotvapp, no Co-Authored-By footer, stage only touched files; English code/comments/commits; after changing `game/` run `npm run build` and commit `kino-files.json` and `kino-plugin.json`.
- Timing per approach: green 5000 ms, yellow 2000 ms, all-red 1000 ms; one approach green at a time; seeded per-junction offset.
- No per-frame allocation in update/draw paths; signal state lookup O(1) per car.
- `npm test` green and pristine at the end of every task.

## Review Focus

1. A car on yellow that cannot stop must not freeze inside the junction (point of no return) — Task 2 test.
2. Gridlock when queues spill back into a junction — box rule; Task 2 long simulation asserts the breaker never fires.
3. A junction made of more than one cell (avenue crossings 3 wide) — Task 1 groups junction cells.
4. Time jumps (pause/resume, long frames) — signals are a pure function of time; Task 1 test with a 10 s jump.
5. Lights must stay readable on the phone — Task 3 preview and controller Redmi check.

---

### Task 1: Signals from the lane graph

**Files:** Create `game/signals.mjs`, `test/signals.test.mjs`.

**Interfaces:**
- Consumes `buildLanes`/`DIR` (lanes.mjs: nodes { c, r, dir, next, prev }, at(c, r, dir)).
- Produces `buildSignals(lanes, cols, rows, isCrosswalk, { seed = 1 } = {}) -> { junctions, stopOf, stateOf(nodeIndex, tMs) }`:
  - a junction cell is a lane cell holding nodes of two perpendicular directions; 4-connected junction cells form one junction; `junctions[j] = { cells: [{ c, r }], approaches: [{ dir, stopNodes: number[] }], offset }` with approaches ordered N, E, S, W among those present;
  - an approach's stop node is the last node of each incoming lane before the first crosswalk cell (or junction cell if no crosswalk) on the way into the junction;
  - `stopOf` is an Int32Array over node indices: junction index * 4 + approach slot for stop nodes, -1 otherwise;
  - `stateOf(nodeIndex, tMs)` returns 0 green, 1 yellow, 2 red for stop nodes (and -1 for others), a pure function of time: phase = ((tMs + offset) mod cycle), approach k is green during [k*8000, k*8000+5000), yellow during the next 2000, red otherwise (cycle = approaches * 8000).
- [ ] **Step 1: failing tests:** on a synthetic lattice (copy `lattice()` from `test/lanes.test.mjs` and add crosswalk rows): 4-way junction has 4 approaches, stop nodes sit just before the crosswalk; at any time at most one approach per junction is not red; the sequence for an approach over one cycle is green 5 s, yellow 2 s, red; a 10 s time jump gives the same state as stepping; on the real city (`game/assets/city.tmj` through the kit) every junction has 2-4 approaches, every node whose next enters a junction cell from a non-junction cell is a stop node or lies between a stop node and the junction, and offsets differ between junctions.
- [ ] **Step 2:** fails. **Step 3:** implement. **Step 4:** `npm test` green; build. **Step 5:** commit `feat: traffic signals derived from the lane graph`.

### Task 2: Traffic obeys the lights

**Files:** Modify `game/traffic.mjs`, `test/traffic.test.mjs`; create `test/traffic-sim.test.mjs`.

**Interfaces:**
- `createTraffic({ ..., signals })` (optional; without it behaviour is as today). `update(dtMs, camX, camY, keepR, placeR, tMs)` gains the clock (ms); a counter `stats = { breakerFires, redEntries }` is exposed for tests.
- Rules: approaching a stop node whose state is red, or yellow while the car can still stop at the stop node with braking ≤ 400 u/s², the car brakes to stop with its front at the stop node's cell edge toward the junction; past that point it continues. Box rule: leaving a stop node into the junction requires reserving every cell of its path through the junction plus the first cell after it (all or nothing); otherwise it waits at the stop line even on green. BREAK_MS becomes 20000. A red entry = a car's front crossing its stop line while the state is red (count it).
- [ ] **Step 1: failing tests:** synthetic: car stops at red and goes on green; car on yellow beyond the point of no return continues; car never stops inside a junction; `test/traffic-sim.test.mjs` on the real city: for seeds 1..3 and counts 20 and 40, 10 simulated minutes at 16 ms with the camera moving over 5 spots (keepR/placeR as main.js computes them): zero car-car body overlaps (oriented boxes, tolerance 2 units), stats.redEntries === 0, stats.breakerFires === 0, every car's longest wait < cycle + 10 s, moving fraction ≥ 0.5. (Keep it under ~20 s of test runtime; if needed run fewer seeds by default and all seeds with an env flag.)
- [ ] **Step 2:** fails. **Step 3:** implement. **Step 4:** green; build. **Step 5:** commit `feat: cars stop at red lights and keep junctions clear`.

### Task 3: Lights on screen

**Files:** Modify `tools/cut_cars.py` (also paints light cells into `game/sprites/sheet.png`), `game/vehicles.mjs` (generated: add `LIGHTS = { head: [uv red, uv yellow, uv green], bar: [uv red, uv yellow, uv green] }`), `test/vehicles.test.mjs`, `game/main.js`.

- Head: a dark rounded box with three lamps, the lit one bright; drawn about 10 x 10 units at z 40 on each junction corner on the sidewalk, oriented to face its approach. Bar: a coloured strip across the approach lane at the stop node, 4 units deep, at z 1.5. Only lights within the visible ground rect are queued; the batch cap (128) must hold with 20 cars + Kino + the visible lights (assert in main.js logic or raise the cap with a test if needed).
- [ ] **Step 1: failing test:** LIGHTS uv rects exist, inside the sheet, not overlapping vehicles or Kino. **Step 2:** fails. **Step 3:** implement painting, generation and drawing (state from `signals.stateOf` with the same clock passed to traffic). **Step 4:** green; build; headless preview with lights visible (report the path). **Step 5:** commit `feat: traffic lights and stop bars on screen`.

### Task 4: On the Redmi (controller)

- [ ] Lock, push, measure fps/p95/draw calls/triangles at busy junctions, watch cars stop and go; screenshots and perf rows; release the lock; send the owner previews.
