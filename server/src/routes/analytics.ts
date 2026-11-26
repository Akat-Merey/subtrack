import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.ts";
import { addDays, dayOf, fromDbDate, startOfDay, startOfMonth, toDbDate, today } from "../lib/dates.ts";
import { AppError } from "../lib/errors.ts";
import { day, money } from "../lib/validate.ts";
import { requireRole } from "../middleware/auth.ts";
import { ClientSource } from "../generated/prisma/enums.ts";

export const analyticsRouter = Router();
analyticsRouter.use(requireRole("OWNER"));

const SOURCES = Object.values(ClientSource);
type Source = (typeof SOURCES)[number] | "UNKNOWN";

const rangeQuery = z.object({ from: day.optional(), to: day.optional() });

function range(query: unknown) {
  const q = rangeQuery.parse(query);
  const to = q.to ?? today();
  const from = q.from ?? startOfMonth(to);
  if (from > to) throw new AppError(400, "BAD_RANGE", "The start date must be before the end date.");
  return { from, to, start: startOfDay(from), end: startOfDay(addDays(to, 1)) };
}

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null);
const per = (amount: number, count: number) => (count && amount ? Math.round(amount / count) : null);

/**
 * Where clients come from and what each source costs.
 * New clients = cards created in the period; "paying" = those who have bought at least one pass by now.
 * Revenue = passes sold in the period, grouped by the buyer's source.
 */
analyticsRouter.get("/", async (req, res) => {
  const { from, to, start, end } = range(req.query);

  const [newClients, sales, spend, conversations] = await Promise.all([
    prisma.client.findMany({
      where: { createdAt: { gte: start, lt: end } },
      select: {
        id: true,
        source: true,
        cameForTrial: true,
        _count: { select: { passes: true } },
        visits: { where: { isTrial: true }, select: { id: true }, take: 1 },
      },
    }),
    prisma.pass.findMany({
      where: { soldAt: { gte: start, lt: end } },
      select: { pricePaid: true, client: { select: { source: true } }, soldBy: { select: { id: true, name: true } } },
    }),
    prisma.adSpend.findMany({ where: { month: { gte: toDbDate(startOfMonth(from)), lte: toDbDate(to) } } }),
    prisma.conversation.findMany({ where: { createdAt: { gte: start, lt: end } }, select: { channel: true, status: true, clientId: true } }),
  ]);

  const bySource = new Map<Source, { newClients: number; paying: number; revenue: number; adSpend: number }>();
  const row = (s: Source) => {
    if (!bySource.has(s)) bySource.set(s, { newClients: 0, paying: 0, revenue: 0, adSpend: 0 });
    return bySource.get(s)!;
  };
  for (const c of newClients) {
    const r = row(c.source ?? "UNKNOWN");
    r.newClients++;
    if (c._count.passes > 0) r.paying++;
  }
  for (const p of sales) row(p.client.source ?? "UNKNOWN").revenue += p.pricePaid;
  for (const s of spend) row(s.source).adSpend += s.amount;

  const sources = [...bySource.entries()]
    .map(([source, r]) => ({
      source,
      ...r,
      conversion: pct(r.paying, r.newClients),
      costPerClient: per(r.adSpend, r.newClients),
      costPerPaying: per(r.adSpend, r.paying),
      // revenue per tenge of advertising; null when nothing was spent
      returnOnSpend: r.adSpend ? Math.round((r.revenue / r.adSpend) * 100) / 100 : null,
    }))
    .sort((a, b) => b.newClients - a.newClients || b.revenue - a.revenue);

  const triedTrial = newClients.filter((c) => c.cameForTrial || c.visits.length > 0);
  const funnel = {
    newClients: newClients.length,
    trial: triedTrial.length,
    trialToPass: triedTrial.filter((c) => c._count.passes > 0).length,
    paying: newClients.filter((c) => c._count.passes > 0).length,
  };

  const channels = ["TELEGRAM", "WHATSAPP", "INSTAGRAM"].map((channel) => {
    const list = conversations.filter((c) => c.channel === channel);
    const won = list.filter((c) => c.status === "WON").length;
    return {
      channel,
      chats: list.length,
      open: list.filter((c) => ["NEW", "IN_PROGRESS", "TRIAL_BOOKED"].includes(c.status)).length,
      won,
      lost: list.filter((c) => c.status === "LOST").length,
      winRate: pct(won, list.length),
    };
  });

  const sellers = new Map<number, { name: string; passes: number; revenue: number }>();
  for (const p of sales) {
    const s = sellers.get(p.soldBy.id) ?? { name: p.soldBy.name, passes: 0, revenue: 0 };
    s.passes++;
    s.revenue += p.pricePaid;
    sellers.set(p.soldBy.id, s);
  }

  const totals = {
    newClients: funnel.newClients,
    paying: funnel.paying,
    revenue: sales.reduce((s, p) => s + p.pricePaid, 0),
    passesSold: sales.length,
    adSpend: spend.reduce((s, a) => s + a.amount, 0),
  };

  res.json({
    from,
    to,
    totals: { ...totals, costPerClient: per(totals.adSpend, totals.newClients), costPerPaying: per(totals.adSpend, totals.paying) },
    sources,
    funnel,
    channels,
    sellers: [...sellers.entries()].map(([id, s]) => ({ id, ...s })).sort((a, b) => b.revenue - a.revenue),
    months: await monthlySales(to),
  });
});

/** Pass sales for the last six months, split into first purchases and renewals. */
async function monthlySales(to: string) {
  const firstMonth = startOfMonth(addDays(startOfMonth(to), -150));
  const passes = await prisma.pass.findMany({
    where: { soldAt: { gte: startOfDay(firstMonth), lt: startOfDay(addDays(to, 1)) } },
    select: { soldAt: true, pricePaid: true, clientId: true, id: true },
    orderBy: { soldAt: "asc" },
  });
  // a pass is a renewal if the client had bought one before it
  const firstPass = await prisma.pass.groupBy({ by: ["clientId"], _min: { soldAt: true } });
  const firstAt = new Map(firstPass.map((f) => [f.clientId, f._min.soldAt!.getTime()]));

  const months: { month: string; revenue: number; firstPurchases: number; renewals: number }[] = [];
  let m = firstMonth;
  while (m <= to) {
    months.push({ month: m, revenue: 0, firstPurchases: 0, renewals: 0 });
    m = startOfMonth(addDays(m, 32));
  }
  for (const p of passes) {
    const bucket = months.find((x) => x.month === startOfMonth(dayOf(p.soldAt)));
    if (!bucket) continue;
    bucket.revenue += p.pricePaid;
    if (firstAt.get(p.clientId) === p.soldAt.getTime()) bucket.firstPurchases++;
    else bucket.renewals++;
  }
  return months;
}

const monthQuery = z.object({ month: day.optional() });

/** Advertising spend for one month, every source listed (0 when nothing was entered). */
analyticsRouter.get("/ad-spend", async (req, res) => {
  const month = startOfMonth(monthQuery.parse(req.query).month ?? today());
  const rows = await prisma.adSpend.findMany({ where: { month: toDbDate(month) } });
  res.json({
    month,
    items: SOURCES.map((source) => ({ source, amount: rows.find((r) => r.source === source)?.amount ?? 0 })),
  });
});

const spendBody = z.object({
  month: day,
  items: z.array(z.object({ source: z.enum(ClientSource), amount: money })).min(1),
});

analyticsRouter.put("/ad-spend", async (req, res) => {
  const body = spendBody.parse(req.body);
  const month = toDbDate(startOfMonth(body.month));
  await prisma.$transaction(
    body.items.map((i) =>
      i.amount === 0
        ? prisma.adSpend.deleteMany({ where: { month, source: i.source } })
        : prisma.adSpend.upsert({
            where: { month_source: { month, source: i.source } },
            create: { month, source: i.source, amount: i.amount },
            update: { amount: i.amount },
          }),
    ),
  );
  res.json({ month: fromDbDate(month) });
});
