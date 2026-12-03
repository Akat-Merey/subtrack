import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../db.ts";
import { config } from "../config.ts";
import { AppError } from "../lib/errors.ts";
import { COOKIE_NAME, currentUser, requireAuth, signToken } from "../middleware/auth.ts";
import { loginLimiter } from "../middleware/security.ts";

export const authRouter = Router();

const loginBody = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email."),
  password: z.string().min(1, "Enter your password."),
});

const publicUser = (u: { id: number; name: string; email: string; role: string }) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
});

authRouter.post("/login", async (req, res) => {
  const { email, password } = loginBody.parse(req.body);
  const ip = req.ip ?? "unknown";
  const wait = loginLimiter.retryAfter(ip, email);
  if (wait > 0) {
    res.setHeader("Retry-After", String(wait));
    throw new AppError(429, "TOO_MANY_ATTEMPTS", `Too many wrong passwords. Try again in ${Math.ceil(wait / 60)} min.`);
  }
  const user = await prisma.user.findUnique({ where: { email } });
  // Same message for a wrong email and a wrong password, so nobody can check which emails exist.
  const ok = user && user.active && (await bcrypt.compare(password, user.passwordHash));
  if (!user || !ok) {
    loginLimiter.fail(ip, email);
    throw new AppError(401, "BAD_CREDENTIALS", "Wrong email or password.");
  }
  loginLimiter.succeed(ip, email);
  res.cookie(COOKIE_NAME, signToken({ id: user.id, role: user.role }), {
    httpOnly: true, // JavaScript in the browser cannot read the token
    sameSite: "lax",
    secure: config.isProduction,
    maxAge: 12 * 60 * 60 * 1000,
  });
  res.json({ user: publicUser(user) });
});

authRouter.post("/logout", (_req, res) => {
  res.clearCookie(COOKIE_NAME);
  res.json({ ok: true });
});

authRouter.get("/me", requireAuth, async (req, res) => {
  const user = await prisma.user.findUnique({ where: { id: currentUser(req).id } });
  if (!user || !user.active) throw new AppError(401, "UNAUTHENTICATED", "Please log in.");
  res.json({ user: publicUser(user) });
});
