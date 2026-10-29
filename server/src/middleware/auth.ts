import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config.ts";
import { AppError } from "../lib/errors.ts";
import type { Role } from "../generated/prisma/enums.ts";

export const COOKIE_NAME = "subtrack_token";

export interface AuthUser {
  id: number;
  role: Role;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signToken(user: AuthUser): string {
  return jwt.sign({ sub: String(user.id), role: user.role }, config.jwtSecret, { expiresIn: "12h" });
}

/** Reads the login cookie and puts the user on the request. Rejects the request if it is missing or invalid. */
export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) {
    throw new AppError(401, "UNAUTHENTICATED", "Please log in.");
  }
  try {
    const payload = jwt.verify(token, config.jwtSecret) as jwt.JwtPayload;
    req.user = { id: Number(payload.sub), role: payload.role as Role };
  } catch {
    throw new AppError(401, "UNAUTHENTICATED", "Your session has expired. Please log in again.");
  }
  next();
}

/** Allows the request only for the listed roles. Use after requireAuth. */
export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      throw new AppError(403, "FORBIDDEN", "Your role cannot open this section.");
    }
    next();
  };
}

/** The logged-in user. Only call this after requireAuth. */
export function currentUser(req: Request): AuthUser {
  if (!req.user) throw new AppError(401, "UNAUTHENTICATED", "Please log in.");
  return req.user;
}
