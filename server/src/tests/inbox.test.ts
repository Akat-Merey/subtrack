import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.ts";
import { parseTelegramUpdate, TelegramBot } from "../services/telegram.ts";

const chat = { id: 555, type: "private", first_name: "Dana", last_name: "Kim", username: "danakim" };
const from = { id: 555, first_name: "Dana", last_name: "Kim", username: "danakim" };

describe("Telegram messages", () => {
  it("turns a text message into an inbox message", () => {
    const msg = parseTelegramUpdate({ update_id: 1, message: { message_id: 10, date: 1_700_000_000, text: "Привет", chat, from } });
    expect(msg).toMatchObject({ channel: "TELEGRAM", externalId: "555", displayName: "Dana Kim", username: "danakim", text: "Привет", isStart: false });
    expect(msg?.at?.toISOString()).toBe("2023-11-14T22:13:20.000Z");
  });

  it("recognises /start", () => {
    expect(parseTelegramUpdate({ update_id: 1, message: { message_id: 1, date: 0, text: "/start", chat, from } })?.isStart).toBe(true);
  });

  it("takes the phone number only from the sender's own contact", () => {
    const own = parseTelegramUpdate({ update_id: 1, message: { message_id: 2, date: 0, chat, from, contact: { phone_number: "77015552418", user_id: 555 } } });
    expect(own?.phone).toBe("77015552418");
    const other = parseTelegramUpdate({ update_id: 1, message: { message_id: 3, date: 0, chat, from, contact: { phone_number: "77010000000", user_id: 999 } } });
    expect(other).toBeNull();
  });

  it("ignores group chats and messages without text", () => {
    expect(parseTelegramUpdate({ update_id: 1, message: { message_id: 4, date: 0, text: "hi", chat: { id: -1, type: "group" }, from } })).toBeNull();
    expect(parseTelegramUpdate({ update_id: 1, message: { message_id: 5, date: 0, chat, from } })).toBeNull();
    expect(parseTelegramUpdate({ update_id: 1 })).toBeNull();
  });

  it("sends a message through the Bot API", async () => {
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    const fakeFetch = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify({ ok: true, result: { message_id: 42 } }));
    }) as unknown as typeof fetch;
    const bot = new TelegramBot("123:abc", fakeFetch);
    await expect(bot.sendMessage("555", "Ждём вас")).resolves.toEqual({ messageId: "42" });
    expect(calls[0].url).toBe("https://api.telegram.org/bot123:abc/sendMessage");
    expect(calls[0].body).toMatchObject({ chat_id: "555", text: "Ждём вас" });
  });

  it("reports a rejected token as not connected", async () => {
    const fakeFetch = (async () => new Response(JSON.stringify({ ok: false, description: "Unauthorized" }))) as unknown as typeof fetch;
    await expect(new TelegramBot("bad", fakeFetch).botUsername()).resolves.toBeNull();
  });
});

describe("New sections need a login", () => {
  const app = createApp();
  it.each(["/api/tasks", "/api/inbox/conversations", "/api/analytics"])("rejects %s without a login", async (path) => {
    const res = await request(app).get(path);
    expect(res.status).toBe(401);
  });
});
