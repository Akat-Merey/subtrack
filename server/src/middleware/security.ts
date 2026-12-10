import type { NextFunction, Request, Response } from "express";
import { config } from "../config.ts";
import { AppError } from "../lib/errors.ts";

const UNSAFE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * CSRF protection. A page on another site can make the browser send our cookie with a form post,
 * but it cannot add a custom header and it cannot fake the Origin header. So every request that
 * changes data must carry `X-Requested-With: subtrack` (our client adds it) and, when the browser
 * sends an Origin, it must be our own client's address, or the same address the request was sent to
 * (the phone on the studio Wi-Fi opens the app at http://192.168.x.x:5173, so its Origin is that address).
 * Meta's webhook is excluded: it is checked by its signature instead.
 */
function sameHost(origin: string, host: string | undefined) {
  try {
    return !!host && new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function csrfGuard(req: Request, _res: Response, next: NextFunction) {
  if (!UNSAFE.has(req.method) || req.path.startsWith("/api/webhooks/") || req.path.startsWith("/api/cron/")) return next();
  const origin = req.header("origin");
  if (origin && origin !== config.clientOrigin && !sameHost(origin, req.header("host"))) {
    return next(new AppError(403, "BAD_ORIGIN", "This request came from another website and was blocked."));
  }
  if (req.header("x-requested-with") !== "subtrack") {
    return next(new AppError(403, "CSRF", "The request is missing the SubTrack header and was blocked."));
  }
  next();
}

interface Bucket {
  failures: number;
  firstAt: number;
}

/**
 * Limits wrong passwords: 10 failures for the same email from the same address in 15 minutes,
 * or 30 failures from one address in total, block login there for the rest of those 15 minutes.
 * Kept in memory: enough for one server; a restart clears it.
 */
export class LoginLimiter {
  private buckets = new Map<string, Bucket>();

  constructor(
    private readonly perEmail = 10,
    private readonly perIp = 30,
    private readonly windowMs = 15 * 60 * 1000,
    private readonly now: () => number = Date.now,
  ) {}

  private bucket(key: string) {
    const b = this.buckets.get(key);
    if (!b || this.now() - b.firstAt > this.windowMs) return null;
    return b;
  }

  /** Seconds to wait, or 0 when login may be tried. */
  retryAfter(ip: string, email: string): number {
    const checks: [string, number][] = [
      [`e:${ip}:${email}`, this.perEmail],
      [`i:${ip}`, this.perIp],
    ];
    for (const [key, limit] of checks) {
      const b = this.bucket(key);
      if (b && b.failures >= limit) return Math.ceil((b.firstAt + this.windowMs - this.now()) / 1000);
    }
    return 0;
  }

  fail(ip: string, email: string) {
    for (const key of [`e:${ip}:${email}`, `i:${ip}`]) {
      const b = this.bucket(key);
      if (b) b.failures++;
      else this.buckets.set(key, { failures: 1, firstAt: this.now() });
    }
    if (this.buckets.size > 10_000) this.prune();
  }

  succeed(ip: string, email: string) {
    this.buckets.delete(`e:${ip}:${email}`);
  }

  private prune() {
    for (const [key, b] of this.buckets) if (this.now() - b.firstAt > this.windowMs) this.buckets.delete(key);
  }
}

export const loginLimiter = new LoginLimiter();
