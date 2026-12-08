import type { Api } from "grammy";
import cron, { type ScheduledTask } from "node-cron";
import { env } from "../config/env.js";
import { sendToOwner } from "../notify.js";
import { listBirthdays } from "../state/birthdays.js";
import { birthdaysOn, stampFromNoon, upcomingBirthdays } from "./birthdayRules.js";
import { eventsForNoon } from "./calendarEvents.service.js";
import { addGregorianDays, formatGregorian, formatShamsi, todayNoon } from "./dates.js";
import { formatDailyDigest } from "./digest.js";
import type { DailyEvents } from "./types.js";

export async function buildDailyDigest(now = new Date(), dayOffset = 0, force = false): Promise<string | null> {
  const timeZone = env.calendar.timezone;
  const noon = addGregorianDays(todayNoon(timeZone, now), dayOffset);
  const stamp = stampFromNoon(noon);
  const records = listBirthdays();
  let events: DailyEvents = { holidays: [], iranianOccasions: [], gregorianObservances: [] };
  try {
    events = await eventsForNoon(noon);
  } catch (error) {
    console.error("[calendar] Event lookup failed:", error instanceof Error ? error.message : error);
  }

  return formatDailyDigest(
    {
      shamsiLabel: formatShamsi(stamp.shamsi),
      gregorianLabel: formatGregorian(stamp.gregorian),
      weekdayLabel: new Intl.DateTimeFormat("en-GB", {
        timeZone,
        weekday: "long",
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(noon),
      todayBirthdays: birthdaysOn(records, stamp),
      upcomingBirthdays: upcomingBirthdays(records, stamp, env.calendar.headsUpDays),
      headsUpDays: env.calendar.headsUpDays,
      events,
    },
    force,
  );
}

export async function sendDailyDigest(api: Api, now = new Date()): Promise<void> {
  const text = await buildDailyDigest(now, 0, env.calendar.alwaysSend);
  if (!text) {
    console.log("[calendar] Morning digest has nothing to send.");
    return;
  }
  await sendToOwner(api, text);
  console.log("[calendar] Morning digest sent.");
}

export function startDailyReminders(api: Api): ScheduledTask {
  const expression = env.calendar.digestCron;
  const timezone = env.calendar.timezone;
  if (!cron.validate(expression)) {
    throw new Error(`Invalid CALENDAR_DIGEST_CRON: "${expression}"`);
  }
  const task = cron.schedule(
    expression,
    () => {
      void sendDailyDigest(api).catch((error: unknown) => {
        console.error("[calendar] Morning digest failed:", error);
      });
    },
    { timezone },
  );
  console.log(`[calendar] Morning digest at "${expression}" (${timezone})`);
  return task;
}
