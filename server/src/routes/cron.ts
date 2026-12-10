import { Router } from "express";
import { AppError } from "../lib/errors.ts";
import { dailyTick } from "../services/jobs.ts";

/**
 * On Vercel there is no long-running server, so the daily job (reminders, deleting old data)
 * is started by Vercel Cron, which calls this route with `Authorization: Bearer <CRON_SECRET>`.
 * On our own server the same job runs from a timer in index.ts instead.
 */
export const cronRouter = Router();

cronRouter.get("/daily", async (req, res) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.header("authorization") !== `Bearer ${secret}`) {
    throw new AppError(401, "UNAUTHENTICATED", "Only the scheduler can start this job.");
  }
  await dailyTick();
  res.json({ ok: true });
});
