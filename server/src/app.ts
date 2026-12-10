import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { config } from "./config.ts";
import { errorHandler, notFoundRoute } from "./lib/errors.ts";
import { requireAuth } from "./middleware/auth.ts";
import { csrfGuard } from "./middleware/security.ts";
import { analyticsRouter } from "./routes/analytics.ts";
import { authRouter } from "./routes/auth.ts";
import { checkinRouter } from "./routes/checkin.ts";
import { clientsRouter } from "./routes/clients.ts";
import { dashboardRouter } from "./routes/dashboard.ts";
import { inboxRouter } from "./routes/inbox.ts";
import { lookupsRouter } from "./routes/lookups.ts";
import { passesRouter, passTypesRouter } from "./routes/passes.ts";
import { payrollRouter } from "./routes/payroll.ts";
import { scheduleRouter } from "./routes/schedule.ts";
import { staffRouter } from "./routes/staff.ts";
import { tasksRouter } from "./routes/tasks.ts";
import { settingsRouter } from "./routes/settings.ts";
import { webhooksRouter } from "./routes/webhooks.ts";
import { portalRouter } from "./routes/portal.ts";
import { cronRouter } from "./routes/cron.ts";

/** Builds the Express app. Kept separate from index.ts so tests can use it without opening a port. */
export function createApp() {
  const app = express();
  // req.ip must be the client's address, not the proxy's: nginx on our own server, Vercel's edge on Vercel
  app.set("trust proxy", process.env.VERCEL ? true : "loopback");
  app.use(cors({ origin: config.clientOrigin, credentials: true }));
  // the raw body is kept for checking Meta's webhook signature; 3 MB fits a CSV import or a QR picture
  app.use(
    express.json({
      limit: "3mb",
      verify: (req, _res, buf) => {
        (req as typeof req & { rawBody?: Buffer }).rawBody = buf;
      },
    }),
  );
  app.use(cookieParser());
  app.use(csrfGuard);

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.use("/api/auth", authRouter);
  // called by Meta (WhatsApp, Instagram), not by a logged-in user; checked by signature
  app.use("/api/webhooks", webhooksRouter);
  // called once a day by Vercel Cron (when deployed there); checked by CRON_SECRET
  app.use("/api/cron", cronRouter);
  // the client app: opened with a personal link, not a staff login
  app.use("/api/portal", portalRouter);

  // Everything below needs a logged-in user. Each router checks roles itself.
  app.use("/api", requireAuth);
  app.use("/api/dashboard", dashboardRouter);
  app.use("/api/lookups", lookupsRouter);
  app.use("/api/clients", clientsRouter);
  app.use("/api/pass-types", passTypesRouter);
  app.use("/api/passes", passesRouter);
  app.use("/api/checkin", checkinRouter);
  app.use("/api/schedule", scheduleRouter);
  app.use("/api/staff", staffRouter);
  app.use("/api/payroll", payrollRouter);
  app.use("/api/tasks", tasksRouter);
  app.use("/api/inbox", inboxRouter);
  app.use("/api/analytics", analyticsRouter);
  app.use("/api/settings", settingsRouter);

  app.use("/api", notFoundRoute);
  app.use(errorHandler);
  return app;
}
