import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.ts";
import { addDays, startOfDay, timeOf, today } from "../lib/dates.ts";
import { id } from "../lib/validate.ts";
import { currentUser, requireRole } from "../middleware/auth.ts";
import { checkIn, choosePass, undoVisit } from "../services/checkin.ts";
import { currentPass, passInclude, toPassView } from "../services/passView.ts";

export const checkinRouter = Router();
checkinRouter.use(requireRole("OWNER", "ADMIN"));

/** Today's classes, for the class picker on the check-in screen. */
checkinRouter.get("/sessions", async (_req, res) => {
  const day = today();
  const sessions = await prisma.classSession.findMany({
    where: { startsAt: { gte: startOfDay(day), lt: startOfDay(addDays(day, 1)) } },
    include: { classType: true, teacher: true, hall: true, _count: { select: { visits: true, bookings: true } } },
    orderBy: { startsAt: "asc" },
  });
  res.json({
    sessions: sessions.map((s) => ({
      id: s.id,
      time: timeOf(s.startsAt),
      startsAt: s.startsAt,
      classTypeId: s.classTypeId,
      classType: s.classType.name,
      teacher: s.teacher.name,
      hall: s.hall.name,
      capacity: s.capacity,
      booked: s._count.visits,
      appBookings: s._count.bookings,
    })),
  });
});

/** Client search for check-in: each result says whether the client can come in. */
checkinRouter.get("/clients", async (req, res) => {
  const q = z.string().trim().min(1).parse(req.query.q ?? "");
  const digits = q.replace(/\D/g, "");
  const clients = await prisma.client.findMany({
    where: {
      OR: [{ fullName: { contains: q, mode: "insensitive" } }, ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : [])],
    },
    include: { passes: { include: passInclude }, _count: { select: { visits: true } } },
    orderBy: { fullName: "asc" },
    take: 8,
  });
  res.json({
    clients: clients.map((c) => {
      const passes = c.passes.map((p) => toPassView(p));
      const trialAvailable = passes.length === 0 && c.cameForTrial && c._count.visits === 0;
      return {
        id: c.id,
        fullName: c.fullName,
        phone: c.phone,
        pass: currentPass(passes),
        // a client can hold passes for different classes; the screen picks the one for the chosen class
        usablePass: choosePass(passes, -1) ?? passes.find((p) => p.usable) ?? null,
        usablePasses: passes.filter((p) => p.usable),
        trialAvailable,
      };
    }),
  });
});

/** Visits recorded today, newest first. */
checkinRouter.get("/today", async (_req, res) => {
  const day = today();
  const visits = await prisma.visit.findMany({
    where: { checkedInAt: { gte: startOfDay(day), lt: startOfDay(addDays(day, 1)) } },
    include: { client: true, session: { include: { classType: true } } },
    orderBy: { checkedInAt: "desc" },
    take: 50,
  });
  res.json({
    visits: visits.map((v) => ({
      id: v.id,
      time: timeOf(v.checkedInAt),
      client: v.client.fullName,
      clientId: v.clientId,
      classType: v.session.classType.name,
      isTrial: v.isTrial,
    })),
  });
});

const checkinBody = z.object({ clientId: id, sessionId: id });

checkinRouter.post("/", async (req, res) => {
  const body = checkinBody.parse(req.body);
  const result = await checkIn({ ...body, userId: currentUser(req).id });
  res.status(201).json(result);
});

checkinRouter.delete("/:visitId", async (req, res) => {
  await undoVisit(id.parse(req.params.visitId));
  res.json({ ok: true });
});
