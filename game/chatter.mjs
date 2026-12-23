// The couples who walk together chat: a murmur without words, by turns. Who says it and how it sounds is voice.mjs's;
// no DOM, no GL, nothing is allocated after createChatter.
import { hash, random } from "./citizens.mjs";

const NEAR = 120; // u from Kino
const FEWEST = 4, MOST = 9; // syllables a turn
const PAUSE = 1000, PAUSE_MORE = 2000, REST = 6000, REST_MORE = 4000, EVERY = 6; // ms; one turn in EVERY is followed by a rest

export function createChatter({ seed = 1 } = {}) {
  const dice = { rng: hash(seed, 0, 17) || 1 };
  let wait = PAUSE, last = -1; // ms of silence still owed; who had the last turn
  return {
    /**
     * Once an update, while nothing else goes on. citizens: { count, at(i) }; fits(p): in a state to chat; speaking(id): still being
     * heard; say(syllables, id) -> whether it will be heard.
     */
    update(dt, citizens, kino, fits, speaking, say) {
      if (last >= 0 && speaking(last)) return;
      if ((wait -= dt) > 0) return;
      let near = null, most = NEAR;
      for (let i = 0; i < citizens.count; i++) {
        const p = citizens.at(i), q = p.mate;
        if (!q || q.id !== p.mateId) continue;
        const d = Math.hypot(p.x - kino.x, p.y - kino.y);
        if (d <= most && fits(p) && fits(q)) { near = p; most = d; }
      }
      if (!near) return;
      const id = near.id === last ? near.mate.id : near.id;
      if (!say(FEWEST + random(dice) % (MOST - FEWEST + 1), id)) { wait = PAUSE; return; }
      last = id;
      wait = random(dice) % EVERY ? PAUSE + random(dice) % (PAUSE_MORE + 1) : REST + random(dice) % (REST_MORE + 1);
    },
  };
}
