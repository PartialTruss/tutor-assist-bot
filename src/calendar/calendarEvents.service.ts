import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { env } from "../config/env.js";
import {
  gregorianDayOfYear,
  gregorianFromNoon,
  hijriFromNoon,
  persianWeekday,
  shamsiDaysInMonth,
  shamsiFromNoon,
} from "./dates.js";
import { isHighlighted, isIgnored } from "./eventFilters.js";
import { localGregorianObservances } from "./gregorianObservances.js";
import type { DailyEvents, Occasion, YearMonthDay } from "./types.js";

const HOLIDAY_API = "https://holidayapi.ir/jalali";
const EVENTS_URL = "https://raw.githubusercontent.com/persian-calendar/events/main/events.json";
const CALENDARIFIC_URL = "https://calendarific.com/api/v2/holidays";
const FETCH_TIMEOUT_MS = 8_000;
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const CACHE_DIR = path.resolve(process.cwd(), "data", "cache");

interface HolidayApiEvent {
  description: string;
  is_holiday: boolean;
}

interface RawOccasion {
  holiday: boolean;
  month?: number;
  day?: number;
  type: string;
  title: string;
  calendar: string;
  rule: string;
  nth?: number;
  weekday?: number;
  year?: number;
}

interface CalendarificHoliday {
  name: string;
  primary_type?: string;
  type?: string[];
  date?: { iso?: string; datetime?: { year?: number; month?: number; day?: number } };
}

interface CacheEnvelope<T> {
  fetchedAt: string;
  payload: T;
}

const holidayMemory = new Map<string, { at: number; events: DailyEvents }>();
let persianEvents: RawOccasion[] | null = null;
let persianEventsAt = 0;

export async function eventsForNoon(noonUtc: Date): Promise<DailyEvents> {
  const shamsi = shamsiFromNoon(noonUtc);
  const gregorian = gregorianFromNoon(noonUtc);
  const key = `${shamsi.year}-${shamsi.month}-${shamsi.day}`;
  const cached = holidayMemory.get(key);
  if (cached && Date.now() - cached.at < 24 * 60 * 60 * 1000) return cached.events;

  const iranian = await iranianEventsFor(shamsi, noonUtc);
  const gregorianObservances = await gregorianEventsFor(gregorian);
  const events: DailyEvents = {
    holidays: iranian.holidays,
    iranianOccasions: iranian.iranianOccasions,
    gregorianObservances,
  };
  holidayMemory.set(key, { at: Date.now(), events });
  return events;
}

async function iranianEventsFor(
  shamsi: YearMonthDay,
  noonUtc: Date,
): Promise<Pick<DailyEvents, "holidays" | "iranianOccasions">> {
  try {
    const live = await fetchHolidayApi(shamsi);
    if (live) return splitOccasions(live);
  } catch (error) {
    console.error("[calendar] holidayapi.ir failed:", error instanceof Error ? error.message : error);
  }

  try {
    const fallback = await loadPersianEvents();
    return splitOccasions(matchFallback(fallback, noonUtc));
  } catch (error) {
    console.error("[calendar] Persian events fallback failed:", error instanceof Error ? error.message : error);
    return { holidays: [], iranianOccasions: [] };
  }
}

async function fetchHolidayApi(shamsi: YearMonthDay): Promise<HolidayApiEvent[] | null> {
  const url = `${HOLIDAY_API}/${shamsi.year}/${shamsi.month}/${shamsi.day}`;
  const payload = await fetchJson(url);
  if (!payload || typeof payload !== "object" || !Array.isArray((payload as { events?: unknown }).events)) {
    return null;
  }
  const events: HolidayApiEvent[] = [];
  for (const entry of (payload as { events: unknown[] }).events) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as { description?: unknown; is_holiday?: unknown };
    if (typeof record.description !== "string" || !record.description.trim()) continue;
    events.push({
      description: record.description.trim(),
      is_holiday: record.is_holiday === true,
    });
  }
  return events;
}

async function gregorianEventsFor(gregorian: YearMonthDay): Promise<Occasion[]> {
  const local = localGregorianObservances(gregorian);
  if (!env.calendar.calendarificApiKey) return finish(local, false);

  try {
    const remote = await loadCalendarific(gregorian.year);
    const names = remote.filter((holiday) => sameGregorianDay(holiday, gregorian)).map((holiday) => holiday.name);
    return finish([...local, ...names], false);
  } catch (error) {
    console.error("[calendar] Calendarific failed:", error instanceof Error ? error.message : error);
    return finish(local, false);
  }
}

async function loadCalendarific(year: number): Promise<CalendarificHoliday[]> {
  const country = env.calendar.gregorianCountry;
  const file = path.join(CACHE_DIR, `calendarific-${country}-${year}.json`);
  const cached = await readCache<CalendarificHoliday[]>(file);
  if (cached && Date.now() - Date.parse(cached.fetchedAt) < CACHE_TTL_MS) return cached.payload;

  try {
    const url = new URL(CALENDARIFIC_URL);
    url.searchParams.set("api_key", env.calendar.calendarificApiKey);
    url.searchParams.set("country", country);
    url.searchParams.set("year", String(year));
    url.searchParams.set("type", "national,observance");
    const payload = await fetchJson(url.toString());
    const holidays = parseCalendarific(payload);
    await writeCache(file, holidays);
    return holidays;
  } catch (error) {
    if (cached) {
      console.error("[calendar] Using stale Calendarific cache:", error instanceof Error ? error.message : error);
      return cached.payload;
    }
    throw error;
  }
}

function parseCalendarific(payload: unknown): CalendarificHoliday[] {
  if (!payload || typeof payload !== "object") return [];
  const meta = (payload as { meta?: { code?: unknown } }).meta;
  if (meta && meta.code !== 200) {
    throw new Error(`Calendarific status ${String(meta.code)}`);
  }
  const holidays = (payload as { response?: { holidays?: unknown } }).response?.holidays;
  if (!Array.isArray(holidays)) return [];
  const parsed: CalendarificHoliday[] = [];
  for (const entry of holidays) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as CalendarificHoliday;
    if (typeof record.name !== "string") continue;
    parsed.push(record);
  }
  return parsed;
}

function sameGregorianDay(holiday: CalendarificHoliday, day: YearMonthDay): boolean {
  const stamp = holiday.date?.datetime;
  return stamp?.year === day.year && stamp.month === day.month && stamp.day === day.day;
}

async function loadPersianEvents(): Promise<RawOccasion[]> {
  if (persianEvents && Date.now() - persianEventsAt < CACHE_TTL_MS) return persianEvents;
  const file = path.join(CACHE_DIR, "persian-events.json");
  const cached = await readCache<RawOccasion[]>(file);
  if (cached && Date.now() - Date.parse(cached.fetchedAt) < CACHE_TTL_MS) {
    persianEvents = cached.payload;
    persianEventsAt = Date.parse(cached.fetchedAt);
    return cached.payload;
  }

  try {
    const payload = await fetchJson(EVENTS_URL);
    const events = parsePersianEvents(payload);
    await writeCache(file, events);
    persianEvents = events;
    persianEventsAt = Date.now();
    return events;
  } catch (error) {
    if (cached) {
      console.error("[calendar] Using stale Persian events cache:", error instanceof Error ? error.message : error);
      persianEvents = cached.payload;
      persianEventsAt = Date.parse(cached.fetchedAt);
      return cached.payload;
    }
    throw error;
  }
}

function parsePersianEvents(payload: unknown): RawOccasion[] {
  const data = payload && typeof payload === "object" ? (payload as { data?: unknown }).data : undefined;
  if (!Array.isArray(data)) return [];
  const events: RawOccasion[] = [];
  for (const entry of data) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Partial<RawOccasion>;
    if (typeof record.title !== "string" || typeof record.calendar !== "string") continue;
    if (typeof record.rule !== "string" || typeof record.type !== "string") continue;
    events.push({
      holiday: record.holiday === true,
      month: typeof record.month === "number" ? record.month : undefined,
      day: typeof record.day === "number" ? record.day : undefined,
      type: record.type,
      title: record.title,
      calendar: record.calendar,
      rule: record.rule,
      nth: typeof record.nth === "number" ? record.nth : undefined,
      weekday: typeof record.weekday === "number" ? record.weekday : undefined,
      year: typeof record.year === "number" ? record.year : undefined,
    });
  }
  return events;
}

function matchFallback(events: RawOccasion[], noonUtc: Date): HolidayApiEvent[] {
  const shamsi = shamsiFromNoon(noonUtc);
  const gregorian = gregorianFromNoon(noonUtc);
  const hijri = hijriFromNoon(noonUtc);
  const tomorrowHijri = hijriFromNoon(new Date(noonUtc.getTime() + 24 * 60 * 60 * 1000));
  const weekLaterHijri = hijriFromNoon(new Date(noonUtc.getTime() + 7 * 24 * 60 * 60 * 1000));
  const weekday = persianWeekday(noonUtc);
  const matched: HolidayApiEvent[] = [];

  for (const event of events) {
    if (event.type !== "Iran") continue;
    if (event.calendar !== "Persian" && event.calendar !== "Hijri") continue;
    const parts = event.calendar === "Persian" ? shamsi : hijri;
    if (!parts || !ruleMatches(event, parts, weekday, shamsiDaysInMonth(shamsi.year, shamsi.month), hijriMonthEnded(hijri, tomorrowHijri), hijriMonthEnded(hijri, weekLaterHijri), gregorian)) {
      continue;
    }
    matched.push({ description: event.title, is_holiday: event.holiday });
  }
  return matched;
}

function ruleMatches(
  event: RawOccasion,
  parts: YearMonthDay,
  weekday: number,
  shamsiLength: number,
  hijriEnded: boolean,
  hijriWeekLaterEnded: boolean,
  gregorian: YearMonthDay,
): boolean {
  if (event.rule === "simple") {
    return event.month === parts.month && event.day === parts.day;
  }
  if (event.rule === "single event") {
    return event.year === parts.year && event.month === parts.month && event.day === parts.day;
  }
  if (event.rule === "nth weekday of month" && event.nth && event.weekday !== undefined && event.month === parts.month) {
    const nth = Math.floor((parts.day - 1) / 7) + 1;
    return weekday === event.weekday && nth === event.nth;
  }
  if (event.rule === "last weekday of month" && event.weekday !== undefined && event.month === parts.month) {
    if (weekday !== event.weekday) return false;
    if (event.calendar === "Hijri") return hijriWeekLaterEnded;
    return parts.day + 7 > shamsiLength;
  }
  if (event.rule === "end of month") {
    if (event.month !== parts.month) return false;
    return event.calendar === "Hijri" ? hijriEnded : parts.day === shamsiLength;
  }
  if (event.rule === "nth day from" && event.month === 1 && event.day === 1 && event.nth) {
    return gregorianDayOfYear(gregorian) === event.nth;
  }
  return false;
}

function hijriMonthEnded(today: YearMonthDay | null, tomorrow: YearMonthDay | null): boolean {
  if (!today || !tomorrow) return false;
  return today.month !== tomorrow.month || today.year !== tomorrow.year;
}

function splitOccasions(events: HolidayApiEvent[]): Pick<DailyEvents, "holidays" | "iranianOccasions"> {
  const holidays = finish(events.filter((event) => event.is_holiday).map((event) => event.description), true);
  const iranianOccasions = finish(
    events.filter((event) => !event.is_holiday).map((event) => event.description),
    false,
  );
  return { holidays, iranianOccasions };
}

function finish(titles: string[], holiday: boolean): Occasion[] {
  const seen = new Set<string>();
  const occasions: Occasion[] = [];
  for (const title of titles) {
    const trimmed = title.trim();
    if (!trimmed || seen.has(trimmed) || isIgnored(trimmed)) continue;
    seen.add(trimmed);
    occasions.push({ title: trimmed, holiday, highlighted: isHighlighted(trimmed) });
  }
  return occasions;
}

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
  return (await response.json()) as unknown;
}

async function readCache<T>(file: string): Promise<CacheEnvelope<T> | null> {
  try {
    const raw = await readFile(file, "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const envelope = parsed as Partial<CacheEnvelope<T>>;
    if (typeof envelope.fetchedAt !== "string" || !Number.isFinite(Date.parse(envelope.fetchedAt))) return null;
    if (envelope.payload === undefined) return null;
    return { fetchedAt: envelope.fetchedAt, payload: envelope.payload };
  } catch {
    return null;
  }
}

async function writeCache<T>(file: string, payload: T): Promise<void> {
  const envelope: CacheEnvelope<T> = { fetchedAt: new Date().toISOString(), payload };
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(envelope)}\n`, "utf8");
}
