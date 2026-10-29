import { prisma } from "../db.ts";
import { addDays, dayOf, startOfDay, toDbDate, today } from "../lib/dates.ts";
import { AppError, notFound } from "../lib/errors.ts";
import { passInclude, toPassView, type PassView } from "./passView.ts";

/** Can this pass be used for this class type? An empty list on the pass type means "every class". */
function covers(pass: PassView, classTypeId: number) {
  return pass.classTypeIds.length === 0 || pass.classTypeIds.includes(classTypeId);
}

/**
 * Picks the pass a visit should be charged to:
 * a usable pass that covers the class, the one that ends soonest first.
 */
export function choosePass(passes: PassView[], classTypeId: number): PassView | null {
  const candidates = passes.filter((p) => p.usable && covers(p, classTypeId));
  candidates.sort((a, b) => (a.endsOn ?? "9999-12-31").localeCompare(b.endsOn ?? "9999-12-31"));
  return candidates[0] ?? null;
}

/**
 * Records a client's visit to a class.
 * In one database transaction it: checks the pass, uses one session, starts the pass if needed, and saves the visit.
 */
export async function checkIn(input: { clientId: number; sessionId: number; userId: number }) {
  const day = today();
  const [client, session] = await Promise.all([
    prisma.client.findUnique({
      where: { id: input.clientId },
      include: { passes: { include: passInclude }, _count: { select: { visits: true } } },
    }),
    prisma.classSession.findUnique({
      where: { id: input.sessionId },
      include: { classType: true, _count: { select: { visits: true } } },
    }),
  ]);
  if (!client) throw notFound("Client");
  if (!session) throw notFound("Class");

  const sessionDay = dayOf(session.startsAt);
  if (sessionDay !== day) {
    throw new AppError(409, "NOT_TODAY", "Visits can only be recorded for today's classes.");
  }
  if (session._count.visits >= session.capacity) {
    throw new AppError(409, "CLASS_FULL", `This class is full (${session.capacity} places).`);
  }
  const already = await prisma.visit.findUnique({ where: { clientId_sessionId: { clientId: client.id, sessionId: session.id } } });
  if (already) {
    throw new AppError(409, "ALREADY_CHECKED_IN", `${client.fullName} is already checked in to this class.`);
  }

  const passes = client.passes.map((p) => toPassView(p, day));

  // A trial client with no passes and no earlier visits comes in on a trial lesson.
  if (passes.length === 0 && client.cameForTrial && client._count.visits === 0) {
    const visit = await prisma.visit.create({
      data: { clientId: client.id, sessionId: session.id, isTrial: true, checkedInById: input.userId },
    });
    return { visitId: visit.id, isTrial: true, pass: null };
  }

  const pass = choosePass(passes, session.classTypeId);
  if (!pass) {
    const frozen = passes.find((p) => p.status === "FROZEN");
    if (frozen) throw new AppError(409, "PASS_FROZEN", "The client's pass is frozen today. Ask whether they want to end the freeze.");
    throw new AppError(409, "NO_ACTIVE_PASS", "The client has no active pass for this class. Sell a pass to record the visit.");
  }

  const record = client.passes.find((p) => p.id === pass.id)!;
  if (record.passType.maxVisitsPerDay) {
    const visitsToday = await prisma.visit.count({
      where: { passId: pass.id, session: { startsAt: { gte: startOfDay(day), lt: startOfDay(addDays(day, 1)) } } },
    });
    if (visitsToday >= record.passType.maxVisitsPerDay) {
      throw new AppError(409, "DAILY_LIMIT", `This pass allows ${record.passType.maxVisitsPerDay} visit(s) per day.`);
    }
  }

  const updatedPass = await prisma.$transaction(async (tx) => {
    if (pass.kind === "SESSIONS") {
      // Uses a session only if one is left. This stays correct even if two admins check in at the same moment.
      const used = await tx.pass.updateMany({
        where: { id: pass.id, sessionsUsed: { lt: pass.sessionsTotal ?? 0 } },
        data: { sessionsUsed: { increment: 1 } },
      });
      if (used.count === 0) throw new AppError(409, "NO_SESSIONS_LEFT", "This pass has no sessions left.");
    }
    if (!pass.startsOn) {
      // First visit on an "on first visit" pass: the validity period starts today.
      await tx.pass.update({
        where: { id: pass.id },
        data: { startsOn: toDbDate(day), endsOn: toDbDate(addDays(day, record.validDays - 1)) },
      });
    }
    const visit = await tx.visit.create({
      data: { clientId: client.id, sessionId: session.id, passId: pass.id, checkedInById: input.userId },
    });
    const fresh = await tx.pass.findUniqueOrThrow({ where: { id: pass.id }, include: passInclude });
    return { visitId: visit.id, fresh };
  });

  return { visitId: updatedPass.visitId, isTrial: false, pass: toPassView(updatedPass.fresh, day) };
}

/** Removes a visit recorded today and gives the session back to the pass. */
export async function undoVisit(visitId: number) {
  const visit = await prisma.visit.findUnique({
    where: { id: visitId },
    include: { session: true, pass: { include: { passType: true, _count: { select: { visits: true, freezes: true } } } } },
  });
  if (!visit) throw notFound("Visit");
  if (dayOf(visit.checkedInAt) !== today()) {
    throw new AppError(409, "TOO_LATE", "Only visits recorded today can be undone.");
  }
  await prisma.$transaction(async (tx) => {
    await tx.visit.delete({ where: { id: visit.id } });
    const pass = visit.pass;
    if (!pass) return;
    const data: { sessionsUsed?: { decrement: number }; startsOn?: null; endsOn?: null } = {};
    if (pass.kind === "SESSIONS" && pass.sessionsUsed > 0) data.sessionsUsed = { decrement: 1 };
    // If this was the visit that started an "on first visit" pass, the pass goes back to "not started".
    const wasOnlyVisit = pass._count.visits === 1 && pass._count.freezes === 0;
    if (pass.passType.startRule === "ON_FIRST_VISIT" && wasOnlyVisit) {
      data.startsOn = null;
      data.endsOn = null;
    }
    await tx.pass.update({ where: { id: pass.id }, data });
  });
}
