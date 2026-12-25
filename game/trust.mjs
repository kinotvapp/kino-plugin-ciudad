// How well somebody knows Kino, and so what they will tell him (no DOM, no GL). Computed from what memory.mjs holds; nothing is stored.
import { DAY } from "./memory.mjs";

export const STRANGER = 0, KNOWN = 1, TRUSTED = 2, FRIEND = 3;

// Not the shy of a fight (nerve), who are half the city.
const OPEN = ["talkative", "fond of gossip"], CLOSED = ["quiet", "wary", "serious"];
export function reserveOf(who) {
  const has = (list) => !!who.traits?.some((t) => list.includes(t.en));
  const open = has(OPEN), reserved = has(CLOSED);
  return open === reserved ? "usual" : open ? "open" : "reserved";
}

// Of each: the good answers that make them known, then the days of talk that make them known, trusted and a friend.
const STAGES = { usual: [2, 1, 3, 5], open: [1, 1, 2, 4], reserved: [Infinity, 2, 4, 7] };

// It knows nothing of anger: that is talk.mjs's. answers: the good ones of the conversation going on.
export function trustOf(who, { memory, ms, answers = 0 }) {
  const talked = memory?.records(who.id).find((e) => e.what === "talked" && e.by === "kino");
  const n = talked?.n ?? 0, days = talked && Math.floor(talked.at / DAY) === Math.floor(ms / DAY) ? n : n + 1; // today counts
  const [good, known, trusted, friend] = STAGES[reserveOf(who)];
  if (days >= friend) return FRIEND;
  if (days >= trusted) return TRUSTED;
  return (n >= 1 && days >= known) || answers >= good ? KNOWN : STRANGER;
}

export const NEEDS = Object.fromEntries([
  "errand visit barrio hit robbed run_over stole_car car bad_ride fight bumped won good_ride saw_fight saw_robbery spouse_by_kino others_fight saw_accident arrested bribed took_bribe accident cheer prices film cinema food hunger animal colour tv birthday_today time rain",
  "like trait pet nopet job study seeking retired homemaker neighbour drowned payday broke hobby birthday",
  "spouse alone children grown grand family home tenants gossip spouse_hurt low money oddjobs birthday_mate",
  "story worry wish fought loss",
].flatMap((keys, stage) => keys.split(" ").map((key) => [key, stage])));

export const PRIVATE = new Set("like pet nopet job study seeking retired homemaker neighbour hobby birthday spouse alone children grown grand family home low money oddjobs story worry wish".split(" "));
