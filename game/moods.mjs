// How somebody feels after a fight with Kino (no DOM, no GL). Computed from what memory.mjs holds, on the game's clock; nothing
// is stored: the feeling goes away, the memory stays.
import { place } from "./memory.mjs";

const HOUR = 60000; // a game hour in clock.ms
export const SAD_MS = 8 * HOUR, ANGRY_MS = 24 * HOUR, SCARED_MS = 36 * HOUR; // fear lasts longer than anger
// The events of a fight, whoever it was with: the names speak of Kino, `by` says who.
const FIGHT = ["hit", "beat_kino", "lost_to_kino", "ran_away"];
const CALM = Object.freeze([]);

const later = (a, b) => !a || b.at > a.at ? b : a;

// Is e the newest fight they have had with whoever it was?
function newestWith(records, e) {
  for (let i = 0; i < records.length; i++) {
    const o = records[i];
    if (o !== e && o.by === e.by && o.at > e.at && FIGHT.includes(o.what)) return false;
  }
  return true;
}

// Did they run from that one or lose to them lately, without beating them since?
function beatenBy(records, by, memory) {
  let lost = null, won = null;
  for (let i = 0; i < records.length; i++) {
    const e = records[i];
    if (e.by !== by) continue;
    if (e.what === "ran_away" || e.what === "lost_to_kino") lost = later(lost, e);
    else if (e.what === "beat_kino") won = e;
  }
  return lost !== null && memory.age(lost) < SCARED_MS && !(won && won.at > lost.at);
}

/**
 * [{ kind: "sad"|"angry"|"scared", since, left, cause: "fight"|"spouse", by, where }], strongest first; the shared empty list
 * when calm. by: "kino" or the id of who they fought. spouse: their partner's id; flees: they are one who runs
 * (limitOf(id, seed) === 100 in fight.mjs).
 */
export function moodOf(id, { memory, spouse = null, flees = false }) {
  let out = CALM;
  const feel = (kind, e, lasts, cause) => {
    const left = e ? lasts - memory.age(e) : 0;
    if (left <= 0) return;
    if (out === CALM) out = [];
    out.push({ kind, since: e.at, left, cause, by: e.by, where: place(e) });
  };
  // At most one fear and one anger, each the latest of its kind, however many they have fought.
  const records = memory.records(id);
  let fear = null, anger = null, last = null;
  for (let i = 0; i < records.length; i++) {
    const e = records[i];
    if (!FIGHT.includes(e.what)) continue;
    last = later(last, e);
    if (!newestWith(records, e)) continue;
    if (flees || beatenBy(records, e.by, memory)) { if (memory.age(e) < SCARED_MS) fear = later(fear, e); }
    else if (memory.age(e) < ANGRY_MS) anger = later(anger, e);
  }
  feel("scared", fear, SCARED_MS, "fight");
  feel("angry", anger, ANGRY_MS, "fight");
  feel("sad", last, SAD_MS, "fight");
  if (spouse !== null) {
    let theirs = null;
    const records = memory.records(spouse);
    for (let i = 0; i < records.length; i++) if (FIGHT.includes(records[i].what)) theirs = later(theirs, records[i]);
    feel("sad", theirs, SAD_MS, "spouse");
  }
  return out;
}
