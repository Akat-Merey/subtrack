/**
 * WhatsApp Business (Cloud API) and Instagram messaging through Meta's Graph API.
 *
 * The code is complete, but it stays OFF until the tokens are put in server/.env.
 * Connecting needs a Meta business account, an app in developers.facebook.com and a public
 * HTTPS address for the webhook — see docs/MESSENGERS.md for the steps.
 *
 * Sending:   POST https://graph.facebook.com/<version>/<phone-number-id>/messages   (WhatsApp)
 *            POST https://graph.facebook.com/<version>/<page-id>/messages           (Instagram)
 * Receiving: Meta calls our webhook  /api/webhooks/meta  (GET once to verify, then POST for each message).
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "./inbox.ts";

type FetchFn = typeof fetch;

export interface MetaConfig {
  graphVersion: string;
  appSecret: string | null;
  verifyToken: string | null;
  whatsappToken: string | null;
  whatsappPhoneNumberId: string | null;
  instagramToken: string | null;
  instagramPageId: string | null;
}

export class MetaSendError extends Error {}

async function graphPost(fetchFn: FetchFn, url: string, token: string, body: object): Promise<{ id: string }> {
  const res = await fetchFn(url, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  const data = (await res.json().catch(() => ({}))) as {
    error?: { message?: string };
    messages?: { id: string }[];
    message_id?: string;
  };
  if (!res.ok || data.error) throw new MetaSendError(data.error?.message ?? `Meta API answered ${res.status}`);
  return { id: data.messages?.[0]?.id ?? data.message_id ?? "" };
}

/** WhatsApp Cloud API. `to` is the client's number in international format without "+". */
export async function whatsappSend(cfg: MetaConfig, to: string, text: string, fetchFn: FetchFn = fetch) {
  if (!cfg.whatsappToken || !cfg.whatsappPhoneNumberId) throw new MetaSendError("WhatsApp is not connected.");
  return graphPost(fetchFn, `https://graph.facebook.com/${cfg.graphVersion}/${cfg.whatsappPhoneNumberId}/messages`, cfg.whatsappToken, {
    messaging_product: "whatsapp",
    to: to.replace(/\D/g, ""),
    type: "text",
    text: { body: text },
  });
}

/** Instagram messaging. `recipientId` is the Instagram-scoped user id that came with the client's message. */
export async function instagramSend(cfg: MetaConfig, recipientId: string, text: string, fetchFn: FetchFn = fetch) {
  if (!cfg.instagramToken || !cfg.instagramPageId) throw new MetaSendError("Instagram is not connected.");
  return graphPost(fetchFn, `https://graph.facebook.com/${cfg.graphVersion}/${cfg.instagramPageId}/messages`, cfg.instagramToken, {
    recipient: { id: recipientId },
    message: { text },
  });
}

/** Meta signs every webhook call with the app secret; anything without a valid signature is rejected. */
export function verifySignature(appSecret: string, rawBody: Buffer, header: string | undefined): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const given = header.slice("sha256=".length);
  if (given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given, "hex"), Buffer.from(expected, "hex"));
}

interface WhatsAppWebhook {
  object: "whatsapp_business_account";
  entry?: {
    changes?: {
      value?: {
        contacts?: { wa_id: string; profile?: { name?: string } }[];
        messages?: { from: string; id: string; timestamp: string; type: string; text?: { body: string } }[];
      };
    }[];
  }[];
}

interface InstagramWebhook {
  object: "instagram" | "page";
  entry?: {
    messaging?: {
      sender: { id: string };
      recipient: { id: string };
      timestamp: number;
      message?: { mid: string; text?: string; is_echo?: boolean };
    }[];
  }[];
}

/** Turns a webhook call from Meta into inbox messages. Unsupported events (statuses, reactions, media) are skipped. */
export function parseMetaWebhook(body: unknown): IncomingMessage[] {
  const out: IncomingMessage[] = [];
  const b = body as WhatsAppWebhook | InstagramWebhook;
  if (b?.object === "whatsapp_business_account") {
    for (const entry of b.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        for (const m of value?.messages ?? []) {
          const name = value?.contacts?.find((c) => c.wa_id === m.from)?.profile?.name;
          const text = m.type === "text" ? m.text?.body : `[${m.type} message — open WhatsApp to see it]`;
          if (!text) continue;
          out.push({
            channel: "WHATSAPP",
            externalId: m.from,
            displayName: name || `+${m.from}`,
            phone: `+${m.from}`,
            text,
            externalMessageId: m.id,
            at: new Date(Number(m.timestamp) * 1000),
          });
        }
      }
    }
  } else if (b?.object === "instagram" || b?.object === "page") {
    for (const entry of b.entry ?? []) {
      for (const ev of entry.messaging ?? []) {
        // echoes are our own replies coming back
        if (!ev.message || ev.message.is_echo) continue;
        out.push({
          channel: "INSTAGRAM",
          externalId: ev.sender.id,
          displayName: `Instagram ${ev.sender.id.slice(-6)}`,
          text: ev.message.text ?? "[attachment — open Instagram to see it]",
          externalMessageId: ev.message.mid,
          at: new Date(ev.timestamp),
        });
      }
    }
  }
  return out;
}
