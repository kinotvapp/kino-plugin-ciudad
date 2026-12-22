// Salaries, what people have at home and carry, and Kino's wallet (no DOM, no GL). Only Kino's balance and this month's
// robberies are stored: the rest follows from who they are and the day. A money day begins at 6:00, when the robbed have
// filled up again from home; a month is 30 of them and day 0, 30, 60... is pay day.
//
// createMoney({ storage, now, start = 20000 }), now = () => clock.ms
//   salary(who)        per month, by the stratum of where they live. who.job.kind: "study" | "retired" | "home" | "work" | "seeking"
//   savings(who)       what they have at home now: the salary on pay day, a tenth on the last day, less this month's robberies, never under that tenth
//   payday(ms)         days to the next pay day, 0 on the day itself
//   carries(who, day)  what the person (whoIs) leaves home with that money day: more after pay day, less at the end of the month
//   has(who)           what they have now: 0 once robbed, until the next 6:00
//   rob(who)           all they have goes into the wallet; the amount, 0 if nothing
//   robbed(id)         { at, amount } while they are without it, else null
//   wallet             balance, has(n), pay(n, what), earn(n, what) (bools, whole pesos), lose(share of 0 to 1) -> amount,
//                      last: { n (negative when it left), what, at } or null, for the display
//   load(), save(leaving)  like clock.mjs
import { hash } from "./citizens.mjs";

const HOUR = 60000, DAY = 24 * HOUR, DAWN = 6 * HOUR, SAVE_MS = 10000, KEY = "ciudad.money";
const BY_STRATUM = [15000, 25000, 45000, 90000, 150000, 220000], SHARE = { study: 0.4, retired: 0.7 };
const SALARY = [1500000, 2000000, 3000000, 5500000, 9000000, 18000000], PAID = { study: 0.3, retired: 0.8, seeking: 0.33 }; // seeking: odd jobs
const STEP = 500, MONTH = 30;

const dayOf = (ms) => Math.floor((ms - DAWN) / DAY);
const monthOf = (day) => Math.floor(day / MONTH), dateOf = (day) => (day % MONTH + MONTH) % MONTH; // date: 0 is pay day
const whole = (n) => Number.isSafeInteger(n) && n >= 0;
const byStratum = (list, who) => list[who.lives?.stratum - 1] ?? list[0];

export function createMoney({ storage, now, start = 20000 }) {
  let balance = start, last = null, dirty = false, loading = false, unread = true, savedAt = -Infinity;
  const victims = new Map(); // id -> the last robbery of the month, { at, amount }, and the month's sum

  const thisMonth = (r, day) => r && monthOf(dayOf(r.at)) === monthOf(day);
  const robbed = (id) => { const r = victims.get(id); return r && dayOf(r.at) === dayOf(now()) ? { at: r.at, amount: r.amount } : null; };
  const prune = () => { for (const [id, r] of victims) if (monthOf(dayOf(r.at)) < monthOf(dayOf(now()))) victims.delete(id); }; // later ones: the clock did not load

  function salary(who) {
    const own = 0.8 + hash(0, who.id, 42) % 501 / 1000; // 0.8 to 1.3
    return Math.round(byStratum(SALARY, who) * (PAID[who.job?.kind] ?? 1) * own / 10000) * 10000;
  }

  function savingsOn(who, day) {
    const pay = salary(who), r = victims.get(who.id), toStep = (n) => Math.round(n / STEP) * STEP;
    const left = toStep(pay * (1 - 0.9 * dateOf(day) / (MONTH - 1))) - (thisMonth(r, day) ? r.sum : 0);
    return Math.max(toStep(pay / 10), left); // nobody stays empty until pay day
  }

  function carries(who, day) {
    const luck = 0.4 + hash(hash(0, who.id, 40), day, 41) % 1301 / 1000; // 0.4 to 1.7
    const date = dateOf(day), season = date < 7 ? 1.3 : date < MONTH - 7 ? 1 : 0.6;
    const wants = Math.max(STEP, Math.round(byStratum(BY_STRATUM, who) * (SHARE[who.job?.kind] ?? 1) * luck * season / STEP) * STEP);
    return Math.min(wants, savingsOn(who, day));
  }
  const has = (who) => robbed(who.id) ? 0 : carries(who, dayOf(now()));

  function change(n, what) {
    if (!n) return;
    balance += n;
    last = { n, what, at: now() };
    dirty = true;
  }

  async function load() {
    if (!unread || loading) return;
    loading = true;
    try {
      const text = await storage.get(KEY);
      unread = false;
      const saved = JSON.parse(text);
      if (saved?.v === 1 && whole(saved.balance)) {
        balance = Math.max(0, saved.balance + (balance - start)); // plus what was earned and paid meanwhile
        for (const row of Array.isArray(saved.robbed) ? saved.robbed : []) {
          const [id, at, amount, sum] = Array.isArray(row) ? row : [];
          if (!Number.isInteger(id) || !Number.isFinite(at) || !whole(amount) || !whole(sum)) continue;
          const newer = victims.get(id); // robbed again before this was read
          if (!newer) victims.set(id, { at, amount, sum });
          else if (thisMonth(newer, dayOf(at))) newer.sum += sum;
        }
      }
    } catch { /* not read: tried again at the next save; or nothing usable saved */ }
    loading = false;
  }

  async function write() {
    if (unread) await load();
    if (unread || !dirty) return;
    prune();
    dirty = false;
    try { await storage.set(KEY, JSON.stringify({ v: 1, balance, robbed: [...victims].map(([id, r]) => [id, r.at, r.amount, r.sum]) })); }
    catch { dirty = true; }
  }

  return {
    salary,
    savings: (who) => savingsOn(who, dayOf(now())),
    payday: (ms) => (MONTH - dateOf(dayOf(ms))) % MONTH,
    carries,
    has,
    robbed,
    rob(who) {
      const amount = has(who);
      if (!amount) return 0;
      prune();
      const at = now(), before = victims.get(who.id);
      victims.set(who.id, { at, amount, sum: (thisMonth(before, dayOf(at)) ? before.sum : 0) + amount });
      change(amount, "rob");
      return amount;
    },
    wallet: {
      get balance() { return balance; },
      get last() { return last; },
      has: (n) => whole(n) && n <= balance,
      pay(n, what) {
        if (!whole(n) || n > balance) return false;
        change(-n, what);
        return true;
      },
      earn(n, what) {
        if (!whole(n) || !whole(balance + n)) return false;
        change(n, what);
        return true;
      },
      lose(share) {
        if (typeof share !== "number" || !(share >= 0 && share <= 1)) return 0;
        const amount = Math.floor(balance * share);
        change(-amount, "lose");
        return amount;
      },
    },
    load,
    /** Writes at most every 10 s, `leaving` writes now; a promise only when it writes. */
    save(leaving = false) {
      if ((!dirty && !unread) || loading || (!leaving && Math.abs(now() - savedAt) < SAVE_MS)) return;
      savedAt = now();
      return write();
    },
  };
}
