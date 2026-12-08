import type { Bot, Context } from "grammy";
import { nextBirthdayHit, stampFromNoon, validateBirthdayParts } from "../calendar/birthdayRules.js";
import { buildDailyDigest } from "../calendar/dailyReminders.job.js";
import { todayNoon } from "../calendar/dates.js";
import type { StudentBirthday } from "../calendar/types.js";
import { env } from "../config/env.js";
import { createBirthday, deleteBirthday, listBirthdays } from "../state/birthdays.js";

const USAGE = [
  "Usage: /addbday <name> <shamsi|gregorian> <MM-DD or YYYY-MM-DD>",
  "Example: /addbday Sara shamsi 12-30",
  "Example: /addbday Sara shamsi 1395-12-30",
  "Example: /addbday Adam gregorian 05-02",
].join("\n");

export function registerBirthdays(bot: Bot): void {
  bot.command("addbday", async (ctx) => {
    try {
      await addBirthday(ctx, ctx.match.trim());
    } catch (error) {
      console.error("[birthday] add failed:", error);
      await ctx.reply("Could not save that birthday. Try again.");
    }
  });

  bot.command("bdays", async (ctx) => {
    try {
      await ctx.reply(listBirthdayMessage());
    } catch (error) {
      console.error("[birthday] list failed:", error);
      await ctx.reply("Could not read birthdays.");
    }
  });

  bot.command("delbday", async (ctx) => {
    try {
      await deleteBirthdayCommand(ctx, ctx.match.trim());
    } catch (error) {
      console.error("[birthday] delete failed:", error);
      await ctx.reply("Could not delete that birthday.");
    }
  });

  bot.command("events", async (ctx) => {
    const which = ctx.match.trim().toLowerCase();
    if (which && which !== "today" && which !== "tomorrow") {
      await ctx.reply("Usage: /events [today|tomorrow]");
      return;
    }
    try {
      const text = await buildDailyDigest(new Date(), which === "tomorrow" ? 1 : 0, true);
      await ctx.reply(text ?? "No digest for that day.");
    } catch (error) {
      console.error("[birthday] events preview failed:", error);
      await ctx.reply("Could not build the digest. Birthday data is still safe.");
    }
  });
}

async function addBirthday(ctx: Context, payload: string): Promise<void> {
  const parsed = parseAddBirthday(payload);
  if (!parsed.ok) {
    await ctx.reply(parsed.error);
    return;
  }
  const saved = await createBirthday(parsed.birthday);
  const year = saved.birthYear === undefined ? "" : ` (${saved.calendar} ${saved.birthYear})`;
  await ctx.reply(
    `Saved ${saved.studentName}: ${saved.calendar} ${String(saved.month).padStart(2, "0")}-${String(saved.day).padStart(2, "0")}${year}. Id ${saved.id}.`,
  );
}

function parseAddBirthday(
  payload: string,
): { ok: true; birthday: Omit<StudentBirthday, "id" | "createdAt"> } | { ok: false; error: string } {
  const tokens = payload.split(/\s+/).filter((token) => token.length > 0);
  if (tokens.length < 3) return { ok: false, error: USAGE };
  const dateToken = tokens[tokens.length - 1] ?? "";
  const calendarToken = (tokens[tokens.length - 2] ?? "").toLowerCase();
  const studentName = tokens.slice(0, -2).join(" ").trim();
  if (!studentName) return { ok: false, error: USAGE };
  if (calendarToken !== "shamsi" && calendarToken !== "gregorian") {
    return { ok: false, error: "Calendar must be shamsi or gregorian.\n\n" + USAGE };
  }
  const date = parseDateToken(dateToken);
  if (!date) return { ok: false, error: "Use MM-DD or YYYY-MM-DD.\n\n" + USAGE };
  const problem = validateBirthdayParts(calendarToken, date.month, date.day, date.year);
  if (problem) return { ok: false, error: problem };
  return {
    ok: true,
    birthday: {
      studentName,
      calendar: calendarToken,
      month: date.month,
      day: date.day,
      birthYear: date.year,
    },
  };
}

function parseDateToken(token: string): { month: number; day: number; year?: number } | null {
  const full = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(token);
  if (full) {
    return { year: Number(full[1]), month: Number(full[2]), day: Number(full[3]) };
  }
  const short = /^(\d{1,2})-(\d{1,2})$/.exec(token);
  if (!short) return null;
  return { month: Number(short[1]), day: Number(short[2]) };
}

function listBirthdayMessage(): string {
  const records = listBirthdays();
  if (records.length === 0) return "No student birthdays saved yet.\n\n" + USAGE;
  const stamp = stampFromNoon(todayNoon(env.calendar.timezone));
  const rows = records
    .map((birthday) => ({ birthday, next: nextBirthdayHit(birthday, stamp) }))
    .sort((a, b) => {
      if (!a.next && !b.next) return a.birthday.studentName.localeCompare(b.birthday.studentName);
      if (!a.next) return 1;
      if (!b.next) return -1;
      return a.next.inDays - b.next.inDays;
    });

  const lines = ["Student birthdays", ""];
  for (const row of rows) {
    const stored = `${row.birthday.calendar} ${String(row.birthday.month).padStart(2, "0")}-${String(row.birthday.day).padStart(2, "0")}`;
    const year = row.birthday.birthYear === undefined ? "" : ` ${row.birthday.birthYear}`;
    lines.push(`${row.birthday.studentName} · ${row.birthday.id}`);
    lines.push(`Stored: ${stored}${year}`);
    if (row.next) {
      const age = row.next.age === undefined ? "" : ` · age ${row.next.age}`;
      lines.push(`Next: Shamsi ${row.next.shamsiLabel} · Gregorian ${row.next.gregorianLabel}${age}`);
    } else {
      lines.push("Next: no occurrence in the next 8 years");
    }
    lines.push("");
  }
  return lines.join("\n").trimEnd();
}

async function deleteBirthdayCommand(ctx: Context, query: string): Promise<void> {
  if (!query) {
    await ctx.reply("Usage: /delbday <name or id>");
    return;
  }
  const records = listBirthdays();
  const exactId = records.find((birthday) => birthday.id === query);
  const byName = records.filter((birthday) => birthday.studentName.toLowerCase() === query.toLowerCase());
  const byPrefix =
    query.length >= 4 ? records.filter((birthday) => birthday.id.startsWith(query)) : [];
  const matches = exactId ? [exactId] : byName.length > 0 ? byName : byPrefix;
  if (matches.length === 0) {
    await ctx.reply(`No birthday matches "${query}".`);
    return;
  }
  if (matches.length > 1) {
    const lines = ["That matches more than one student. Use the id:", ""];
    for (const birthday of matches) lines.push(`${birthday.id} · ${birthday.studentName}`);
    await ctx.reply(lines.join("\n"));
    return;
  }
  const target = matches[0];
  if (!target) return;
  await deleteBirthday(target.id);
  await ctx.reply(`Removed ${target.studentName} (${target.id}).`);
}

