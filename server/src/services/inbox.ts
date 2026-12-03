import { prisma } from "../db.ts";
import { AppError, notFound } from "../lib/errors.ts";
import { normalizePhone } from "../lib/validate.ts";
import type { Channel, DeliveryStatus } from "../generated/prisma/enums.ts";
import { config } from "../config.ts";
import { TelegramBot } from "./telegram.ts";
import { instagramSend, whatsappSend, type MetaConfig } from "./meta.ts";

/** A message that arrived from any messenger, in one shape. */
export interface IncomingMessage {
  channel: Channel;
  /** chat id / phone / user id in that messenger */
  externalId: string;
  displayName: string;
  username?: string;
  phone?: string;
  text: string;
  externalMessageId?: string;
  at?: Date;
}

export interface SendResult {
  status: Extract<DeliveryStatus, "SENT" | "FAILED" | "NOT_CONNECTED">;
  externalId?: string;
  error?: string;
}

/** What every messenger connection can do. WhatsApp and Instagram are placeholders until they are connected. */
export interface ChannelAdapter {
  channel: Channel;
  status(): Promise<{ connected: boolean; account: string | null; note: string }>;
  send(externalId: string, text: string): Promise<SendResult>;
}

let telegramBot: TelegramBot | null = config.telegramBotToken ? new TelegramBot(config.telegramBotToken) : null;

/** Lets tests swap the Telegram connection. */
export function setTelegramBot(bot: TelegramBot | null) {
  telegramBot = bot;
}
export function getTelegramBot() {
  return telegramBot;
}

const telegram: ChannelAdapter = {
  channel: "TELEGRAM",
  async status() {
    if (!telegramBot) return { connected: false, account: null, note: "Add TELEGRAM_BOT_TOKEN to server/.env and restart the server." };
    const username = await telegramBot.botUsername();
    return username
      ? { connected: true, account: `@${username}`, note: "Messages to the bot appear here." }
      : { connected: false, account: null, note: "The bot token was rejected by Telegram or Telegram is unreachable." };
  },
  async send(externalId, text) {
    if (!telegramBot) return { status: "NOT_CONNECTED", error: "Telegram is not connected." };
    try {
      const { messageId } = await telegramBot.sendMessage(externalId, text);
      return { status: "SENT", externalId: messageId };
    } catch (e) {
      return { status: "FAILED", error: (e as Error).message };
    }
  },
};

let metaConfig: MetaConfig = config.meta;
let metaFetch: typeof fetch = fetch;

/** Lets tests pretend WhatsApp or Instagram is connected. */
export function setMetaConfig(cfg: MetaConfig, fetchFn: typeof fetch = fetch) {
  metaConfig = cfg;
  metaFetch = fetchFn;
}
export function getMetaConfig() {
  return metaConfig;
}

/**
 * WhatsApp and Instagram go through Meta's Graph API. The code is ready; it switches on when
 * the tokens are in server/.env. Until then replies are saved with the status NOT_CONNECTED.
 */
function metaAdapter(
  channel: "WHATSAPP" | "INSTAGRAM",
  name: string,
  ready: (c: MetaConfig) => string | null,
  sendFn: (c: MetaConfig, to: string, text: string, f: typeof fetch) => Promise<{ id: string }>,
): ChannelAdapter {
  return {
    channel,
    async status() {
      const account = ready(metaConfig);
      return account
        ? { connected: true, account, note: `${name} is connected through the Meta Graph API.` }
        : { connected: false, account: null, note: `Ready to connect: needs a Meta business account and tokens in server/.env (docs/MESSENGERS.md).` };
    },
    async send(externalId, text) {
      if (!ready(metaConfig)) return { status: "NOT_CONNECTED", error: `${name} is not connected yet, so the message was only saved here.` };
      try {
        const { id } = await sendFn(metaConfig, externalId, text, metaFetch);
        return { status: "SENT", externalId: id };
      } catch (e) {
        return { status: "FAILED", error: (e as Error).message };
      }
    },
  };
}

export const adapters: Record<Channel, ChannelAdapter> = {
  TELEGRAM: telegram,
  WHATSAPP: metaAdapter(
    "WHATSAPP",
    "WhatsApp Business",
    (c) => (c.whatsappToken && c.whatsappPhoneNumberId ? `number id ${c.whatsappPhoneNumberId}` : null),
    whatsappSend,
  ),
  INSTAGRAM: metaAdapter(
    "INSTAGRAM",
    "Instagram",
    (c) => (c.instagramToken && c.instagramPageId ? `page id ${c.instagramPageId}` : null),
    instagramSend,
  ),
};

/**
 * Saves an incoming message. Creates the conversation on the first message and links it to
 * a client automatically when the phone number matches.
 */
export async function receiveIncoming(msg: IncomingMessage) {
  const phone = msg.phone ? normalizePhone(msg.phone) : undefined;
  const at = msg.at ?? new Date();
  const byPhone = phone ? await prisma.client.findUnique({ where: { phone }, select: { id: true } }) : null;

  const existing = await prisma.conversation.findUnique({
    where: { channel_externalId: { channel: msg.channel, externalId: msg.externalId } },
  });

  const conversation = existing
    ? await prisma.conversation.update({
        where: { id: existing.id },
        data: {
          displayName: msg.displayName,
          username: msg.username ?? existing.username,
          phone: phone ?? existing.phone,
          clientId: existing.clientId ?? byPhone?.id ?? null,
          unread: { increment: 1 },
          lastMessageAt: at,
        },
      })
    : await prisma.conversation.create({
        data: {
          channel: msg.channel,
          externalId: msg.externalId,
          displayName: msg.displayName,
          username: msg.username,
          phone,
          clientId: byPhone?.id ?? null,
          unread: 1,
          lastMessageAt: at,
          createdAt: at,
        },
      });

  const message = await prisma.message.create({
    data: {
      conversationId: conversation.id,
      direction: "IN",
      text: msg.text,
      status: "RECEIVED",
      externalId: msg.externalMessageId,
      createdAt: at,
    },
  });
  return { conversation, message };
}

/** Sends a reply through the conversation's messenger and saves it, whatever the result. */
export async function sendReply(conversationId: number, text: string, userId: number | null) {
  const conversation = await prisma.conversation.findUnique({ where: { id: conversationId } });
  if (!conversation) throw notFound("Conversation");
  const trimmed = text.trim();
  if (!trimmed) throw new AppError(400, "EMPTY_MESSAGE", "Write a message first.");

  const result = await adapters[conversation.channel].send(conversation.externalId, trimmed);
  const message = await prisma.message.create({
    data: {
      conversationId,
      direction: "OUT",
      text: trimmed,
      status: result.status,
      error: result.error,
      externalId: result.externalId,
      sentById: userId,
    },
  });
  await prisma.conversation.update({
    where: { id: conversationId },
    data: {
      lastMessageAt: message.createdAt,
      unread: 0,
      // answering a new lead means someone is working on it
      status: conversation.status === "NEW" ? "IN_PROGRESS" : undefined,
      assigneeId: conversation.assigneeId ?? userId ?? undefined,
    },
  });
  return message;
}
