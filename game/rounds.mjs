// Shuffled rounds of phrases, for the bubbles of fight-talk.mjs and hawkers.mjs. Pure; nothing is allocated after createRounds.
import { random } from "./citizens.mjs";

/** words: { group: [strings] }. dice: citizens.mjs's { rng }. Returns pick(group). */
export function createRounds(words, dice) {
  const rounds = {}; // of each group: the order of this round, how far into it, the last said
  for (const k in words) rounds[k] = { order: words[k].map((_, i) => i), next: words[k].length, last: -1 };
  // The next of a shuffled round: none twice until all are said, and a new round does not start with the last of the old one.
  return function pick(group) {
    const r = rounds[group], { order } = r, n = order.length;
    if (r.next === n) {
      for (let i = n - 1; i > 0; i--) { const j = random(dice) % (i + 1), v = order[i]; order[i] = order[j]; order[j] = v; }
      if (n > 1 && order[0] === r.last) { const j = 1 + random(dice) % (n - 1); order[0] = order[j]; order[j] = r.last; }
      r.next = 0;
    }
    r.last = order[r.next++];
    return words[group][r.last];
  };
}
