import { getTelegramBot, receiveIncoming } from "./inbox.ts";
import { parseTelegramUpdate, START_REPLY } from "./telegram.ts";

/** Starts listening to the Telegram bot if a token is set. Called once from index.ts. */
export async function startTelegram() {
  const bot = getTelegramBot();
  if (!bot) {
    console.log("Telegram inbox is off (no TELEGRAM_BOT_TOKEN in server/.env).");
    return;
  }
  const username = await bot.botUsername();
  if (!username) {
    console.error("Telegram inbox is off: the bot token was rejected or Telegram is unreachable.");
    return;
  }
  console.log(`Telegram inbox connected: messages to @${username} will appear in the Inbox.`);
  void bot.poll(async (update) => {
    const msg = parseTelegramUpdate(update);
    if (!msg) return;
    await receiveIncoming(msg);
    // greet new chats and offer to share the phone number, so the chat can be linked to a client card
    if (msg.isStart) await bot.sendMessage(msg.externalId, START_REPLY, { askPhone: true });
  });
}

export function stopTelegram() {
  getTelegramBot()?.stop();
}
