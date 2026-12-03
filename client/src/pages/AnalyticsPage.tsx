import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Megaphone } from "lucide-react";
import { api, qs } from "../api/client.ts";
import type { Analytics, ClientSource } from "../api/types.ts";
import { Button, Dialog, Empty, ErrorNotice, Figures, Loading, PageBody, PageHeader, Panel, Tabs } from "../components/ui.tsx";
import { addDays, CHANNEL_LABEL, formatDay, formatMoney, monthName, monthRange, shiftMonth, SOURCE_LABEL, todayInStudio } from "../lib/format.ts";
import { plural, t } from "../i18n/index.ts";

type Period = "this" | "last" | "quarter";

function periodRange(p: Period): { from: string; to: string } {
  const today = todayInStudio();
  if (p === "this") return { from: monthRange(today).from, to: today };
  if (p === "last") return monthRange(shiftMonth(today, -1));
  return { from: addDays(today, -89), to: today };
}

const dash = <span className="text-muted">—</span>;
const moneyOr = (v: number | null) => (v === null ? dash : formatMoney(v));
const pctOr = (v: number | null) => (v === null ? dash : `${v}%`);

/** Horizontal bar used in the funnel. */
function Bar({ value, max, label, count }: { value: number; max: number; label: string; count: string }) {
  const w = max ? Math.max(2, Math.round((value / max) * 100)) : 0;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-[13px]">
        <span>{label}</span>
        <span className="font-semibold">{count}</span>
      </div>
      <div className="h-2.5 w-full rounded-sm bg-rule-2">
        <div className="h-2.5 rounded-sm bg-ink" style={{ width: `${w}%` }} />
      </div>
    </div>
  );
}

function MonthsChart({ months }: { months: Analytics["months"] }) {
  const max = Math.max(1, ...months.map((m) => m.revenue));
  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="flex h-44 items-end gap-3" role="img" aria-label={t("Pass sales by month")}>
        {months.map((m) => {
          const total = m.firstPurchases + m.renewals;
          const h = Math.round((m.revenue / max) * 100);
          const firstShare = total ? m.firstPurchases / total : 0;
          return (
            <div key={m.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="text-[11px] whitespace-nowrap text-muted">{m.revenue ? `${Math.round(m.revenue / 1000)}k` : ""}</span>
              <div className="flex w-full max-w-12 flex-col overflow-hidden rounded-t-sm" style={{ height: `${h}%` }} title={`${m.firstPurchases} first passes, ${m.renewals} renewals`}>
                <div className="bg-saffron" style={{ flex: firstShare }} />
                <div className="bg-ink" style={{ flex: 1 - firstShare }} />
              </div>
              <span className="text-[11px] text-muted">{monthName(m.month).slice(0, 3)}</span>
            </div>
          );
        })}
      </div>
      <div className="flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[2px] bg-saffron" aria-hidden="true" /> {t("First pass (new client)")}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-[2px] bg-ink" aria-hidden="true" /> {t("Renewal")}
        </span>
      </div>
    </div>
  );
}

/** Lets the owner type in what each source cost in a month. */
function AdSpendDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(monthRange(todayInStudio()).from);
  const { data, isLoading } = useQuery({
    queryKey: ["ad-spend", month],
    queryFn: () => api<{ month: string; items: { source: ClientSource; amount: number }[] }>(`/analytics/ad-spend${qs({ month })}`),
  });
  const [edits, setEdits] = useState<Record<string, Record<string, string>>>({});
  const values = edits[month] ?? {};
  const save = useMutation({
    mutationFn: () =>
      api("/analytics/ad-spend", {
        method: "PUT",
        body: { month, items: (data?.items ?? []).map((i) => ({ source: i.source, amount: Number(values[i.source] ?? i.amount) || 0 })) },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["analytics"] });
      await queryClient.invalidateQueries({ queryKey: ["ad-spend"] });
      onClose();
    },
  });

  return (
    <Dialog title={t("Advertising spend")} onClose={onClose} width={480}>
      <div className="flex items-center justify-between">
        <Button aria-label={t("Previous month")} onClick={() => setMonth(shiftMonth(month, -1))}>
          ‹
        </Button>
        <span className="text-sm font-semibold">{monthName(month)}</span>
        <Button aria-label={t("Next month")} disabled={month >= monthRange(todayInStudio()).from} onClick={() => setMonth(shiftMonth(month, 1))}>
          ›
        </Button>
      </div>
      <p className="m-0 text-[13px] text-muted">{t("How much you paid for ads in each channel that month, in tenge. Used to calculate the cost of one client.")}</p>
      {isLoading ? (
        <Loading />
      ) : (
        <div className="flex flex-col gap-2">
          {data?.items.map((i) => (
            <label key={i.source} className="flex items-center justify-between gap-4 text-sm">
              <span>{SOURCE_LABEL[i.source]}</span>
              <input
                type="number"
                min={0}
                step={1000}
                className="control !h-9 max-w-[160px] text-right"
                value={values[i.source] ?? String(i.amount)}
                onChange={(e) => setEdits({ ...edits, [month]: { ...values, [i.source]: e.target.value } })}
              />
            </label>
          ))}
        </div>
      )}
      <ErrorNotice error={save.error} />
      <div className="flex justify-end gap-2.5">
        <Button onClick={onClose}>{t("Cancel")}</Button>
        <Button variant="primary" onClick={() => save.mutate()} disabled={save.isPending || !data}>
          {t("Save")}
        </Button>
      </div>
    </Dialog>
  );
}

export function AnalyticsPage() {
  const [period, setPeriod] = useState<Period>("this");
  const [editing, setEditing] = useState(false);
  const { from, to } = periodRange(period);
  const { data, isLoading, error } = useQuery({
    queryKey: ["analytics", from, to],
    queryFn: () => api<Analytics>(`/analytics${qs({ from, to })}`),
    placeholderData: (prev) => prev,
  });

  return (
    <>
      <PageHeader
        title={t("Marketing")}
        subtitle={`${formatDay(from)} – ${formatDay(to)}`}
        actions={
          <Button onClick={() => setEditing(true)}>
            <Megaphone size={16} aria-hidden="true" /> {t("Ad spend")}
          </Button>
        }
      />
      <PageBody>
        <Tabs
          label={t("Period")}
          value={period}
          onChange={setPeriod}
          items={[
            { value: "this", label: t("This month") },
            { value: "last", label: t("Last month") },
            { value: "quarter", label: t("Last 90 days") },
          ]}
        />
        <ErrorNotice error={error} />
        {isLoading && <Loading />}
        {data && (
          <>
            <Figures
              items={[
                { label: t("New clients"), value: data.totals.newClients, note: t("{n} bought a pass", { n: data.totals.paying }) },
                { label: t("Pass sales"), value: formatMoney(data.totals.revenue), note: plural(data.totals.passesSold, "{n} pass", "{n} passes") },
                { label: t("Ad spend"), value: formatMoney(data.totals.adSpend) },
                { label: t("Cost per paying client"), value: moneyOr(data.totals.costPerPaying), note: data.totals.costPerClient ? t("{money} per new client", { money: formatMoney(data.totals.costPerClient) }) : undefined },
              ]}
            />

            <Panel title={t("Where clients come from")}>
              {!data.sources.length ? (
                <Empty>{t("No new clients in this period.")}</Empty>
              ) : (
                <div className="overflow-x-auto">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>{t("Source")}</th>
                        <th className="num">{t("New clients")}</th>
                        <th className="num">{t("Bought a pass")}</th>
                        <th className="num">{t("Conversion")}</th>
                        <th className="num">{t("Sales")}</th>
                        <th className="num">{t("Ad spend")}</th>
                        <th className="num">{t("Cost / client")}</th>
                        <th className="num">{t("Cost / paying")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.sources.map((s) => (
                        <tr key={s.source}>
                          <td className="font-semibold">{SOURCE_LABEL[s.source]}</td>
                          <td className="num">{s.newClients}</td>
                          <td className="num">{s.paying}</td>
                          <td className="num">{pctOr(s.conversion)}</td>
                          <td className="num whitespace-nowrap">{formatMoney(s.revenue)}</td>
                          <td className="num whitespace-nowrap">{s.adSpend ? formatMoney(s.adSpend) : dash}</td>
                          <td className="num whitespace-nowrap">{moneyOr(s.costPerClient)}</td>
                          <td className="num whitespace-nowrap">{moneyOr(s.costPerPaying)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="m-0 border-t border-rule-2 px-4 py-2.5 text-xs text-muted">
                {t("New clients = cards created in the period. Sales = passes sold in the period, by the buyer's source. Cost columns appear once ad spend is entered.")}
              </p>
            </Panel>

            <div className="grid gap-[18px] lg:grid-cols-2">
              <Panel title={t("From first contact to a pass")}>
                <div className="flex flex-col gap-3.5 p-4">
                  <Bar label={t("New clients")} value={data.funnel.newClients} max={data.funnel.newClients} count={String(data.funnel.newClients)} />
                  <Bar label={t("Came for a trial")} value={data.funnel.trial} max={data.funnel.newClients} count={String(data.funnel.trial)} />
                  <Bar
                    label={t("Bought a pass after the trial")}
                    value={data.funnel.trialToPass}
                    max={data.funnel.newClients}
                    count={`${data.funnel.trialToPass}${data.funnel.trial ? ` (${Math.round((data.funnel.trialToPass / data.funnel.trial) * 100)}%)` : ""}`}
                  />
                </div>
              </Panel>
              <Panel title={t("Chats by messenger")}>
                <div className="overflow-x-auto">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>{t("Messenger")}</th>
                        <th className="num">{t("New chats")}</th>
                        <th className="num">{t("Open")}</th>
                        <th className="num">{t("Bought")}</th>
                        <th className="num">{t("Lost")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.channels.map((c) => (
                        <tr key={c.channel}>
                          <td className="font-semibold">{CHANNEL_LABEL[c.channel]}</td>
                          <td className="num">{c.chats}</td>
                          <td className="num">{c.open}</td>
                          <td className="num">
                            {c.won}
                            {c.winRate !== null && <span className="text-muted"> ({c.winRate}%)</span>}
                          </td>
                          <td className="num">{c.lost}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            </div>

            <div className="grid gap-[18px] lg:grid-cols-[1.4fr_1fr]">
              <Panel title={t("Pass sales, last 6 months")}>
                <MonthsChart months={data.months} />
              </Panel>
              <Panel title={t("Sales by staff member")}>
                {!data.sellers.length ? (
                  <Empty>{t("No passes sold in this period.")}</Empty>
                ) : (
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th>{t("Sold by")}</th>
                        <th className="num">{t("Passes")}</th>
                        <th className="num">{t("Sales")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.sellers.map((s) => (
                        <tr key={s.id}>
                          <td className="font-semibold">{s.name}</td>
                          <td className="num">{s.passes}</td>
                          <td className="num whitespace-nowrap">{formatMoney(s.revenue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </Panel>
            </div>
          </>
        )}
      </PageBody>
      {editing && <AdSpendDialog onClose={() => setEditing(false)} />}
    </>
  );
}
