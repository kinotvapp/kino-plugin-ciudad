// The missions (no DOM, no GL): which one is offered, which step is on, who to talk to and where to go. One at a time, in the
// order of the data; the player texts are { es, en }.
//
// createStory({ storage, missions, cast, onEvent, now }); now() in ms, only to space retries. onEvent({ type: "start" | "done", mission }), once each.
//   read              whether what was saved is read; until then nothing is offered and nothing is written
//   mission, step     the active mission (or null) and the index of its step
//   offered           { id, name, who } of the mission offered, or null; who: their id
//   isDone(id)
//   target            { id, x, y, person } of who or where is next, or null; always the same object. id -1: a place
//   goal, carrying    { es, en } of the active step and of what Kino carries, or null
//   isCast(id)
//   talkWith(id)      { lines, options } (options may be null) or null; an offer's options are [accept, decline]
//   talked(id, choice)  an offer starts with choice 0; a talk step ends with any, kept in choices["<mission>.<step>"]
//   reach(x, y)       ends an "ir" step within `near` cells
//   load()            once at start; broken saved data starts over. A read that fails is tried again by save (10 s later, or
//                     at once when leaving)
//   save(leaving)     writes only when something changed, one write at a time: the call that is writing also writes
//                     what changes meanwhile.
//                     After a failed read or write it tries again no sooner than 10 s later, `leaving` at once.
//                     A promise only when it reads or writes
import { CAST, MISSIONS } from "./story-data.mjs";

const TILE = 32, KEY = "ciudad.story", RETRY_MS = 10000;
const middle = (cell) => (cell + 0.5) * TILE;

export function createStory({ storage, missions = MISSIONS, cast = CAST, onEvent = () => {}, now = Date.now }) {
  const ids = new Set(Object.values(cast).map((p) => p.id)), spot = { id: -1, x: 0, y: 0, person: false };
  let done = [], active = null, offered = null, step = 0, choices = {}, unread = true, loading = false, writing = false, dirty = false, failedAt = -Infinity;

  const offer = () => { offered = active ? null : missions.find((m) => !done.includes(m.id)) ?? null; };
  const current = () => active?.steps[step];
  // Who has something to say now: the giver of the offer, or whom the step is about.
  const speaker = () => unread ? undefined : active ? cast[current().who] : cast[offered?.giver];

  async function load() {
    if (!unread || loading) return;
    loading = true;
    try {
      const text = await storage.get(KEY);
      unread = false;
      failedAt = -Infinity;
      const saved = JSON.parse(text);
      if (saved?.v === 1) {
        if (Array.isArray(saved.done)) done = saved.done;
        if (saved.choices && typeof saved.choices === "object" && !Array.isArray(saved.choices)) choices = saved.choices;
        const m = missions.find((other) => other.id === saved.mission);
        if (Number.isInteger(saved.step) && m?.steps[saved.step] && !done.includes(m.id)) { active = m; step = saved.step; }
      }
    } catch { if (unread) failedAt = now(); /* not read: tried again by save; else nothing usable saved */ }
    if (!unread) offer();
    loading = false;
  }

  async function write() {
    writing = true;
    if (unread) await load();
    while (!unread && dirty) {
      dirty = false;
      try {
        await storage.set(KEY, JSON.stringify({ v: 1, done, mission: active?.id ?? null, step, choices }));
        failedAt = -Infinity;
      } catch { dirty = true; failedAt = now(); break; }
    }
    writing = false;
  }

  return {
    get read() { return !unread; },
    get mission() { return active; },
    get step() { return step; },
    get offered() { return offered && { id: offered.id, name: offered.name, who: cast[offered.giver].id }; },
    isDone: (id) => done.includes(id),
    get target() {
      if (unread) return null;
      const s = current(), person = s?.kind !== "ir", to = person ? speaker() : s;
      if (!to) return null;
      spot.id = person ? to.id : -1;
      spot.x = middle(to.c);
      spot.y = middle(to.r);
      spot.person = person;
      return spot;
    },
    get goal() { return current()?.goal ?? null; },
    get carrying() {
      if (!active?.thing) return null;
      for (let i = 0; i < step; i++) if (active.steps[i].kind === "entregar") return null;
      return active.thing;
    },
    isCast: (id) => ids.has(id),
    talkWith(id) {
      if (speaker()?.id !== id) return null;
      if (!active) return { lines: offered.offer, options: [offered.accept, offered.decline] };
      return { lines: current().lines, options: current().options ?? null };
    },
    talked(id, choice = -1) {
      if (speaker()?.id !== id) return;
      if (!active) {
        if (choice !== 0) return;
        active = offered;
        step = 0;
        offer();
        dirty = true;
        onEvent({ type: "start", mission: active });
      } else advance(choice);
    },
    reach(x, y) {
      const s = current();
      if (s?.kind === "ir" && Math.hypot(x - middle(s.c), y - middle(s.r)) <= s.near * TILE) advance(-1);
    },
    load,
    save(leaving = false) {
      if (loading || writing || (!unread && !dirty) || (!leaving && now() - failedAt < RETRY_MS)) return;
      return write();
    },
  };

  function advance(choice) {
    const mission = active;
    if (choice >= 0) choices[`${mission.id}.${step}`] = choice;
    dirty = true;
    if (++step < mission.steps.length) return;
    done.push(mission.id);
    active = null;
    step = 0;
    offer();
    onEvent({ type: "done", mission });
  }
}
