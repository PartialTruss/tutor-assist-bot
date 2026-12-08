import type { BirthdayHit } from "./birthdayRules.js";
import type { DailyEvents, Occasion } from "./types.js";

export interface DigestContent {
  shamsiLabel: string;
  gregorianLabel: string;
  weekdayLabel: string;
  todayBirthdays: BirthdayHit[];
  upcomingBirthdays: BirthdayHit[];
  headsUpDays: number;
  events: DailyEvents;
}

const EVENT_LIMIT = 12;

/** Returns null when a scheduled digest has nothing worth sending. */
export function formatDailyDigest(content: DigestContent, force: boolean): string | null {
  const birthdayCount = content.todayBirthdays.length + content.upcomingBirthdays.length;
  const eventCount =
    content.events.holidays.length +
    content.events.iranianOccasions.length +
    content.events.gregorianObservances.length;
  if (!force && birthdayCount === 0 && eventCount === 0) return null;

  const lines = [
    `🗓 ${content.weekdayLabel}`,
    `شمسی: ${content.shamsiLabel}`,
    `میلادی: ${content.gregorianLabel}`,
  ];

  lines.push(...section("🎂 Today's Student Birthdays", content.todayBirthdays.map(formatBirthday)));
  lines.push(
    ...section(
      content.headsUpDays === 1
        ? "⏳ Upcoming Birthdays (tomorrow)"
        : `⏳ Upcoming Birthdays (next ${content.headsUpDays} days)`,
      content.upcomingBirthdays.map(formatBirthday),
    ),
  );
  lines.push(...section("📅 Shamsi / Iranian Events", [
    ...content.events.holidays.map((occasion) => formatOccasion(occasion, true)),
    ...content.events.iranianOccasions.map((occasion) => formatOccasion(occasion, false)),
  ]));
  lines.push(
    ...section(
      "🌍 Gregorian / International Events",
      content.events.gregorianObservances.map((occasion) => formatOccasion(occasion, false)),
    ),
  );

  if (birthdayCount === 0 && eventCount === 0) {
    lines.push("", "No birthdays or listed events.");
  }
  return lines.join("\n");
}

function formatBirthday(hit: BirthdayHit): string {
  const when = hit.inDays === 0 ? "today" : hit.inDays === 1 ? "tomorrow" : `in ${hit.inDays} days`;
  const calendar = hit.birthday.calendar === "shamsi" ? "Shamsi" : "Gregorian";
  const stored = `${calendar} ${String(hit.birthday.month).padStart(2, "0")}-${String(hit.birthday.day).padStart(2, "0")}`;
  const age = hit.age === undefined ? "" : ` — age ${hit.age}`;
  const notes = hit.birthday.notes ? ` — ${hit.birthday.notes}` : "";
  const lead = hit.inDays === 0 ? stored : `${when} — ${stored}`;
  return `• ${hit.birthday.studentName} — ${lead} — ${hit.shamsiLabel} · ${hit.gregorianLabel}${age}${notes}`;
}

function formatOccasion(occasion: Occasion, official: boolean): string {
  const star = occasion.highlighted ? "⭐ " : "";
  const mark = official ? "🎉 " : "• ";
  return `${star}${mark}${occasion.title}`;
}

function section(title: string, rows: string[]): string[] {
  if (rows.length === 0) return [];
  const visible = rows.slice(0, EVENT_LIMIT);
  const extra = rows.length - visible.length;
  const lines = ["", title, ...visible];
  if (extra > 0) lines.push(`… and ${extra} more`);
  return lines;
}
