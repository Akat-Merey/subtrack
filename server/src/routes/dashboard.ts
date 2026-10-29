import { Router } from "express";
import { prisma } from "../db.ts";
import { addDays, startOfDay, startOfMonth, timeOf, today } from "../lib/dates.ts";
import { currentUser } from "../middleware/auth.ts";
import { payrollForPeriod } from "../services/payroll.ts";
import { currentPass, passInclude, toPassView } from "../services/passView.ts";

export const dashboardRouter = Router();

async function sessionsOn(day: string, teacherId?: number) {
  const sessions = await prisma.classSession.findMany({
    where: { startsAt: { gte: startOfDay(day), lt: startOfDay(addDays(day, 1)) }, ...(teacherId ? { teacherId } : {}) },
    include: { classType: true, teacher: true, hall: true, _count: { select: { visits: true } } },
    orderBy: { startsAt: "asc" },
  });
  const now = new Date();
  return sessions.map((s) => ({
    id: s.id,
    time: timeOf(s.startsAt),
    classType: s.classType.name,
    teacher: s.teacher.name,
    hall: s.hall.name,
    capacity: s.capacity,
    came: s._count.visits,
    started: s.startsAt <= now,
  }));
}

/** Clients whose passes need attention: ending soon, recently expired, trials without a pass. */
async function attention() {
  const clients = await prisma.client.findMany({ include: { passes: { include: passInclude } } });
  const items: { kind: "ENDING_SOON" | "EXPIRED" | "TRIAL"; clientId: number; client: string; detail: string }[] = [];
  const day = today();
  for (const c of clients) {
    const pass = currentPass(c.passes.map((p) => toPassView(p, day)));
    if (pass?.status === "ENDING_SOON") {
      const detail = pass.sessionsLeft !== null && pass.sessionsLeft <= 1 ? `${pass.sessionsLeft} session left` : pass.daysLeft === 0 ? "pass ends today" : `pass ends in ${pass.daysLeft} ${pass.daysLeft === 1 ? "day" : "days"}`;
      items.push({ kind: "ENDING_SOON", clientId: c.id, client: c.fullName, detail });
    } else if (pass?.status === "EXPIRED" && pass.endsOn && pass.endsOn >= addDays(day, -30)) {
      items.push({ kind: "EXPIRED", clientId: c.id, client: c.fullName, detail: "not renewed" });
    } else if (!pass && c.cameForTrial && !c.convertedAt) {
      items.push({ kind: "TRIAL", clientId: c.id, client: c.fullName, detail: "trial, no pass yet" });
    }
  }
  const order = { ENDING_SOON: 0, EXPIRED: 1, TRIAL: 2 };
  return items.sort((a, b) => order[a.kind] - order[b.kind]);
}

dashboardRouter.get("/", async (req, res) => {
  const user = currentUser(req);
  const day = today();
  const dayStart = startOfDay(day);
  const dayEnd = startOfDay(addDays(day, 1));

  if (user.role === "TEACHER") {
    const [sessions, studentsThisMonth, [pay]] = await Promise.all([
      sessionsOn(day, user.id),
      prisma.visit.count({ where: { session: { teacherId: user.id, startsAt: { gte: startOfDay(startOfMonth(day)) } } } }),
      payrollForPeriod(startOfMonth(day), day, user.id),
    ]);
    res.json({ role: "TEACHER", today: day, sessions, studentsThisMonth, paySoFar: pay?.total ?? 0 });
    return;
  }

  const [sessions, items, visitsToday] = await Promise.all([
    sessionsOn(day),
    attention(),
    prisma.visit.count({ where: { checkedInAt: { gte: dayStart, lt: dayEnd } } }),
  ]);

  if (user.role === "ADMIN") {
    const trialsToday = await prisma.visit.findMany({
      where: { isTrial: true, session: { startsAt: { gte: dayStart, lt: dayEnd } } },
      include: { client: true, session: { include: { classType: true } } },
    });
    res.json({
      role: "ADMIN",
      today: day,
      visitsToday,
      sessions,
      endingSoon: items.filter((i) => i.kind === "ENDING_SOON").slice(0, 6),
      trialsToday: trialsToday.map((v) => ({ time: timeOf(v.session.startsAt), client: v.client.fullName, clientId: v.clientId, classType: v.session.classType.name })),
    });
    return;
  }

  // OWNER
  const monthStart = startOfDay(startOfMonth(day));
  const thirtyDaysAgo = startOfDay(addDays(day, -30));
  const [allPasses, income, trialClients] = await Promise.all([
    prisma.pass.findMany({ include: passInclude }),
    prisma.pass.aggregate({ _sum: { pricePaid: true }, where: { soldAt: { gte: monthStart } } }),
    prisma.client.findMany({ where: { cameForTrial: true, createdAt: { gte: thirtyDaysAgo } }, select: { convertedAt: true } }),
  ]);
  const views = allPasses.map((p) => toPassView(p, day));
  const converted = trialClients.filter((c) => c.convertedAt).length;
  res.json({
    role: "OWNER",
    today: day,
    figures: {
      visitsToday,
      activePasses: views.filter((v) => v.usable).length,
      endingThisWeek: views.filter((v) => v.usable && v.daysLeft !== null && v.daysLeft <= 7).length,
      incomeThisMonth: income._sum.pricePaid ?? 0,
      trialConversion: trialClients.length ? Math.round((converted / trialClients.length) * 100) : null,
      trialsLast30: trialClients.length,
    },
    sessions,
    attention: items.slice(0, 8),
  });
});
