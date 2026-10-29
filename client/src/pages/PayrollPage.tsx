import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { api, qs } from "../api/client.ts";
import type { TeacherPay } from "../api/types.ts";
import { Button, Empty, ErrorNotice, Figures, Loading, Notice, PageBody, PageHeader, Panel } from "../components/ui.tsx";
import { MonthSwitcher, useMonth } from "../components/MonthSwitcher.tsx";
import { formatDay, formatMoney, monthName, todayInStudio } from "../lib/format.ts";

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
      <PageHeader title="Payroll" subtitle="Calculated from attendance. Classes with no students are not paid." actions={<MonthSwitcher />} />
      <PageBody>
        <ErrorNotice error={error} />
        {isLoading && <Loading />}
        {data && (
          <>
            <Figures
              items={[
                { label: "To pay", value: formatMoney(data.totals.amount), note: monthName(month) },
                { label: "Classes held", value: data.totals.classes },
                { label: "Student visits", value: data.totals.students },
                { label: "Status", value: data.confirmedAt ? "Confirmed" : periodOver ? "Ready" : "In progress", note: data.confirmedAt ? formatDay(data.confirmedAt.slice(0, 10)) : periodOver ? "can be confirmed" : `until ${formatDay(to)}` },
              ]}
            />
            {missing > 0 && (
              <Notice kind="warn" title={`${missing} class${missing > 1 ? "es" : ""} without a pay rate`}>
                Set the rates on the Staff page, otherwise those classes count as 0 ₸.
              </Notice>
            )}
            <Panel title="Teachers">
              {data.teachers.length ? (
                <div className="overflow-x-auto">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>Teacher</th>
                        <th className="num">Classes</th>
                        <th className="num">Students</th>
                        <th className="num">Amount</th>
                        <th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.teachers.map((t) => (
                        <tr key={t.teacherId}>
                          <td className="font-semibold">
                            {t.teacherName} {t.missingRates > 0 && <span className="text-xs font-normal text-warn">· {t.missingRates} without rate</span>}
                          </td>
                          <td className="num">{t.classes}</td>
                          <td className="num">{t.students}</td>
                          <td className="num">{formatMoney(t.total)}</td>
                          <td className="num">
                            <Link className="link text-[13px]" to={`/payroll/${t.teacherId}${qs({ month })}`}>
                              Details
                            </Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td>Total</td>
                        <td className="num">{data.totals.classes}</td>
                        <td className="num">{data.totals.students}</td>
                        <td className="num">{formatMoney(data.totals.amount)}</td>
                        <td></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : (
                <Empty>No paid classes in this month.</Empty>
              )}
              <div className="flex flex-wrap items-center gap-3 border-t border-rule p-4">
                {data.confirmedAt ? (
                  <span className="flex items-center gap-2 text-sm">
                    <Lock size={15} aria-hidden="true" /> Confirmed on {formatDay(data.confirmedAt.slice(0, 10))}. The saved totals no longer change.
                  </span>
                ) : (
                  <>
                    <Button variant="primary" disabled={!periodOver || confirm.isPending} onClick={() => confirm.mutate()}>
                      Confirm payroll for {monthName(month)}
                    </Button>
                    {!periodOver && <span className="text-[13px] text-muted">Available after the month ends.</span>}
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
