import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.ts";
import { AppError, notFound } from "../lib/errors.ts";
import { id, normalizePhone, phone } from "../lib/validate.ts";
import { currentUser, requireRole } from "../middleware/auth.ts";
import { adapters, receiveIncoming, sendReply } from "../services/inbox.ts";
import { currentPass, passInclude, toPassView } from "../services/passView.ts";
import { Channel, LeadStatus } from "../generated/prisma/enums.ts";
import type { Prisma } from "../generated/prisma/client.ts";

export const inboxRouter = Router();
inboxRouter.use(requireRole("OWNER", "ADMIN"));

const listQuery = z.object({
  channel: z.enum(Channel).optional(),
  status: z.enum(LeadStatus).optional(),
  filter: z.enum(["all", "unread", "mine", "unassigned", "leads"]).default("all"),
  q: z.string().trim().optional(),
});

/** Conversation list, newest first, with a preview of the last message. */
inboxRouter.get("/conversations", async (req, res) => {
  const user = currentUser(req);
  const q = listQuery.parse(req.query);
  const where: Prisma.ConversationWhereInput = {
    channel: q.channel,
    status: q.status,
    ...(q.filter === "unread" && { unread: { gt: 0 } }),
    ...(q.filter === "mine" && { assigneeId: user.id }),
    ...(q.filter === "unassigned" && { assigneeId: null }),
    ...(q.filter === "leads" && { status: { in: ["NEW", "IN_PROGRESS", "TRIAL_BOOKED"] } }),
    ...(q.q && {
      OR: [
        { displayName: { contains: q.q, mode: "insensitive" } },
        { username: { contains: q.q, mode: "insensitive" } },
        { phone: { contains: q.q.replace(/\D/g, "") || q.q } },
      ],
    }),
  };
  const conversations = await prisma.conversation.findMany({
    where,
    include: {
      client: { select: { id: true, fullName: true } },
      assignee: { select: { id: true, name: true } },
      messages: { orderBy: { createdAt: "desc" }, take: 1 },
    },
    orderBy: { lastMessageAt: "desc" },
    take: 200,
  });
  res.json({
    conversations: conversations.map(({ messages, ...c }) => ({
      ...c,
      lastMessage: messages[0] ? { text: messages[0].text, direction: messages[0].direction, createdAt: messages[0].createdAt } : null,
    })),
  });
});

inboxRouter.get("/unread-count", async (_req, res) => {
  const result = await prisma.conversation.aggregate({ _sum: { unread: true } });
  res.json({ unread: result._sum.unread ?? 0 });
});

/** Which messengers are connected. */
inboxRouter.get("/channels", async (_req, res) => {
  const channels = await Promise.all(
    Object.values(adapters).map(async (a) => ({ channel: a.channel, ...(await a.status()) })),
  );
  res.json({ channels });
});

/** One conversation with its messages and the linked client's current pass. Opening it marks it read. */
inboxRouter.get("/conversations/:id", async (req, res) => {
  const conversationId = id.parse(req.params.id);
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: {
      assignee: { select: { id: true, name: true } },
      client: { include: { passes: { include: passInclude } } },
      messages: { orderBy: { createdAt: "asc" }, include: { sentBy: { select: { id: true, name: true } } } },
    },
  });
  if (!conversation) throw notFound("Conversation");
  if (conversation.unread > 0) {
    await prisma.conversation.update({ where: { id: conversationId }, data: { unread: 0 } });
  }
  const { client, ...rest } = conversation;
  res.json({
    conversation: {
      ...rest,
      unread: 0,
      client: client
        ? {
            id: client.id,
            fullName: client.fullName,
            phone: client.phone,
            pass: currentPass(client.passes.map((p) => toPassView(p))),
          }
        : null,
    },
  });
});

const replyBody = z.object({ text: z.string().trim().min(1, "Write a message first.").max(4000) });

inboxRouter.post("/conversations/:id/messages", async (req, res) => {
  const conversationId = id.parse(req.params.id);
  const { text } = replyBody.parse(req.body);
  const message = await sendReply(conversationId, text, currentUser(req).id);
  res.status(201).json({ message });
});

const patchBody = z.object({
  status: z.enum(LeadStatus).optional(),
  assigneeId: id.nullable().optional(),
  clientId: id.nullable().optional(),
});

/** Change lead status, who handles the chat, or which client it belongs to. */
inboxRouter.patch("/conversations/:id", async (req, res) => {
  const conversationId = id.parse(req.params.id);
  const body = patchBody.parse(req.body);
  if (body.assigneeId) {
    const u = await prisma.user.findUnique({ where: { id: body.assigneeId } });
    if (!u || u.role === "TEACHER" || !u.active) throw new AppError(400, "BAD_ASSIGNEE", "Chats can be given only to admins or the owner.");
  }
  if (body.clientId) {
    const c = await prisma.client.findUnique({ where: { id: body.clientId } });
    if (!c) throw notFound("Client");
  }
  const exists = await prisma.conversation.findUnique({ where: { id: conversationId } });
  if (!exists) throw notFound("Conversation");
  const conversation = await prisma.conversation.update({ where: { id: conversationId }, data: body });
  res.json({ conversation });
});

const sourceFor: Record<Channel, "TELEGRAM" | "WHATSAPP" | "INSTAGRAM"> = {
  TELEGRAM: "TELEGRAM",
  WHATSAPP: "WHATSAPP",
  INSTAGRAM: "INSTAGRAM",
};

const newClientBody = z.object({
  fullName: z.string().trim().min(2, "Enter the client's full name.").max(120),
  phone,
  trial: z.boolean().default(true),
  consent: z.literal(true, { error: "Ask the client to agree to the processing of personal data first." }),
});

/** Turns a lead into a client card and links the chat to it. The source is set from the messenger. */
inboxRouter.post("/conversations/:id/client", async (req, res) => {
  const conversationId = id.parse(req.params.id);
  const body = newClientBody.parse(req.body);
  const conversation = await prisma.conversation.findUnique({ where: { id: conversationId } });
  if (!conversation) throw notFound("Conversation");
  if (conversation.clientId) throw new AppError(409, "ALREADY_LINKED", "This chat is already linked to a client.");

  const existing = await prisma.client.findUnique({ where: { phone: body.phone } });
  if (existing) {
    res.status(409).json({
      error: { code: "DUPLICATE_PHONE", message: `${existing.fullName} already has this phone number. Link the chat to them instead.`, clientId: existing.id },
    });
    return;
  }
  const client = await prisma.$transaction(async (tx) => {
    const created = await tx.client.create({
      data: {
        fullName: body.fullName,
        phone: body.phone,
        source: sourceFor[conversation.channel],
        cameForTrial: body.trial,
        consentAt: new Date(),
        consentNote: `Agreed in ${conversation.channel.toLowerCase()} chat`,
      },
    });
    await tx.conversation.update({
      where: { id: conversationId },
      data: {
        clientId: created.id,
        phone: conversation.phone ?? body.phone,
        status: body.trial && ["NEW", "IN_PROGRESS"].includes(conversation.status) ? "TRIAL_BOOKED" : undefined,
      },
    });
    return created;
  });
  res.status(201).json({ client });
});

const simulateBody = z.object({
  channel: z.enum(Channel),
  name: z.string().trim().min(1).max(80),
  phone: z.string().trim().max(30).optional(),
  text: z.string().trim().min(1).max(4000),
});

/**
 * DEMO ONLY: pretends a message arrived from a messenger that is not connected yet,
 * so the inbox can be shown without a WhatsApp or Instagram business account.
 */
inboxRouter.post("/simulate", async (req, res) => {
  const body = simulateBody.parse(req.body);
  const fullPhone = body.phone && body.phone.replace(/\D/g, "").length >= 10 ? normalizePhone(body.phone) : undefined;
  const externalId = fullPhone ?? `demo-${body.name.toLowerCase().replace(/\s+/g, "-")}`;
  const result = await receiveIncoming({
    channel: body.channel,
    externalId,
    displayName: body.name,
    phone: fullPhone,
    text: body.text,
  });
  res.status(201).json({ conversationId: result.conversation.id });
});
