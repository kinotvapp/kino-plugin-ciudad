# Routes polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Fix the player-visible route problems found by the routes audit: buses stopping inside junctions, snapping turns, sideways U-turns at the map edge, cars popping in on narrow screens.

**Spec:** `docs/audits/2026-12-21-routes-audit.md` (the audit, with evidence and fix proposals; the owner asked for robust routes and said "continúa"). Safety guarantees already tested must hold: 0 overlaps, 0 red entries, 0 breaker fires, 0 cars (body) stopped in a junction, no left turns at lights, moving >= 0.4, max wait < 32 s.

## Global Constraints
- Worktree `C:/dev/kino-ciudad-main` (main); commits as kinotvapp, no footer, stage only touched files; English code; after changing `game/` run `npm run build` and commit `kino-files.json`/`kino-plugin.json`; `npm test` green and pristine at the end of every task; no per-frame allocation.

---

### Task 1: Box length, stop snap, spawn ring
- `game/traffic.mjs:91`: exit cells reserved after a junction = `Math.ceil((v.length + GAP) / tile)` (audit finding 1). Test on the lattice: a car parked leaving 88 u after the junction, a bus sent through on green over 30 seeds never stops with any part of its body in the junction.
- Last-frame snap stop (audit: `traffic.mjs:398`, fix at `:387`): decelerate smoothly to 0 (test: no frame with speed drop > brake*dt + epsilon).
- `game/main.js:166`: placeR = half-diagonal + 64, keepR = placeR + 160 (audit finding 4); the sim uses the same helper (export it) and gains a portrait-aspect (1080/2400) run asserting no car is placed inside the visible rect.
- Wrap `car.angle` into [0, 2π).
- Commit `fix: whole-body junction clearance, smooth stops, spawn ring outside the screen`.

### Task 2: Smooth turns
- Cars slow to about 60 u/s before a turn node (right turns and U-turns) and follow a curve (quarter circle through the turn cell; U-turns a half loop within the two lane cells) instead of an L; heading follows the path tangent (body never more than ~15° off its travel direction). Reservations must cover the cells the curved body sweeps (reuse the swing mask logic).
- Tests: max heading change per 16 ms frame at a turn <= 8°; body–travel angle <= 15°; speed at the turn node <= 70 u/s; full sim matrix still passes all safety criteria.
- Commit `feat: cars slow down and follow curves at turns`.

### Task 3: Ring road (no dead ends)
- `tools/make_city.mjs`: a 2-lane ring street just inside the outer building ring, connected to every street end, with sidewalks and crosswalks like the rest; regenerate `game/assets/city.tmj`; spawn rule unchanged. Signals then see T-junctions (3 approaches) at the ring: they must work (lights at T's, no left turns at lights).
- Tests: no U-turn links in the city lane graph (0 dead ends); lane coverage >= 0.9; every junction 3-4 approaches; sim matrix passes all safety criteria; city-map tests updated (block sizes may shrink by the ring width).
- Commit `feat: ring road so city streets have no dead ends`.

### Task 4: Redmi (controller)
- Measure, screenshots, perf rows; send the owner previews.
