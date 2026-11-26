import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ScanLine, UserPlus } from "lucide-react";
import { api } from "../api/client.ts";
import type { AttentionItem, Dashboard, DashboardSession, Task } from "../api/types.ts";
import { useUser } from "../auth/AuthContext.tsx";
import { ButtonLink, Empty, ErrorNotice, Figures, Loading, PageBody, PageHeader, Panel, TextLink } from "../components/ui.tsx";
import { formatLongDay, formatMoney } from "../lib/format.ts";
import { TaskRow } from "./TasksPage.tsx";

function SessionsTable({ sessions, linkable }: { sessions: DashboardSession[]; linkable: boolean }) {
  if (!sessions.length) return <Empty>No classes today.</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="tbl">
        <thead>
          <tr>
            <th>Time</th>
            <th>Class</th>
            <th>Teacher</th>
            <th>Hall</th>
            <th className="num">Came</th>
          </tr>
        </thead>
        <tbody>
          {sessions.map((s) => (
            <tr key={s.id}>
              <td className="font-semibold">{s.time}</td>
              <td>{linkable ? <Link className="link" to={`/schedule/${s.id}`}>{s.classType}</Link> : s.classType}</td>
              <td>{s.teacher}</td>
              <td>{s.hall}</td>
              <td className="num">{s.started || s.came ? `${s.came} / ${s.capacity}` : <span className="text-muted">not started</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const ATTENTION_DOT: Record<AttentionItem["kind"], string> = {
  ENDING_SOON: "bg-[#c2580f]",
  EXPIRED: "bg-bad",
  TRIAL: "border border-dashed border-ink",
};

function AttentionList({ items }: { items: AttentionItem[] }) {
  if (!items.length) return <Empty>Nothing needs attention.</Empty>;
  return (
    <ul className="m-0 list-none p-0">
      {items.map((it) => (
        <li key={`${it.kind}-${it.clientId}`} className="flex items-center gap-3 border-b border-rule-2 px-4 py-2.5 last:border-0">
          <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-full ${ATTENTION_DOT[it.kind]}`} />
          <span className="min-w-0 flex-1 text-sm">
            <Link to={`/clients/${it.clientId}`} className="link font-semibold">
              {it.client}
            </Link>{" "}
            <span className="text-muted">— {it.detail}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Open tasks for the logged-in admin, shown first on their dashboard. */
function MyTasks() {
  const user = useUser();
  const { data } = useQuery({ queryKey: ["tasks", "open", ""], queryFn: () => api<{ tasks: Task[] }>("/tasks?status=open") });
  return (
    <Panel title="My tasks" action={<TextLink to="/tasks">All tasks</TextLink>}>
      {!data ? (
        <Loading />
      ) : !data.tasks.length ? (
        <Empty>No open tasks.</Empty>
      ) : (
        <ul className="m-0 list-none p-0">
          {data.tasks.slice(0, 5).map((t) => (
            <TaskRow key={t.id} task={t} canEdit={t.assignee.id === user.id} canDelete={false} />
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function DashboardPage() {
  const user = useUser();
  const { data, isLoading, error } = useQuery({ queryKey: ["dashboard"], queryFn: () => api<Dashboard>("/dashboard") });

  const firstName = user.name.split(" ")[0];
  const subtitle = data ? formatLongDay(data.today) : undefined;

  return (
    <>
      <PageHeader
        title={`Hello, ${firstName}`}
        subtitle={subtitle}
        actions={
          user.role !== "TEACHER" && (
            <>
              <ButtonLink to="/clients/new?trial=1">
                <UserPlus size={16} aria-hidden="true" /> Trial client
              </ButtonLink>
              <ButtonLink to="/check-in" variant="commit">
                <ScanLine size={16} aria-hidden="true" /> Check in
              </ButtonLink>
            </>
          )
        }
      />
      <PageBody>
        <ErrorNotice error={error} />
        {isLoading && <Loading />}

        {data?.role === "OWNER" && (
          <>
            <Figures
              items={[
                { label: "Visits today", value: data.figures.visitsToday },
                { label: "Active passes", value: data.figures.activePasses, note: `${data.figures.endingThisWeek} end within 7 days` },
                { label: "Income this month", value: formatMoney(data.figures.incomeThisMonth), note: "from passes sold" },
                {
                  label: "Trial → pass",
                  value: data.figures.trialConversion === null ? "—" : `${data.figures.trialConversion}%`,
                  note: `${data.figures.trialsLast30} trials in 30 days`,
                },
              ]}
            />
            <div className="grid gap-[18px] lg:grid-cols-[1.4fr_1fr]">
              <Panel title="Today's classes" action={<TextLink to="/schedule">Schedule</TextLink>}>
                <SessionsTable sessions={data.sessions} linkable />
              </Panel>
              <Panel title="Needs attention" action={<TextLink to="/clients">All clients</TextLink>}>
                <AttentionList items={data.attention} />
              </Panel>
            </div>
          </>
        )}

        {data?.role === "ADMIN" && (
          <>
            <Figures
              items={[
                { label: "Visits today", value: data.visitsToday },
                { label: "Classes today", value: data.sessions.length },
                { label: "Trial lessons today", value: data.trialsToday.length },
              ]}
            />
            <MyTasks />
            <div className="grid gap-[18px] lg:grid-cols-[1.4fr_1fr]">
              <Panel title="Today's classes">
                <SessionsTable sessions={data.sessions} linkable />
              </Panel>
              <div className="flex flex-col gap-[18px]">
                <Panel title="Passes ending soon">
                  <AttentionList items={data.endingSoon} />
                </Panel>
                <Panel title="Trial lessons today">
                  {data.trialsToday.length ? (
                    <ul className="m-0 list-none p-0">
                      {data.trialsToday.map((t) => (
                        <li key={t.clientId} className="flex gap-3 border-b border-rule-2 px-4 py-2.5 text-sm last:border-0">
                          <span className="font-semibold">{t.time}</span>
                          <Link className="link" to={`/clients/${t.clientId}`}>
                            {t.client}
                          </Link>
                          <span className="text-muted">{t.classType}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <Empty>No trial lessons today.</Empty>
                  )}
                </Panel>
              </div>
            </div>
          </>
        )}

        {data?.role === "TEACHER" && (
          <>
            <Figures
              items={[
                { label: "My classes today", value: data.sessions.length },
                { label: "Students this month", value: data.studentsThisMonth },
                { label: "Pay so far this month", value: formatMoney(data.paySoFar), note: "classes already held" },
              ]}
            />
            <Panel title="My classes today" action={<TextLink to="/my-pay">My pay</TextLink>}>
              <SessionsTable sessions={data.sessions} linkable />
            </Panel>
          </>
        )}
      </PageBody>
    </>
  );
}
