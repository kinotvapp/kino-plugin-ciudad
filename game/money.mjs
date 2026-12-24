// Salaries, rent, what people spend, have at home and carry, and Kino's wallet (no DOM, no GL). Only Kino's balance and this
// month's robberies are stored: the rest follows from who they are, the day and what homes.json settled once. A money day begins at 6:00, when the robbed have
// filled up again from home; a month is 30 of them and day 0, 30, 60... is pay day.
//
// createMoney({ storage, now, start = 20000, tenure, person, homeOf, drowned, did, rides }), now = () => clock.ms
//   tenure: the `tenure` of homes.json. person(id) -> whoIs (cache them), homeOf: places.homeOf, drowned(id) -> bool
//   did(who, day): the hobby they really did that day, as hobbyOn of needs.mjs, which it is without it
//   salary(who)        per month, by the stratum of where they live. who.job.kind: "study" | "retired" | "home" | "work" |
//                      "seeking" (no salary: odd jobs of about a third, a bit every week and never on pay day)
//   savings(who)       what they have at home now: the month's money less rent, what they have spent (needs.mjs: meals bought,
//                      hobbies, bus, home) and this month's robberies, never under a tenth of the salary
//   tenure(who)        "own" | "rent" | "family"; landlordOf(who) -> id or null; tenantsOf(who) -> [whoIs]; rentIncome(who)
//   budget(who, ms)    { salary, rent (their share), spentToday, left, daysToPay }
//   sayHome(who), sayBudget(who, ms) -> { es, en }, the last or null
//   missed(who, meal)  could not pay it (robbed before it, or not enough): for needs.mjs's `missed`
//   payday(ms)         days to the next pay day, 0 on the day itself
//   carries(who, day)  what the person (whoIs) leaves home with that money day: more after pay day, less at the end of the month
//   has(who)           what they have now: 0 once robbed, until the next 6:00
//   rob(who)           all they have goes into the wallet; the amount, 0 if nothing
//   robbed(id)         { at, amount } while they are without it, else null
//   bill(who, n)       something to pay out of what they have at home this month
//   give(id, n)        a bribe; giveBack() what was taken today goes back -> [{ id, amount }]
//   wallet             balance, has(n), pay(n, what), earn(n, what) (bools, whole pesos), lose(share of 0 to 1) -> amount,
//                      last: { n (negative when it left), what, at } or null, for the display
//     at the bank      savings, open (the saved money is read), deposit(n), withdraw(n) (bools): what is saved, nothing else takes
//   load(), save(leaving)  like clock.mjs
import { hash } from "./citizens.mjs";
import { HOBBIES, hobbyOn, mealsOf } from "./needs.mjs";
import { PRICES, priceOf } from "./prices.mjs";

const HOUR = 60000, DAY = 24 * HOUR, DAWN = 6 * HOUR, SAVE_MS = 10000, KEY = "ciudad.money";
const BY_STRATUM = [15000, 25000, 45000, 90000, 150000, 220000], SHARE = { study: 0.4, retired: 0.7, seeking: 0.4 };
const SALARY = [1500000, 2000000, 3000000, 5500000, 9000000, 18000000], PAID = { study: 0.3, retired: 0.8, seeking: 1 / 3 };
const RENT = [450000, 700000, 1100000, 1900000, 3000000, 5500000];
const WEEKLY = [4, 11, 18, 25]; // days of the month the odd jobs have paid by: never pay day
const STEP = 500, MONTH = 30;

const dayOf = (ms) => Math.floor((ms - DAWN) / DAY);
const monthOf = (day) => Math.floor(day / MONTH), dateOf = (day) => (day % MONTH + MONTH) % MONTH; // date: 0 is pay day
const whole = (n) => Number.isSafeInteger(n) && n >= 0;
const byStratum = (list, who) => list[who.lives?.stratum - 1] ?? list[0];
const toStep = (n) => Math.round(n / STEP) * STEP;
const seeks = (who) => who?.job?.kind === "seeking";

// "700 mil", "1,1 millones".
function amount(n) {
  if (n < 1e6) return { es: `${Math.round(n / 1000)} mil`, en: `${Math.round(n / 1000)} thousand pesos` };
  const m = String(Math.round(n / 1e5) / 10);
  return { es: `${m.replace(".", ",")} ${m === "1" ? "millón" : "millones"}`, en: `${m} million pesos` };
}
const nameOf = (who) => `${who.first} ${who.last.split(" ")[0]}`;
const list = (names, and) => names.join(", ").replace(/, ([^,]*)$/, ` ${and} $1`);

export function createMoney({ storage, now, start = 20000, tenure: settled = {}, person = () => null, homeOf = () => null, drowned = () => false, did = hobbyOn, rides = () => false }) {
  let balance = start, savings = 0, last = null, dirty = false, loading = false, unread = true, savedAt = -Infinity;
  const victims = new Map(); // id -> the last robbery of the month, { at, amount } (amount 0: none, only bills), and the month's sum, bills and all

  const thisMonth = (r, day) => r && monthOf(dayOf(r.at)) === monthOf(day);
  const robbed = (id) => { const r = victims.get(id); return r?.amount && dayOf(r.at) === dayOf(now()) ? { at: r.at, amount: r.amount } : null; };
  const prune = () => { for (const [id, r] of victims) if (monthOf(dayOf(r.at)) < monthOf(dayOf(now()))) victims.delete(id); }; // later ones: the clock did not load

  function salary(who) {
    const own = 0.8 + hash(0, who.id, 42) % 501 / 1000; // 0.8 to 1.3
    return Math.round(byStratum(SALARY, who) * (PAID[who.job?.kind] ?? 1) * own / 10000) * 10000;
  }

  const mateOf = (who) => who.spouse != null ? person(who.spouse) : null;
  const tenure = (who) => settled[who.id] === "o" ? "own" : typeof settled[who.id] === "number" ? "rent" : "family";

  // The home's rent a month: by stratum and kind of home, at most half of what it earns (a third when somebody is looking).
  function rentOfHome(who, mate = mateOf(who)) {
    if (tenure(who) !== "rent") return 0;
    const home = homeOf(who.id), size = home?.back ? 0.5 : home?.kind === "tower" ? 1.3 : 1;
    const earns = salary(who) + (mate ? salary(mate) : 0);
    return Math.floor(Math.min(byStratum(RENT, who) * size, earns / (seeks(who) || seeks(mate) ? 3 : 2)) / 10000) * 10000;
  }
  // Theirs of it: by what each earns; whoever is looking for work is carried by the other.
  function rentShare(who) {
    const mate = mateOf(who), total = rentOfHome(who, mate);
    if (!mate || !total) return total;
    if (seeks(who) !== seeks(mate)) return seeks(who) ? 0 : total;
    const [a, b] = who.id < mate.id ? [who, mate] : [mate, who], first = toStep(total * salary(a) / (salary(a) + salary(b)));
    return who === a ? first : total - first;
  }

  function landlordOf(who) {
    if (tenure(who) !== "rent") return null;
    const id = settled[who.id];
    if (!drowned(id)) return id;
    const widow = person(id)?.spouse;
    return widow != null && !drowned(widow) ? widow : null;
  }
  let lets = null; // landlord as settled -> ids of their tenants
  function tenantsOf(who) {
    if (!lets) {
      lets = new Map();
      for (const [id, v] of Object.entries(settled)) if (typeof v === "number") (lets.get(v) ?? lets.set(v, []).get(v)).push(Number(id));
    }
    const ids = [...(lets.get(who.id) ?? []), ...(who.spouse != null && drowned(who.spouse) ? lets.get(who.spouse) ?? [] : [])];
    const homes = new Map(); // one of each home, the lower id
    for (const t of ids.map(person)) if (t) {
      const key = Math.min(t.id, t.spouse ?? t.id);
      if (!homes.has(key) || t.id === key) homes.set(key, t);
    }
    return [...homes.values()];
  }
  const rentIncome = (who) => drowned(who.id) ? 0 : tenantsOf(who).reduce((sum, t) => sum + rentOfHome(t), 0);

  // What goes out on a day, up to `until`: meals bought, a hobby that costs, the bus and the rest at home.
  function spentOn(who, day, atHome, until = Infinity) {
    let sum = atHome;
    const meals = mealsOf(who, day);
    for (const m of [meals.breakfast, meals.lunch, meals.supper]) if (m.at <= until) sum += m.price;
    const h = did(who, day);
    if (h && h.from <= until) {
      const hobby = HOBBIES.find((x) => x.key === h.key);
      sum += priceOf(hobby.place, hobby.thing, who.lives?.name?.es);
    }
    const kind = who.job?.kind ?? "work";
    if ((kind === "work" || kind === "study") && (day % 7 + 7) % 7 < 5) sum += 2 * PRICES.transit[rides(who.id) ? "transmikino" : "bus"];
    return sum;
  }

  // The month of somebody, worked out once and as far as it is asked: it needs no storage.
  const months = new WeakMap();
  function monthFor(who, day) {
    let e = months.get(who);
    if (!e || e.month !== monthOf(day)) {
      const pay = salary(who), share = rentShare(who), own = 0.35 + hash(0, who.id, 43) % 401 / 1000; // 0.35 to 0.75 goes on the home
      months.set(who, e = { month: monthOf(day), pay, share, extra: rentIncome(who), atHome: toStep(Math.max(0, pay - share) * own / MONTH), before: [0] });
    }
    for (let d = e.before.length; d <= dateOf(day); d++) e.before[d] = e.before[d - 1] + spentOn(who, day - dateOf(day) + d - 1, e.atHome);
    return e;
  }

  // What is at home on a day, up to `until` of it (nothing of the day itself by default).
  function savingsOn(who, day, until = -Infinity) {
    const e = monthFor(who, day), date = dateOf(day), r = victims.get(who.id);
    const earned = seeks(who) ? Math.floor(e.pay / WEEKLY.length) * WEEKLY.filter((d) => d <= date).length : e.pay;
    const today = until === -Infinity ? 0 : spentOn(who, day, e.atHome, until);
    const left = Math.floor((earned + e.extra - e.share - e.before[date] - today) / STEP) * STEP - (thisMonth(r, day) ? r.sum : 0);
    return Math.max(toStep(e.pay / 10), left); // nobody stays empty until pay day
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
        if (whole(saved.savings)) savings = saved.savings; // none in an older game
        for (const row of Array.isArray(saved.robbed) ? saved.robbed : []) {
          const [id, at, amount, sum] = Array.isArray(row) ? row : [];
          if (!Number.isInteger(id) || !Number.isFinite(at) || !whole(amount) || !Number.isSafeInteger(sum)) continue;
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
    try { await storage.set(KEY, JSON.stringify({ v: 1, balance, savings, robbed: [...victims].map(([id, r]) => [id, r.at, r.amount, r.sum]) })); }
    catch { dirty = true; }
  }

  const payday = (ms) => (MONTH - dateOf(dayOf(ms))) % MONTH;
  const budget = (who, ms) => {
    const day = dayOf(ms), e = monthFor(who, day);
    return { salary: e.pay, rent: e.share, spentToday: spentOn(who, day, e.atHome, ms), left: savingsOn(who, day, ms), daysToPay: payday(ms) };
  };

  function sayHome(who) {
    const kind = tenure(who), let_ = tenantsOf(who), parts = [];
    if (kind === "own") parts.push({ es: "La casa es propia, gracias a Dios", en: "Owns the house, thank God" });
    else if (kind === "family") parts.push({ es: "La casa es de la familia", en: "Lives in the family home" });
    else {
      const mate = mateOf(who), rent = amount(rentOfHome(who, mate)), id = landlordOf(who), l = id === null ? null : person(id);
      parts.push({ es: mate ? `Pagan ${rent.es} de arriendo entre los dos` : `Paga ${rent.es} de arriendo`, en: mate ? `They pay ${rent.en} in rent between them` : `Pays ${rent.en} in rent` });
      if (id === null) parts.push({ es: "La casa está en sucesión", en: "The house is tied up in an inheritance" });
      else if (l) {
        const she = l.sex === "f", where = l.lives.name;
        parts.push({ es: `La casa es de ${she ? "doña" : "don"} ${nameOf(l)}, ${she ? "la" : "el"} ${where.es === "Centro" ? "del" : "de"} ${where.es}`, en: `The house is ${she ? "doña" : "don"} ${nameOf(l)}'s, from ${where.en}` });
      }
    }
    const said = { es: parts.map((p) => p.es).join(". "), en: parts.map((p) => p.en).join(". ") };
    if (let_.length) {
      const n = let_.length, names = let_.slice(0, 3).map(nameOf), more = n - names.length;
      said.es += `; tiene ${n === 1 ? "una casa arrendada" : `${n} casas arrendadas`}: a ${list(more ? [...names, `otras ${more}`] : names, "y")}`;
      said.en += `; rents ${n === 1 ? "a home" : `${n} homes`} to ${list(more ? [...names, `${more} more`] : names, "and")}`;
    }
    return said;
  }

  function sayBudget(who, ms) {
    if (seeks(who)) return { es: "Vive del rebusque mientras le sale trabajo", en: "Gets by on odd jobs while looking for work" };
    const day = dayOf(ms), e = monthFor(who, day), left = savingsOn(who, day, ms);
    if (left >= e.pay / 2) return null;
    if (left < e.pay / 4) return { es: "Ya no me queda casi nada del sueldo", en: "There is hardly anything left of my pay" };
    let lunches = 0;
    for (let d = day - dateOf(day); d <= day; d++) lunches += mealsOf(who, d).lunch.price;
    // of what they have spent out of the house: the rest at home would hide anything else
    const out = e.before[dateOf(day)] + spentOn(who, day, e.atHome, ms) - e.atHome * (dateOf(day) + 1);
    return lunches > out / 2 ? { es: "Ya se me fue medio sueldo en almuerzos", en: "Half my pay has gone on lunches" } : { es: "Ya se me fue medio sueldo", en: "Half my pay is already gone" };
  }

  return {
    /** The saved money has been read: until then nothing says who has been robbed. */
    get read() { return !unread; },
    salary,
    tenure,
    landlordOf,
    tenantsOf,
    rentIncome,
    budget,
    sayHome,
    sayBudget,
    missed(who, meal) {
      const r = victims.get(who.id), day = dayOf(meal.at);
      return !!r?.amount && dayOf(r.at) === day && meal.at >= r.at || savingsOn(who, day) < meal.price;
    },
    savings: (who) => savingsOn(who, dayOf(now()), now()),
    payday,
    carries,
    has,
    robbed,
    bill(who, n) {
      if (!whole(n) || !n) return;
      prune();
      const at = now(), r = victims.get(who.id);
      if (thisMonth(r, dayOf(at))) r.sum += n; else victims.set(who.id, { at, amount: 0, sum: n });
      dirty = true;
    },
    rob(who) {
      const amount = has(who);
      if (!amount) return 0;
      prune();
      const at = now(), before = victims.get(who.id);
      victims.set(who.id, { at, amount, sum: (thisMonth(before, dayOf(at)) ? before.sum : 0) + amount });
      change(amount, "rob");
      return amount;
    },
    /** n pesos of Kino's into their pocket, a bribe: false if he has not got them. */
    give(id, n) {
      if (!whole(n) || !n || n > balance) return false;
      prune();
      const at = now(), before = victims.get(id), r = thisMonth(before, dayOf(at)) ? before : { at, amount: 0, sum: 0 };
      victims.set(id, { at: r.at, amount: r.amount, sum: r.sum - n });
      change(-n, "give");
      return true;
    },
    /** What he took today goes back to those who live, as far as what he carries reaches: [{ id, amount }]. */
    giveBack() {
      const out = [];
      for (const [id, r] of victims) {
        const amount = dayOf(r.at) === dayOf(now()) && !drowned(id) ? Math.min(r.amount, balance) : 0;
        if (!amount) continue;
        r.amount -= amount; r.sum -= amount;
        change(-amount, "give");
        out.push({ id, amount });
      }
      return out;
    },
    wallet: {
      get balance() { return balance; },
      get last() { return last; },
      has: (n) => whole(n) && n <= balance,
      get savings() { return savings; },
      get open() { return !unread; },
      // Not before the saved money is read: the merge of load() would count what was moved twice.
      deposit(n) {
        if (unread || !whole(n) || !n || n > balance) return false;
        savings += n;
        change(-n, "bank");
        return true;
      },
      withdraw(n) {
        if (unread || !whole(n) || !n || n > savings) return false;
        savings -= n;
        change(n, "bank");
        return true;
      },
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
