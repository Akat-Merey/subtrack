import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, qs } from "../api/client.ts";
import type { TeacherPay } from "../api/types.ts";
import { useUser } from "../auth/AuthContext.tsx";
import { ErrorNotice, Figures, Loading, PageBody, PageHeader, Panel } from "../components/ui.tsx";
import { MonthSwitcher, useMonth } from "../components/MonthSwitcher.tsx";
import { PayBreakdown } from "../components/PayBreakdown.tsx";
import { formatDay, formatMoney, monthName } from "../lib/format.ts";
import { t } from "../i18n/index.ts";

interface Detail {
  from: string;
  to: string;
  teacher: { id: number; name: string };
  pay: TeacherPay;
  confirmedAt: string | null;
}

/** One teacher's pay for a month. The owner opens it from Payroll; a teacher sees their own as "My pay". */
export function TeacherPayView({ teacherId, own }: { teacherId: number; own: boolean }) {
  const { month, from, to } = useMonth();
  const { data, isLoading, error } = useQuery({
    queryKey: ["payroll", "teacher", teacherId, from, to],
    queryFn: () => api<Detail>(`/payroll/teachers/${teacherId}${qs({ from, to })}`),
  });

  return (
    <>
      <PageHeader
        title={own ? t("My pay") : (data?.teacher.name ?? t("Teacher pay"))}
        crumb={own ? undefined : { label: t("Payroll"), to: `/payroll${qs({ month })}` }}
        subtitle={own ? t("Calculated from the students who came to your classes.") : undefined}
        actions={<MonthSwitcher />}
      />
      <PageBody>
        <ErrorNotice error={error} />
        {isLoading && <Loading />}
        {data && (
          <>
            <Figures
              items={[
                { label: own ? t("Earned") : t("To pay"), value: formatMoney(data.pay.total), note: monthName(month) },
                { label: t("Classes paid"), value: data.pay.classes },
                { label: t("Students"), value: data.pay.students },
                { label: t("Status"), value: data.confirmedAt ? "Confirmed" : "Not confirmed", note: data.confirmedAt ? formatDay(data.confirmedAt.slice(0, 10)) : t("may still change") },
              ]}
            />
            <Panel title={t("Classes")}>
              <PayBreakdown pay={data.pay} />
            </Panel>
          </>
        )}
      </PageBody>
    </>
  );
}

export function PayrollDetailPage() {
  const { teacherId } = useParams();
  return <TeacherPayView teacherId={Number(teacherId)} own={false} />;
}

export function MyPayPage() {
  const user = useUser();
  return <TeacherPayView teacherId={user.id} own />;
}
