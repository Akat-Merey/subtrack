/**
 * Telegram bot connection for the CRM inbox.
 *
 * It uses long polling (getUpdates), so it works on a laptop without a public address or HTTPS.
 * Turn it on by putting TELEGRAM_BOT_TOKEN in server/.env (create a bot with @BotFather).
 */
import type { IncomingMessage } from "./inbox.ts";

type FetchFn = typeof fetch;

export interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    date: number;
    text?: string;
    from?: { id: number; first_name?: string; last_name?: string; username?: string };
    chat: { id: number; type: string; first_name?: string; last_name?: string; username?: string };
    contact?: { phone_number: string; user_id?: number };
  };
}

export const START_REPLY =
  "Здравствуйте! Это чат студии. Напишите ваш вопрос — администратор ответит здесь.\n" +
  "Чтобы мы нашли ваш абонемент, нажмите кнопку «Поделиться номером».";

/** Turns a Telegram update into the inbox's own message shape. Returns null for anything we do not handle. */
export function parseTelegramUpdate(update: TelegramUpdate): (IncomingMessage & { isStart: boolean }) | null {
  const m = update.message;
  if (!m || m.chat.type !== "private") return null;
  const who = m.from ?? m.chat;
  const displayName = [who.first_name, who.last_name].filter(Boolean).join(" ").trim() || who.username || `Telegram ${m.chat.id}`;
  // A shared contact counts only when it is the sender's own number.
  const ownContact = m.contact && (!m.contact.user_id || m.contact.user_id === m.from?.id);
  const phone = ownContact ? m.contact!.phone_number : undefined;
  const text = m.text ?? (phone ? `Shared phone number: ${phone}` : "");
  if (!text) return null;
  return {
    channel: "TELEGRAM",
    externalId: String(m.chat.id),
    displayName,
    username: who.username,
    phone,
    text,
    externalMessageId: String(m.message_id),
    at: new Date(m.date * 1000),
    isStart: text.trim() === "/start",
  };
}

export class TelegramBot {
  private offset = 0;
  private stopped = false;
  private username: string | null = null;

  constructor(
    private readonly token: string,
    private readonly fetchFn: FetchFn = fetch,
  ) {}

  private url(method: string) {
    return `https://api.telegram.org/bot${this.token}/${method}`;
  }

  private async call<T>(method: string, body: object, timeoutMs = 15_000): Promise<T> {
    const res = await this.fetchFn(this.url(method), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    const data = (await res.json()) as { ok: boolean; result?: T; description?: string };
    if (!data.ok) throw new Error(data.description ?? `Telegram ${method} failed`);
    return data.result as T;
  }

  /** The bot's @username, or null if the token does not work. */
  async botUsername(): Promise<string | null> {
    if (this.username) return this.username;
    try {
      const me = await this.call<{ username: string }>("getMe", {});
      this.username = me.username;
      return me.username;
    } catch {
      return null;
    }
  }

  async sendMessage(chatId: string, text: string, opts: { askPhone?: boolean } = {}): Promise<{ messageId: string }> {
    const replyMarkup = opts.askPhone
      ? { keyboard: [[{ text: "Поделиться номером", request_contact: true }]], resize_keyboard: true, one_time_keyboard: true }
      : undefined;
    const result = await this.call<{ message_id: number }>("sendMessage", { chat_id: chatId, text, reply_markup: replyMarkup });
    return { messageId: String(result.message_id) };
  }

  /** Waits for new messages and hands each one to `onUpdate`. Runs until stop() is called. */
  async poll(onUpdate: (u: TelegramUpdate) => Promise<void>) {
    while (!this.stopped) {
      try {
        const updates = await this.call<TelegramUpdate[]>(
          "getUpdates",
          { offset: this.offset, timeout: 25, allowed_updates: ["message"] },
          35_000,
        );
        for (const u of updates) {
          this.offset = u.update_id + 1;
          await onUpdate(u).catch((e) => console.error("Telegram message could not be saved:", e));
        }
      } catch (e) {
        if (this.stopped) break;
        console.error("Telegram polling error, retrying in 5 s:", (e as Error).message);
        await new Promise((r) => setTimeout(r, 5_000));
      }
    }
  }

  stop() {
    this.stopped = true;
  }
}
