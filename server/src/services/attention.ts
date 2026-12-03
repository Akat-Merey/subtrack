import { prisma } from "../db.ts";
import { addDays, today } from "../lib/dates.ts";
import { currentPass, passInclude, toPassView } from "./passView.ts";

export type AttentionKind = "ENDING_SOON" | "EXPIRED" | "TRIAL";

export interface AttentionItem {
  kind: AttentionKind;
  clientId: number;
  client: string;
  phone: string;
  detail: string;
  /** numbers behind `detail`, so the interface can write it in its own language */
  sessionsLeft: number | null;
  daysLeft: number | null;
}

/**
 * Clients who need a call or a message: passes ending soon, passes that expired in the last 30 days
 * without a renewal, and trial clients who have not bought a pass yet.
 */
export async function attentionList(day = today()): Promise<AttentionItem[]> {
  const clients = await prisma.client.findMany({ where: { anonymizedAt: null }, include: { passes: { include: passInclude } } });
  const items: AttentionItem[] = [];
  for (const c of clients) {
    const pass = currentPass(c.passes.map((p) => toPassView(p, day)));
    const base = { clientId: c.id, client: c.fullName, phone: c.phone, sessionsLeft: pass?.sessionsLeft ?? null, daysLeft: pass?.daysLeft ?? null };
    if (pass?.status === "ENDING_SOON") {
      const detail =
        pass.sessionsLeft !== null && pass.sessionsLeft <= 1
          ? `${pass.sessionsLeft} session left`
          : pass.daysLeft === 0
            ? "pass ends today"
            : `pass ends in ${pass.daysLeft} ${pass.daysLeft === 1 ? "day" : "days"}`;
      items.push({ ...base, kind: "ENDING_SOON", detail });
    } else if (pass?.status === "EXPIRED" && pass.endsOn && pass.endsOn >= addDays(day, -30)) {
      items.push({ ...base, kind: "EXPIRED", detail: "not renewed" });
    } else if (!pass && c.cameForTrial && !c.convertedAt) {
      items.push({ ...base, kind: "TRIAL", detail: "trial, no pass yet" });
    }
  }
  const order = { ENDING_SOON: 0, EXPIRED: 1, TRIAL: 2 };
  return items.sort((a, b) => order[a.kind] - order[b.kind]);
}
