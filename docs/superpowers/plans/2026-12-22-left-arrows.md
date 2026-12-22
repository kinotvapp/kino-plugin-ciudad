# Left-turn arrows Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Protected left-turn arrows at every signalled junction, so cars can turn left safely and the outer ring lane is no longer a closed loop.

> Ruling (2026-12-22): arrows only at T junctions; 4-way junctions keep two phases with left/U banned. See docs/2026-12-22-left-arrows-design.md.

**Spec:** `docs/2026-12-22-left-arrows-design.md`

## Global Constraints
- Worktree `C:/dev/kino-ciudad-main` (main); commits as kinotvapp, no footer, stage only touched files; English code; after `game/` changes run `npm run build` and commit `kino-files.json`/`kino-plugin.json`; `npm test` green and pristine; no per-frame allocation; signal state is a pure function of time.

---

### Task 1: Arrow phases in signals and traffic
- `game/signals.mjs`: per-junction phase list as in the design (4-way: 4 phases; T: 3 phases); `stateOf(node, tMs)` keeps its meaning for straight/right; add `leftStateOf(node, tMs)` (0 green arrow, 1 yellow arrow, 2 red) for the same stop nodes; offsets seeded.
- `game/traffic.mjs`: at a light the car's chosen movement (straight 40 %, right 30 %, left 30 %, renormalised over what exists; no U) decides which state it obeys; the box covers the left path's swept cells; remove the left-turn ban only where the movement's phase allows it.
- Tests: signals (phase order and timings, at most one phase non-red, T phases), traffic lattice (left turns happen on the arrow and never on the straight phase), graph test (allowed-movement graph strongly connected on the real city; outer ring lane entered and left in a sim), the full sim matrix with the design's acceptance.
- Commit `feat: protected left-turn arrows at traffic lights`.

### Task 2: Arrows on screen
- `tools/cut_cars.py`: new sheet cells — head with a green left arrow, yellow arrow; bar mark with an arrow; regenerate `game/vehicles.mjs` (LIGHTS gains `arrow`).
- `game/main.js`: during an arrow phase heads show the arrow and bars show the arrow mark; budget logic unchanged (heads first).
- Tests: LIGHTS arrow cells in the sheet, no overlap; headless preview at an arrow time.
- Commit `feat: left-turn arrows on screen`.

### Task 3: Redmi (controller)
