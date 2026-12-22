// The city's calendar (no DOM, no GL), on the game's clock (clock.ms): 12 months of 30 days, day 0 the 1st of January, a
// Monday; the day changes at 0:00. Birthdays follow from the id alone.
import { hash } from "./citizens.mjs";
import { t } from "./kit/text.mjs";

export const DAY = 1_440_000, MONTH = 30, YEAR = 12 * MONTH;
const MONTHS = { es: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"] };
const SALT = 31;

const dayOf = (ms) => Math.floor(ms / DAY);
const ofYear = (day) => ((day % YEAR) + YEAR) % YEAR;
const yearDay = ({ day, month }) => (month - 1) * MONTH + day - 1;

export const dateOf = (ms) => ({ day: ofYear(dayOf(ms)) % MONTH + 1, month: Math.floor(ofYear(dayOf(ms)) / MONTH) + 1, year: Math.floor(dayOf(ms) / YEAR) });
export const sayDate = ({ day, month }, lang) => `${day}${t({ es: " de ", en: " " }, lang)}${t(MONTHS, lang)[month - 1]}`;
/** The day of the year (0 to 359) they were born: a number, so that asking makes no garbage. */
export const yearDayOf = (id, seed = 1) => hash(seed, id, SALT) % YEAR;
export const birthdayOf = (id, seed = 1) => { const d = yearDayOf(id, seed); return { day: d % MONTH + 1, month: Math.floor(d / MONTH) + 1 }; };
/** Days until the date comes round: 0 on the day. */
export const daysTo = (date, ms) => ofYear(yearDay(date) - dayOf(ms));
/** How many birthdays they have had after day 0 (on which identity's age is theirs, birthday or not). */
export const birthdaysSince0 = (id, ms) => Math.floor((dayOf(ms) - yearDayOf(id)) / YEAR) - Math.floor(-yearDayOf(id) / YEAR);
