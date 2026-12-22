// What each person has lived with Kino (no DOM, no GL), and how they feel about him for it. Kept in kino.storage under one key.
export const EVENTS = ["bumped", "hit", "beat_kino", "lost_to_kino", "ran_away", "run_over", "saw_fight", "saw_run_over", "neighbour_drowned", "talked"]; // saved by position: only append

const DAY = 86400000;
// What each event weighs (below 0 against Kino) and the days until it no longer does; it fades evenly. A feeling is the
// rounded sum, so it is back to 0 before the days are up: a bump after one day, a blow after six.
const FEELINGS = {
  bumped: [-1, 2],
  hit: [-2, 8],
  beat_kino: [3, 8], // proud: outweighs the blows they took
  lost_to_kino: [-1, 8],
  ran_away: [-1, 6],
  run_over: [0, 0], // the car did it
  saw_fight: [-0.7, 4], // witnesses care less than victims
  saw_run_over: [0, 0],
  neighbour_drowned: [-1.5, 10],
  talked: [1, 6],
};
const MORE = 0.5, TIMES = 4; // each repeat adds half as much again, up to the fourth
const KEY = "ciudad.memory", MAX_BYTES = 40 * 1024, SAVE_MS = 5000;

const cut = (s) => typeof s === "string" && s ? s.slice(0, 40) : null;
// A place is kept as a name, or as its [es, en] names.
const pack = (w) => cut(w) ?? (cut(w?.es) && cut(w?.en) ? [cut(w.es), cut(w.en)] : null);
const unpack = (w) => Array.isArray(w) ? { es: w[0], en: w[1] } : w ?? undefined;

export function createMemory({ storage, now, max = 120, each = 8 }) {
  let people = new Map(), dirty = false, loading = false, savedAt = -Infinity; // id -> events newest first; oldest person first

  function trim() {
    for (const id of people.keys()) { if (people.size <= max) return; people.delete(id); }
  }

  function parse(text) {
    const out = new Map(), data = JSON.parse(text);
    if (data?.v !== 1) return out;
    for (const row of data.p) {
      if (!Array.isArray(row) || !Number.isInteger(row[0]) || !Array.isArray(row[1])) continue;
      const list = [];
      for (const e of row[1]) {
        if (!Array.isArray(e) || !EVENTS[e[0]] || !Number.isFinite(e[1]) || !(e[2] >= 1)) continue;
        const w = e[3];
        list.push({ what: EVENTS[e[0]], at: e[1] * 1000, n: e[2], where: Array.isArray(w) ? pack({ es: w[0], en: w[1] }) : pack(w) });
      }
      if (list.length) out.set(row[0], list.slice(0, each));
    }
    return out;
  }

  // The newest people that fit, oldest first.
  function serialise() {
    const rows = [], size = new TextEncoder();
    let bytes = 16;
    for (const [id, list] of [...people].reverse()) {
      const row = JSON.stringify([id, list.map((e) => [EVENTS.indexOf(e.what), Math.floor(e.at / 1000), e.n, e.where ?? undefined])]);
      if ((bytes += size.encode(row).length + 1) >= MAX_BYTES) break;
      rows.push(row);
    }
    return `{"v":1,"p":[${rows.reverse().join(",")}]}`;
  }

  return {
    note(id, what, where) {
      if (!FEELINGS[what]) return;
      const list = people.get(id) ?? [], i = list.findIndex((e) => e.what === what), e = i < 0 ? { what, n: 0 } : list.splice(i, 1)[0];
      e.n++; e.at = now(); e.where = pack(where);
      list.unshift(e);
      if (list.length > each) list.pop();
      people.delete(id); people.set(id, list);
      trim();
      dirty = true;
    },
    /** Newest first: { what, where, at, n, ago }. */
    of(id) {
      const t = now();
      return (people.get(id) ?? []).map(({ what, where, at, n }) => ({ what, where: unpack(where), at: Math.floor(at / 1000) * 1000, n, ago: Math.max(0, t - at) }));
    },
    /** -3 (hates or fears Kino) to 3 (likes him). */
    feels(id) {
      let sum = 0;
      for (const { what, at, n } of people.get(id) ?? []) {
        const [weight, days] = FEELINGS[what], left = days ? 1 - (now() - at) / (days * DAY) : 0;
        if (left > 0) sum += weight * (1 + MORE * (Math.min(n, TIMES) - 1)) * Math.min(1, left);
      }
      return Math.max(-3, Math.min(3, Math.round(sum))) || 0;
    },
    async load() {
      loading = true;
      try {
        const old = parse(await storage.get(KEY));
        for (const [id, list] of people) { // noted while loading: newer than what was saved
          const before = old.get(id)?.filter((o) => !list.some((e) => e.what === o.what)) ?? [];
          old.delete(id); old.set(id, [...list, ...before].slice(0, each));
        }
        people = old;
        trim();
      } catch { /* nothing usable saved: start afresh */ }
      loading = false;
    },
    /** Writes at most once every 5 s; `leaving` writes now. Cheap to call every frame: a promise only when it writes. */
    save(leaving = false) {
      if (!dirty || loading || (!leaving && now() - savedAt < SAVE_MS)) return;
      dirty = false;
      savedAt = now();
      return (async () => { try { await storage.set(KEY, serialise()); } catch { dirty = true; } })();
    },
  };
}
