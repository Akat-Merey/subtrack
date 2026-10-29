import { prisma } from "../db.ts";
import { addDays, dayOf, startOfDay, timeOf, type Day } from "../lib/dates.ts";

export interface PayrollSession {
  sessionId: number;
  teacherId: number;
  teacherName: string;
  classTypeId: number;
  classTypeName: string;
  startsAt: Date;
  students: number;
}

export interface Rate {
  teacherId: number;
  classTypeId: number;
  rule: "PER_STUDENT" | "PER_CLASS";
  amount: number;
  minimumPerClass: number | null;
}

export interface PayrollLineView {
  sessionId: number;
  day: Day;
  time: string;
  classTypeName: string;
  students: number;
  rule: "PER_STUDENT" | "PER_CLASS" | null;
  rate: number | null;
  minimumApplied: boolean;
  amount: number;
  missingRate: boolean;
}

export interface TeacherPay {
  teacherId: number;
  teacherName: string;
  classes: number;
  students: number;
  total: number;
  missingRates: number;
  lines: PayrollLineView[];
}

/** Pay for one class, following the teacher's rate for that class type. */
export function payForClass(students: number, rate: Rate | undefined) {
  if (!rate) return { amount: 0, minimumApplied: false };
  if (rate.rule === "PER_CLASS") return { amount: rate.amount, minimumApplied: false };
  const byStudents = students * rate.amount;
  const minimum = rate.minimumPerClass ?? 0;
  return byStudents < minimum ? { amount: minimum, minimumApplied: true } : { amount: byStudents, minimumApplied: false };
}

/**
 * Pure calculation: classes and rates in, pay per teacher out.
 * Classes nobody came to are not paid, because they did not take place.
 */
export function calculatePayroll(sessions: PayrollSession[], rates: Rate[]): TeacherPay[] {
  const rateFor = new Map(rates.map((r) => [`${r.teacherId}:${r.classTypeId}`, r]));
  const byTeacher = new Map<number, TeacherPay>();

  for (const s of sessions) {
    if (s.students === 0) continue;
    const rate = rateFor.get(`${s.teacherId}:${s.classTypeId}`);
    const { amount, minimumApplied } = payForClass(s.students, rate);
    let t = byTeacher.get(s.teacherId);
    if (!t) {
      t = { teacherId: s.teacherId, teacherName: s.teacherName, classes: 0, students: 0, total: 0, missingRates: 0, lines: [] };
      byTeacher.set(s.teacherId, t);
    }
    t.classes += 1;
    t.students += s.students;
    t.total += amount;
    if (!rate) t.missingRates += 1;
    t.lines.push({
      sessionId: s.sessionId,
      day: dayOf(s.startsAt),
      time: timeOf(s.startsAt),
      classTypeName: s.classTypeName,
      students: s.students,
      rule: rate?.rule ?? null,
      rate: rate?.amount ?? null,
      minimumApplied,
      amount,
      missingRate: !rate,
    });
  }
  return [...byTeacher.values()].sort((a, b) => a.teacherName.localeCompare(b.teacherName));
}

/** Loads the classes held in a period (both days included) and calculates pay. */
export async function payrollForPeriod(from: Day, to: Day, teacherId?: number, now = new Date()) {
  const end = startOfDay(addDays(to, 1));
  const sessions = await prisma.classSession.findMany({
    where: {
      startsAt: { gte: startOfDay(from), lt: end < now ? end : now }, // only classes that have already happened
      ...(teacherId ? { teacherId } : {}),
    },
    include: { teacher: true, classType: true, _count: { select: { visits: true } } },
    orderBy: { startsAt: "desc" },
  });
  const rates = await prisma.payRate.findMany(teacherId ? { where: { teacherId } } : undefined);
  return calculatePayroll(
    sessions.map((s) => ({
      sessionId: s.id,
      teacherId: s.teacherId,
      teacherName: s.teacher.name,
      classTypeId: s.classTypeId,
      classTypeName: s.classType.name,
      startsAt: s.startsAt,
      students: s._count.visits,
    })),
    rates,
  );
}
