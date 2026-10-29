import { describe, expect, it } from "vitest";
import { calculatePayroll, payForClass, type PayrollSession, type Rate } from "../services/payroll.ts";

const perStudent: Rate = { teacherId: 1, classTypeId: 10, rule: "PER_STUDENT", amount: 1500, minimumPerClass: 6000 };
const perClass: Rate = { teacherId: 1, classTypeId: 20, rule: "PER_CLASS", amount: 15000, minimumPerClass: null };

const session = (over: Partial<PayrollSession>): PayrollSession => ({
  sessionId: 1,
  teacherId: 1,
  teacherName: "Arman K.",
  classTypeId: 10,
  classTypeName: "Contemporary",
  startsAt: new Date("2026-09-29T12:00:00Z"),
  students: 10,
  ...over,
});

describe("payForClass", () => {
  it("multiplies the rate by the students who came", () => {
    expect(payForClass(14, perStudent)).toEqual({ amount: 21000, minimumApplied: false });
  });

  it("pays the minimum when few students came", () => {
    expect(payForClass(2, perStudent)).toEqual({ amount: 6000, minimumApplied: true });
  });

  it("pays a fixed amount per class", () => {
    expect(payForClass(3, perClass)).toEqual({ amount: 15000, minimumApplied: false });
  });

  it("pays nothing without a rate", () => {
    expect(payForClass(10, undefined)).toEqual({ amount: 0, minimumApplied: false });
  });
});

describe("calculatePayroll", () => {
  it("adds up classes, students and pay per teacher", () => {
    const result = calculatePayroll(
      [session({ sessionId: 1, students: 14 }), session({ sessionId: 2, students: 2 }), session({ sessionId: 3, classTypeId: 20, students: 9 })],
      [perStudent, perClass],
    );
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ classes: 3, students: 25, total: 21000 + 6000 + 15000, missingRates: 0 });
  });

  it("does not pay for classes nobody came to", () => {
    const result = calculatePayroll([session({ students: 0 })], [perStudent]);
    expect(result).toEqual([]);
  });

  it("flags classes without a pay rate", () => {
    const [t] = calculatePayroll([session({ classTypeId: 99 })], [perStudent]);
    expect(t.missingRates).toBe(1);
    expect(t.lines[0]).toMatchObject({ missingRate: true, amount: 0 });
  });

  it("keeps teachers separate", () => {
    const result = calculatePayroll(
      [session({ teacherId: 1 }), session({ teacherId: 2, teacherName: "Saule T.", classTypeId: 20 })],
      [perStudent, { ...perClass, teacherId: 2 }],
    );
    expect(result.map((t) => t.teacherName)).toEqual(["Arman K.", "Saule T."]);
  });
});
