import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../db.ts";
import { startOfDay, startOfMonth, today } from "../lib/dates.ts";
import { AppError, notFound } from "../lib/errors.ts";
import { id, money } from "../lib/validate.ts";
import { requireRole } from "../middleware/auth.ts";
import { PayRule, Role } from "../generated/prisma/enums.ts";

export const staffRouter = Router();

/** Teachers for pickers (schedule). Owner and admin. */
staffRouter.get("/teachers", requireRole("OWNER", "ADMIN"), async (_req, res) => {
  const teachers = await prisma.user.findMany({
    where: { active: true, role: { in: ["TEACHER", "OWNER"] } },
    select: { id: true, name: true, role: true },
    orderBy: { name: "asc" },
  });
  res.json({ teachers });
});

staffRouter.use(requireRole("OWNER"));

staffRouter.get("/", async (_req, res) => {
  const monthStart = startOfDay(startOfMonth(today()));
  const users = await prisma.user.findMany({
    include: {
      payRates: { include: { classType: true } },
      _count: { select: { teaching: { where: { startsAt: { gte: monthStart, lt: new Date() } } } } },
    },
    orderBy: [{ role: "asc" }, { name: "asc" }],
  });
  res.json({
    staff: users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      role: u.role,
      active: u.active,
      classTypes: u.payRates.map((r) => r.classType.name),
      payRules: [...new Set(u.payRates.map((r) => r.rule))],
      classesThisMonth: u._count.teaching,
    })),
  });
});

const createBody = z.object({
  name: z.string().trim().min(2, "Enter a name."),
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
  phone: z.string().trim().optional(),
  role: z.enum(Role),
  password: z.string().min(8, "Use at least 8 characters."),
});

staffRouter.post("/", async (req, res) => {
  const body = createBody.parse(req.body);
  const user = await prisma.user.create({
    data: { name: body.name, email: body.email, phone: body.phone || null, role: body.role, passwordHash: await bcrypt.hash(body.password, 10) },
  });
  res.status(201).json({ user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

staffRouter.get("/:id", async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: id.parse(req.params.id) }, include: { payRates: true } });
  if (!user) throw notFound("Staff member");
  const classTypes = await prisma.classType.findMany({ orderBy: { name: "asc" } });
  res.json({
    user: { id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role, createdAt: user.createdAt },
    // one row per class type, with the current rate if there is one
    rates: classTypes.map((ct) => {
      const r = user.payRates.find((x) => x.classTypeId === ct.id);
      return { classTypeId: ct.id, classType: ct.name, rule: r?.rule ?? null, amount: r?.amount ?? null, minimumPerClass: r?.minimumPerClass ?? null };
    }),
  });
});

const ratesBody = z.object({
  rates: z.array(
    z.object({
      classTypeId: id,
      rule: z.enum(PayRule).nullable(), // null = this teacher does not teach the class type
      amount: money.nullable(),
      minimumPerClass: money.nullable(),
    }),
  ),
});

/** Replaces a teacher's pay rates. */
staffRouter.put("/:id/rates", async (req, res) => {
  const teacherId = id.parse(req.params.id);
  const { rates } = ratesBody.parse(req.body);
  const teacher = await prisma.user.findUnique({ where: { id: teacherId } });
  if (!teacher) throw notFound("Staff member");
  if (teacher.role === "ADMIN") throw new AppError(400, "NOT_A_TEACHER", "Administrators do not have pay rates.");
  for (const r of rates) {
    if (r.rule && r.amount === null) throw new AppError(400, "MISSING_AMOUNT", "Enter an amount for every class type with a pay rule.");
  }
  await prisma.$transaction([
    prisma.payRate.deleteMany({ where: { teacherId } }),
    prisma.payRate.createMany({
      data: rates
        .filter((r) => r.rule && r.amount !== null)
        .map((r) => ({
          teacherId,
          classTypeId: r.classTypeId,
          rule: r.rule!,
          amount: r.amount!,
          minimumPerClass: r.rule === "PER_STUDENT" ? r.minimumPerClass : null,
        })),
    }),
  ]);
  res.json({ ok: true });
});
