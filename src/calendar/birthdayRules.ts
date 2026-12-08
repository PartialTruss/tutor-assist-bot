import type { StudentBirthday, YearMonthDay } from "./types.js";
import {
  formatGregorian,
  formatShamsi,
  isGregorianLeapYear,
  shamsiDaysInMonth,
  shamsiFromNoon,
} from "./dates.js";

export interface CalendarStamp {
  noonUtc: Date;
  gregorian: YearMonthDay;
  shamsi: YearMonthDay;
}

export interface BirthdayHit {
  birthday: StudentBirthday;
  inDays: number;
  occurrenceYear: number;
  age?: number;
  shamsiLabel: string;
  gregorianLabel: string;
}

const LOOKAHEAD_YEARS = 8;

export function validateBirthdayParts(
  calendar: StudentBirthday["calendar"],
  month: number,
  day: number,
  year?: number,
): string | null {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return "Month must be from 1 to 12.";
  }
  if (!Number.isInteger(day) || day < 1) return "Day is not valid for that month.";

  if (calendar === "shamsi") {
    const max = year === undefined ? (month <= 6 ? 31 : 30) : shamsiDaysInMonth(year, month);
    if (day > max) {
      return year === undefined
        ? "That Shamsi month does not have that many days."
        : `Shamsi ${year} month ${month} has ${max} days.`;
    }
    if (year !== undefined && (year < 1300 || year > 1500)) {
      return "Shamsi birth year must be between 1300 and 1500.";
    }
    return null;
  }

  const max = gregorianMonthLength(month, year);
  if (day > max) {
    return year === undefined
      ? "That Gregorian month does not have that many days."
      : `Gregorian ${year}-${pad2(month)} has ${max} days.`;
  }
  if (year !== undefined && (year < 1900 || year > 2100)) {
    return "Gregorian birth year must be between 1900 and 2100.";
  }
  return null;
}

export function birthdaysOn(records: StudentBirthday[], stamp: CalendarStamp): BirthdayHit[] {
  return occurringWithin(records, stamp, 0, 0);
}

export function upcomingBirthdays(
  records: StudentBirthday[],
  stamp: CalendarStamp,
  daysAhead: number,
): BirthdayHit[] {
  if (daysAhead < 1) return [];
  return occurringWithin(records, stamp, 1, daysAhead);
}

export function nextBirthdayHit(birthday: StudentBirthday, stamp: CalendarStamp): BirthdayHit | null {
  const hits = occurringWithin([birthday], stamp, 0, LOOKAHEAD_YEARS * 366);
  return hits[0] ?? null;
}

function occurringWithin(
  records: StudentBirthday[],
  stamp: CalendarStamp,
  fromDay: number,
  toDay: number,
): BirthdayHit[] {
  const hits: BirthdayHit[] = [];
  for (const birthday of records) {
    for (let offset = fromDay; offset <= toDay; offset += 1) {
      const target = shiftStamp(stamp, offset);
      if (!occursOn(birthday, target)) continue;
      const occurrenceYear = birthday.calendar === "shamsi" ? target.shamsi.year : target.gregorian.year;
      hits.push({
        birthday,
        inDays: offset,
        occurrenceYear,
        age: ageOn(birthday.birthYear, occurrenceYear),
        shamsiLabel: formatShamsi(target.shamsi),
        gregorianLabel: formatGregorian(target.gregorian),
      });
      break;
    }
  }
  return hits.sort((a, b) => a.inDays - b.inDays || a.birthday.studentName.localeCompare(b.birthday.studentName));
}

export function occursOn(birthday: StudentBirthday, stamp: CalendarStamp): boolean {
  const parts = birthday.calendar === "shamsi" ? stamp.shamsi : stamp.gregorian;
  return birthday.month === parts.month && birthday.day === parts.day;
}

function shiftStamp(stamp: CalendarStamp, days: number): CalendarStamp {
  if (days === 0) return stamp;
  const noonUtc = new Date(stamp.noonUtc.getTime() + days * 24 * 60 * 60 * 1000);
  return {
    noonUtc,
    gregorian: {
      year: noonUtc.getUTCFullYear(),
      month: noonUtc.getUTCMonth() + 1,
      day: noonUtc.getUTCDate(),
    },
    shamsi: shamsiFromNoon(noonUtc),
  };
}

export function stampFromNoon(noonUtc: Date): CalendarStamp {
  return {
    noonUtc,
    gregorian: {
      year: noonUtc.getUTCFullYear(),
      month: noonUtc.getUTCMonth() + 1,
      day: noonUtc.getUTCDate(),
    },
    shamsi: shamsiFromNoon(noonUtc),
  };
}

function ageOn(birthYear: number | undefined, occurrenceYear: number): number | undefined {
  if (birthYear === undefined) return undefined;
  const age = occurrenceYear - birthYear;
  if (age < 0 || age > 120) return undefined;
  return age;
}

function gregorianMonthLength(month: number, year: number | undefined): number {
  if (month === 2) {
    if (year === undefined || isGregorianLeapYear(year)) return 29;
    return 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

/** Next real occurrence on or after `stamp`, skipping leap days that do not exist. */
export function nextOccurrenceNoon(birthday: StudentBirthday, stamp: CalendarStamp): Date | null {
  const hit = nextBirthdayHit(birthday, stamp);
  if (!hit) return null;
  return new Date(stamp.noonUtc.getTime() + hit.inDays * 24 * 60 * 60 * 1000);
}

