import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.ts";
import { addDays, dayOf, startOfDay, startOfWeek, timeOf, today, zonedToUtc } from "../lib/dates.ts";
import { AppError, notFound } from "../lib/errors.ts";
import { day, id, time } from "../lib/validate.ts";
import { currentUser, requireRole } from "../middleware/auth.ts";
import { currentPass, passInclude, toPassView } from "../services/passView.ts";

export const scheduleRouter = Router();

const weekQuery = z.object({ week: day.optional() });

/** One week of classes, Monday to Sunday. Every role can see the schedule. */
scheduleRouter.get("/", async (req, res) => {
  const { week } = weekQuery.parse(req.query);
  const monday = startOfWeek(week ?? today());
  const sessions = await prisma.classSession.findMany({
    where: { startsAt: { gte: startOfDay(monday), lt: startOfDay(addDays(monday, 7)) } },
    include: { classType: true, teacher: true, hall: true, _count: { select: { visits: true } } },
    orderBy: { startsAt: "asc" },
  });
  res.json({
    weekStart: monday,
    today: today(),
    sessions: sessions.map((s) => ({
      id: s.id,
      day: dayOf(s.startsAt),
      time: timeOf(s.startsAt),
      durationMin: s.durationMin,
      classType: s.classType.name,
      teacherId: s.teacherId,
      teacher: s.teacher.name,
      hallId: s.hallId,
      hall: s.hall.name,
      capacity: s.capacity,
      booked: s._count.visits,
    })),
  });
});

const createBody = z.object({
  classTypeId: id,
  teacherId: id,
  hallId: id,
  firstDay: day,
  time,
  durationMin: z.coerce.number().int().min(15).max(240),
  capacity: z.coerce.number().int().min(1).max(200),
  repeatWeeks: z.coerce.number().int().min(1).max(12).default(1),
});

/** Adds a class, optionally repeating every week. Refuses if the hall or the teacher is busy at that time. */
scheduleRouter.post("/", requireRole("OWNER"), async (req, res) => {
  const body = createBody.parse(req.body);
  const teacher = await prisma.user.findUnique({ where: { id: body.teacherId } });
  if (!teacher || teacher.role === "ADMIN" || !teacher.active) {
    throw new AppError(400, "NOT_A_TEACHER", "Choose an active teacher.");
  }
  const starts = Array.from({ length: body.repeatWeeks }, (_, i) => zonedToUtc(addDays(body.firstDay, i * 7), body.time));
  if (starts[0] < new Date()) throw new AppError(400, "PAST", "The first class must be in the future.");

  // Look for any existing class in the same hall or with the same teacher that overlaps.
  const ms = body.durationMin * 60_000;
  const nearby = await prisma.classSession.findMany({
    where: {
      OR: [{ hallId: body.hallId }, { teacherId: body.teacherId }],
      startsAt: { gte: new Date(starts[0].getTime() - 6 * 3_600_000), lte: new Date(starts.at(-1)!.getTime() + ms) },
    },
    include: { classType: true, hall: true, teacher: true },
  });
  for (const start of starts) {
    const conflict = nearby.find((s) => {
      const sEnd = s.startsAt.getTime() + s.durationMin * 60_000;
      return s.startsAt.getTime() < start.getTime() + ms && start.getTime() < sEnd;
    });
    if (conflict) {
      const who = conflict.hallId === body.hallId ? conflict.hall.name : conflict.teacher.name;
      throw new AppError(
        409,
        "CONFLICT",
        `${who} is busy on ${dayOf(conflict.startsAt)} at ${timeOf(conflict.startsAt)} (${conflict.classType.name}).`,
      );
    }
  }

  await prisma.classSession.createMany({
    data: starts.map((startsAt) => ({
      classTypeId: body.classTypeId,
      teacherId: body.teacherId,
      hallId: body.hallId,
      startsAt,
      durationMin: body.durationMin,
      capacity: body.capacity,
    })),
  });
  res.status(201).json({ created: starts.length });
});

/** One class with the list of students who came. Teachers can open only their own classes. */
scheduleRouter.get("/:id", async (req, res) => {
  const sessionId = id.parse(req.params.id);
  const user = currentUser(req);
  const session = await prisma.classSession.findUnique({
    where: { id: sessionId },
    include: {
      classType: true,
      teacher: true,
      hall: true,
      visits: {
        include: { client: { include: { passes: { include: passInclude } } }, pass: { include: passInclude } },
        orderBy: { checkedInAt: "asc" },
      },
      bookings: { include: { client: true }, orderBy: { createdAt: "asc" } },
    },
  });
  if (!session) throw notFound("Class");
  if (user.role === "TEACHER" && session.teacherId !== user.id) {
    throw new AppError(403, "FORBIDDEN", "You can only open your own classes.");
  }
  const rate = await prisma.payRate.findUnique({
    where: { teacherId_classTypeId: { teacherId: session.teacherId, classTypeId: session.classTypeId } },
  });
  res.json({
    session: {
      id: session.id,
      day: dayOf(session.startsAt),
      time: timeOf(session.startsAt),
      endTime: timeOf(new Date(session.startsAt.getTime() + session.durationMin * 60_000)),
      classType: session.classType.name,
      teacher: session.teacher.name,
      hall: session.hall.name,
      capacity: session.capacity,
      payRule: rate?.rule ?? null,
    },
    students: session.visits.map((v) => {
      const pass = v.pass ? toPassView(v.pass) : null;
      return {
        visitId: v.id,
        clientId: v.clientId,
        fullName: v.client.fullName,
        checkedInAt: timeOf(v.checkedInAt),
        isTrial: v.isTrial,
        pass,
        currentPass: currentPass(v.client.passes.map((p) => toPassView(p))),
      };
    }),
    // places reserved from the client app; checkedIn = the client has already been marked
    bookings: session.bookings.map((b) => ({
      clientId: b.clientId,
      fullName: b.client.fullName,
      checkedIn: session.visits.some((v) => v.clientId === b.clientId),
    })),
  });
});
