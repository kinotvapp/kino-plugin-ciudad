// Whoever the mission needs is where Kino can find them (no DOM, no GL). In the streets already, they wait where they are and Kino goes
// to them; if not, they turn up at their spot. Their day goes on once the story has nothing more for them.
// createStoryCast({ citizens, summon, story }) -> { update(dt, area, fresh = false) -> them, if they are in the streets, or null }
//   summon(id, x, y, by, fresh): presence.mjs's: held under `by`, or false: tried again.
//   Where they are wanted being in view for PATIENCE tries (he came too fast, the step began there), they turn up all the same: better out of
//   nowhere than a mission nobody can go on with.
//   area: where people live. fresh: the screen is black, so they may turn up in view. After presence.update.
const OURS = "story", TRY_MS = 250, PATIENCE = 12;

export function createStoryCast({ citizens, summon, story }) {
  let wait = 0, tries = 0, last = -1;
  const inside = (a, x, y) => x >= a.x && x < a.x + a.w && y >= a.y && y < a.y + a.h;

  return {
    update(dt, area, fresh = false) {
      const to = story.target, id = to?.person ? to.id : -1;
      let them = null;
      for (let i = 0; i < citizens.count; i++) {
        const p = citizens.at(i);
        if (id >= 0 && p.id === id) them = p;
        else if (p.by === OURS && citizens.held(p)) citizens.release(p); // also whoever was still talking when their part ended
      }
      wait -= dt;
      if (id < 0 || id !== last || them || !inside(area, to.x, to.y)) { tries = 0; last = id; }
      if (id < 0 || (wait > 0 && !fresh)) return them;
      // Never held in the street, where nobody can be talked to, nor while they run away, go after Kino or are on their way out.
      if (them ? citizens.held(them) || citizens.inStreet(them) || them.scared > 0 || them.after > 0 || them.gone : !inside(area, to.x, to.y)) return them;
      wait = TRY_MS;
      if (!summon(id, them?.x ?? to.x, them?.y ?? to.y, OURS, fresh || tries >= PATIENCE)) tries++;
      return them;
    },
  };
}
