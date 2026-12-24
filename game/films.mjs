// Real films at Cine Kino (no DOM, no GL). ClaudIA (door `ai`) says what is on now and API KIMDb (door `imdb`) adds rating,
// director, genres and synopsis. Both are other plugins: all they answer, and what we saved of it, is untrusted, checked and
// cut. No invented films, ever: the list is [] while nothing is known. Nothing here throws to the caller.
//
// createFilms({ plugins = kino.plugins, storage, now = Date.now (real time), lang, source })
//   source      async (lang, year) -> films to be checked; the plugins' by default, web-films.mjs on the web page
//   load()      gives what is saved; when older than 7 days (1 without IMDb's data) or of another language, asks again
//               without being waited for
//   list        up to 6 { title, year, genres, rating, director, overview }
//   wants(who)  the film of the list the person (whoIs) would like to see, or null
//   showing(ms) [{ cinema, shows: [{ minute, film }] }] of that game day; film is null without a list
// sayFilm(who, film, { seen }, lang): one sentence for the card and the AI.
import { hash } from "./citizens.mjs";
import { t } from "./kit/text.mjs";

const KEY = "ciudad.films", DAY = 86400000, WEEK = 7 * DAY, KEPT = 2 * WEEK, GAME_DAY = 1440000, MAX = 6, SEED = 1;
const CINEMAS = ["Cine Kino", "Cine Kino Chapinero"], SHOWS = [15 * 60, 18 * 60, 21 * 60];
const NAMES = { // the key, then what else the doors may call it (lower case, no accents)
  action: ["accion"], adventure: ["aventura"], animation: ["animacion"], comedy: ["comedia"], crime: ["crimen"], documentary: ["documental"],
  drama: [], family: ["familia", "familiar"], fantasy: ["fantasia"], history: ["historia"], horror: ["terror"], music: ["musica", "musical"],
  mystery: ["misterio"], romance: ["romantica"], "sci-fi": ["science fiction", "ciencia ficcion"], thriller: ["suspense", "suspenso"], war: ["belica", "belico", "guerra"], western: [],
};
const GENRE = new Map(Object.entries(NAMES).flatMap(([key, more]) => [key, ...more].map((name) => [name, key])));
const KEYS = Object.keys(NAMES);

/** One line of plain text of at most `max` characters, or null. */
function clean(text, max) {
  if (typeof text !== "string") return null;
  const s = text.slice(0, 2000).replace(/<[^<>]*>|[<>«»*_`#[\]{}]/g, " ").replace(/[\s\p{C}]+/gu, " ").trim();
  if (!s) return null;
  return s.length <= max ? s : s.slice(0, max - 1).replace(/[\ud800-\udbff]$/, "").trimEnd() + "…";
}
const num = (v, lo, hi) => (typeof v === "number" && v >= lo && v <= hi ? v : null);
// A director goes into the sentences outside « », so only what looks like a name passes.
const WORD = "(?:[\\p{Lu}\\p{Lo}][\\p{L}\\p{M}'’.-]*|de|del|la|van|von|der|da|di|du|le|y)";
const NAME = new RegExp(`^${WORD}(?: ${WORD}){0,3}$`, "u");
const person = (v) => { const s = clean(v, 40); return s && NAME.test(s) ? s : null; };
const genresOf = (list) => Array.isArray(list)
  ? [...new Set(list.slice(0, 20).map((g) => GENRE.get((clean(g?.name ?? g, 30) ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase())).filter(Boolean))].slice(0, 4)
  : [];
function film(x) {
  const title = clean(x?.title, 60);
  return title && { title, year: num(x.year, 1890, 2100), genres: genresOf(x.genres), rating: num(x.rating, 0, 10), director: person(x.director), overview: clean(x.overview, 420) };
}

async function ask(plugins, lang, year) {
  const found = new Map(); // tmdb id -> the answer's item
  try {
    const query = lang === "es" ? "películas en cartelera en cines esta semana" : "movies now playing in theaters this week";
    const r = await plugins.call("claudia", "discover", { query, count: 8 }); // its ceiling: series are dropped after
    if (r?.search === "buscar") return []; // a title search, not what is on now
    for (const x of Array.isArray(r?.items) ? r.items.slice(0, 40) : []) {
      if (found.size < MAX && Number.isInteger(x?.tmdb) && x.tmdb > 0 && (!x.kind || x.kind === "movie") && clean(x.title, 60) && !(x.year < year - 1)) found.set(x.tmdb, x);
    }
  } catch { return []; }
  const items = [...found.values()], list = [];
  // At most 4 calls at once, the page's limit for door calls.
  await Promise.all([0, 1, 2, 3].map(async (k) => {
    for (let i = k; i < items.length; i += 4) {
      const x = items[i];
      let info = null;
      try {
        const ref = await plugins.call("imdb", "fromTmdb", { tmdb: x.tmdb, kind: "movie" });
        if (typeof ref?.id === "string" && /^tt\d{5,10}$/.test(ref.id)) info = await plugins.call("imdb", "title", { id: ref.id });
      } catch { /* the film stays without IMDb's extras */ }
      const director = Array.isArray(info?.directors) ? info.directors[0] : null;
      list[i] = film({
        title: x.title, year: x.year, rating: num(info?.rating, 0, 10) ?? x.rating, director: director?.name ?? director,
        genres: Array.isArray(info?.genres) && info.genres.length ? info.genres : x.genres, overview: info?.overview || x.overview,
      });
    }
  }));
  return list.filter(Boolean);
}

const hasGenres = (list) => list.some((f) => f.genres.length);

/** Small children of theirs, as identity.mjs writes the family: "two children at home: Ana (7) and Luis (10)". */
const smallChildren = (who) => String(who.family?.en ?? "").split("; ").some((part) => /\b(sons?|daughters?|children)\b/.test(part) && /\((\d|1[0-2])\)/.test(part));

const BY_AGE = [[30, { action: 3, "sci-fi": 3, horror: 2, animation: 1 }], [55, { comedy: 2, thriller: 2, crime: 1 }], [200, { drama: 3, romance: 2, history: 2, documentary: 2, horror: -3 }]];
const BY_TRAIT = {
  sentimental: ["romance", "drama"], affectionate: ["romance", "family"], cheerful: ["comedy", "music"], optimistic: ["comedy", "adventure"],
  curious: ["documentary", "mystery"], inventive: ["sci-fi"], dreamy: ["fantasy", "romance"], nostalgic: ["history", "western"], determined: ["action"],
};
const BY_LIKE = [[/horror/, "horror"], [/romantic/, "romance"], [/western/, "western"], [/soap opera/, "drama"]];

function taste(who) {
  const score = Object.fromEntries(KEYS.map((key, i) => [key, hash(SEED, who.id, 60 + i) % 5])); // their own quirks
  const add = (key, n) => { score[key] += n; };
  for (const [key, n] of Object.entries(BY_AGE.find(([under]) => who.age < under)?.[1] ?? {})) add(key, n);
  for (const trait of who.traits ?? []) for (const key of BY_TRAIT[trait?.en] ?? []) add(key, 2);
  for (const [pattern, key] of BY_LIKE) if (pattern.test(who.likes?.en ?? "")) add(key, 6);
  return score;
}
const best = (score, genres) => (genres?.length ? Math.max(...genres.map((g) => score[g] ?? 0)) : 2);
const titleHash = (text) => [...text].reduce((h, c) => Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0, 2166136261);

function wantedIn(list, who) {
  if (!list.length) return null;
  const listKey = titleHash(list.map((f) => f.title).join("|"));
  // Half of the couples decide together. Neither can see the other's character from here, so together they skip horror.
  const mate = Number.isInteger(who.spouse) ? who.spouse : null;
  const low = mate === null ? 0 : Math.min(who.id, mate), high = mate === null ? 0 : Math.max(who.id, mate);
  const together = mate !== null && hash(hash(SEED, low, 50), high, 51) % 2 === 0;
  const id = together ? hash(SEED, low, 52) ^ high : who.id;
  if (hash(SEED, id, listKey) % 100 >= 45) return null;
  const score = together ? null : taste(who), small = smallChildren(who);
  let pick = null, top = -Infinity;
  for (const f of list) {
    if ((together || who.nerve === "shy") && f.genres.includes("horror")) continue;
    let n = (score ? best(score, f.genres) : 0) + hash(SEED, id, titleHash(f.title)) % 7;
    if (small && (f.genres.includes("family") || f.genres.includes("animation"))) n += 10;
    if (n > top) { top = n; pick = f; }
  }
  return pick;
}

export function sayFilm(who, seenFilm, { seen = false } = {}, lang) {
  const title = clean(seenFilm?.title, 60);
  if (!title) return t({ es: "Tiene ganas de ir al Cine Kino", en: "Feels like going to Cine Kino" }, lang);
  const director = person(seenFilm.director);
  const what = t({ es: `«${title}»${director ? `, la de ${director}` : ""}`, en: `«${title}»${director ? `, the one by ${director}` : ""}` }, lang);
  const comma = director ? "," : "";
  if (!seen) return t({ es: `Quiere ir a ver ${what}${comma} en el Cine Kino`, en: `Wants to go and see ${what}${comma} at Cine Kino` }, lang);
  const liked = (num(seenFilm.rating, 0, 10) ?? 6.5) + (best(taste(who), seenFilm.genres) - 3) / 3 + hash(SEED, who.id, titleHash(title)) % 3 - 1;
  const thought = liked >= 8.5 ? { es: "le encantó", en: "loved it" } : liked >= 7 ? { es: "le gustó", en: "liked it" }
    : liked >= 5.5 ? { es: "le pareció regular", en: "thought it was so-so" } : { es: "no le gustó", en: "did not like it" };
  return t({ es: `Vio ${what}${comma} y ${thought.es}`, en: `Saw ${what}${comma} and ${thought.en}` }, lang);
}

export function createFilms({ plugins = globalThis.kino?.plugins, storage, now = Date.now, lang = globalThis.kino?.device?.lang, source = (language, year) => ask(plugins, language, year) }) {
  const language = String(lang || "es").slice(0, 2).toLowerCase();
  // at: when to count the next ask from. got, savedLang: of the list itself. asked: the language last asked for.
  let list = [], at = null, got = null, savedLang = null, asked = null, unread = true, reading = null, asking = false, dirty = false;

  async function read() {
    try {
      const text = await storage.get(KEY);
      unread = false;
      const saved = JSON.parse(text);
      const films = saved?.v === 1 && Number.isFinite(saved.at) && Array.isArray(saved.list) ? saved.list.slice(0, MAX).map(film).filter(Boolean) : [];
      const newer = at === null || saved?.at > at, theirs = Number.isFinite(saved?.got) ? saved.got : saved?.at;
      if (films.length && (newer || (!hasGenres(list) && hasGenres(films) && Math.abs(now() - theirs) < KEPT))) {
        list = films; savedLang = saved.lang; got = theirs;
        if (newer) { at = saved.at; asked = saved.asked ?? saved.lang; dirty = false; } // else the better list, with the retry of the one it replaces
      }
    } catch { /* not read: tried again at the next load; or nothing usable saved */ }
  }

  // Nothing is written over what could not be read.
  async function write() {
    if (unread || !dirty) return;
    dirty = false;
    try { await storage.set(KEY, JSON.stringify({ v: 1, at, got, lang: savedLang, asked, list })); } catch { dirty = true; }
  }

  async function refresh() {
    asking = true;
    const year = new Date(now()).getUTCFullYear();
    let films = [];
    try {
      films = (await source(language, year)).map(film).filter((f) => f && !(f.year && f.year < year - 1)).slice(0, MAX); // one with no year stays
    } catch { /* no films this time */ }
    if (films.length) {
      const full = hasGenres(films);
      // A list with genres is better than one without, but not for ever.
      if (full || !hasGenres(list) || Math.abs(now() - got) >= KEPT) { list = films; got = now(); savedLang = language; }
      at = full ? now() : now() - WEEK + DAY; // without IMDb's data, again in a day
      asked = language; dirty = true;
      await write();
    }
    asking = false;
  }

  return {
    get list() { return list; },
    async load() {
      if (unread) await (reading ??= read().finally(() => { reading = null; }));
      await write();
      const saved = list;
      if (!asking && (at === null || asked !== language || Math.abs(now() - at) > WEEK)) refresh();
      return saved;
    },
    wants: (who) => wantedIn(list, who),
    showing(ms) {
      const day = Math.floor(ms / GAME_DAY);
      return CINEMAS.map((cinema, c) => ({ cinema, shows: SHOWS.map((minute, s) => ({ minute, film: list[(day + c * (list.length === 3 ? 1 : SHOWS.length) + s) % list.length] ?? null })) }));
    },
  };
}
