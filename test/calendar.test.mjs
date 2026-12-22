import test from "node:test";
import assert from "node:assert/strict";
import { dateOf, sayDate, birthdayOf, yearDayOf, daysTo, birthdaysSince0 } from "../game/calendar.mjs";
import { createClock } from "../game/clock.mjs";

const DAY = 1_440_000;
const day = (n, minute = 0) => n * DAY + minute * 1000;

test("12 months of 30 days, the day changing at midnight", () => {
  for (const [ms, d, month, year] of [[0, 1, 1, 0], [day(1) - 1, 1, 1, 0], [day(1), 2, 1, 0], [day(29), 30, 1, 0], [day(30), 1, 2, 0], [day(92), 3, 4, 0], [day(359), 30, 12, 0], [day(360), 1, 1, 1], [day(725, 600), 6, 1, 2]])
    assert.deepEqual(dateOf(ms), { day: d, month, year }, `${ms}`);
});

test("dates are said in both languages", () => {
  assert.equal(sayDate({ day: 15, month: 3 }, "es"), "15 de marzo");
  assert.equal(sayDate({ day: 15, month: 3 }, "en"), "15 March");
  assert.equal(sayDate({ day: 1, month: 1 }, "es-CO"), "1 de enero");
  assert.equal(sayDate({ day: 30, month: 12 }, "en"), "30 December");
});

test("day 0 is Monday the 1st of January, as the clock says", () => {
  const clock = createClock({ storage: {}, start: 0 });
  assert.deepEqual([clock.weekday, sayDate(dateOf(clock.ms), "es")], [0, "1 de enero"]);
  clock.advance(day(74));
  assert.deepEqual([clock.weekdayName("es"), sayDate(dateOf(clock.ms), "es")], ["viernes", "15 de marzo"]);
});

test("everybody has one birthday, spread over the year", () => {
  assert.deepEqual([7, 9, 0].map((id) => birthdayOf(id)), [{ day: 16, month: 7 }, { day: 26, month: 11 }, { day: 8, month: 4 }]);
  assert.deepEqual([yearDayOf(7), yearDayOf(9)], [195, 325]);
  const count = new Array(360).fill(0);
  for (let id = 0; id < 36000; id++) count[yearDayOf(id)]++;
  assert.ok(Math.min(...count) > 60 && Math.max(...count) < 140, `${Math.min(...count)} ${Math.max(...count)}`);
});

test("days to a date, and birthdays gone by since day 0", () => {
  const date = birthdayOf(7); // day 195
  for (const [ms, left, passed] of [[day(0), 195, 0], [day(192), 3, 0], [day(195) - 1, 1, 0], [day(195), 0, 1], [day(196) - 1, 0, 1], [day(196), 359, 1], [day(555), 0, 2], [day(914), 1, 2]]) {
    assert.equal(daysTo(date, ms), left, `${ms}`);
    assert.equal(birthdaysSince0(7, ms), passed, `${ms}`);
  }
});

test("born on the 1st of January: the age identity gives on day 0, a year more on day 360", () => {
  for (const id of [581, 1625, 4369, 5196]) {
    assert.equal(yearDayOf(id), 0);
    assert.deepEqual([0, 1, 359, 360, 720].map((d) => birthdaysSince0(id, day(d))), [0, 0, 0, 1, 2], `${id}`);
    assert.equal(daysTo(birthdayOf(id), 0), 0, "and they do celebrate");
  }
});
