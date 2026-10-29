import { useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ScanLine, Snowflake } from "lucide-react";
import { api } from "../api/client.ts";
import type { ClientDetail, Pass } from "../api/types.ts";
import { Avatar, Button, ButtonLink, Empty, ErrorNotice, KeyValue, Loading, PageBody, PageHeader, Panel, Tabs } from "../components/ui.tsx";
import { PassMeter, StatusTag, TrialTag } from "../components/PassMeter.tsx";
import { FreezeDialog, SellPassDialog } from "../components/PassDialogs.tsx";
import { formatDay, formatMoney, PAYMENT_LABEL, passLeftLabel } from "../lib/format.ts";

type Tab = "passes" | "visits";

const SOURCE_LABEL: Record<string, string> = { INSTAGRAM: "Instagram", FRIEND: "A friend", WALK_IN: "Walked in", WEBSITE: "Website", OTHER: "Other" };

function CurrentPass({ pass, onFreeze }: { pass: Pass; onFreeze: () => void }) {
  const canFreeze = pass.usable && pass.freezesLeft > 0 && pass.startsOn !== null;
  return (
    <div className="flex flex-col gap-3 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="font-display text-lg font-medium">{pass.name}</span>
          <StatusTag status={pass.status} />
        </div>
        <span className="text-sm text-muted">{passLeftLabel(pass)}</span>
      </div>
      <PassMeter pass={pass} size={22} />
      <div className="mt-1 grid grid-cols-2 gap-4 md:grid-cols-4">
        <KeyValue label="Valid">
          {pass.startsOn ? `${formatDay(pass.startsOn)} – ${formatDay(pass.endsOn)}` : "Starts on first visit"}
        </KeyValue>
        <KeyValue label="Days left">{pass.daysLeft ?? "—"}</KeyValue>
        <KeyValue label="Freezes left">
          {pass.freezesLeft} {pass.maxFreezeDays > 0 && <span className="text-muted">(up to {pass.maxFreezeDays} days)</span>}
        </KeyValue>
        <KeyValue label="Paid">
          {formatMoney(pass.pricePaid)} · {PAYMENT_LABEL[pass.paymentMethod]}
        </KeyValue>
      </div>
      {pass.freezes.length > 0 && (
        <div className="text-[13px] text-muted">
          Frozen: {pass.freezes.map((f) => `${formatDay(f.startsOn)} – ${formatDay(f.endsOn)}${f.reason ? ` (${f.reason})` : ""}`).join("; ")}
        </div>
      )}
      {canFreeze && (
        <div>
          <Button onClick={onFreeze}>
            <Snowflake size={15} aria-hidden="true" /> Freeze
          </Button>
        </div>
      )}
    </div>
  );
}

export function ClientProfilePage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>("passes");
  const [freezing, setFreezing] = useState<Pass | null>(null);
  const selling = params.get("sell") === "1";
  const setSelling = (on: boolean) => setParams(on ? { sell: "1" } : {}, { replace: true });

  const { data, isLoading, error } = useQuery({ queryKey: ["client", Number(id)], queryFn: () => api<ClientDetail>(`/clients/${id}`) });

  if (isLoading) return <Loading />;
  if (error || !data)
    return (
      <PageBody>
        <div className="pt-6">
          <ErrorNotice error={error} />
        </div>
      </PageBody>
    );

  const { client, currentPass, passes, visits } = data;

  return (
    <>
      <PageHeader
        title={client.fullName}
        crumb={{ label: "Clients", to: "/clients" }}
        subtitle={
          <span className="flex items-center gap-2">
            {client.phone} {client.isTrial && <TrialTag />}
          </span>
        }
        actions={
          <>
            <Button variant="primary" onClick={() => setSelling(true)}>
              Sell a pass
            </Button>
            <ButtonLink to={`/check-in?clientId=${client.id}`} variant="commit">
              <ScanLine size={16} aria-hidden="true" /> Check in
            </ButtonLink>
          </>
        }
      />
      <PageBody>
        <div className="grid items-start gap-[18px] lg:grid-cols-[1.6fr_1fr]">
          <Panel title="Current pass">
            {currentPass ? (
              <CurrentPass pass={currentPass} onFreeze={() => setFreezing(currentPass)} />
            ) : (
              <Empty>{client.isTrial ? "Trial client — no pass yet." : "No pass."}</Empty>
            )}
          </Panel>
          <Panel title="Details">
            <div className="flex items-start gap-4 p-5">
              <Avatar name={client.fullName} size={52} />
              <div className="grid flex-1 grid-cols-2 gap-4">
                <KeyValue label="Date of birth">{formatDay(client.birthDate)}</KeyValue>
                <KeyValue label="Source">{client.source ? SOURCE_LABEL[client.source] : "—"}</KeyValue>
                <KeyValue label="Client since">{formatDay(String(client.createdAt).slice(0, 10))}</KeyValue>
                <KeyValue label="Visits">{visits.length}</KeyValue>
                {client.notes && (
                  <div className="col-span-2">
                    <KeyValue label="Notes">{client.notes}</KeyValue>
                  </div>
                )}
              </div>
            </div>
          </Panel>
        </div>

        <Tabs
          label="Client history"
          items={[
            { value: "passes", label: `Passes (${passes.length})` },
            { value: "visits", label: `Visits (${visits.length})` },
          ]}
          value={tab}
          onChange={setTab}
        />

        <Panel>
          {tab === "passes" &&
            (passes.length ? (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Pass</th>
                      <th>Sold</th>
                      <th>Valid</th>
                      <th>Used</th>
                      <th>Status</th>
                      <th className="num">Paid</th>
                    </tr>
                  </thead>
                  <tbody>
                    {passes.map((p) => (
                      <tr key={p.id}>
                        <td className="font-semibold">{p.name}</td>
                        <td>{formatDay(p.soldAt.slice(0, 10))}</td>
                        <td className="whitespace-nowrap">{p.startsOn ? `${formatDay(p.startsOn)} – ${formatDay(p.endsOn)}` : "Not started"}</td>
                        <td>
                          <span className="flex items-center gap-2.5 whitespace-nowrap">
                            <PassMeter pass={p} />
                            <span className="text-[13px] text-muted">{p.kind === "SESSIONS" ? `${p.sessionsUsed}/${p.sessionsTotal}` : "unlimited"}</span>
                          </span>
                        </td>
                        <td>
                          <StatusTag status={p.status} />
                        </td>
                        <td className="num">{formatMoney(p.pricePaid)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>No passes yet.</Empty>
            ))}
          {tab === "visits" &&
            (visits.length ? (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Time</th>
                      <th>Class</th>
                      <th>Teacher</th>
                      <th>Pass</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visits.map((v) => (
                      <tr key={v.id}>
                        <td>{formatDay(v.day, true)}</td>
                        <td>{v.time}</td>
                        <td>{v.classType}</td>
                        <td>{v.teacher}</td>
                        <td>{v.pass}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty>No visits yet.</Empty>
            ))}
        </Panel>
      </PageBody>

      {selling && <SellPassDialog clientId={client.id} clientName={client.fullName} onClose={() => setSelling(false)} />}
      {freezing && <FreezeDialog pass={freezing} onClose={() => setFreezing(null)} />}
    </>
  );
}
