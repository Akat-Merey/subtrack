import { daysBetween, type Day } from "../lib/dates.ts";

export type PassStatus = "NOT_STARTED" | "ACTIVE" | "ENDING_SOON" | "FROZEN" | "EXPIRED";

export interface PassState {
  kind: "SESSIONS" | "UNLIMITED";
  sessionsTotal: number | null;
  sessionsUsed: number;
  startsOn: Day | null;
  endsOn: Day | null;
  freezes: { startsOn: Day; endsOn: Day }[];
}

export interface PassStatusResult {
  status: PassStatus;
  /** null for unlimited passes */
  sessionsLeft: number | null;
  /** null until the pass has started */
  daysLeft: number | null;
  /** true when the pass can be used for a visit today */
  usable: boolean;
}

export interface StatusRules {
  warnSessionsLeft: number;
  warnDaysLeft: number;
}

/**
 * The single place where a pass status is decided.
 * Pure function: it only looks at its arguments, so it is easy to test.
 */
export function passStatus(pass: PassState, today: Day, rules: StatusRules): PassStatusResult {
  const sessionsLeft = pass.kind === "SESSIONS" && pass.sessionsTotal !== null ? Math.max(pass.sessionsTotal - pass.sessionsUsed, 0) : null;
  const daysLeft = pass.endsOn ? daysBetween(today, pass.endsOn) : null;

  const usedUp = sessionsLeft !== null && sessionsLeft <= 0;
  const pastEnd = pass.endsOn !== null && pass.endsOn < today;
  if (usedUp || pastEnd) {
    return { status: "EXPIRED", sessionsLeft, daysLeft, usable: false };
  }

  const frozenToday = pass.freezes.some((f) => f.startsOn <= today && today <= f.endsOn);
  if (frozenToday) {
    return { status: "FROZEN", sessionsLeft, daysLeft, usable: false };
  }

  if (pass.startsOn === null || pass.startsOn > today) {
    return { status: "NOT_STARTED", sessionsLeft, daysLeft, usable: true };
  }

  const fewSessions = sessionsLeft !== null && sessionsLeft <= rules.warnSessionsLeft;
  const fewDays = daysLeft !== null && daysLeft < rules.warnDaysLeft;
  if (fewSessions || fewDays) {
    return { status: "ENDING_SOON", sessionsLeft, daysLeft, usable: true };
  }

  return { status: "ACTIVE", sessionsLeft, daysLeft, usable: true };
}
