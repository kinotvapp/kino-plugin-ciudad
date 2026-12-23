# Neighbours who live: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development.

**Goal:** whoever stays at a place does something there that can be recognised. **Spec:** docs/superpowers/specs/2026-12-23-vecinos-vivos-design.md

## Global Constraints
Commits as kinotvapp, NO footers, never `git add -A`, no push, LF, English code and comments, no new dependencies, no per-frame allocation, seeded dice. No lane edits kino-files.json / kino-plugin.json. Existing tests are not weakened; one that pins "a step then a rest" may
change, saying why. Commands near a minute: run independent test files in one command; the whole suite only at integration.

## Shared contract
```js
// game/habits.mjs (pure): what somebody who stays does next
export const HABIT = { TOUR, LAPS, WALKIES, WAIT, POST, BEAT, PORCH, DANCE, GAME };
export function habitOf(stage)                         // the habit of a stage of routines.mjs, and { range, haste }
export function createHabits({ kinds, cols, rows, tile, sights, seed }) // sights: [{ x, y, kind }] in world units
  .next(p, now, out)                                   // out = { c, r, ms, fx, fy, haste, steps }: the cell to be in (their own: stay), how long, what to face; steps: marks time on the spot
// citizens.mjs
keep(p, x, y, range, rest, habit = 0)                  // 0: today's behaviour, for whoever has none
createCitizens({ ..., next, habits = null })
p.sway                                                 // 0..1 phase of who stands, written by citizens.mjs, 0 while they walk
// topdown-gl.mjs
person(x, y, z, size, col, row, mirror, lean, dye, sway = 0)  // sway: units the head goes to the side, the feet stay
```
### Task A: habits (stage 1): game/habits.mjs, citizens.mjs, presence.mjs, main.js (sights, habits), tests
### Task B: sway: topdown-gl.mjs person(), its cast shadow, tests
### Task C: with others (stage 2), after A: game/company.mjs, chatter.mjs, main.js, tests
### Task D: measure, look, whole suite, phone
