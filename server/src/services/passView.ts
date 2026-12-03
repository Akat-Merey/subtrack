import { config } from "../config.ts";
import { fromDbDate, today, type Day } from "../lib/dates.ts";
import { passStatus, type PassStatusResult } from "./passStatus.ts";

/** The shape of a pass loaded together with its freezes and pass type. */
export interface PassRecord {
  id: number;
  kind: "SESSIONS" | "UNLIMITED";
  sessionsTotal: number | null;
  sessionsUsed: number;
  validDays: number;
  startsOn: Date | null;
  endsOn: Date | null;
  soldAt: Date;
  pricePaid: number;
  paymentMethod: string;
  freezes: { id: number; startsOn: Date; endsOn: Date; reason: string | null }[];
  passType: { id: number; name: string; freezesAllowed: number; maxFreezeDays: number; classTypes?: { id: number; name?: string }[] };
}

export const passInclude = {
  freezes: { orderBy: { startsOn: "asc" } },
  passType: { include: { classTypes: { select: { id: true, name: true }, orderBy: { name: "asc" } } } },
} as const;

export interface PassView extends PassStatusResult {
  id: number;
  name: string;
  kind: "SESSIONS" | "UNLIMITED";
  sessionsTotal: number | null;
  sessionsUsed: number;
  startsOn: Day | null;
  endsOn: Day | null;
  soldAt: string;
  pricePaid: number;
  paymentMethod: string;
  freezesLeft: number;
  maxFreezeDays: number;
  freezes: { id: number; startsOn: Day; endsOn: Day; reason: string | null }[];
  /** empty = every class type */
  classTypeIds: number[];
  /** names of the allowed class types; empty = every class type */
  classNames: string[];
}

/** Turns a pass from the database into what the API sends to the browser, including its status. */
export function toPassView(pass: PassRecord, day: Day = today()): PassView {
  const freezes = pass.freezes.map((f) => ({
    id: f.id,
    startsOn: fromDbDate(f.startsOn)!,
    endsOn: fromDbDate(f.endsOn)!,
    reason: f.reason,
  }));
  const state = passStatus(
    {
      kind: pass.kind,
      sessionsTotal: pass.sessionsTotal,
      sessionsUsed: pass.sessionsUsed,
      startsOn: fromDbDate(pass.startsOn),
      endsOn: fromDbDate(pass.endsOn),
      freezes,
    },
    day,
    config,
  );
  return {
    ...state,
    id: pass.id,
    name: pass.passType.name,
    kind: pass.kind,
    sessionsTotal: pass.sessionsTotal,
    sessionsUsed: pass.sessionsUsed,
    startsOn: fromDbDate(pass.startsOn),
    endsOn: fromDbDate(pass.endsOn),
    soldAt: pass.soldAt.toISOString(),
    pricePaid: pass.pricePaid,
    paymentMethod: pass.paymentMethod,
    freezesLeft: Math.max(pass.passType.freezesAllowed - pass.freezes.length, 0),
    maxFreezeDays: pass.passType.maxFreezeDays,
    freezes,
    classTypeIds: pass.passType.classTypes?.map((c) => c.id) ?? [],
    classNames: pass.passType.classTypes?.map((c) => c.name ?? "") ?? [],
  };
}

const ORDER: Record<string, number> = { ENDING_SOON: 0, ACTIVE: 1, NOT_STARTED: 2, FROZEN: 3, EXPIRED: 4 };

/**
 * The pass to show as the client's "current pass":
 * a usable one first (the one ending soonest), otherwise the most recent one.
 */
export function currentPass(passes: PassView[]): PassView | null {
  if (passes.length === 0) return null;
  const sorted = [...passes].sort((a, b) => {
    if (ORDER[a.status] !== ORDER[b.status]) return ORDER[a.status] - ORDER[b.status];
    return (a.endsOn ?? "9999") < (b.endsOn ?? "9999") ? -1 : 1;
  });
  const usable = sorted.find((p) => p.usable || p.status === "FROZEN");
  if (usable) return usable;
  return [...passes].sort((a, b) => (a.soldAt < b.soldAt ? 1 : -1))[0];
}
