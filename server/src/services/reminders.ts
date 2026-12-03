import { prisma } from "../db.ts";
import { addDays, formatDayRu, today, type Day } from "../lib/dates.ts";
import type { Channel } from "../generated/prisma/enums.ts";
import { adapters } from "./inbox.ts";
import { currentPass, passInclude, toPassView, type PassView } from "./passView.ts";

export interface ReminderRun {
  sent: number;
  failed: number;
  /** clients who should get a reminder but have no chat in a connected messenger: call them */
  noChannel: { clientId: number; client: string; kind: "ENDING_SOON" | "EXPIRED" }[];
}

/** The text of an automatic reminder, in Russian (most clients in Astana write in Russian). */
export function reminderMessage(firstName: string, kind: "ENDING_SOON" | "EXPIRED", pass: PassView): string {
  if (kind === "EXPIRED") {
    return `Здравствуйте, ${firstName}! Ваш абонемент «${pass.name}» закончился. Будем рады видеть вас снова — продлить можно у администратора или здесь в чате.`;
  }
  const what =
    pass.sessionsLeft !== null && pass.sessionsLeft <= 1
      ? `осталось занятий: ${pass.sessionsLeft}`
      : pass.endsOn
        ? `абонемент действует до ${formatDayRu(pass.endsOn)}`
        : "абонемент скоро закончится";
  return `Здравствуйте, ${firstName}! Напоминаем: ${what}. Продлить абонемент можно у администратора или здесь в чате.`;
}

async function connectedChannels(): Promise<Set<Channel>> {
  const set = new Set<Channel>();
  for (const a of Object.values(adapters)) if ((await a.status()).connected) set.add(a.channel);
  return set;
}

/**
 * Sends automatic reminders through the messengers:
 * - ENDING_SOON when the current pass is about to end (same rule as the dashboard),
 * - EXPIRED the first days after a pass ended and the client did not renew.
 * Each pass gets each kind of reminder only once. Clients without a connected chat are returned
 * so the front desk can call them.
 */
export async function runReminders(day: Day = today()): Promise<ReminderRun> {
  const run: ReminderRun = { sent: 0, failed: 0, noChannel: [] };
  const channels = await connectedChannels();
  const clients = await prisma.client.findMany({
    where: { anonymizedAt: null },
    include: {
      passes: { include: { ...passInclude, reminders: true } },
      conversations: { orderBy: { lastMessageAt: "desc" } },
    },
  });

  for (const c of clients) {
    const pass = currentPass(c.passes.map((p) => toPassView(p, day)));
    if (!pass) continue;
    let kind: "ENDING_SOON" | "EXPIRED" | null = null;
    if (pass.status === "ENDING_SOON") kind = "ENDING_SOON";
    // only shortly after the end, so an old expired pass does not trigger a message months later
    else if (pass.status === "EXPIRED" && pass.endsOn && pass.endsOn >= addDays(day, -3)) kind = "EXPIRED";
    if (!kind) continue;
    const record = c.passes.find((p) => p.id === pass.id);
    if (record?.reminders.some((r) => r.kind === kind)) continue;

    const chat = c.conversations.find((conv) => channels.has(conv.channel));
    if (!chat) {
      run.noChannel.push({ clientId: c.id, client: c.fullName, kind });
      continue;
    }
    const text = reminderMessage(c.fullName.split(" ")[0], kind, pass);
    const result = await adapters[chat.channel].send(chat.externalId, text);
    const message = await prisma.message.create({
      data: {
        conversationId: chat.id,
        direction: "OUT",
        text,
        status: result.status,
        error: result.error,
        externalId: result.externalId,
        sentById: null, // sent by the system, not by a person
      },
    });
    await prisma.conversation.update({ where: { id: chat.id }, data: { lastMessageAt: message.createdAt } });
    const ok = result.status === "SENT";
    await prisma.reminder.create({
      data: { passId: pass.id, kind, result: ok ? "SENT" : "FAILED", channel: chat.channel, conversationId: chat.id, error: result.error },
    });
    if (ok) run.sent++;
    else run.failed++;
  }
  return run;
}
