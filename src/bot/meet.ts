import { randomInt } from "node:crypto";
import type { Bot, Context } from "grammy";
import { ownerKeyboard } from "./keyboard.js";

const ALPHABET = "abcdefghijklmnopqrstuvwxyz";

/** Google Meet codes are three, four, then three letters. */
export function createMeetCode(): string {
  const part = (length: number) =>
    Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return `${part(3)}-${part(4)}-${part(3)}`;
}

/** Name, class code, and schedule stay blank. Time zone and the link are filled in. */
export function formatMeetBlock(code: string = createMeetCode()): string {
  return [
    "'s Journey ( )",
    " at ",
    "Time zone: Asia/Tehran",
    "Google Meet joining info",
    `Video call link: https://meet.google.com/${code}`,
  ].join("\n");
}

async function replyWithMeetBlock(ctx: Context): Promise<void> {
  await ctx.reply(formatMeetBlock(), { reply_markup: ownerKeyboard });
}

export function registerMeetLinks(bot: Bot): void {
  bot.hears("Meet link", async (ctx) => {
    await replyWithMeetBlock(ctx);
  });

  bot.command("meet", async (ctx) => {
    await replyWithMeetBlock(ctx);
  });
}
