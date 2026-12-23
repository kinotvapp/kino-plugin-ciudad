// The city's one clock (no DOM, no GL), for routines and bus timetables: those are pure functions of `ms`. Traffic lights are
// not on it. One day is 24 minutes of play: a game hour is 60 s and a game minute 1 s.
//
// createClock({ storage, start = 7 * 60 }), start = the minute of the first day a new game begins at:
//   ms           game milliseconds of play since the first midnight (1000 = one game minute)
//   day          0, 1, 2...
//   hour         0 to 24, with fraction
//   minuteOfDay  whole, 0 to 1439
//   isNight      from 19:00 to 6:00
//   weekday      0 Monday to 6 Sunday; day 0 is a Monday
//   weekdayName(lang)  "martes" / "Tuesday"
//   part         "early morning" (0 to 6), "morning" (6 to 12), "afternoon" (12 to 19), "night" (19 to 24)
//   partName(lang)     to follow an hour: "de la tarde" / "in the afternoon"
//   text(lang)   "7:05 p. m." in Spanish, "7:05 pm" in English
//   advance(dtMs)  every update of the play scene
//   skipTo(ms)   jumps to that moment (a night at the station), never backwards
//   load()       once at start; broken saved data leaves it at `start`. A read that fails writes nothing: it is tried again
//                at the next save, and what was played meanwhile is added
//   save(leaving)  writes at most every 10 s of play, `leaving` writes now; a promise only when it writes
import { t } from "./kit/text.mjs";

const MINUTE = 1000, DAY = 1440 * MINUTE, SAVE_MS = 10000, KEY = "ciudad.clock";
const WEEKDAYS = { es: ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"], en: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] };
const PARTS = {
  "early morning": { es: "de la madrugada", en: "in the early hours" }, morning: { es: "de la mañana", en: "in the morning" },
  afternoon: { es: "de la tarde", en: "in the afternoon" }, night: { es: "de la noche", en: "at night" },
};

export function createClock({ storage, start = 7 * 60 }) {
  const first = start * MINUTE;
  // ms at the last write and at the last try, -1 before the first. unread: nothing may be written over what is not read yet.
  let ms = first, savedMs = -1, triedMs = -1, unread = true, loading = false;
  const minuteOfDay = () => Math.floor(ms % DAY / MINUTE);
  const weekday = () => Math.floor(ms / DAY) % 7;
  const part = () => { const m = minuteOfDay(); return m < 6 * 60 ? "early morning" : m < 12 * 60 ? "morning" : m < 19 * 60 ? "afternoon" : "night"; };

  async function load() {
    if (!unread || loading) return;
    loading = true;
    try {
      const text = await storage.get(KEY);
      unread = false;
      const saved = JSON.parse(text);
      if (saved?.v === 1 && Number.isFinite(saved.ms) && saved.ms >= 0) ms = saved.ms + (ms - first); // plus what was played meanwhile
    } catch { /* not read: tried again at the next save; or nothing usable saved */ }
    loading = false;
  }

  async function write() {
    if (unread) await load();
    if (unread) return;
    const at = ms;
    try { await storage.set(KEY, JSON.stringify({ v: 1, ms: at })); savedMs = triedMs = at; } catch { /* next time */ }
  }

  return {
    get ms() { return ms; },
    get day() { return Math.floor(ms / DAY); },
    get hour() { return ms % DAY / (60 * MINUTE); },
    get minuteOfDay() { return minuteOfDay(); },
    get isNight() { const m = minuteOfDay(); return m >= 19 * 60 || m < 6 * 60; },
    get weekday() { return weekday(); },
    weekdayName(lang) { return t(WEEKDAYS, lang)[weekday()]; },
    get part() { return part(); },
    partName(lang) { return t(PARTS[part()], lang); },
    text(lang) {
      const m = minuteOfDay(), half = m < 720 ? "a" : "p";
      return `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, "0")} ${t({ es: `${half}. m.`, en: `${half}m` }, lang)}`;
    },
    advance(dtMs) { if (dtMs > 0 && dtMs < Infinity) ms += dtMs; },
    skipTo(to) { if (to > ms && to < Infinity) ms = to; },
    load,
    save(leaving = false) {
      if (loading || ms === savedMs || (!leaving && triedMs >= 0 && ms - triedMs < SAVE_MS)) return;
      triedMs = ms;
      return write();
    },
  };
}
