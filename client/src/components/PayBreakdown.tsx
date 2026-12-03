import type { TeacherPay } from "../api/types.ts";
import { formatDay, formatMoney, PAY_RULE_LABEL } from "../lib/format.ts";
import { Empty, Notice } from "./ui.tsx";
import { plural, t } from "../i18n/index.ts";

/** Class-by-class pay for one teacher. Used by the owner's payroll and the teacher's "My pay". */
export function PayBreakdown({ pay }: { pay: TeacherPay }) {
  if (!pay.lines.length) return <Empty>{t("No paid classes in this period yet.")}</Empty>;
  return (
    <>
      {pay.missingRates > 0 && (
        <div className="p-4 pb-0">
          <Notice kind="warn" title={plural(pay.missingRates, "{n} class has no pay rate", "{n} classes have no pay rate")}>
            {t("They are counted as 0 ₸ until a rate is set on the Staff page.")}
          </Notice>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="tbl">
          <thead>
            <tr>
              <th>{t("Date")}</th>
              <th>{t("Time")}</th>
              <th>{t("Class")}</th>
              <th className="num">{t("Students")}</th>
              <th>{t("Rule")}</th>
              <th className="num">{t("Amount")}</th>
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
                    <span className="text-warn">{t("no rate")}</span>
                  ) : l.rule === "PER_STUDENT" ? (
                    `${formatMoney(l.rate ?? 0)} × ${l.students}${l.minimumApplied ? ` → ${t("minimum")}` : ""}`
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
              <td colSpan={3}>{t("Total")}</td>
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
