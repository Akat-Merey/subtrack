import { describe, expect, it } from "vitest";
import { addDays, dayOf, daysBetween, endOfMonth, startOfWeek, timeOf, zonedToUtc } from "../lib/dates.ts";

const TZ = "Asia/Almaty"; // UTC+5

describe("dates", () => {
  it("converts studio time to UTC and back", () => {
    const d = zonedToUtc("2026-10-15", "17:00", TZ);
    expect(d.toISOString()).toBe("2026-10-15T12:00:00.000Z");
    expect(dayOf(d, TZ)).toBe("2026-10-15");
    expect(timeOf(d, TZ)).toBe("17:00");
  });

  it("uses the studio day, not the UTC day", () => {
    // 21:00 UTC is already 02:00 the next day in Almaty
    expect(dayOf(new Date("2026-10-15T21:00:00Z"), TZ)).toBe("2026-10-16");
  });

  it("does day arithmetic across months", () => {
    expect(addDays("2026-10-30", 3)).toBe("2026-11-02");
    expect(daysBetween("2026-10-15", "2026-10-25")).toBe(10);
    expect(endOfMonth("2026-02-10")).toBe("2026-02-28");
  });

  it("finds Monday of the week", () => {
    expect(startOfWeek("2026-10-15")).toBe("2026-10-12"); // Thursday
    expect(startOfWeek("2026-10-18")).toBe("2026-10-12"); // Sunday
  });
});
