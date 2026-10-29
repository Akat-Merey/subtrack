import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.ts";
import { dayOf, timeOf, toDbDate } from "../lib/dates.ts";
import { notFound } from "../lib/errors.ts";
import { day, id, phone } from "../lib/validate.ts";
import { requireRole } from "../middleware/auth.ts";
import { currentPass, passInclude, toPassView } from "../services/passView.ts";
import { ClientSource } from "../generated/prisma/enums.ts";

export const clientsRouter = Router();
clientsRouter.use(requireRole("OWNER", "ADMIN"));

const listQuery = z.object({
  q: z.string().trim().optional(),
  status: z.enum(["all", "active", "ending", "expired", "frozen", "trial"]).default("all"),
});

/** Client list with search and a status filter. */
clientsRouter.get("/", async (req, res) => {
  const { q, status } = listQuery.parse(req.query);
  const digits = q?.replace(/\D/g, "") ?? "";
  const clients = await prisma.client.findMany({
    where: q
      ? {
          OR: [
            { fullName: { contains: q, mode: "insensitive" } },
            ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : []),
          ],
        }
      : undefined,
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
    },
  });
  res.status(201).json({ client });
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
      isTrial: client.cameForTrial && !client.convertedAt && client.passes.length === 0,
    },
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
