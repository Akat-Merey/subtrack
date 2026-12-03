import { Router, type Request } from "express";
import { AppError } from "../lib/errors.ts";
import { getMetaConfig, receiveIncoming } from "../services/inbox.ts";
import { parseMetaWebhook, verifySignature } from "../services/meta.ts";

/**
 * Webhook for WhatsApp Business and Instagram (Meta). Public: Meta calls it, not a logged-in user.
 * It only works over a public HTTPS address, so it is unused until the studio is deployed and connected.
 */
export const webhooksRouter = Router();

/** Meta checks the address once: it sends our verify token and expects the challenge back. */
webhooksRouter.get("/meta", (req, res) => {
  const cfg = getMetaConfig();
  if (!cfg.verifyToken) throw new AppError(404, "NOT_CONNECTED", "Meta webhook is not configured.");
  if (req.query["hub.mode"] === "subscribe" && req.query["hub.verify_token"] === cfg.verifyToken) {
    res.type("text/plain").send(String(req.query["hub.challenge"] ?? ""));
    return;
  }
  throw new AppError(403, "BAD_VERIFY_TOKEN", "Verify token does not match.");
});

webhooksRouter.post("/meta", async (req: Request & { rawBody?: Buffer }, res) => {
  const cfg = getMetaConfig();
  if (!cfg.appSecret) throw new AppError(404, "NOT_CONNECTED", "Meta webhook is not configured.");
  if (!req.rawBody || !verifySignature(cfg.appSecret, req.rawBody, req.header("x-hub-signature-256"))) {
    throw new AppError(401, "BAD_SIGNATURE", "Signature check failed.");
  }
  for (const msg of parseMetaWebhook(req.body)) await receiveIncoming(msg);
  // Meta retries unless it gets 200 quickly
  res.sendStatus(200);
});
