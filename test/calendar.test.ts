import assert from "node:assert/strict";
import {
  birthdaysOn,
  nextBirthdayHit,
  occursOn,
  stampFromNoon,
  upcomingBirthdays,
  validateBirthdayParts,
} from "../src/calendar/birthdayRules.ts";
import { gregorianNoonUtc, parseShamsi, shamsiFromNoon } from "../src/calendar/dates.ts";
import { formatDailyDigest } from "../src/calendar/digest.ts";
import { isHighlighted, isIgnored } from "../src/calendar/eventFilters.ts";
import { localGregorianObservances, nthWeekdayOfMonth } from "../src/calendar/gregorianObservances.ts";
import type { StudentBirthday } from "../src/calendar/types.ts";

function birthday(overrides: Partial<StudentBirthday> & Pick<StudentBirthday, "calendar" | "month" | "day">): StudentBirthday {
  return {
    id: "test",
    studentName: "Sara",
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    ...overrides,
  };
}

const esfand30 = parseShamsi(1403, 12, 30);
assert(esfand30, "1403 Esfand 30 should exist");
assert.equal(shamsiFromNoon(esfand30).day, 30);
assert.equal(shamsiFromNoon(esfand30).month, 12);
assert.equal(validateBirthdayParts("shamsi", 12, 30, 1403), null);
assert.notEqual(validateBirthdayParts("shamsi", 12, 30, 1404), null);
assert.equal(validateBirthdayParts("shamsi", 12, 30), null);
assert.equal(validateBirthdayParts("shamsi", 1, 31), null);
assert.notEqual(validateBirthdayParts("shamsi", 7, 31), null);
assert.equal(parseShamsi(1404, 12, 30), null);

const sara = birthday({ calendar: "shamsi", month: 12, day: 30, birthYear: 1393, studentName: "Sara" });
const leapStamp = stampFromNoon(esfand30);
assert.equal(occursOn(sara, leapStamp), true);
const todayHits = birthdaysOn([sara], leapStamp);
assert.equal(todayHits.length, 1);
assert.equal(todayHits[0]?.age, 10);

const esfand29 = parseShamsi(1404, 12, 29);
assert(esfand29, "1404 Esfand 29 should exist");
assert.equal(occursOn(sara, stampFromNoon(esfand29)), false);

const dayBefore = stampFromNoon(new Date(esfand30.getTime() - 24 * 60 * 60 * 1000));
const upcoming = upcomingBirthdays([sara], dayBefore, 1);
assert.equal(upcoming.length, 1);
assert.equal(upcoming[0]?.inDays, 1);
assert.equal(upcoming[0]?.shamsiLabel, "1403/12/30");

const feb29 = gregorianNoonUtc(2024, 2, 29);
const adam = birthday({
  calendar: "gregorian",
  month: 2,
  day: 29,
  birthYear: 2012,
  studentName: "Adam",
});
assert.equal(validateBirthdayParts("gregorian", 2, 29, 2024), null);
assert.notEqual(validateBirthdayParts("gregorian", 2, 29, 2025), null);
assert.equal(validateBirthdayParts("gregorian", 2, 29), null);
assert.equal(occursOn(adam, stampFromNoon(feb29)), true);
assert.equal(occursOn(adam, stampFromNoon(gregorianNoonUtc(2025, 2, 28))), false);
const nextLeap = nextBirthdayHit(adam, stampFromNoon(gregorianNoonUtc(2025, 3, 1)));
assert.equal(nextLeap?.gregorianLabel, "2028-02-29");
assert.equal(nextLeap?.age, 16);

const mothersDay = nthWeekdayOfMonth(2026, 5, 0, 2);
assert.equal(new Date(Date.UTC(mothersDay.year, mothersDay.month - 1, mothersDay.day, 12)).getUTCDay(), 0);
assert.ok(mothersDay.day >= 8 && mothersDay.day <= 14);
assert.ok(localGregorianObservances(mothersDay).includes("International Mother's Day"));

const fathersDay = nthWeekdayOfMonth(2026, 6, 0, 3);
assert.equal(new Date(Date.UTC(fathersDay.year, fathersDay.month - 1, fathersDay.day, 12)).getUTCDay(), 0);
assert.ok(fathersDay.day >= 15 && fathersDay.day <= 21);
assert.ok(localGregorianObservances(fathersDay).includes("International Father's Day"));
assert.ok(localGregorianObservances({ year: 2026, month: 2, day: 14 }).includes("Valentine's Day"));
assert.ok(localGregorianObservances({ year: 2026, month: 1, day: 1 }).includes("New Year's Day"));
assert.equal(localGregorianObservances({ year: 2026, month: 3, day: 2 }).length, 0);

assert.equal(isIgnored("زادروز داریوش مهرجویی"), true);
assert.equal(isIgnored("روز مادر"), false);
assert.equal(isHighlighted("روز پزشک"), true);

const digest = formatDailyDigest(
  {
    shamsiLabel: "1403/12/30",
    gregorianLabel: "2025-03-20",
    weekdayLabel: "Thursday 20 Mar 2025",
    todayBirthdays: todayHits,
    upcomingBirthdays: [],
    headsUpDays: 1,
    events: {
      holidays: [{ title: "روز جمهوری اسلامی ایران", holiday: true, highlighted: false }],
      iranianOccasions: [{ title: "روز پزشک", holiday: false, highlighted: true }],
      gregorianObservances: [{ title: "Valentine's Day", holiday: false, highlighted: true }],
    },
  },
  false,
);
assert.ok(digest);
assert.match(digest, /🎂 Today's Student Birthdays/);
assert.match(digest, /Sara — Shamsi 12-30/);
assert.match(digest, /age 10/);
assert.match(digest, /🎉 روز جمهوری اسلامی ایران/);
assert.match(digest, /⭐ • روز پزشک/);
assert.match(digest, /🌍 Gregorian \/ International Events/);
assert.doesNotMatch(digest, /⏳ Upcoming Birthdays/);

const quiet = formatDailyDigest(
  {
    shamsiLabel: "1404/01/02",
    gregorianLabel: "2025-03-22",
    weekdayLabel: "Saturday 22 Mar 2025",
    todayBirthdays: [],
    upcomingBirthdays: [],
    headsUpDays: 1,
    events: { holidays: [], iranianOccasions: [], gregorianObservances: [] },
  },
  false,
);
assert.equal(quiet, null);

const forced = formatDailyDigest(
  {
    shamsiLabel: "1404/01/02",
    gregorianLabel: "2025-03-22",
    weekdayLabel: "Saturday 22 Mar 2025",
    todayBirthdays: [],
    upcomingBirthdays: [],
    headsUpDays: 1,
    events: { holidays: [], iranianOccasions: [], gregorianObservances: [] },
  },
  true,
);
assert.match(forced ?? "", /No birthdays or listed events/);

console.log("calendar tests ok");
