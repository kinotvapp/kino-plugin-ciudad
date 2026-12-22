// How somebody feels after a fight with Kino (no DOM, no GL). Computed from what memory.mjs holds, on the game's clock; nothing
// is stored: the feeling goes away, the memory stays.
import { place } from "./memory.mjs";

const HOUR = 60000; // a game hour in clock.ms
export const SAD_MS = 8 * HOUR, ANGRY_MS = 24 * HOUR, SCARED_MS = 36 * HOUR; // fear lasts longer than anger
const FIGHT = ["hit", "beat_kino", "lost_to_kino", "ran_away"];
const CALM = Object.freeze([]);

const later = (a, b) => b && (!a || b.at > a.at) ? b : a;
function lastFight(memory, id) {
  let last = null;
  for (let i = 0; i < FIGHT.length; i++) last = later(last, memory.last(id, FIGHT[i]));
  return last;
}

/**
 * [{ kind: "sad"|"angry"|"scared", since, left, cause: "fight"|"spouse", where }], strongest first; the shared empty list
 * when calm. spouse: their partner's id; flees: they are one who runs (limitOf(id, seed) === 100 in fight.mjs).
 */
export function moodOf(id, { memory, spouse = null, flees = false }) {
  let out = CALM;
  const feel = (kind, e, lasts, cause) => {
    const left = e ? lasts - memory.age(e) : 0;
    if (left <= 0) return;
    if (out === CALM) out = [];
    out.push({ kind, since: e.at, left, cause, where: place(e) });
  };
  const mine = lastFight(memory, id), theirs = spouse === null ? null : lastFight(memory, spouse);
  if (mine) {
    // Whoever ran or was beaten stays scared, unless they have beaten him since.
    const beaten = later(memory.last(id, "ran_away"), memory.last(id, "lost_to_kino")), won = memory.last(id, "beat_kino");
    const scared = flees || (beaten !== null && memory.age(beaten) < SCARED_MS && !(won?.at > beaten.at));
    feel(scared ? "scared" : "angry", mine, scared ? SCARED_MS : ANGRY_MS, "fight");
    feel("sad", mine, SAD_MS, "fight");
  }
  feel("sad", theirs, SAD_MS, "spouse");
  return out;
}
