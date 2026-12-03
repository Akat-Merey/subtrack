import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api, qs } from "../api/client.ts";
import type { Attendance, AttendanceRow, Retention } from "../api/types.ts";
import { Empty, ErrorNotice, Figures, Loading, PageBody, PageHeader, Panel, Tabs } from "../components/ui.tsx";
import { addDays, formatDay, monthName, monthRange, shiftMonth, todayInStudio, weekdayNames } from "../lib/format.ts";
import { t } from "../i18n/index.ts";

type Period = "month" | "last" | "quarter";
type View = "retention" | "attendance";

function periodRange(p: Period) {
  const today = todayInStudio();
  if (p === "month") return { from: monthRange(today).from, to: today };
  if (p === "last") return monthRange(shiftMonth(today, -1));
  return { from: addDays(today, -89), to: today };
}

const pctText = (v: number | null) => (v === null ? "—" : `${v}%`);

/** Background for a percentage cell: darker = higher. */
function shade(v: number | null) {
  if (v === null) return undefined;
  return { background: `color-mix(in srgb, var(--color-saffron) ${Math.round(8 + v * 0.6)}%, transparent)` };
}

function FillBar({ value }: { value: number | null }) {
  return (
    <span className="flex items-center gap-2">
      <span className="relative inline-block h-1.5 w-20 rounded-full bg-rule">
        <span className="absolute inset-y-0 left-0 rounded-full bg-ink" style={{ width: `${Math.min(100, value ?? 0)}%` }} />
      </span>
      <span className="w-10 text-[13px]">{pctText(value)}</span>
    </span>
  );
}

function AttendanceTable({ rows, first }: { rows: AttendanceRow[]; first: string }) {
  if (!rows.length) return <Empty>{t("No classes in this period.")}</Empty>;
  return (
    <div className="overflow-x-auto">
      <table className="tbl">
        <thead>
          <tr>
            <th>{first}</th>
            <th className="num">{t("Classes")}</th>
            <th className="num">{t("Visits")}</th>
            <th className="num">{t("Per class")}</th>
            <th>{t("Places filled")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <td className="font-semibold">{r.name}</td>
              <td className="num">{r.classes}</td>
              <td className="num">{r.visits}</td>
              <td className="num">{r.perClass}</td>
              <td>
                <FillBar value={r.fill} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RetentionView({ from, to }: { from: string; to: string }) {
  const { data, isLoading, error } = useQuery({ queryKey: ["retention", from, to], queryFn: () => api<Retention>(`/analytics/retention${qs({ from, to })}`) });
  if (isLoading) return <Loading />;
  if (error || !data) return <ErrorNotice error={error} />;
  const maxCols = Math.max(...data.cohorts.map((c) => c.active.length));
  return (
    <>
      <Figures
        items={[
          { label: t("Passes that ended"), value: data.renewals.ended },
          { label: t("Renewed within 14 days"), value: data.renewals.renewed },
          { label: t("Renewal rate"), value: pctText(data.renewals.rate) },
        ]}
      />
      <div className="grid items-start gap-[18px] lg:grid-cols-[1fr_1.4fr]">
        <Panel title={t("Renewals by pass type")}>
          {!data.renewals.byPassType.length ? (
            <Empty>{t("No passes ended in this period.")}</Empty>
          ) : (
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("Pass type")}</th>
                  <th className="num">{t("Ended")}</th>
                  <th className="num">{t("Renewed")}</th>
                  <th className="num">{t("Rate")}</th>
                </tr>
              </thead>
              <tbody>
                {data.renewals.byPassType.map((r) => (
                  <tr key={r.name}>
                    <td className="font-semibold">{r.name}</td>
                    <td className="num">{r.ended}</td>
                    <td className="num">{r.renewed}</td>
                    <td className="num">{pctText(r.rate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
        <Panel title={t("Do new clients keep coming?")}>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("First pass bought in")}</th>
                  <th className="num">{t("Clients")}</th>
                  {Array.from({ length: maxCols }, (_, i) => (
                    <th key={i} className="num">
                      {i === 0 ? t("Same month") : t("+{n} mo", { n: i })}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.cohorts.map((c) => (
                  <tr key={c.month}>
                    <td className="font-semibold whitespace-nowrap">{monthName(c.month)}</td>
                    <td className="num">{c.clients}</td>
                    {Array.from({ length: maxCols }, (_, i) => (
                      <td key={i} className="num" style={shade(c.active[i] ?? null)}>
                        {c.clients && c.active[i] !== undefined ? pctText(c.active[i]) : ""}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="m-0 border-t border-rule-2 px-4 py-2.5 text-xs text-muted">{t("Share of clients who visited at least once in each month after their first pass.")}</p>
        </Panel>
      </div>
    </>
  );
}

function AttendanceView({ from, to }: { from: string; to: string }) {
  const { data, isLoading, error } = useQuery({ queryKey: ["attendance", from, to], queryFn: () => api<Attendance>(`/analytics/attendance${qs({ from, to })}`) });
  if (isLoading) return <Loading />;
  if (error || !data) return <ErrorNotice error={error} />;
  const hours = [...new Set(data.slots.map((s) => s.hour))].sort((a, b) => a - b);
  const slot = (w: number, h: number) => data.slots.find((s) => s.weekday === w && s.hour === h);
  return (
    <>
      <Figures
        items={[
          { label: t("Classes held"), value: data.totals.classes },
          { label: t("Visits"), value: data.totals.visits },
          { label: t("Places filled"), value: pctText(data.totals.fill) },
        ]}
      />
      <div className="grid items-start gap-[18px] lg:grid-cols-2">
        <Panel title={t("By class")}>
          <AttendanceTable rows={data.byClassType} first="Class" />
        </Panel>
        <Panel title={t("By teacher")}>
          <AttendanceTable rows={data.byTeacher} first="Teacher" />
        </Panel>
      </div>
      <Panel title={t("Busy and quiet times")}>
        {!hours.length ? (
          <Empty>{t("No classes in this period.")}</Empty>
        ) : (
          <div className="overflow-x-auto p-4">
            <table className="border-separate border-spacing-1 text-[13px]">
              <thead>
                <tr>
                  <th />
                  {hours.map((h) => (
                    <th key={h} className="px-1 font-medium text-muted">
                      {String(h).padStart(2, "0")}:00
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {weekdayNames().map((d, w) => (
                  <tr key={d}>
                    <th className="pr-2 text-left font-medium text-muted">{d}</th>
                    {hours.map((h) => {
                      const s = slot(w, h);
                      return (
                        <td key={h} className="h-10 w-16 rounded text-center" style={s ? shade(s.fill) : undefined} title={s ? `${s.classes} classes, ${s.perClass} per class` : undefined}>
                          {s ? pctText(s.fill) : ""}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="m-0 mt-2 text-xs text-muted">{t("Places filled at each weekday and start hour. Empty = no class at that time.")}</p>
          </div>
        )}
      </Panel>
    </>
  );
}

export function ReportsPage() {
  const [view, setView] = useState<View>("retention");
  const [period, setPeriod] = useState<Period>("quarter");
  const { from, to } = periodRange(period);
  return (
    <>
      <PageHeader title={t("Reports")} subtitle={`${formatDay(from)} – ${formatDay(to)}`} />
      <PageBody>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <Tabs
            label={t("Report")}
            value={view}
            onChange={setView}
            items={[
              { value: "retention", label: t("Retention") },
              { value: "attendance", label: t("Attendance") },
            ]}
          />
          <Tabs
            label={t("Period")}
            value={period}
            onChange={setPeriod}
            items={[
              { value: "month", label: t("This month") },
              { value: "last", label: t("Last month") },
              { value: "quarter", label: t("Last 90 days") },
            ]}
          />
        </div>
        {view === "retention" ? <RetentionView from={from} to={to} /> : <AttendanceView from={from} to={to} />}
      </PageBody>
    </>
  );
}
