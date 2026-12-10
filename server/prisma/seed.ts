/**
 * Demo data for SubTrack CRM.
 * Run with `npm run db:seed`. It deletes all existing data first.
 * Dates are relative to today, so the demo always shows passes that are active, ending soon, frozen or expired.
 */
import bcrypt from "bcryptjs";
import { prisma } from "../src/db.ts";
import { addDays, dayOf, today, toDbDate, zonedToUtc, startOfWeek } from "../src/lib/dates.ts";
import type { PaymentMethod } from "../src/generated/prisma/enums.ts";

const PASSWORD = "subtrack123";

// Small deterministic random generator, so every seed run gives the same data.
let state = 42;
function rand() {
  state = (state * 1664525 + 1013904223) % 4294967296;
  return state / 4294967296;
}
const pick = <T>(list: T[]) => list[Math.floor(rand() * list.length)];

async function wipe() {
  await prisma.booking.deleteMany();
  await prisma.paymentRequest.deleteMany();
  await prisma.reminder.deleteMany();
  await prisma.studioSettings.deleteMany();
  await prisma.message.deleteMany();
  await prisma.conversation.deleteMany();
  await prisma.task.deleteMany();
  await prisma.adSpend.deleteMany();
  await prisma.payrollLine.deleteMany();
  await prisma.payrollRun.deleteMany();
  await prisma.visit.deleteMany();
  await prisma.freeze.deleteMany();
  await prisma.pass.deleteMany();
  await prisma.passType.deleteMany();
  await prisma.classSession.deleteMany();
  await prisma.payRate.deleteMany();
  await prisma.client.deleteMany();
  await prisma.classType.deleteMany();
  await prisma.hall.deleteMany();
  await prisma.user.deleteMany();
}

async function main() {
  await wipe();
  const now = new Date();
  const day = today();
  const hash = await bcrypt.hash(PASSWORD, 10);

  // ---------------------------------------------------------------- staff
  const mk = (name: string, email: string, role: "OWNER" | "ADMIN" | "TEACHER") =>
    prisma.user.create({ data: { name, email, role, passwordHash: hash } });
  const owner = await mk("Aigerim S.", "owner@subtrack.kz", "OWNER");
  const admin = await mk("Dana M.", "admin@subtrack.kz", "ADMIN");
  const admin2 = await mk("Aru B.", "admin2@subtrack.kz", "ADMIN");
  // who sold each pass, so "sales by administrator" has more than one row
  const sellers = [admin, admin, admin2, owner];
  let sold = 0;
  const arman = await mk("Arman K.", "arman@subtrack.kz", "TEACHER");
  const saule = await mk("Saule T.", "saule@subtrack.kz", "TEACHER");
  const nurlan = await mk("Nurlan A.", "nurlan@subtrack.kz", "TEACHER");
  const aliya = await mk("Aliya R.", "aliya@subtrack.kz", "TEACHER");

  // ---------------------------------------------------------------- halls and class types
  const hallA = await prisma.hall.create({ data: { name: "Hall A" } });
  const hallB = await prisma.hall.create({ data: { name: "Hall B" } });
  const ct: Record<string, { id: number }> = {};
  for (const name of ["Ballet Beginners", "Contemporary", "Contemporary Advanced", "Latin Mix", "Stretching", "Kids Hip-Hop", "Open practice"]) {
    ct[name] = await prisma.classType.create({ data: { name } });
  }

  // ---------------------------------------------------------------- pay rates (tenge)
  await prisma.payRate.createMany({
    data: [
      { teacherId: arman.id, classTypeId: ct["Ballet Beginners"].id, rule: "PER_STUDENT", amount: 1500, minimumPerClass: 6000 },
      { teacherId: arman.id, classTypeId: ct["Contemporary"].id, rule: "PER_STUDENT", amount: 1500, minimumPerClass: 6000 },
      { teacherId: arman.id, classTypeId: ct["Contemporary Advanced"].id, rule: "PER_CLASS", amount: 15000 },
      { teacherId: saule.id, classTypeId: ct["Latin Mix"].id, rule: "PER_CLASS", amount: 12000 },
      { teacherId: saule.id, classTypeId: ct["Stretching"].id, rule: "PER_CLASS", amount: 10000 },
      { teacherId: nurlan.id, classTypeId: ct["Open practice"].id, rule: "PER_STUDENT", amount: 1200, minimumPerClass: 4000 },
      { teacherId: aliya.id, classTypeId: ct["Kids Hip-Hop"].id, rule: "PER_CLASS", amount: 9000 },
    ],
  });

  // ---------------------------------------------------------------- pass types
  const pt = async (data: Parameters<typeof prisma.passType.create>[0]["data"]) => prisma.passType.create({ data });
  const p4 = await pt({ name: "4 sessions", kind: "SESSIONS", price: 16000, sessions: 4, validDays: 30, startRule: "ON_FIRST_VISIT" });
  const p8 = await pt({ name: "8 sessions", kind: "SESSIONS", price: 28000, sessions: 8, validDays: 30, startRule: "ON_FIRST_VISIT", freezesAllowed: 1, maxFreezeDays: 14 });
  const p12 = await pt({ name: "12 sessions", kind: "SESSIONS", price: 38000, sessions: 12, validDays: 45, startRule: "ON_FIRST_VISIT", freezesAllowed: 1, maxFreezeDays: 14 });
  const pUnl = await pt({ name: "Monthly unlimited", kind: "UNLIMITED", price: 35000, validDays: 30, startRule: "ON_PURCHASE", maxVisitsPerDay: 1, freezesAllowed: 1, maxFreezeDays: 14 });
  await pt({ name: "Kids 8 sessions", kind: "SESSIONS", price: 24000, sessions: 8, validDays: 30, startRule: "ON_FIRST_VISIT", classTypes: { connect: [{ id: ct["Kids Hip-Hop"].id }] } });
  await pt({ name: "Summer intensive", kind: "SESSIONS", price: 30000, sessions: 10, validDays: 14, startRule: "ON_PURCHASE", onSale: false, classTypes: { connect: [{ id: ct["Contemporary"].id }] } });

  // ---------------------------------------------------------------- weekly schedule, 6 weeks back to 4 weeks ahead
  // weekday: 0 = Monday
  const template: [number, string, string, typeof arman, typeof hallA, number][] = [
    [0, "10:00", "Ballet Beginners", arman, hallA, 15], [0, "18:30", "Latin Mix", saule, hallB, 16],
    [1, "12:00", "Kids Hip-Hop", aliya, hallB, 12], [1, "17:00", "Contemporary", arman, hallA, 15], [1, "20:00", "Stretching", saule, hallA, 12],
    [2, "10:00", "Ballet Beginners", arman, hallA, 15], [2, "18:30", "Latin Mix", saule, hallB, 16],
    [3, "10:00", "Ballet Beginners", arman, hallA, 15], [3, "12:00", "Kids Hip-Hop", aliya, hallB, 12], [3, "17:00", "Contemporary", arman, hallA, 15],
    [3, "18:30", "Latin Mix", saule, hallB, 16], [3, "20:00", "Stretching", saule, hallA, 12],
    [4, "17:00", "Contemporary", arman, hallA, 15], [4, "19:00", "Contemporary Advanced", arman, hallA, 12],
    [5, "11:00", "Kids Hip-Hop", aliya, hallB, 12], [5, "13:00", "Open practice", nurlan, hallA, 20],
  ];
  const firstMonday = addDays(startOfWeek(day), -63);
  const sessionRows = [];
  for (let w = 0; w < 13; w++) {
    for (const [wd, time, type, teacher, hall, capacity] of template) {
      sessionRows.push({
        classTypeId: ct[type].id,
        teacherId: teacher.id,
        hallId: hall.id,
        startsAt: zonedToUtc(addDays(firstMonday, w * 7 + wd), time),
        capacity,
        durationMin: 60,
      });
    }
  }
  await prisma.classSession.createMany({ data: sessionRows });
  const sessions = await prisma.classSession.findMany({ orderBy: { startsAt: "asc" } });
  const pastSessions = sessions.filter((s) => s.startsAt < now);
  const booked = new Map<number, number>();
  const attended = new Map<number, Set<number>>(); // clientId -> session ids, so a client never visits the same class twice

  // ---------------------------------------------------------------- helpers to create clients, passes and visits
  async function client(fullName: string, phone: string, extra: Partial<{ cameForTrial: boolean; convertedAt: Date; notes: string; source: "INSTAGRAM" | "FRIEND" | "WALK_IN" | "WEBSITE" | "TELEGRAM" | "WHATSAPP"; createdAt: Date; followUpOn: Date; consentAt: Date | null }> = {}) {
    // every client agreed to data processing at the front desk, unless the demo says otherwise
    return prisma.client.create({
      data: { fullName, phone, source: extra.source ?? pick(["INSTAGRAM", "INSTAGRAM", "FRIEND", "WALK_IN", "WEBSITE"]), consentAt: new Date(), consentNote: "Agreed at the front desk", ...extra },
    });
  }

  /**
   * Sells a pass on `startDay` and records `visits` visits after that day,
   * picking past classes of the given types that still have free places.
   */
  async function passWithVisits(
    clientId: number,
    type: typeof p8,
    startDay: string,
    visits: number,
    classTypes: string[],
    opts: { endsOn?: string; payment?: PaymentMethod } = {},
  ) {
    const typeIds = classTypes.map((n) => ct[n].id);
    const mine = attended.get(clientId) ?? new Set<number>();
    attended.set(clientId, mine);
    const options = pastSessions.filter(
      (s) => dayOf(s.startsAt) >= startDay && dayOf(s.startsAt) <= addDays(startDay, type.validDays - 1) && typeIds.includes(s.classTypeId) && (booked.get(s.id) ?? 0) < s.capacity && !mine.has(s.id),
    );
    // spread the visits over the available classes
    const chosen: typeof options = [];
    const step = options.length / Math.max(visits, 1);
    for (let i = 0; i < visits && i < options.length; i++) {
      const s = options[Math.floor(i * step)];
      if (!chosen.includes(s)) chosen.push(s);
    }
    chosen.forEach((s) => mine.add(s.id));
    const startsOn = type.startRule === "ON_PURCHASE" ? startDay : chosen[0] ? dayOf(chosen[0].startsAt) : null;
    const endsOn = opts.endsOn ?? (startsOn ? addDays(startsOn, type.validDays - 1) : null);
    const pass = await prisma.pass.create({
      data: {
        clientId,
        passTypeId: type.id,
        soldById: sellers[sold++ % sellers.length].id,
        soldAt: zonedToUtc(startDay, "09:30"),
        pricePaid: type.price,
        paymentMethod: opts.payment ?? pick<PaymentMethod>(["CASH", "CARD", "KASPI", "KASPI", "TRANSFER"]),
        kind: type.kind,
        sessionsTotal: type.sessions,
        validDays: type.validDays,
        startsOn: startsOn ? toDbDate(startsOn) : null,
        endsOn: endsOn ? toDbDate(endsOn) : null,
        sessionsUsed: type.kind === "SESSIONS" ? chosen.length : 0,
      },
    });
    for (const s of chosen) {
      booked.set(s.id, (booked.get(s.id) ?? 0) + 1);
      await prisma.visit.create({
        data: { clientId, sessionId: s.id, passId: pass.id, checkedInById: admin.id, checkedInAt: new Date(s.startsAt.getTime() - (5 + Math.floor(rand() * 15)) * 60_000) },
      });
    }
    return pass;
  }

  // ---------------------------------------------------------------- the clients shown in the design
  const madina = await client("Madina Zhaksybekova", "+77015552418", {
    cameForTrial: true, convertedAt: zonedToUtc(addDays(day, -16), "18:10"), notes: "Prefers evening classes", source: "INSTAGRAM",
  });
  await passWithVisits(madina.id, p8, addDays(day, -16), 7, ["Contemporary", "Latin Mix"], { payment: "CARD" });

  const madi = await client("Madi Abenov", "+77775555109");
  await passWithVisits(madi.id, pUnl, addDays(day, -21), 9, ["Contemporary", "Contemporary Advanced"]);

  const aruzhan = await client("Aruzhan Nurlanova", "+77085551244");
  await passWithVisits(aruzhan.id, p12, addDays(day, -24), 5, ["Ballet Beginners", "Stretching"]);

  const timur = await client("Timur Bekov", "+77025559003");
  await passWithVisits(timur.id, pUnl, addDays(day, -28), 10, ["Latin Mix", "Contemporary"]);

  const kamila = await client("Kamila Ospanova", "+77475556620");
  const kamilaPass = await passWithVisits(kamila.id, p8, addDays(day, -20), 3, ["Ballet Beginners"]);
  // frozen from 3 days ago for 8 days; the end date moved forward by 8 days
  await prisma.freeze.create({
    data: { passId: kamilaPass.id, startsOn: toDbDate(addDays(day, -3)), endsOn: toDbDate(addDays(day, 4)), reason: "Travel", createdById: admin.id },
  });
  await prisma.pass.update({ where: { id: kamilaPass.id }, data: { endsOn: { set: toDbDate(addDays(dayOf(kamilaPass.endsOn ?? now), 8)) } } });

  const alina = await client("Alina Kassym", "+77015553875");
  await passWithVisits(alina.id, p4, addDays(day, -41), 4, ["Latin Mix"]);

  // two older clients added before consent was asked: they show up under "No consent"
  const madiyar = await client("Madiyar Seitkali", "+77055557731", { consentAt: null });
  await passWithVisits(madiyar.id, p4, addDays(day, -30), 4, ["Latin Mix"]);

  const dariga = await client("Dariga Sultan", "+77765554761", { consentAt: null });
  await passWithVisits(dariga.id, p12, addDays(day, -4), 2, ["Contemporary", "Ballet Beginners"]);

  // trial clients
  await client("Yerlan Tulegen", "+77055551952", { cameForTrial: true, followUpOn: toDbDate(addDays(day, 2)), source: "FRIEND" });
  const aigul = await client("Aigul Serik", "+77075553310", { cameForTrial: true, followUpOn: toDbDate(day), source: "INSTAGRAM", createdAt: zonedToUtc(addDays(day, -2), "18:00") });
  const latinRecent = pastSessions.filter((s) => s.classTypeId === ct["Latin Mix"].id).at(-1);
  if (latinRecent) {
    await prisma.visit.create({ data: { clientId: aigul.id, sessionId: latinRecent.id, isTrial: true, checkedInById: admin.id, checkedInAt: latinRecent.startsAt } });
  }

  // ---------------------------------------------------------------- more regular clients, so payroll and lists look real
  const names = [
    "Aizhan Bekova", "Daniyar Omarov", "Zarina Akhmetova", "Nursultan Ibraev", "Asel Mukanova", "Bekzat Sarsenov", "Dilnaz Kairat",
    "Erlan Zhumabek", "Gulnara Tokhtar", "Ilyas Nurpeis", "Kamilla Ermek", "Meruert Sadyk", "Nazerke Amanova", "Olzhas Baurzhan",
    "Raushan Esenova", "Sanzhar Talgat", "Tomiris Daulet", "Ulan Serikbay", "Yasmin Rakhim", "Zhanna Ospan", "Amina Kenes", "Arsen Kuat",
  ];
  const groups = [["Contemporary", "Contemporary Advanced"], ["Latin Mix", "Stretching"], ["Ballet Beginners", "Stretching"], ["Kids Hip-Hop"], ["Open practice", "Latin Mix"]];
  for (const [i, name] of names.entries()) {
    const c = await client(name, `+7701${String(7000000 + i * 137).padStart(7, "0")}`, { createdAt: zonedToUtc(addDays(day, -60 - i), "12:00") });
    const types = groups[i % groups.length];
    const kids = types[0] === "Kids Hip-Hop";
    // two older passes, used up
    await passWithVisits(c.id, kids ? p8 : pick([p8, p8, p12]), addDays(day, -62 + (i % 5)), 8, types);
    await passWithVisits(c.id, kids ? p8 : pick([p8, p8, p12]), addDays(day, -36 + (i % 5)), 8, types);
    // a current pass, partly used
    if (i % 4 !== 3) {
      await passWithVisits(c.id, pick([p8, p12, pUnl]), addDays(day, -14 + (i % 6)), 2 + (i % 4), types);
    }
  }

  // a few trial clients from the last month, some converted
  for (const [i, name] of ["Aruzhan Bek", "Dias Myrza", "Saltanat Ali", "Timur Zhaksy", "Kamila Nurlan"].entries()) {
    const created = zonedToUtc(addDays(day, -25 + i * 4), "18:00");
    const trial = await client(name, `+7702${String(8100000 + i * 911).padStart(7, "0")}`, { cameForTrial: true, createdAt: created, source: "INSTAGRAM" });
    const s = pastSessions.find((x) => x.startsAt > created && (booked.get(x.id) ?? 0) < x.capacity);
    if (s) {
      booked.set(s.id, (booked.get(s.id) ?? 0) + 1);
      attended.set(trial.id, new Set([s.id]));
      await prisma.visit.create({ data: { clientId: trial.id, sessionId: s.id, isTrial: true, checkedInById: admin.id, checkedInAt: s.startsAt } });
    }
    if (i % 2 === 0) {
      const start = addDays(dayOf(created), 2);
      await prisma.client.update({ where: { id: trial.id }, data: { convertedAt: zonedToUtc(start, "09:30") } });
      await passWithVisits(trial.id, p8, start, 3, ["Contemporary", "Latin Mix"]);
    }
  }

  // ---------------------------------------------------------------- clients who came through messengers this month
  const dana = await client("Dana Kim", "+77019876543", { cameForTrial: true, source: "TELEGRAM", createdAt: zonedToUtc(addDays(day, -5), "15:20"), followUpOn: toDbDate(addDays(day, 1)) });
  const asem = await client("Asem Nurbol", "+77075550101", { cameForTrial: true, source: "WHATSAPP", createdAt: zonedToUtc(addDays(day, -9), "11:00") });
  const asemStart = addDays(day, -7);
  await prisma.client.update({ where: { id: asem.id }, data: { convertedAt: zonedToUtc(asemStart, "09:30") } });
  await passWithVisits(asem.id, p8, asemStart, 2, ["Stretching", "Latin Mix"]);

  // ---------------------------------------------------------------- CRM inbox: demo conversations
  const at = (daysAgo: number, time: string) => zonedToUtc(addDays(day, -daysAgo), time);
  async function conversation(
    data: { channel: "TELEGRAM" | "WHATSAPP" | "INSTAGRAM"; externalId: string; displayName: string; username?: string; phone?: string; clientId?: number; status?: "NEW" | "IN_PROGRESS" | "TRIAL_BOOKED" | "WON" | "LOST"; assigneeId?: number },
    messages: [daysAgo: number, time: string, direction: "IN" | "OUT", text: string][],
  ) {
    const last = messages.at(-1)!;
    const unread = [...messages].reverse().findIndex((m) => m[2] === "OUT");
    const c = await prisma.conversation.create({
      data: {
        ...data,
        createdAt: at(messages[0][0], messages[0][1]),
        lastMessageAt: at(last[0], last[1]),
        unread: unread === -1 ? messages.length : unread,
      },
    });
    for (const [d, t, direction, text] of messages) {
      await prisma.message.create({
        data: { conversationId: c.id, direction, text, status: direction === "IN" ? "RECEIVED" : "SENT", sentById: direction === "OUT" ? admin.id : null, createdAt: at(d, t) },
      });
    }
  }
  await conversation({ channel: "WHATSAPP", externalId: "+77071234567", displayName: "+7 707 123 45 67", phone: "+77071234567" }, [
    [0, "10:12", "IN", "Здравствуйте! Сколько стоит абонемент на 8 занятий?"],
    [0, "10:13", "IN", "И есть ли занятия по растяжке вечером?"],
  ]);
  await conversation({ channel: "INSTAGRAM", externalId: "ig_aruzhan.dance", displayName: "Aruzhan", username: "aruzhan.dance" }, [
    [1, "21:40", "IN", "Привет! Можно прийти на пробное занятие по контемпорари?"],
    [1, "21:55", "OUT", "Здравствуйте! Да, пробное бесплатно. Ближайшее занятие — во вторник в 17:00. Записать вас?"],
    [0, "09:05", "IN", "Да, запишите пожалуйста"],
  ]);
  await conversation({ channel: "TELEGRAM", externalId: "100200301", displayName: "Dana Kim", username: "danakim", phone: dana.phone, clientId: dana.id, status: "TRIAL_BOOKED", assigneeId: admin.id }, [
    [5, "15:10", "IN", "Здравствуйте, хочу записаться на пробное занятие"],
    [5, "15:18", "OUT", "Здравствуйте! Подойдёт среда, 18:30, Latin Mix?"],
    [5, "15:19", "IN", "Да, отлично"],
    [5, "15:20", "OUT", "Записала вас. Ждём в среду!"],
  ]);
  await conversation({ channel: "WHATSAPP", externalId: asem.phone, displayName: "Asem Nurbol", phone: asem.phone, clientId: asem.id, status: "WON", assigneeId: admin2.id }, [
    [9, "10:40", "IN", "Добрый день, у вас есть абонементы на растяжку?"],
    [9, "10:52", "OUT", "Добрый день! Да, 8 занятий за 28 000 ₸. Приходите на бесплатное пробное."],
    [7, "09:20", "IN", "Беру абонемент, спасибо!"],
    [7, "09:31", "OUT", "Отлично, абонемент оформлен. До встречи на занятии!"],
  ]);
  await conversation({ channel: "TELEGRAM", externalId: "100200302", displayName: "Madina Zhaksybekova", username: "madina_z", phone: madina.phone, clientId: madina.id, status: "WON", assigneeId: admin.id }, [
    [2, "12:00", "OUT", "Здравствуйте, Madina! В вашем абонементе «8 sessions» осталось 1 занятие. Продлить?"],
    [2, "12:30", "IN", "Да, продлю на следующей неделе"],
  ]);
  await conversation({ channel: "INSTAGRAM", externalId: "ig_bekzat_k", displayName: "Bekzat", username: "bekzat_k", status: "LOST" }, [
    [12, "19:00", "IN", "Сколько стоит безлимит?"],
    [12, "19:20", "OUT", "Здравствуйте! Безлимит на месяц — 35 000 ₸."],
    [11, "10:00", "IN", "Дороговато, спасибо"],
  ]);

  // ---------------------------------------------------------------- tasks for administrators
  const task = (data: { title: string; assigneeId: number; dueDay: string; target?: number; progress?: number; done?: boolean; notes?: string }) =>
    prisma.task.create({
      data: {
        title: data.title,
        notes: data.notes,
        assigneeId: data.assigneeId,
        createdById: owner.id,
        dueOn: toDbDate(data.dueDay),
        target: data.target,
        progress: data.progress ?? 0,
        status: data.done ? "DONE" : "OPEN",
        completedAt: data.done ? now : null,
      },
    });
  await task({ title: "Call clients whose passes are ending", assigneeId: admin.id, dueDay: day, target: 10, progress: 3, notes: "Use the call list on the Tasks page" });
  await task({ title: "Reply to all new chats in the inbox", assigneeId: admin.id, dueDay: day });
  await task({ title: "Follow up trial clients without a pass", assigneeId: admin.id, dueDay: addDays(day, 1), target: 5 });
  await task({ title: "WhatsApp broadcast: new stretching class", assigneeId: admin2.id, dueDay: day, target: 50, progress: 20 });
  await task({ title: "Print the new schedule for the front desk", assigneeId: admin2.id, dueDay: addDays(day, -1), done: true });

  // ---------------------------------------------------------------- advertising spend for marketing analytics
  const monthStart = (offset: number) => {
    const [y, m] = day.split("-").map(Number);
    return toDbDate(new Date(Date.UTC(y, m - 1 + offset, 1)).toISOString().slice(0, 10));
  };
  await prisma.adSpend.createMany({
    data: [
      { month: monthStart(0), source: "INSTAGRAM", amount: 60000 },
      { month: monthStart(0), source: "WEBSITE", amount: 15000 },
      { month: monthStart(-1), source: "INSTAGRAM", amount: 80000 },
      { month: monthStart(-1), source: "WEBSITE", amount: 15000 },
      { month: monthStart(-2), source: "INSTAGRAM", amount: 70000 },
    ],
  });

  // ---------------------------------------------------------------- a sample Kaspi QR picture (not a real payment code)
  const cells: string[] = [];
  for (let y = 0; y < 21; y++) {
    for (let x = 0; x < 21; x++) {
      const finder = (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13);
      const on = finder ? !(x % 6 === 0 || y % 6 === 0 || x === 20 || y === 20) !== ((x % 7 >= 2 && x % 7 <= 4 && y % 7 >= 2 && y % 7 <= 4) || x % 7 === 1 || y % 7 === 1 || x % 7 === 5 || y % 7 === 5) : rand() > 0.5;
      if (on) cells.push(`<rect x="${x + 2}" y="${y + 2}" width="1" height="1"/>`);
    }
  }
  const qrSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 25 29"><rect width="25" height="29" fill="#fff"/><g fill="#111">${cells.join("")}</g><text x="12.5" y="27.3" font-size="2.4" text-anchor="middle" font-family="Arial" fill="#c00">DEMO QR</text></svg>`;
  await prisma.studioSettings.upsert({
    where: { id: 1 },
    create: { id: 1, kaspiQr: `data:image/svg+xml;base64,${Buffer.from(qrSvg).toString("base64")}` },
    update: { kaspiQr: `data:image/svg+xml;base64,${Buffer.from(qrSvg).toString("base64")}` },
  });

  // ---------------------------------------------------------------- client app demo: a fixed link and two bookings
  const demoPass = await prisma.pass.findFirst({
    where: { kind: "SESSIONS", endsOn: { gte: toDbDate(addDays(day, 10)) }, client: { consentAt: { not: null } }, passType: { classTypes: { none: {} } } },
    orderBy: { sessionsUsed: "asc" },
  });
  if (demoPass) {
    // demo login for the client app: link /my/demo-client-link, or this phone + code 123456
    await prisma.client.update({ where: { id: demoPass.clientId }, data: { portalToken: "demo-client-link", portalPinHash: await bcrypt.hash("123456", 10) } });
    const upcoming = await prisma.classSession.findMany({ where: { startsAt: { gt: now } }, orderBy: { startsAt: "asc" }, take: 6 });
    for (const s of [upcoming[1], upcoming[4]].filter(Boolean)) {
      await prisma.booking.create({ data: { clientId: demoPass.clientId, sessionId: s.id } });
    }
  }

  const counts = await Promise.all([prisma.client.count(), prisma.pass.count(), prisma.visit.count(), prisma.classSession.count()]);
  console.log(`Seeded: ${counts[0]} clients, ${counts[1]} passes, ${counts[2]} visits, ${counts[3]} classes.`);
  console.log(`Log in with owner@subtrack.kz, admin@subtrack.kz or arman@subtrack.kz, password ${PASSWORD}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
