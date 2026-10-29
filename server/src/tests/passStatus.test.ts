import { describe, expect, it } from "vitest";
import { passStatus, type PassState } from "../services/passStatus.ts";

const rules = { warnSessionsLeft: 1, warnDaysLeft: 3 };
const today = "2026-10-15";

const sessionPass = (over: Partial<PassState> = {}): PassState => ({
  kind: "SESSIONS",
  sessionsTotal: 8,
  sessionsUsed: 3,
  startsOn: "2026-10-01",
  endsOn: "2026-10-30",
  freezes: [],
  ...over,
});

describe("passStatus", () => {
  it("is active with sessions and days left", () => {
    const r = passStatus(sessionPass(), today, rules);
    expect(r).toMatchObject({ status: "ACTIVE", sessionsLeft: 5, daysLeft: 15, usable: true });
  });

  it("is ending soon when one session is left", () => {
    expect(passStatus(sessionPass({ sessionsUsed: 7 }), today, rules).status).toBe("ENDING_SOON");
  });

  it("is ending soon close to the end date", () => {
    expect(passStatus(sessionPass({ endsOn: "2026-10-17" }), today, rules).status).toBe("ENDING_SOON");
  });

  it("is expired when all sessions are used", () => {
    const r = passStatus(sessionPass({ sessionsUsed: 8 }), today, rules);
    expect(r).toMatchObject({ status: "EXPIRED", sessionsLeft: 0, usable: false });
  });

  it("is expired after the end date, but still usable on the last day", () => {
    expect(passStatus(sessionPass({ endsOn: "2026-10-14" }), today, rules).status).toBe("EXPIRED");
    expect(passStatus(sessionPass({ endsOn: "2026-10-15" }), today, rules).usable).toBe(true);
  });

  it("is frozen during a freeze and cannot be used", () => {
    const r = passStatus(sessionPass({ freezes: [{ startsOn: "2026-10-14", endsOn: "2026-10-20" }] }), today, rules);
    expect(r).toMatchObject({ status: "FROZEN", usable: false });
  });

  it("is not frozen after the freeze has ended", () => {
    const r = passStatus(sessionPass({ freezes: [{ startsOn: "2026-10-01", endsOn: "2026-10-05" }] }), today, rules);
    expect(r.status).toBe("ACTIVE");
  });

  it("has not started before the first visit, but can be used", () => {
    const r = passStatus(sessionPass({ startsOn: null, endsOn: null, sessionsUsed: 0 }), today, rules);
    expect(r).toMatchObject({ status: "NOT_STARTED", usable: true, daysLeft: null });
  });

  it("gives no session count for unlimited passes", () => {
    const r = passStatus(sessionPass({ kind: "UNLIMITED", sessionsTotal: null, sessionsUsed: 0 }), today, rules);
    expect(r).toMatchObject({ status: "ACTIVE", sessionsLeft: null });
  });
});
