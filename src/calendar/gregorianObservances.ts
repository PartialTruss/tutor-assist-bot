import type { YearMonthDay } from "./types.js";

/** Fixed and floating international days used when Calendarific is not configured. */
export function localGregorianObservances(gregorian: YearMonthDay): string[] {
  const names: string[] = [];
  if (gregorian.month === 1 && gregorian.day === 1) names.push("New Year's Day");
  if (gregorian.month === 2 && gregorian.day === 14) names.push("Valentine's Day");
  const mothersDay = nthWeekdayOfMonth(gregorian.year, 5, 0, 2);
  if (mothersDay.month === gregorian.month && mothersDay.day === gregorian.day) {
    names.push("International Mother's Day");
  }
  const fathersDay = nthWeekdayOfMonth(gregorian.year, 6, 0, 3);
  if (fathersDay.month === gregorian.month && fathersDay.day === gregorian.day) {
    names.push("International Father's Day");
  }
  return names;
}

/** weekday: 0 Sunday … 6 Saturday. */
export function nthWeekdayOfMonth(
  year: number,
  month: number,
  weekday: number,
  nth: number,
): YearMonthDay {
  const firstDow = new Date(Date.UTC(year, month - 1, 1, 12)).getUTCDay();
  const day = 1 + ((weekday - firstDow + 7) % 7) + (nth - 1) * 7;
  return { year, month, day };
}
