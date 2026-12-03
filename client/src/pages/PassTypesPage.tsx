import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { api } from "../api/client.ts";
import type { PassType } from "../api/types.ts";
import { ButtonLink, Empty, ErrorNotice, Loading, PageBody, PageHeader, Panel } from "../components/ui.tsx";
import { PunchStrip, Tag, TimeTrack } from "../components/PassMeter.tsx";
import { formatMoney } from "../lib/format.ts";
import { plural, t as tr } from "../i18n/index.ts";

/** Pass Builder: the owner's list of pass types. */
export function PassTypesPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["pass-types"], queryFn: () => api<{ passTypes: PassType[] }>("/pass-types") });

  return (
    <>
      <PageHeader
        title={tr("Pass types")}
        subtitle={tr("What the studio sells. Changes apply to new sales only.")}
        actions={
          <>
            <ButtonLink to="/passes">{tr("Sold passes")}</ButtonLink>
            <ButtonLink to="/pass-types/new" variant="primary">
              <Plus size={16} aria-hidden="true" /> {tr("New pass type")}
            </ButtonLink>
          </>
        }
      />
      <PageBody>
        <ErrorNotice error={error} />
        {isLoading && <Loading />}
        {data && !data.passTypes.length && <Empty>{tr("No pass types yet.")}</Empty>}
        <div className="grid gap-[18px] md:grid-cols-2 xl:grid-cols-3">
          {data?.passTypes.map((t) => (
            <Link key={t.id} to={`/pass-types/${t.id}`} className="no-underline text-ink">
              <Panel className={`h-full transition-colors hover:border-field ${t.onSale ? "" : "opacity-70"}`}>
                <div className="flex flex-col gap-3.5 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-base font-bold">{t.name}</span>
                    {t.onSale ? <Tag tone="ok">{tr("On sale")}</Tag> : <Tag>{tr("Hidden")}</Tag>}
                  </div>
                  {t.kind === "SESSIONS" && t.sessions ? <PunchStrip total={t.sessions} used={0} size={14} showNext={false} /> : <TimeTrack percent={0} width={160} />}
                  <span className="font-display text-[22px] font-medium">{formatMoney(t.price)}</span>
                  <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px] text-muted">
                    <li>
                      {t.kind === "SESSIONS" ? plural(t.sessions ?? 0, "{n} session", "{n} sessions") : tr("Unlimited visits")}
                      {t.maxVisitsPerDay ? tr(", max {n} per day", { n: t.maxVisitsPerDay }) : ""} · {plural(t.validDays, "{n} day", "{n} days")}
                    </li>
                    <li>{t.startRule === "ON_FIRST_VISIT" ? tr("Starts on first visit") : tr("Starts on the day of purchase")}</li>
                    <li>{t.freezesAllowed ? `${plural(t.freezesAllowed, "{n} freeze", "{n} freezes")}, ${tr("up to {n} days", { n: t.maxFreezeDays })}` : tr("No freezes")}</li>
                    <li>{t.classTypes.length ? t.classTypes.map((c) => c.name).join(", ") : tr("All classes")}</li>
                  </ul>
                  <span className="border-t border-rule-2 pt-3 text-[13px]">
                    {tr("Sold this month:")} <strong>{t.soldThisMonth ?? 0}</strong>
                  </span>
                </div>
              </Panel>
            </Link>
          ))}
        </div>
      </PageBody>
    </>
  );
}
