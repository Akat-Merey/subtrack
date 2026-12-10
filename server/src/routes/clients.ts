import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.ts";
import { dayOf, timeOf, toDbDate } from "../lib/dates.ts";
import { AppError, notFound } from "../lib/errors.ts";
import { day, id, phone } from "../lib/validate.ts";
import { currentUser, requireRole } from "../middleware/auth.ts";
import { commitImport, previewImport } from "../services/clientImport.ts";
import { currentPass, passInclude, toPassView } from "../services/passView.ts";
import { ClientSource } from "../generated/prisma/enums.ts";
import { createPortalAccess } from "../services/portal.ts";

export const clientsRouter = Router();
clientsRouter.use(requireRole("OWNER", "ADMIN"));

const listQuery = z.object({
  q: z.string().trim().optional(),
  status: z.enum(["all", "active", "ending", "expired", "frozen", "trial", "no-consent"]).default("all"),
});

/** Client list with search and a status filter. */
clientsRouter.get("/", async (req, res) => {
  const { q, status } = listQuery.parse(req.query);
  const digits = q?.replace(/\D/g, "") ?? "";
  const clients = await prisma.client.findMany({
    where: {
      anonymizedAt: null,
      ...(q && {
        OR: [
          { fullName: { contains: q, mode: "insensitive" } },
          ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : []),
        ],
      }),
    },
    include: {
      passes: { include: passInclude },
      visits: { orderBy: { checkedInAt: "desc" }, take: 1, select: { checkedInAt: true } },
    },
    orderBy: { fullName: "asc" },
    take: 200,
  });

  const rows = clients.map((c) => {
    const pass = currentPass(c.passes.map((p) => toPassView(p)));
    const isTrial = c.cameForTrial && !c.convertedAt && c.passes.length === 0;
    return {
      id: c.id,
      fullName: c.fullName,
      phone: c.phone,
      isTrial,
      hasConsent: c.consentAt !== null,
      pass,
      lastVisit: c.visits[0] ? dayOf(c.visits[0].checkedInAt) : null,
    };
  });

  const match: Record<string, (r: (typeof rows)[number]) => boolean> = {
    all: () => true,
    active: (r) => r.pass?.status === "ACTIVE" || r.pass?.status === "NOT_STARTED",
    ending: (r) => r.pass?.status === "ENDING_SOON",
    expired: (r) => r.pass?.status === "EXPIRED",
    frozen: (r) => r.pass?.status === "FROZEN",
    trial: (r) => r.isTrial,
    "no-consent": (r) => !r.hasConsent,
  };
  res.json({ clients: rows.filter(match[status]) });
});

const createBody = z.object({
  fullName: z.string().trim().min(2, "Enter the client's full name.").max(120),
  phone,
  birthDate: day.optional().or(z.literal("").transform(() => undefined)),
  source: z.enum(ClientSource).optional(),
  notes: z.string().trim().max(500).optional(),
  trial: z.boolean().default(false),
  followUpOn: day.optional().or(z.literal("").transform(() => undefined)),
  // personal data law: the client must agree before we save their data
  consent: z.literal(true, { error: "The client must agree to the processing of personal data." }),
  consentNote: z.string().trim().max(200).optional(),
});

clientsRouter.post("/", async (req, res) => {
  const body = createBody.parse(req.body);
  const existing = await prisma.client.findUnique({ where: { phone: body.phone } });
  if (existing) {
    res.status(409).json({
      error: { code: "DUPLICATE_PHONE", message: `${existing.fullName} already has this phone number.`, clientId: existing.id },
    });
    return;
  }
  const client = await prisma.client.create({
    data: {
      fullName: body.fullName,
      phone: body.phone,
      birthDate: body.birthDate ? toDbDate(body.birthDate) : null,
      source: body.source,
      notes: body.notes || null,
      cameForTrial: body.trial,
      followUpOn: body.trial && body.followUpOn ? toDbDate(body.followUpOn) : null,
      consentAt: new Date(),
      consentNote: body.consentNote || "Agreed at the front desk",
    },
  });
  res.status(201).json({ client });
});

const importBody = z.object({
  csv: z.string().min(1, "Choose a file.").max(2_500_000, "The file is too big. Split it into parts under 2 MB."),
  dryRun: z.boolean().default(true),
});

/** Import from Excel/CSV: dryRun=true shows what will happen, dryRun=false saves the good rows. */
clientsRouter.post("/import", async (req, res) => {
  const { csv, dryRun } = importBody.parse(req.body);
  if (dryRun) {
    res.json(await previewImport(csv));
    return;
  }
  const result = await commitImport(csv, currentUser(req).id);
  if (result.error) throw new AppError(400, "BAD_FILE", result.error);
  res.status(201).json(result);
});

const consentBody = z.object({ note: z.string().trim().max(200).optional() });

/** Records consent for a client added before consent was asked (e.g. imported without it). */
clientsRouter.post("/:id/consent", async (req, res) => {
  const clientId = id.parse(req.params.id);
  const { note } = consentBody.parse(req.body);
  const updated = await prisma.client.updateMany({
    where: { id: clientId, anonymizedAt: null },
    data: { consentAt: new Date(), consentNote: note || "Agreed at the front desk" },
  });
  if (updated.count === 0) throw notFound("Client");
  res.json({ ok: true });
});

/** Everything SubTrack stores about one client, as a JSON file (a client's request under the personal data law). */
clientsRouter.get("/:id/export", requireRole("OWNER"), async (req, res) => {
  const clientId = id.parse(req.params.id);
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    include: {
      passes: { include: { passType: { select: { name: true } }, freezes: true } },
      visits: { include: { session: { include: { classType: { select: { name: true } } } } } },
      conversations: { include: { messages: { select: { direction: true, text: true, createdAt: true } } } },
    },
  });
  if (!client) throw notFound("Client");
  const data = {
    exportedAt: new Date().toISOString(),
    client: {
      fullName: client.fullName,
      phone: client.phone,
      birthDate: client.birthDate?.toISOString().slice(0, 10) ?? null,
      source: client.source,
      notes: client.notes,
      createdAt: client.createdAt,
      consentAt: client.consentAt,
      consentNote: client.consentNote,
    },
    passes: client.passes.map((p) => ({
      name: p.passType.name,
      soldAt: p.soldAt,
      pricePaid: p.pricePaid,
      paymentMethod: p.paymentMethod,
      startsOn: p.startsOn,
      endsOn: p.endsOn,
      sessionsTotal: p.sessionsTotal,
      sessionsUsed: p.sessionsUsed,
      freezes: p.freezes.map((f) => ({ startsOn: f.startsOn, endsOn: f.endsOn })),
    })),
    visits: client.visits.map((v) => ({ class: v.session.classType.name, at: v.session.startsAt, trial: v.isTrial })),
    chats: client.conversations.map((c) => ({ channel: c.channel, messages: c.messages })),
  };
  res.setHeader("Content-Disposition", `attachment; filename="client-${client.id}.json"`);
  res.json(data);
});

/**
 * Erases a client's personal data on request. Name, phone, birthday and notes are replaced and
 * their chats are deleted. Passes and visits stay without the name, so payroll and reports stay correct.
 */
clientsRouter.delete("/:id/personal-data", requireRole("OWNER"), async (req, res) => {
  const clientId = id.parse(req.params.id);
  const client = await prisma.client.findUnique({ where: { id: clientId } });
  if (!client) throw notFound("Client");
  if (client.anonymizedAt) throw new AppError(409, "ALREADY_ERASED", "This client's data was already erased.");
  await prisma.$transaction([
    prisma.conversation.deleteMany({ where: { clientId } }),
    prisma.client.update({
      where: { id: clientId },
      data: {
        fullName: `Erased client #${clientId}`,
        phone: `erased-${clientId}`,
        birthDate: null,
        notes: null,
        consentNote: null,
        anonymizedAt: new Date(),
        portalToken: null,
        portalPinHash: null,
      },
    }),
  ]);
  res.json({ ok: true });
});

/** One client with all passes and recent visits. */
clientsRouter.get("/:id", async (req, res) => {
  const clientId = id.parse(req.params.id);
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    include: {
      passes: { include: passInclude, orderBy: { soldAt: "desc" } },
      visits: {
        orderBy: { checkedInAt: "desc" },
        take: 50,
        include: { session: { include: { classType: true, teacher: true } }, pass: { include: { passType: true } } },
      },
      paymentRequests: { where: { status: "PENDING" }, include: { passType: true }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!client) throw notFound("Client");
  const passes = client.passes.map((p) => toPassView(p));
  res.json({
    client: {
      id: client.id,
      fullName: client.fullName,
      phone: client.phone,
      birthDate: client.birthDate?.toISOString().slice(0, 10) ?? null,
      source: client.source,
      notes: client.notes,
      cameForTrial: client.cameForTrial,
      convertedAt: client.convertedAt,
      createdAt: client.createdAt,
      consentAt: client.consentAt,
      consentNote: client.consentNote,
      importedAt: client.importedAt,
      anonymizedAt: client.anonymizedAt,
      isTrial: client.cameForTrial && !client.convertedAt && client.passes.length === 0,
      portalToken: client.portalToken,
    },
    paymentRequests: client.paymentRequests.map((r) => ({
      id: r.id,
      passTypeId: r.passTypeId,
      passType: r.passType.name,
      amount: r.amount,
      createdAt: r.createdAt,
    })),
    currentPass: currentPass(passes),
    passes,
    visits: client.visits.map((v) => ({
      id: v.id,
      day: dayOf(v.session.startsAt),
      time: timeOf(v.session.startsAt),
      classType: v.session.classType.name,
      teacher: v.session.teacher.name,
      pass: v.isTrial ? "Trial lesson" : (v.pass?.passType.name ?? "—"),
    })),
  });
});

/**
 * Gives the client access to the client app: a personal link and a 6-digit login code (shown once).
 * Pressing it again replaces both, so a lost phone or a leaked link can be cut off.
 */
clientsRouter.post("/:id/portal-link", async (req, res) => {
  const clientId = id.parse(req.params.id);
  const client = await prisma.client.findUnique({ where: { id: clientId } });
  if (!client) throw notFound("Client");
  if (client.anonymizedAt) throw new AppError(409, "ANONYMIZED", "This client's data was erased.");
  if (!client.consentAt) throw new AppError(409, "NO_CONSENT", "Record the client's consent first.");
  res.json(await createPortalAccess(clientId));
});

/** The admin could not find the client's Kaspi payment. */
clientsRouter.post("/:id/payment-requests/:requestId/decline", async (req, res) => {
  const clientId = id.parse(req.params.id);
  const requestId = id.parse(req.params.requestId);
  const result = await prisma.paymentRequest.updateMany({
    where: { id: requestId, clientId, status: "PENDING" },
    data: { status: "DECLINED", handledAt: new Date() },
  });
  if (result.count === 0) throw notFound("Payment request");
  res.json({ ok: true });
});
