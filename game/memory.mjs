// What each person has lived with Kino (no DOM, no GL), and how they feel about him for it. Kept in kino.storage under one key.
export const EVENTS = ["bumped", "hit", "beat_kino", "lost_to_kino", "ran_away", "run_over", "saw_fight", "saw_run_over", "neighbour_drowned", "talked", "robbed", "saw_robbery", "apologised"]; // saved by position: only append

export const DAY = 1_440_000; // a game day: `now` is the game's clock (clock.ms), 1000 to the game minute
// What each event weighs (below 0 against Kino) and the game days until it no longer does; it fades evenly. A feeling is the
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
  robbed: [-3, 10],
  saw_robbery: [-1, 5], // by: who was robbed, the robber is always Kino
  apologised: [1, 8], // Kino said sorry
};
const ONCE_A_DAY = new Set(["talked", "apologised"]); // more of them on one game day do not count again
const MORE = 0.5, TIMES = 4; // each repeat adds half as much again, up to the fourth
const DROWNED_MOST = -1; // all the drownings together
const KEY = "ciudad.memory", MAX_BYTES = 40 * 1024, SAVE_MS = 5000;

const NONE = Object.freeze([]);
const TOPICS = 48, SAID = 90; // kept of a conversation, at most: topics of that day and the length of its sentence
const cut = (s) => typeof s === "string" && s ? s.replace(/\s+/g, " ").slice(0, 40) : null;
// A place is kept as a name, or as its [es, en] names.
const pack = (w) => cut(w) ?? (cut(w?.es) && cut(w?.en) ? [cut(w.es), cut(w.en)] : null);
const offender = (by) => by === "kino" || by === null || (Number.isInteger(by) && by >= 0); // null: nobody did it
const unpack = (w) => Array.isArray(w) ? { es: w[0], en: w[1] } : w ?? undefined;
// What a conversation was about: { topics: [keys], line, old: [keys of other days] }, saved as ["key key", line, "key key"].
const keys = (list) => (Array.isArray(list) ? list : []).filter((k) => typeof k === "string" && /^\w{1,20}$/.test(k)).slice(0, TOPICS);
const about = (a) => {
  const topics = keys(a?.topics);
  return topics.length ? { topics, line: typeof a.line === "string" ? a.line.replace(/\s+/g, " ").slice(0, SAID) : "", old: keys(a.old) } : null;
};
const sameDay = (a, b) => Math.floor(a / DAY) === Math.floor(b / DAY);
export const place = (e) => unpack(e.where); // of one of records()

export function createMemory({ storage, now, max = 120, each = 8 }) {
  let people = new Map(), dirty = false, loading = false, savedAt = -Infinity; // id -> events newest first; oldest person first
  // unread: what is saved has not been read yet, so nothing may be written over it. forgot: somebody has been dropped.
  let unread = true, forgot = false;

  // The oldest people go first; who holds a drowning, after everybody else; newest (the one just noted), never.
  function trim(newest) {
    for (let last = 0; last < 2; last++) for (const [id, list] of people) {
      if (people.size <= max) return;
      if (id === newest || (!last && list.some((e) => e.what === "neighbour_drowned" && Math.abs(now() - e.at) < 3 * DAY))) continue;
      people.delete(id);
      forgot = true;
    }
  }

  const aboutKino = (e) => e.by === "kino" || e.what === "saw_robbery";

  // Over the limit the oldest of what is not Kino's goes, never the one just added; nor who was lost.
  function fit(list) {
    while (list.length > each) {
      let i = list.length - 1;
      while (i > 0 && (aboutKino(list[i]) || list[i].what === "neighbour_drowned")) i--;
      if (i === 0) for (i = list.length - 1; i > 0 && list[i].what === "neighbour_drowned"; i--);
      if (i > 0) list.splice(i, 1); else list.pop();
    }
    return list;
  }

  function parse(text) {
    const out = new Map(), data = JSON.parse(text);
    if (data?.v !== 1) throw new Error("unknown data");
    if (data.f) forgot = true;
    for (const row of data.p) {
      if (!Array.isArray(row) || !Number.isInteger(row[0]) || !Array.isArray(row[1])) continue;
      const list = [];
      for (const e of row[1]) {
        if (!Array.isArray(e) || !Number.isInteger(e[0]) || !EVENTS[e[0]] || !Number.isFinite(e[1]) || !(e[2] >= 1)) continue;
        const w = e[3], by = e[4] === undefined ? "kino" : e[4]; // written only when it was not Kino
        if (!offender(by)) continue;
        const talk = about(Array.isArray(e[5]) && typeof e[5][0] === "string" ? { topics: e[5][0].split(" "), line: e[5][1], old: typeof e[5][2] === "string" ? e[5][2].split(" ") : [] } : null);
        list.push({ what: EVENTS[e[0]], at: e[1] * 1000, n: e[2], by, where: Array.isArray(w) ? pack({ es: w[0], en: w[1] }) : pack(w), ...(talk && { about: talk }) });
      }
      if (list.length) out.set(row[0], fit(list));
    }
    return out;
  }

  // The newest people that fit, oldest first.
  function serialise() {
    const rows = [], size = new TextEncoder();
    let bytes = 24;
    for (const [id, list] of [...people].reverse()) {
      const row = JSON.stringify([id, list.map((e) => {
        const out = [EVENTS.indexOf(e.what), Math.floor(e.at / 1000), e.n, e.where];
        if (e.by !== "kino" || e.about) out.push(e.by);
        if (e.about) out.push([e.about.topics.join(" "), e.about.line, ...(e.about.old.length ? [e.about.old.join(" ")] : [])]);
        return out;
      })]);
      if ((bytes += size.encode(row).length + 1) >= MAX_BYTES) { forgot = true; break; }
      rows.push(row);
    }
    return `{"v":1,${forgot ? '"f":1,' : ""}"p":[${rows.reverse().join(",")}]}`;
  }

  // What was noted meanwhile is newer than what was saved, and adds to it.
  function merge(old) {
    for (const [id, list] of people) {
      for (const o of old.get(id) ?? []) {
        const e = list.find((n) => n.what === o.what && n.by === o.by);
        if (e) { e.n += o.n; if (o.about && !e.about) e.about = o.about; } else list.push(o);
      }
      old.delete(id); old.set(id, fit(list));
    }
    people = old;
    trim();
  }

  // A read that fails leaves `unread`, to be tried again; only what was read and makes no sense is given up.
  async function load() {
    if (!unread || loading) return;
    loading = true;
    try {
      const text = await storage.get(KEY);
      unread = false;
      if (text != null && text !== "") {
        try { merge(parse(text)); } catch { forgot = true; }
      }
    } catch { /* tried again at the next save */ }
    loading = false;
  }

  async function write() {
    if (unread) await load();
    if (unread) return;
    dirty = false;
    try { await storage.set(KEY, serialise()); } catch { dirty = true; }
  }

  return {
    /** by: who did it, "kino", a person's id or null for nobody; for neighbour_drowned and saw_robbery, the id of who drowned or was robbed.
     *  talk: for "talked", what about: { topics: [keys] of the day, line, old: [keys] of other days }. */
    note(id, what, where, by = "kino", talk = null) {
      if (!FEELINGS[what] || !offender(by)) return;
      const list = people.get(id) ?? [], i = list.findIndex((e) => e.what === what && e.by === by), e = i < 0 ? { what, by, n: 0 } : list.splice(i, 1)[0];
      if (!e.n || !ONCE_A_DAY.has(what) || !sameDay(e.at, now())) e.n++;
      e.at = now(); e.where = pack(where);
      const said = about(talk);
      if (said) e.about = said;
      list.unshift(e);
      fit(list);
      people.delete(id); people.set(id, list);
      trim(id);
      dirty = true;
    },
    /** Newest first: { what, by, where, at, n, ago } and, of a conversation, `about`. */
    of(id) {
      const t = now();
      return (people.get(id) ?? []).map(({ what, by, where, at, n, about: talk }) => {
        const minute = Math.floor(at / 1000) * 1000; // what is saved: the game minute
        return { what, by, where: unpack(where), at: minute, n, ago: Math.abs(t - minute), ...(talk && { about: talk }) };
      });
    },
    /** Their records themselves, without a copy: read only. */
    records: (id) => people.get(id) ?? NONE,
    age: (e) => Math.abs(now() - e.at),
    /** -3 (hates or fears Kino) to 3 (likes him); what others did to them does not count, but who drowned does. */
    feels(id) {
      let sum = 0, drowned = 0;
      for (const e of people.get(id) ?? []) {
        const { what, at, n } = e;
        if (!aboutKino(e) && what !== "neighbour_drowned") continue;
        const [weight, days] = FEELINGS[what], left = days ? 1 - Math.abs(now() - at) / (days * DAY) : 0; // abs: a clock that starts over
        if (left <= 0) continue;
        const felt = weight * (1 + MORE * (Math.min(n, TIMES) - 1)) * Math.min(1, left);
        if (what === "neighbour_drowned") drowned += felt; else sum += felt;
      }
      sum += Math.max(DROWNED_MOST, drowned);
      return Math.max(-3, Math.min(3, Math.round(sum))) || 0;
    },
    /** Loaded and nobody ever dropped: only then does an empty of() mean they have never had to do with him. */
    get complete() { return !unread && !forgot; },
    load,
    /** Writes at most once every 5 s; `leaving` writes now. Cheap to call every frame: a promise only when it writes. */
    save(leaving = false) {
      if (!dirty || loading || (!leaving && Math.abs(now() - savedAt) < SAVE_MS)) return;
      savedAt = now();
      return write();
    },
  };
}
