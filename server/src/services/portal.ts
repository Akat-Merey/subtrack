import { randomBytes, randomInt } from "node:crypto";
import bcrypt from "bcryptjs";
import { prisma } from "../db.ts";
import { addDays, dayOf, startOfDay, timeOf, toDbDate, today } from "../lib/dates.ts";
import { AppError, notFound } from "../lib/errors.ts";
import { choosePass } from "./checkin.ts";
import { currentPass, passInclude, toPassView, type PassView } from "./passView.ts";
import { getSettings } from "./settings.ts";
import { config } from "../config.ts";
import { loginLimiter } from "../middleware/security.ts";

/**
 * The client app ("my studio" pages on the client's phone).
 * A client opens it with a personal link /my/<token>; the token is the only key, so it is long and random.
 */

/** How far ahead a client can see and book classes. */
export const BOOKING_DAYS = 14;

export function newPortalToken() {
  return randomBytes(18).toString("base64url");
}

/** The demo client from the seed data. */
export const DEMO_TOKEN = "demo-client-link";
export const DEMO_PIN = "123456";

/**
 * Gives a client access to the client app: a new personal link and a new 6-digit login code.
 * The code is returned once, so the front desk can tell it to the client; only its hash is stored.
 * Any older link and code stop working.
 */
export async function createPortalAccess(clientId: number) {
  const pin = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const client = await prisma.client.update({
    where: { id: clientId },
    data: { portalToken: newPortalToken(), portalPinHash: await bcrypt.hash(pin, 10) },
  });
  return { portalToken: client.portalToken!, pin };
}

const BAD_LOGIN = () => new AppError(401, "BAD_CREDENTIALS", "Wrong phone number or code.");

/** Phone + code → the client's link token. Uses the same limit on wrong attempts as the staff login. */
export async function portalLogin(phone: string, pin: string, ip: string) {
  const key = `client:${phone}`;
  const wait = loginLimiter.retryAfter(ip, key);
  if (wait > 0) throw new AppError(429, "TOO_MANY_ATTEMPTS", `Too many wrong codes. Try again in ${Math.ceil(wait / 60)} min.`);
  const client = await prisma.client.findUnique({ where: { phone } });
  const ok = client && !client.anonymizedAt && client.portalToken && client.portalPinHash && (await bcrypt.compare(pin, client.portalPinHash));
  if (!client || !ok) {
    loginLimiter.fail(ip, key);
    throw BAD_LOGIN();
  }
  loginLimiter.succeed(ip, key);
  return { token: client.portalToken! };
}

/** Phone and code of the demo client, for the button on the login page. Off in production unless SHOW_DEMO_LOGIN=true (for the defense). */
export async function demoLogin() {
  if (config.isProduction && process.env.SHOW_DEMO_LOGIN !== "true") return null;
  const client = await prisma.client.findUnique({ where: { portalToken: DEMO_TOKEN } });
  return client ? { phone: client.phone, pin: DEMO_PIN } : null;
}

const INVALID_LINK = () => new AppError(404, "INVALID_LINK", "This link is not valid any more. Ask the studio for a new one.");

export async function clientByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(token)) throw INVALID_LINK();
  const client = await prisma.client.findUnique({ where: { portalToken: token } });
  if (!client || client.anonymizedAt) throw INVALID_LINK();
  return client;
}

async function clientPasses(clientId: number, day = today()) {
  const passes = await prisma.pass.findMany({ where: { clientId }, include: passInclude, orderBy: { soldAt: "desc" } });
  return { records: passes, views: passes.map((p) => toPassView(p, day)) };
}

const sessionInclude = { classType: true, teacher: true, hall: true } as const;

function sessionView(s: { id: number; startsAt: Date; durationMin: number; classType: { name: string }; teacher: { name: string }; hall: { name: string } }) {
  return {
    sessionId: s.id,
    day: dayOf(s.startsAt),
    time: timeOf(s.startsAt),
    endTime: timeOf(new Date(s.startsAt.getTime() + s.durationMin * 60_000)),
    classType: s.classType.name,
    teacher: s.teacher.name,
    hall: s.hall.name,
  };
}

export type NoticeKind = "PASS_ENDING" | "PASS_EXPIRED" | "PAY_PENDING" | "PAY_DONE" | "PAY_DECLINED" | "CLASS_SOON";

export interface Notice {
  id: string;
  kind: NoticeKind;
  at: string;
  /** values the app puts into the text: pass or class name, sessions left, dates */
  params: Record<string, string | number | null>;
}

/** Everything the home screen of the client app shows. */
export async function portalOverview(token: string) {
  const client = await clientByToken(token);
  const day = today();
  const now = new Date();
  const [{ views: passes }, visits, bookings, payments, reminders, settings, offers] = await Promise.all([
    clientPasses(client.id, day),
    prisma.visit.findMany({
      where: { clientId: client.id },
      orderBy: { checkedInAt: "desc" },
      take: 10,
      include: { session: { include: sessionInclude } },
    }),
    prisma.booking.findMany({
      where: { clientId: client.id, session: { startsAt: { gte: now } } },
      include: { session: { include: sessionInclude } },
      orderBy: { session: { startsAt: "asc" } },
    }),
    prisma.paymentRequest.findMany({ where: { clientId: client.id }, include: { passType: true }, orderBy: { createdAt: "desc" }, take: 10 }),
    prisma.reminder.findMany({
      where: { pass: { clientId: client.id }, result: "SENT" },
      include: { pass: { include: { passType: true } } },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    getSettings(),
    prisma.passType.findMany({
      where: { onSale: true },
      include: { classTypes: { select: { name: true }, orderBy: { name: "asc" } } },
      orderBy: { price: "asc" },
    }),
  ]);

  const current = currentPass(passes);
  const notices: Notice[] = [];
  if (current && (current.status === "ENDING_SOON" || current.status === "EXPIRED")) {
    notices.push({
      id: `pass-${current.id}`,
      kind: current.status === "EXPIRED" ? "PASS_EXPIRED" : "PASS_ENDING",
      at: now.toISOString(),
      params: { name: current.name, sessionsLeft: current.sessionsLeft, endsOn: current.endsOn },
    });
  }
  for (const b of bookings) {
    const d = dayOf(b.session.startsAt);
    if (d === day || d === addDays(day, 1)) {
      notices.push({ id: `class-${b.sessionId}`, kind: "CLASS_SOON", at: now.toISOString(), params: { classType: b.session.classType.name, day: d, time: timeOf(b.session.startsAt) } });
    }
  }
  for (const p of payments) {
    const kind = p.status === "PENDING" ? "PAY_PENDING" : p.status === "DONE" ? "PAY_DONE" : "PAY_DECLINED";
    notices.push({ id: `pay-${p.id}-${p.status}`, kind, at: (p.handledAt ?? p.createdAt).toISOString(), params: { name: p.passType.name, amount: p.amount } });
  }
  for (const r of reminders) {
    // the live pass notice above already covers the current pass
    if (current && r.passId === current.id) continue;
    notices.push({ id: `rem-${r.id}`, kind: r.kind === "EXPIRED" ? "PASS_EXPIRED" : "PASS_ENDING", at: r.createdAt.toISOString(), params: { name: r.pass.passType.name, sessionsLeft: null, endsOn: null } });
  }
  notices.sort((a, b) => b.at.localeCompare(a.at));

  return {
    client: { firstName: client.fullName.split(" ")[0], fullName: client.fullName },
    today: day,
    currentPass: current,
    passes: passes.filter((p) => p.status !== "EXPIRED" || p.id === current?.id).slice(0, 5),
    visits: visits.map((v) => ({ id: v.id, ...sessionView(v.session), isTrial: v.isTrial })),
    bookings: bookings.map((b) => sessionView(b.session)),
    notices: notices.slice(0, 20),
    payments: payments.map((p) => ({ id: p.id, passType: p.passType.name, amount: p.amount, status: p.status, createdAt: p.createdAt })),
    kaspiQr: settings.kaspiQr,
    offers: offers.map((o) => ({
      id: o.id,
      name: o.name,
      price: o.price,
      kind: o.kind,
      sessions: o.sessions,
      validDays: o.validDays,
      classNames: o.classTypes.map((c) => c.name),
    })),
  };
}

export type BookBlock = "STARTED" | "FULL" | "NO_PASS" | null;

/** Classes of the next two weeks, with what this client can do with each one. */
export async function portalSchedule(token: string) {
  const client = await clientByToken(token);
  const day = today();
  const now = new Date();
  const [{ records }, sessions] = await Promise.all([
    clientPasses(client.id, day),
    prisma.classSession.findMany({
      where: { startsAt: { gte: startOfDay(day), lt: startOfDay(addDays(day, BOOKING_DAYS)) } },
      include: { ...sessionInclude, bookings: { select: { clientId: true } }, _count: { select: { visits: true } } },
      orderBy: { startsAt: "asc" },
    }),
  ]);
  // A pass's status depends on the day, so it is worked out for each day of the list.
  const passesOn = new Map<string, PassView[]>();
  const viewsFor = (d: string) => {
    if (!passesOn.has(d)) passesOn.set(d, records.map((p) => toPassView(p, d)));
    return passesOn.get(d)!;
  };

  return {
    days: BOOKING_DAYS,
    classes: sessions.map((s) => {
      const d = dayOf(s.startsAt);
      const mine = s.bookings.some((b) => b.clientId === client.id);
      const taken = Math.max(s.bookings.length, s._count.visits);
      const pass = choosePass(viewsFor(d), s.classTypeId);
      let block: BookBlock = null;
      if (s.startsAt <= now) block = "STARTED";
      else if (!mine && taken >= s.capacity) block = "FULL";
      else if (!mine && !pass) block = "NO_PASS";
      return { ...sessionView(s), capacity: s.capacity, placesLeft: Math.max(s.capacity - taken, 0), booked: mine, block, passName: pass?.name ?? null };
    }),
  };
}

export async function bookClass(token: string, sessionId: number) {
  const client = await clientByToken(token);
  const session = await prisma.classSession.findUnique({ where: { id: sessionId }, include: { _count: { select: { bookings: true, visits: true } } } });
  if (!session) throw notFound("Class");
  const now = new Date();
  if (session.startsAt <= now) throw new AppError(409, "CLASS_STARTED", "This class has already started.");
  const d = dayOf(session.startsAt);
  if (d >= addDays(today(), BOOKING_DAYS)) throw new AppError(409, "TOO_EARLY", `You can book up to ${BOOKING_DAYS} days ahead.`);
  if (Math.max(session._count.bookings, session._count.visits) >= session.capacity) throw new AppError(409, "CLASS_FULL", "This class is full.");
  const { records } = await clientPasses(client.id);
  if (!choosePass(records.map((p) => toPassView(p, d)), session.classTypeId)) {
    throw new AppError(409, "NO_PASS", "You have no pass for this class on that day. Renew your pass first.");
  }
  try {
    await prisma.booking.create({ data: { clientId: client.id, sessionId } });
  } catch (err) {
    if ((err as { code?: string }).code === "P2002") throw new AppError(409, "ALREADY_BOOKED", "You are already booked for this class.");
    throw err;
  }
}

export async function cancelBooking(token: string, sessionId: number) {
  const client = await clientByToken(token);
  const booking = await prisma.booking.findUnique({ where: { clientId_sessionId: { clientId: client.id, sessionId } }, include: { session: true } });
  if (!booking) throw notFound("Booking");
  if (booking.session.startsAt <= new Date()) throw new AppError(409, "CLASS_STARTED", "This class has already started.");
  await prisma.booking.delete({ where: { id: booking.id } });
}

/** "I paid with Kaspi": records the request and gives the front desk a task to check it. */
export async function requestPayment(token: string, passTypeId: number) {
  const client = await clientByToken(token);
  const [passType, settings, pending] = await Promise.all([
    prisma.passType.findUnique({ where: { id: passTypeId } }),
    getSettings(),
    prisma.paymentRequest.findFirst({ where: { clientId: client.id, status: "PENDING" } }),
  ]);
  if (!passType || !passType.onSale) throw new AppError(409, "NOT_ON_SALE", "This pass is not on sale.");
  if (!settings.kaspiQr) throw new AppError(409, "NO_KASPI", "The studio has not set up Kaspi payments yet.");
  if (pending) throw new AppError(409, "PAYMENT_PENDING", "Your last payment is still being checked by the studio.");

  const staff = await prisma.user.findMany({ where: { active: true, role: { in: ["ADMIN", "OWNER"] } }, orderBy: { id: "asc" } });
  const owner = staff.find((u) => u.role === "OWNER");
  const assignee = staff.find((u) => u.role === "ADMIN") ?? owner;

  return prisma.$transaction(async (tx) => {
    const request = await tx.paymentRequest.create({ data: { clientId: client.id, passTypeId, amount: passType.price } });
    if (assignee && owner) {
      await tx.task.create({
        data: {
          title: `Kaspi payment: ${client.fullName} — ${passType.name}, ${passType.price.toLocaleString("ru-RU")} ₸`,
          notes: "Sent from the client app. Check the payment in Kaspi, then sell the pass on the client's card.",
          assigneeId: assignee.id,
          createdById: owner.id,
          dueOn: toDbDate(today()),
        },
      });
    }
    return { id: request.id, status: request.status };
  });
}
