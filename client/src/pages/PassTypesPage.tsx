import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { api } from "../api/client.ts";
import type { PassType } from "../api/types.ts";
import { ButtonLink, Empty, ErrorNotice, Loading, PageBody, PageHeader, Panel } from "../components/ui.tsx";
import { PunchStrip, Tag, TimeTrack } from "../components/PassMeter.tsx";
import { formatMoney } from "../lib/format.ts";

/** Pass Builder: the owner's list of pass types. */
export function PassTypesPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["pass-types"], queryFn: () => api<{ passTypes: PassType[] }>("/pass-types") });

  return (
    <>
      <PageHeader
        title="Pass types"
        subtitle="What the studio sells. Changes apply to new sales only."
        actions={
          <>
            <ButtonLink to="/passes">Sold passes</ButtonLink>
            <ButtonLink to="/pass-types/new" variant="primary">
              <Plus size={16} aria-hidden="true" /> New pass type
            </ButtonLink>
          </>
        }
      />
      <PageBody>
        <ErrorNotice error={error} />
        {isLoading && <Loading />}
        {data && !data.passTypes.length && <Empty>No pass types yet.</Empty>}
        <div className="grid gap-[18px] md:grid-cols-2 xl:grid-cols-3">
          {data?.passTypes.map((t) => (
            <Link key={t.id} to={`/pass-types/${t.id}`} className="no-underline text-ink">
              <Panel className={`h-full transition-colors hover:border-field ${t.onSale ? "" : "opacity-70"}`}>
                <div className="flex flex-col gap-3.5 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <span className="text-base font-bold">{t.name}</span>
                    {t.onSale ? <Tag tone="ok">On sale</Tag> : <Tag>Hidden</Tag>}
                  </div>
                  {t.kind === "SESSIONS" && t.sessions ? <PunchStrip total={t.sessions} used={0} size={14} showNext={false} /> : <TimeTrack percent={0} width={160} />}
                  <span className="font-display text-[22px] font-medium">{formatMoney(t.price)}</span>
                  <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px] text-muted">
                    <li>
                      {t.kind === "SESSIONS" ? `${t.sessions} sessions` : "Unlimited visits"}
                      {t.maxVisitsPerDay ? `, max ${t.maxVisitsPerDay} per day` : ""} · {t.validDays} days
                    </li>
                    <li>{t.startRule === "ON_FIRST_VISIT" ? "Starts on first visit" : "Starts on the day of purchase"}</li>
                    <li>{t.freezesAllowed ? `${t.freezesAllowed} freeze${t.freezesAllowed > 1 ? "s" : ""}, up to ${t.maxFreezeDays} days` : "No freezes"}</li>
                    <li>{t.classTypes.length ? t.classTypes.map((c) => c.name).join(", ") : "All classes"}</li>
                  </ul>
                  <span className="border-t border-rule-2 pt-3 text-[13px]">
                    Sold this month: <strong>{t.soldThisMonth ?? 0}</strong>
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
