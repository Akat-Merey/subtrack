import { Router } from "express";
import { z } from "zod";
import { id } from "../lib/validate.ts";
import { bookClass, cancelBooking, portalOverview, portalSchedule, requestPayment } from "../services/portal.ts";

/**
 * The client app's API. No login: the personal token in the URL identifies the client,
 * so these routes are mounted before requireAuth and every one starts from the token.
 */
export const portalRouter = Router();

// format checks happen in clientByToken, so any bad link gets the same "not valid" answer
const token = z.string().max(200);

portalRouter.get("/:token", async (req, res) => {
  res.json(await portalOverview(token.parse(req.params.token)));
});

portalRouter.get("/:token/schedule", async (req, res) => {
  res.json(await portalSchedule(token.parse(req.params.token)));
});

portalRouter.post("/:token/bookings", async (req, res) => {
  const body = z.object({ sessionId: id }).parse(req.body);
  await bookClass(token.parse(req.params.token), body.sessionId);
  res.status(201).json({ ok: true });
});

portalRouter.delete("/:token/bookings/:sessionId", async (req, res) => {
  await cancelBooking(token.parse(req.params.token), id.parse(req.params.sessionId));
  res.json({ ok: true });
});

portalRouter.post("/:token/payments", async (req, res) => {
  const body = z.object({ passTypeId: id }).parse(req.body);
  res.status(201).json({ request: await requestPayment(token.parse(req.params.token), body.passTypeId) });
});
