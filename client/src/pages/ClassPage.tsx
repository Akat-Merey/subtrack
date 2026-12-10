import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ScanLine } from "lucide-react";
import { api } from "../api/client.ts";
import type { Pass, PayRule } from "../api/types.ts";
import { useUser } from "../auth/AuthContext.tsx";
import { ButtonLink, Empty, ErrorNotice, Figures, Loading, PageBody, PageHeader, Panel } from "../components/ui.tsx";
import { PassMeter, StatusTag, TrialTag } from "../components/PassMeter.tsx";
import { formatLongDay, PAY_RULE_LABEL, passLeftLabel, todayInStudio } from "../lib/format.ts";
import { t } from "../i18n/index.ts";

interface ClassDetail {
  session: { id: number; day: string; time: string; endTime: string; classType: string; teacher: string; hall: string; capacity: number; payRule: PayRule | null };
  students: { visitId: number; clientId: number; fullName: string; checkedInAt: string; isTrial: boolean; pass: Pass | null; currentPass: Pass | null }[];
  /** places reserved from the client app */
  bookings: { clientId: number; fullName: string; checkedIn: boolean }[];
}

/** One class and the register of students who came. */
export function ClassPage() {
  const { id } = useParams();
  const user = useUser();
  const { data, isLoading, error } = useQuery({ queryKey: ["class", id], queryFn: () => api<ClassDetail>(`/schedule/${id}`) });

  if (isLoading) return <Loading />;
  if (error || !data)
    return (
      <PageBody>
        <div className="pt-6">
          <ErrorNotice error={error} />
        </div>
      </PageBody>
    );

  const { session, students, bookings } = data;
  const frontDesk = user.role !== "TEACHER";
  const isToday = session.day === todayInStudio();

  return (
    <>
      <PageHeader
        title={`${session.classType}, ${session.time}–${session.endTime}`}
        crumb={{ label: t("Schedule"), to: "/schedule" }}
        subtitle={`${formatLongDay(session.day)} · ${session.teacher} · ${session.hall}`}
        actions={
          frontDesk &&
          isToday && (
            <ButtonLink to="/check-in" variant="commit">
              <ScanLine size={16} aria-hidden="true" /> {t("Check in")}
            </ButtonLink>
          )
        }
      />
      <PageBody>
        <Figures
          items={[
            { label: t("Came"), value: `${students.length} / ${session.capacity}` },
            { label: t("Trial lessons"), value: students.filter((s) => s.isTrial).length },
            { label: t("Teacher pay rule"), value: session.payRule ? PAY_RULE_LABEL[session.payRule] : "—" },
          ]}
        />
        <Panel title={t("Register")}>
          {students.length ? (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>{t("Student")}</th>
                    <th>{t("Checked in")}</th>
                    <th>{t("Pass now")}</th>
                    <th>{t("Status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((s, i) => {
                    const p = s.currentPass;
                    return (
                      <tr key={s.visitId}>
                        <td className="text-muted">{i + 1}</td>
                        <td>
                          {frontDesk ? (
                            <Link className="link font-semibold" to={`/clients/${s.clientId}`}>
                              {s.fullName}
                            </Link>
                          ) : (
                            <span className="font-semibold">{s.fullName}</span>
                          )}
                        </td>
                        <td>{s.checkedInAt}</td>
                        <td>
                          {p ? (
                            <span className="flex items-center gap-2.5 whitespace-nowrap">
                              <PassMeter pass={p} />
                              <span className="text-[13px] text-muted">{passLeftLabel(p)}</span>
                            </span>
                          ) : (
                            <span className="text-muted">—</span>
                          )}
                        </td>
                        <td>{s.isTrial ? <TrialTag /> : p ? <StatusTag status={p.status} /> : null}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>{t("Nobody has been checked in yet.")}</Empty>
          )}
        </Panel>
        {bookings.length > 0 && (
          <Panel title={t("Booked in the client app")}>
            <ul className="m-0 flex list-none flex-col p-0">
              {bookings.map((b) => (
                <li key={b.clientId} className="flex items-center justify-between border-b border-rule-2 px-5 py-2.5 last:border-0">
                  {user.role === "TEACHER" ? <span>{b.fullName}</span> : <Link className="link" to={`/clients/${b.clientId}`}>{b.fullName}</Link>}
                  <span className={`text-xs ${b.checkedIn ? "text-ok" : "text-muted"}`}>{b.checkedIn ? t("Came") : t("Not checked in yet")}</span>
                </li>
              ))}
            </ul>
          </Panel>
        )}
      </PageBody>
    </>
  );
}
