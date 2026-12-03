import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../app.ts";
import { parseCsv } from "../lib/csv.ts";
import { formatDayRu } from "../lib/dates.ts";
import { LoginLimiter } from "../middleware/security.ts";
import { instagramSend, parseMetaWebhook, verifySignature, whatsappSend, type MetaConfig } from "../services/meta.ts";
import { reminderMessage } from "../services/reminders.ts";
import type { PassView } from "../services/passView.ts";

const meta: MetaConfig = {
  graphVersion: "v21.0",
  appSecret: "secret",
  verifyToken: "verify-me",
  whatsappToken: "wa-token",
  whatsappPhoneNumberId: "111",
  instagramToken: "ig-token",
  instagramPageId: "222",
};

function fakeFetch(answer: object, ok = true) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(answer), { status: ok ? 200 : 400 });
  }) as unknown as typeof fetch;
  return { fn, calls };
}

describe("WhatsApp and Instagram (Meta Graph API)", () => {
  it("sends a WhatsApp text to the client's number", async () => {
    const { fn, calls } = fakeFetch({ messages: [{ id: "wamid.1" }] });
    await expect(whatsappSend(meta, "+7 701 555 24 18", "Привет", fn)).resolves.toEqual({ id: "wamid.1" });
    expect(calls[0].url).toBe("https://graph.facebook.com/v21.0/111/messages");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ messaging_product: "whatsapp", to: "77015552418", type: "text", text: { body: "Привет" } });
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe("Bearer wa-token");
  });

  it("sends an Instagram reply through the page", async () => {
    const { fn, calls } = fakeFetch({ message_id: "m_1" });
    await expect(instagramSend(meta, "9876", "Hi", fn)).resolves.toEqual({ id: "m_1" });
    expect(calls[0].url).toBe("https://graph.facebook.com/v21.0/222/messages");
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ recipient: { id: "9876" }, message: { text: "Hi" } });
  });

  it("passes Meta's error message on", async () => {
    const { fn } = fakeFetch({ error: { message: "Re-engagement message: more than 24 hours" } }, false);
    await expect(whatsappSend(meta, "77015552418", "x", fn)).rejects.toThrow("more than 24 hours");
  });

  it("refuses to send without tokens", async () => {
    await expect(whatsappSend({ ...meta, whatsappToken: null }, "7701", "x")).rejects.toThrow("not connected");
  });

  it("checks the webhook signature", () => {
    const body = Buffer.from('{"object":"whatsapp_business_account"}');
    const good = "sha256=" + createHmac("sha256", "secret").update(body).digest("hex");
    expect(verifySignature("secret", body, good)).toBe(true);
    expect(verifySignature("other", body, good)).toBe(false);
    expect(verifySignature("secret", body, undefined)).toBe(false);
  });

  it("reads WhatsApp and Instagram webhook messages", () => {
    const wa = parseMetaWebhook({
      object: "whatsapp_business_account",
      entry: [{ changes: [{ value: { contacts: [{ wa_id: "77015552418", profile: { name: "Madina" } }], messages: [{ from: "77015552418", id: "w1", timestamp: "1700000000", type: "text", text: { body: "Сәлем" } }] } }] }],
    });
    expect(wa).toEqual([
      { channel: "WHATSAPP", externalId: "77015552418", displayName: "Madina", phone: "+77015552418", text: "Сәлем", externalMessageId: "w1", at: new Date(1_700_000_000_000) },
    ]);
    const ig = parseMetaWebhook({
      object: "instagram",
      entry: [{ messaging: [{ sender: { id: "555000" }, recipient: { id: "1" }, timestamp: 1_700_000_000_000, message: { mid: "m1", text: "Цена?" } }, { sender: { id: "1" }, recipient: { id: "555000" }, timestamp: 1, message: { mid: "m2", text: "echo", is_echo: true } }] }],
    });
    expect(ig).toHaveLength(1);
    expect(ig[0]).toMatchObject({ channel: "INSTAGRAM", externalId: "555000", text: "Цена?" });
  });
});

describe("Security", () => {
  const app = createApp();

  it("blocks a data-changing request without the SubTrack header (CSRF)", async () => {
    const res = await request(app).post("/api/auth/login").send({ email: "owner@subtrack.kz", password: "x" });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("CSRF");
  });

  it("blocks a request from another website", async () => {
    const res = await request(app).post("/api/auth/login").set("Origin", "https://evil.example").set("X-Requested-With", "subtrack").send({});
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("BAD_ORIGIN");
  });

  it("lets the Meta webhook through the CSRF check (it has its own signature check)", async () => {
    const res = await request(app).post("/api/webhooks/meta").send({});
    expect(res.body.error?.code).not.toBe("CSRF");
  });

  it("locks login after 10 wrong passwords for one email", () => {
    let now = 0;
    const limiter = new LoginLimiter(10, 30, 15 * 60_000, () => now);
    for (let i = 0; i < 9; i++) limiter.fail("1.1.1.1", "a@b.kz");
    expect(limiter.retryAfter("1.1.1.1", "a@b.kz")).toBe(0);
    limiter.fail("1.1.1.1", "a@b.kz");
    expect(limiter.retryAfter("1.1.1.1", "a@b.kz")).toBe(900);
    expect(limiter.retryAfter("1.1.1.1", "other@b.kz")).toBe(0);
    now = 15 * 60_000 + 1;
    expect(limiter.retryAfter("1.1.1.1", "a@b.kz")).toBe(0);
  });

  it("locks one address after 30 failures across emails", () => {
    const limiter = new LoginLimiter(10, 30, 15 * 60_000, () => 0);
    for (let i = 0; i < 30; i++) limiter.fail("2.2.2.2", `u${i}@b.kz`);
    expect(limiter.retryAfter("2.2.2.2", "new@b.kz")).toBeGreaterThan(0);
  });
});

describe("Import file reading", () => {
  it("reads a Russian Excel CSV (semicolons, BOM, quotes)", () => {
    const rows = parseCsv('﻿ФИО;Телефон;Заметки\r\nМадина Ж.;+7 701 555 24 18;"любит; утро"\r\n\r\n"Тимур ""Т"" Беков";87025559003;\n');
    expect(rows).toEqual([
      ["ФИО", "Телефон", "Заметки"],
      ["Мадина Ж.", "+7 701 555 24 18", "любит; утро"],
      ['Тимур "Т" Беков', "87025559003", ""],
    ]);
  });

  it("reads a comma-separated file", () => {
    expect(parseCsv("Name,Phone\nA B,7701")).toEqual([["Name", "Phone"], ["A B", "7701"]]);
  });
});

describe("Automatic reminders", () => {
  const pass = { name: "8 classes", sessionsLeft: 1, endsOn: "2026-12-05" } as PassView;

  it("writes the reminder in Russian with the real balance", () => {
    expect(reminderMessage("Madina", "ENDING_SOON", pass)).toBe(
      "Здравствуйте, Madina! Напоминаем: осталось занятий: 1. Продлить абонемент можно у администратора или здесь в чате.",
    );
    expect(reminderMessage("Madina", "ENDING_SOON", { ...pass, sessionsLeft: null })).toContain("действует до 5 декабря");
    expect(reminderMessage("Madina", "EXPIRED", pass)).toContain("«8 classes» закончился");
  });

  it("formats dates in Russian", () => {
    expect(formatDayRu("2026-03-01")).toBe("1 марта");
  });
});
