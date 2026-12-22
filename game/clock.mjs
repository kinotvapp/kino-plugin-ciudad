// The city's one clock (no DOM, no GL), for routines and bus timetables: those are pure functions of `ms`. Traffic lights are
// not on it. One day is 24 minutes of play: a game hour is 60 s and a game minute 1 s.
//
// createClock({ storage, start = 7 * 60 }), start = the minute of the first day a new game begins at:
//   ms           game milliseconds of play since the first midnight (1000 = one game minute)
//   day          0, 1, 2...
//   hour         0 to 24, with fraction
//   minuteOfDay  whole, 0 to 1439
//   isNight      from 19:00 to 6:00
//   text(lang)   "7:05 p. m." in Spanish, "7:05 pm" in English
//   advance(dtMs)  every update of the play scene
//   load()       once at start; broken saved data leaves it at `start`
//   save(leaving)  writes at most every 10 s of play, `leaving` writes now; a promise only when it writes
import { t } from "./kit/text.mjs";

const MINUTE = 1000, DAY = 1440 * MINUTE, SAVE_MS = 10000, KEY = "ciudad.clock";

export function createClock({ storage, start = 7 * 60 }) {
  let ms = start * MINUTE, savedMs = -1, loading = false; // savedMs: ms at the last write, -1 before the first
  const minuteOfDay = () => Math.floor(ms % DAY / MINUTE);

  return {
    get ms() { return ms; },
    get day() { return Math.floor(ms / DAY); },
    get hour() { return ms % DAY / (60 * MINUTE); },
    get minuteOfDay() { return minuteOfDay(); },
    get isNight() { const m = minuteOfDay(); return m >= 19 * 60 || m < 6 * 60; },
    text(lang) {
      const m = minuteOfDay(), half = m < 720 ? "a" : "p";
      return `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, "0")} ${t({ es: `${half}. m.`, en: `${half}m` }, lang)}`;
    },
    advance(dtMs) { if (dtMs > 0 && dtMs < Infinity) ms += dtMs; },
    async load() {
      loading = true;
      const before = ms;
      try {
        const saved = JSON.parse(await storage.get(KEY));
        if (saved?.v === 1 && Number.isFinite(saved.ms) && saved.ms >= 0) ms = saved.ms + (ms - before); // plus what was played meanwhile
      } catch { /* nothing usable saved */ }
      loading = false;
    },
    save(leaving = false) {
      if (loading || ms === savedMs || (!leaving && savedMs >= 0 && ms - savedMs < SAVE_MS)) return;
      const previous = savedMs, value = JSON.stringify({ v: 1, ms });
      savedMs = ms;
      return (async () => { try { await storage.set(KEY, value); } catch { savedMs = previous; } })();
    },
  };
}
