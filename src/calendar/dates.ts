import { getDate, getDaysInMonth, getMonth, getYear, parse } from "date-fns-jalali";
import { zonedParts } from "../time.js";
import type { YearMonthDay } from "./types.js";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Gregorian calendar date at 12:00 UTC, so Shamsi conversion does not depend on the host zone. */
export function gregorianNoonUtc(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
}

export function gregorianYmdInTimeZone(timeZone: string, now = new Date()): YearMonthDay {
  const parts = zonedParts(now, timeZone);
  return { year: parts.year, month: parts.month, day: parts.day };
}

export function todayNoon(timeZone: string, now = new Date()): Date {
  const today = gregorianYmdInTimeZone(timeZone, now);
  return gregorianNoonUtc(today.year, today.month, today.day);
}

export function addGregorianDays(noonUtc: Date, days: number): Date {
  return new Date(noonUtc.getTime() + days * DAY_MS);
}

export function gregorianFromNoon(noonUtc: Date): YearMonthDay {
  return {
    year: noonUtc.getUTCFullYear(),
    month: noonUtc.getUTCMonth() + 1,
    day: noonUtc.getUTCDate(),
  };
}

export function shamsiFromNoon(noonUtc: Date): YearMonthDay {
  return {
    year: getYear(noonUtc),
    month: getMonth(noonUtc) + 1,
    day: getDate(noonUtc),
  };
}

export function shamsiDaysInMonth(year: number, month: number): number {
  const probe = parseShamsi(year, month, 1);
  if (!probe) return month <= 6 ? 31 : month <= 11 ? 30 : 29;
  return getDaysInMonth(probe);
}

/** Gregorian noon of a Shamsi date, or null when that Shamsi day does not exist. */
export function parseShamsi(year: number, month: number, day: number): Date | null {
  const parsed = parse(
    `${year}-${pad(month)}-${pad(day)}`,
    "yyyy-MM-dd",
    new Date(),
  );
  if (Number.isNaN(parsed.getTime())) return null;
  if (getYear(parsed) !== year || getMonth(parsed) + 1 !== month || getDate(parsed) !== day) {
    return null;
  }
  return gregorianNoonUtc(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate());
}

export function formatShamsi(parts: YearMonthDay, withYear = true): string {
  const month = pad(parts.month);
  const day = pad(parts.day);
  return withYear ? `${parts.year}/${month}/${day}` : `${month}-${day}`;
}

export function formatGregorian(parts: YearMonthDay, withYear = true): string {
  const month = pad(parts.month);
  const day = pad(parts.day);
  return withYear ? `${parts.year}-${month}-${day}` : `${month}-${day}`;
}

export function hijriFromNoon(noonUtc: Date): YearMonthDay | null {
  try {
    const parts = new Intl.DateTimeFormat("en-US-u-ca-islamic-umalqura", {
      timeZone: "UTC",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    }).formatToParts(noonUtc);
    const year = numberPart(parts, "year");
    const month = numberPart(parts, "month");
    const day = numberPart(parts, "day");
    if (!year || !month || !day) return null;
    return { year, month, day };
  } catch {
    return null;
  }
}

/** Saturday = 0 … Friday = 6, matching the Persian events dataset. */
export function persianWeekday(noonUtc: Date): number {
  return (noonUtc.getUTCDay() + 1) % 7;
}

export function gregorianDayOfYear(parts: YearMonthDay): number {
  const start = Date.UTC(parts.year, 0, 1);
  const current = Date.UTC(parts.year, parts.month - 1, parts.day);
  return Math.floor((current - start) / DAY_MS) + 1;
}

export function isGregorianLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function numberPart(parts: Intl.DateTimeFormatPart[], type: string): number | null {
  const value = parts.find((part) => part.type === type)?.value;
  if (!value) return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) ? parsed : null;
}
