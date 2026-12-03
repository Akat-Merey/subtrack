import { describe, expect, it } from "vitest";
import { choosePass } from "../services/checkin.ts";
import type { PassView } from "../services/passView.ts";

const pass = (over: Partial<PassView>): PassView => ({
  id: 1,
  name: "8 sessions",
  kind: "SESSIONS",
  sessionsTotal: 8,
  sessionsUsed: 2,
  startsOn: "2026-10-01",
  endsOn: "2026-10-30",
  soldAt: "2026-10-01T00:00:00Z",
  pricePaid: 28000,
  paymentMethod: "CARD",
  freezesLeft: 1,
  maxFreezeDays: 14,
  freezes: [],
  classTypeIds: [],
  classNames: [],
  status: "ACTIVE",
  sessionsLeft: 6,
  daysLeft: 15,
  usable: true,
  ...over,
});

describe("choosePass", () => {
  it("uses the pass that ends soonest", () => {
    const chosen = choosePass([pass({ id: 1, endsOn: "2026-11-20" }), pass({ id: 2, endsOn: "2026-10-20" })], 5);
    expect(chosen?.id).toBe(2);
  });

  it("skips passes that cannot be used", () => {
    const chosen = choosePass([pass({ id: 1, usable: false, status: "EXPIRED" }), pass({ id: 2 })], 5);
    expect(chosen?.id).toBe(2);
  });

  it("skips passes that do not cover the class type", () => {
    expect(choosePass([pass({ classTypeIds: [7] })], 5)).toBeNull();
    expect(choosePass([pass({ classTypeIds: [5] })], 5)?.id).toBe(1);
  });

  it("uses a not-yet-started pass last", () => {
    const chosen = choosePass([pass({ id: 1, startsOn: null, endsOn: null, status: "NOT_STARTED" }), pass({ id: 2 })], 5);
    expect(chosen?.id).toBe(2);
  });
});
