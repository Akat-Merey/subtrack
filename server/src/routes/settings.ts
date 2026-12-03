import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db.ts";
import { AppError } from "../lib/errors.ts";
import { requireRole } from "../middleware/auth.ts";
import { runReminders } from "../services/reminders.ts";
import { getSettings } from "../services/settings.ts";

export const settingsRouter = Router();

/** The studio's Kaspi QR picture, shown to admins when they sell a pass. */
settingsRouter.get("/kaspi-qr", requireRole("OWNER", "ADMIN"), async (_req, res) => {
  const s = await getSettings();
  res.json({ kaspiQr: s.kaspiQr });
});

settingsRouter.use(requireRole("OWNER"));

settingsRouter.get("/", async (_req, res) => {
  const s = await getSettings();
  res.json({ settings: { remindersEnabled: s.remindersEnabled, reminderHour: s.reminderHour, lastAutoRunOn: s.lastAutoRunOn, kaspiQr: s.kaspiQr } });
});

// a PNG/JPEG/WebP picture as a data URL, at most ~1.5 MB
const qrPicture = z
  .string()
  .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, "Upload a PNG, JPG or WebP picture.")
  .max(2_000_000, "The picture is too big. Use one under 1.5 MB.");

const settingsBody = z.object({
  remindersEnabled: z.boolean().optional(),
  reminderHour: z.coerce.number().int().min(7, "Pick an hour between 7 and 21.").max(21, "Pick an hour between 7 and 21.").optional(),
  kaspiQr: qrPicture.nullable().optional(),
});

settingsRouter.put("/", async (req, res) => {
  const body = settingsBody.parse(req.body);
  await getSettings();
  const s = await prisma.studioSettings.update({ where: { id: 1 }, data: body });
  res.json({ settings: { remindersEnabled: s.remindersEnabled, reminderHour: s.reminderHour, lastAutoRunOn: s.lastAutoRunOn, kaspiQr: s.kaspiQr } });
});

/** Sends due reminders now, without waiting for the daily hour. */
settingsRouter.post("/reminders/run", async (_req, res) => {
  const s = await getSettings();
  if (!s.remindersEnabled) throw new AppError(409, "REMINDERS_OFF", "Turn automatic reminders on first.");
  res.json({ run: await runReminders() });
});

/** The last 100 automatic reminders. */
settingsRouter.get("/reminders", async (_req, res) => {
  const rows = await prisma.reminder.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { pass: { select: { client: { select: { id: true, fullName: true } }, passType: { select: { name: true } } } } },
  });
  res.json({
    reminders: rows.map((r) => ({
      id: r.id,
      kind: r.kind,
      result: r.result,
      channel: r.channel,
      conversationId: r.conversationId,
      error: r.error,
      createdAt: r.createdAt,
      client: r.pass.client,
      passName: r.pass.passType.name,
    })),
  });
});
