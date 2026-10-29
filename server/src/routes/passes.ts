import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.ts";
import { startOfDay, startOfMonth, today } from "../lib/dates.ts";
import { notFound } from "../lib/errors.ts";
import { day, id, money } from "../lib/validate.ts";
import { currentUser, requireRole } from "../middleware/auth.ts";
import { freezePass, sellPass } from "../services/passes.ts";
import { passInclude, toPassView } from "../services/passView.ts";
import { PassKind, PassStart, PaymentMethod } from "../generated/prisma/enums.ts";

// ---------------------------------------------------------------- pass types (Pass Builder)

export const passTypesRouter = Router();

passTypesRouter.get("/", requireRole("OWNER", "ADMIN"), async (req, res) => {
  const owner = currentUser(req).role === "OWNER";
  const monthStart = startOfDay(startOfMonth(today()));
  const types = await prisma.passType.findMany({
    where: owner ? undefined : { onSale: true },
    include: { classTypes: true, _count: { select: { passes: { where: { soldAt: { gte: monthStart } } } } } },
    orderBy: [{ onSale: "desc" }, { price: "asc" }],
  });
  res.json({
    passTypes: types.map(({ _count, ...t }) => ({ ...t, soldThisMonth: _count.passes })),
  });
});

const passTypeBody = z
  .object({
    name: z.string().trim().min(2, "Give the pass a name.").max(80),
    kind: z.enum(PassKind),
    price: money,
    sessions: z.coerce.number().int().min(1, "At least 1 session.").max(200).nullable().optional(),
    validDays: z.coerce.number().int().min(1, "At least 1 day.").max(730),
    startRule: z.enum(PassStart),
    maxVisitsPerDay: z.coerce.number().int().min(1).max(10).nullable().optional(),
    freezesAllowed: z.coerce.number().int().min(0).max(10),
    maxFreezeDays: z.coerce.number().int().min(0).max(90),
    onSale: z.boolean().default(true),
    classTypeIds: z.array(id).default([]),
  })
  .refine((v) => v.kind === "UNLIMITED" || (v.sessions ?? 0) >= 1, { path: ["sessions"], message: "Enter the number of sessions." })
  .refine((v) => v.freezesAllowed === 0 || v.maxFreezeDays > 0, { path: ["maxFreezeDays"], message: "Set how long a freeze can last." });

function passTypeData(body: z.infer<typeof passTypeBody>) {
  return {
    name: body.name,
    kind: body.kind,
    price: body.price,
    sessions: body.kind === "SESSIONS" ? body.sessions! : null,
    validDays: body.validDays,
    startRule: body.startRule,
    maxVisitsPerDay: body.maxVisitsPerDay ?? null,
    freezesAllowed: body.freezesAllowed,
    maxFreezeDays: body.freezesAllowed === 0 ? 0 : body.maxFreezeDays,
    onSale: body.onSale,
  };
}

passTypesRouter.post("/", requireRole("OWNER"), async (req, res) => {
  const body = passTypeBody.parse(req.body);
  const passType = await prisma.passType.create({
    data: { ...passTypeData(body), classTypes: { connect: body.classTypeIds.map((cid) => ({ id: cid })) } },
    include: { classTypes: true },
  });
  res.status(201).json({ passType });
});

passTypesRouter.get("/:id", requireRole("OWNER"), async (req, res) => {
  const passType = await prisma.passType.findUnique({ where: { id: id.parse(req.params.id) }, include: { classTypes: true } });
  if (!passType) throw notFound("Pass type");
  res.json({ passType });
});

// Editing a pass type only affects passes sold afterwards: sold passes keep their own copy of the rules.
passTypesRouter.put("/:id", requireRole("OWNER"), async (req, res) => {
  const passTypeId = id.parse(req.params.id);
  const body = passTypeBody.parse(req.body);
  const existing = await prisma.passType.findUnique({ where: { id: passTypeId } });
  if (!existing) throw notFound("Pass type");
  const passType = await prisma.passType.update({
    where: { id: passTypeId },
    data: { ...passTypeData(body), classTypes: { set: body.classTypeIds.map((cid) => ({ id: cid })) } },
    include: { classTypes: true },
  });
  res.json({ passType });
});

// ---------------------------------------------------------------- sold passes

export const passesRouter = Router();
passesRouter.use(requireRole("OWNER", "ADMIN"));

const listQuery = z.object({
  status: z.enum(["all", "active", "ending", "frozen", "expired"]).default("all"),
});

passesRouter.get("/", async (req, res) => {
  const { status } = listQuery.parse(req.query);
  const passes = await prisma.pass.findMany({
    include: { ...passInclude, client: { select: { id: true, fullName: true } } },
    orderBy: { soldAt: "desc" },
    take: 300,
  });
  const rows = passes.map((p) => ({ ...toPassView(p), client: p.client }));
  const match: Record<string, (r: (typeof rows)[number]) => boolean> = {
    all: () => true,
    active: (r) => r.status === "ACTIVE" || r.status === "NOT_STARTED",
    ending: (r) => r.status === "ENDING_SOON",
    frozen: (r) => r.status === "FROZEN",
    expired: (r) => r.status === "EXPIRED",
  };
  const monthStart = startOfDay(startOfMonth(today()));
  res.json({
    passes: rows.filter(match[status]),
    summary: {
      active: rows.filter((r) => r.usable).length,
      endingSoon: rows.filter((r) => r.status === "ENDING_SOON").length,
      frozen: rows.filter((r) => r.status === "FROZEN").length,
      soldThisMonth: passes.filter((p) => p.soldAt >= monthStart).length,
    },
  });
});

const sellBody = z.object({
  clientId: id,
  passTypeId: id,
  paymentMethod: z.enum(PaymentMethod),
});

passesRouter.post("/", async (req, res) => {
  const body = sellBody.parse(req.body);
  const pass = await sellPass({ ...body, soldById: currentUser(req).id });
  res.status(201).json({ pass });
});

const freezeBody = z.object({
  from: day,
  to: day,
  reason: z.string().trim().max(120).optional(),
});

passesRouter.post("/:id/freeze", async (req, res) => {
  const body = freezeBody.parse(req.body);
  const result = await freezePass({ passId: id.parse(req.params.id), ...body, userId: currentUser(req).id });
  res.json(result);
});
