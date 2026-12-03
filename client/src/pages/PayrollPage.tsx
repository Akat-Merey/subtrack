import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { api, qs } from "../api/client.ts";
import type { TeacherPay } from "../api/types.ts";
import { Button, Empty, ErrorNotice, Figures, Loading, Notice, PageBody, PageHeader, Panel } from "../components/ui.tsx";
import { MonthSwitcher, useMonth } from "../components/MonthSwitcher.tsx";
import { formatDay, formatMoney, monthName, todayInStudio } from "../lib/format.ts";
import { plural, t as tr } from "../i18n/index.ts";

interface PayrollData {
  from: string;
  to: string;
  teachers: Omit<TeacherPay, "lines">[];
  totals: { classes: number; students: number; amount: number };
  confirmedAt: string | null;
}

/** Monthly teacher pay, calculated from attendance. */
export function PayrollPage() {
  const queryClient = useQueryClient();
  const { month, from, to } = useMonth();
  const { data, isLoading, error } = useQuery({
    queryKey: ["payroll", from, to],
    queryFn: () => api<PayrollData>(`/payroll${qs({ from, to })}`),
  });

  const confirm = useMutation({
    mutationFn: () => api("/payroll/confirm", { method: "POST", body: { from, to } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["payroll"] }),
  });

  const periodOver = to < todayInStudio();
  const missing = data?.teachers.reduce((s, t) => s + t.missingRates, 0) ?? 0;

  return (
    <>
      <PageHeader title={tr("Payroll")} subtitle={tr("Calculated from attendance. Classes with no students are not paid.")} actions={<MonthSwitcher />} />
      <PageBody>
        <ErrorNotice error={error} />
        {isLoading && <Loading />}
        {data && (
          <>
            <Figures
              items={[
                { label: tr("To pay"), value: formatMoney(data.totals.amount), note: monthName(month) },
                { label: tr("Classes held"), value: data.totals.classes },
                { label: tr("Student visits"), value: data.totals.students },
                { label: tr("Status"), value: data.confirmedAt ? tr("Confirmed") : periodOver ? tr("Ready") : tr("In progress"), note: data.confirmedAt ? formatDay(data.confirmedAt.slice(0, 10)) : periodOver ? tr("can be confirmed") : tr("until {date}", { date: formatDay(to) }) },
              ]}
            />
            {missing > 0 && (
              <Notice kind="warn" title={plural(missing, "{n} class without a pay rate", "{n} classes without a pay rate")}>
                {tr("Set the rates on the Staff page, otherwise those classes count as 0 ₸.")}
              </Notice>
            )}
            <Panel title={tr("Teachers")}>
              {data.teachers.length ? (
                <div className="overflow-x-auto">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>{tr("Teacher")}</th>
                        <th className="num">{tr("Classes")}</th>
                        <th className="num">{tr("Students")}</th>
                        <th className="num">{tr("Amount")}</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.teachers.map((t) => (
                        <tr key={t.teacherId}>
                          <td className="font-semibold">
                            {t.teacherName} {t.missingRates > 0 && <span className="text-xs font-normal text-warn">· {t.missingRates} {tr("without rate")}</span>}
                          </td>
                          <td className="num">{t.classes}</td>
                          <td className="num">{t.students}</td>
                          <td className="num">{formatMoney(t.total)}</td>
                          <td className="num">
                            <Link className="link text-[13px]" to={`/payroll/${t.teacherId}${qs({ month })}`}>
                              {tr("Details")}
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td>{tr("Total")}</td>
                        <td className="num">{data.totals.classes}</td>
                        <td className="num">{data.totals.students}</td>
                        <td className="num">{formatMoney(data.totals.amount)}</td>
                        <td></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : (
                <Empty>{tr("No paid classes in this month.")}</Empty>
              )}
              <div className="flex flex-wrap items-center gap-3 border-t border-rule p-4">
                {data.confirmedAt ? (
                  <span className="flex items-center gap-2 text-sm">
                    <Lock size={15} aria-hidden="true" /> {tr("Confirmed on")} {formatDay(data.confirmedAt.slice(0, 10))}{tr(". The saved totals no longer change.")}
                  </span>
                ) : (
                  <>
                    <Button variant="primary" disabled={!periodOver || confirm.isPending} onClick={() => confirm.mutate()}>
                      {tr("Confirm payroll for")} {monthName(month)}
                    </Button>
                    {!periodOver && <span className="text-[13px] text-muted">{tr("Available after the month ends.")}</span>}
                  </>
                )}
              </div>
              {confirm.error ? (
                <div className="px-4 pb-4">
                  <ErrorNotice error={confirm.error} />
                </div>
              ) : null}
            </Panel>
          </>
        )}
      </PageBody>
    </>
  );
}
