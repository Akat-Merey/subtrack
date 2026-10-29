import type { TeacherPay } from "../api/types.ts";
import { formatDay, formatMoney, PAY_RULE_LABEL } from "../lib/format.ts";
import { Empty, Notice } from "./ui.tsx";

/** Class-by-class pay for one teacher. Used by the owner's payroll and the teacher's "My pay". */
export function PayBreakdown({ pay }: { pay: TeacherPay }) {
  if (!pay.lines.length) return <Empty>No paid classes in this period yet.</Empty>;
  return (
    <>
      {pay.missingRates > 0 && (
        <div className="p-4 pb-0">
          <Notice kind="warn" title={`${pay.missingRates} class${pay.missingRates > 1 ? "es have" : " has"} no pay rate`}>
            They are counted as 0 ₸ until a rate is set on the Staff page.
          </Notice>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead>
            <tr>
              <th>Date</th>
              <th>Time</th>
              <th>Class</th>
              <th className="num">Students</th>
              <th>Rule</th>
              <th className="num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {pay.lines.map((l) => (
              <tr key={l.sessionId}>
                <td>{formatDay(l.day, true)}</td>
                <td>{l.time}</td>
                <td>{l.classTypeName}</td>
                <td className="num">{l.students}</td>
                <td className="text-[13px] text-muted">
                  {l.missingRate ? (
                    <span className="text-warn">no rate</span>
                  ) : l.rule === "PER_STUDENT" ? (
                    `${formatMoney(l.rate ?? 0)} × ${l.students}${l.minimumApplied ? " → minimum" : ""}`
                  ) : l.rule ? (
                    PAY_RULE_LABEL[l.rule]
                  ) : (
                    "—"
                  )}
                </td>
                <td className="num">{formatMoney(l.amount)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3}>Total</td>
              <td className="num">{pay.students}</td>
              <td></td>
              <td className="num">{formatMoney(pay.total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}
