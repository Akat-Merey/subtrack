import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.ts";
import { endOfMonth, startOfMonth, today, toDbDate } from "../lib/dates.ts";
import { AppError, notFound } from "../lib/errors.ts";
import { day, id } from "../lib/validate.ts";
import { currentUser, requireRole } from "../middleware/auth.ts";
import { payrollForPeriod } from "../services/payroll.ts";

export const payrollRouter = Router();

const periodQuery = z
  .object({ from: day.optional(), to: day.optional() })
  .transform((v) => ({ from: v.from ?? startOfMonth(today()), to: v.to ?? endOfMonth(today()) }))
  .refine((v) => v.from <= v.to, "The period must start before it ends.");

async function findRun(from: string, to: string) {
  return prisma.payrollRun.findUnique({ where: { periodFrom_periodTo: { periodFrom: toDbDate(from), periodTo: toDbDate(to) } } });
}

/** Pay for every teacher in a period. Owner only. */
payrollRouter.get("/", requireRole("OWNER"), async (req, res) => {
  const { from, to } = periodQuery.parse(req.query);
  const teachers = await payrollForPeriod(from, to);
  const run = await findRun(from, to);
  res.json({
    from,
    to,
    teachers: teachers.map(({ lines: _lines, ...t }) => t),
    totals: {
      classes: teachers.reduce((s, t) => s + t.classes, 0),
      students: teachers.reduce((s, t) => s + t.students, 0),
      amount: teachers.reduce((s, t) => s + t.total, 0),
    },
    confirmedAt: run?.confirmedAt ?? null,
  });
});

/** One teacher's breakdown. The owner can open anyone's; a teacher only their own. */
payrollRouter.get("/teachers/:id", requireRole("OWNER", "TEACHER"), async (req, res) => {
  const teacherId = id.parse(req.params.id);
  const user = currentUser(req);
  if (user.role === "TEACHER" && user.id !== teacherId) {
    throw new AppError(403, "FORBIDDEN", "You can only see your own pay.");
  }
  const teacher = await prisma.user.findUnique({ where: { id: teacherId } });
  if (!teacher) throw notFound("Teacher");
  const { from, to } = periodQuery.parse(req.query);
  const [result] = await payrollForPeriod(from, to, teacherId);
  const run = await findRun(from, to);
  res.json({
    from,
    to,
    teacher: { id: teacher.id, name: teacher.name },
    pay: result ?? { teacherId, teacherName: teacher.name, classes: 0, students: 0, total: 0, missingRates: 0, lines: [] },
    confirmedAt: run?.confirmedAt ?? null,
  });
});

const confirmBody = z.object({ from: day, to: day });

/** Saves the payroll for a period so it no longer changes. */
payrollRouter.post("/confirm", requireRole("OWNER"), async (req, res) => {
  const { from, to } = confirmBody.parse(req.body);
  if (to >= today()) throw new AppError(409, "PERIOD_NOT_OVER", "A period can be confirmed only after it has ended.");
  if (await findRun(from, to)) throw new AppError(409, "ALREADY_CONFIRMED", "This period is already confirmed.");
  const teachers = await payrollForPeriod(from, to);
  const run = await prisma.payrollRun.create({
    data: {
      periodFrom: toDbDate(from),
      periodTo: toDbDate(to),
      total: teachers.reduce((s, t) => s + t.total, 0),
      lines: {
        create: teachers.map((t) => ({ teacherId: t.teacherId, classCount: t.classes, students: t.students, amount: t.total })),
      },
    },
  });
  res.status(201).json({ confirmedAt: run.confirmedAt, total: run.total });
});
