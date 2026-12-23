// How somebody feels after a fight, or on a birthday (no DOM, no GL). Computed from what memory.mjs and calendar.mjs hold, on the
// game's clock; nothing is stored: the feeling goes away, the memory stays.
import { DAY, YEAR, yearDayOf } from "./calendar.mjs";
import { place } from "./memory.mjs";

const HOUR = 60000; // a game hour in clock.ms
export const SAD_MS = 8 * HOUR, ANGRY_MS = 24 * HOUR, SCARED_MS = 36 * HOUR; // fear lasts longer than anger
export const LOSS_MS = 72 * HOUR; // a partner who drowned
// The events of a fight, whoever it was with: the names speak of Kino, `by` says who.
const FIGHT = ["hit", "beat_kino", "lost_to_kino", "ran_away"];
const CALM = Object.freeze([]);

const later = (a, b) => !a || b.at > a.at ? b : a;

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

// Not in a fight: robbed, run over by Kino at the wheel, or their car dented or stolen.
const harmed = (e) => e.what === "robbed" || e.what === "car" || e.what === "stole_car" || (e.what === "run_over" && !!e.wheel);
const struck = (records, by) => records.some((e) => e.what === "hit" && e.by === by);

/**
 * [{ kind: "sad"|"angry"|"scared"|"happy", since, left, cause: "fight"|"spouse"|"loss"|"birthday", by, blow, where }], strongest
 * first; the shared empty list when calm. by: "kino", or the id of who they fought or lost, or whose birthday it is; blow:
 * somebody was hit, not only a fight. spouse: their partner's id; flees: they are one who runs (limitOf(id, seed) === 100 in
 * fight.mjs); ms: clock.ms, without which there are no birthdays.
 */
export function moodOf(id, { memory, spouse = null, flees = false, ms }) {
  let out = CALM;
  const feel = (kind, e, lasts, cause, records) => {
    const left = e ? lasts - memory.age(e) : 0;
    if (left <= 0) return;
    if (out === CALM) out = [];
    out.push({ kind, since: e.at, left, cause, by: e.by, blow: cause !== "loss" && struck(records, e.by), where: place(e) });
    if (harmed(e)) out.at(-1)[e.what] = true;
  };
  const today = ms === undefined ? -1 : Math.floor(ms / DAY) % YEAR;
  const celebrate = (whose) => {
    if (today < 0 || yearDayOf(whose) !== today) return;
    if (out === CALM) out = [];
    out.push({ kind: "happy", since: ms - ms % DAY, left: DAY - ms % DAY, cause: "birthday", by: whose, blow: false, where: undefined });
  };
  // At most one fear and one anger, each the latest of its kind, however many they have fought.
  const records = memory.records(id);
  let fear = null, anger = null, last = null, loss = null;
  // Having heard since that Kino was caught, they are done with it in half the time.
  const caught = records.find((r) => r.what === "arrested");
  const angerMs = (e) => e && caught && e.by === "kino" && caught.at >= e.at ? ANGRY_MS / 2 : ANGRY_MS;
  for (let i = 0; i < records.length; i++) {
    const e = records[i];
    if (e.what === "neighbour_drowned" && e.by === spouse) loss = e;
    // That angers or frightens like a blow, but is no fight to be sad about.
    const fought = FIGHT.includes(e.what);
    if (!fought && !harmed(e)) continue;
    if (fought) last = later(last, e);
    if (flees || beatenBy(records, e.by, memory)) { if (memory.age(e) < SCARED_MS) fear = later(fear, e); }
    else if (memory.age(e) < angerMs(e)) anger = later(anger, e);
  }
  feel("scared", fear, SCARED_MS, "fight", records);
  feel("angry", anger, angerMs(anger), "fight", records);
  feel("sad", loss, LOSS_MS, "loss", records);
  feel("sad", last, SAD_MS, "fight", records);
  celebrate(id);
  if (spouse !== null && !loss) celebrate(spouse);
  if (spouse !== null && !loss) {
    // What the two had with each other is already their own.
    let theirs = null;
    const records = memory.records(spouse);
    for (let i = 0; i < records.length; i++) if (FIGHT.includes(records[i].what) && records[i].by !== id) theirs = later(theirs, records[i]);
    feel("sad", theirs, SAD_MS, "spouse", records);
  }
  return out;
}
