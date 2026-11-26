import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { config } from "./config.ts";
import { errorHandler, notFoundRoute } from "./lib/errors.ts";
import { requireAuth } from "./middleware/auth.ts";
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

/** Builds the Express app. Kept separate from index.ts so tests can use it without opening a port. */
export function createApp() {
  const app = express();
  app.use(cors({ origin: config.clientOrigin, credentials: true }));
  app.use(express.json());
  app.use(cookieParser());

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.use("/api/auth", authRouter);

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

  app.use("/api", notFoundRoute);
  app.use(errorHandler);
  return app;
}
