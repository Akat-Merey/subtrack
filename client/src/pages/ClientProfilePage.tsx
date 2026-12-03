import { useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, ScanLine, ShieldCheck, Snowflake, Trash2 } from "lucide-react";
import { useUser } from "../auth/AuthContext.tsx";
import { api } from "../api/client.ts";
import type { ClientDetail, Pass } from "../api/types.ts";
import { Avatar, Button, ButtonLink, Empty, ErrorNotice, KeyValue, Loading, Notice, PageBody, PageHeader, Panel, Tabs } from "../components/ui.tsx";
import { PassMeter, StatusTag, Tag, TrialTag } from "../components/PassMeter.tsx";
import { FreezeDialog, SellPassDialog } from "../components/PassDialogs.tsx";
import { formatDay, formatMoney, PAYMENT_LABEL, passLeftLabel, SOURCE_LABEL } from "../lib/format.ts";
import { t } from "../i18n/index.ts";

type Tab = "passes" | "visits";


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
        <KeyValue label={t("Valid")}>
          {pass.startsOn ? `${formatDay(pass.startsOn)} – ${formatDay(pass.endsOn)}` : t("Starts on first visit")}
        </KeyValue>
        <KeyValue label={t("Days left")}>{pass.daysLeft ?? "—"}</KeyValue>
        <KeyValue label={t("Freezes left")}>
          {pass.freezesLeft} {pass.maxFreezeDays > 0 && <span className="text-muted">({t("up to {n} days each", { n: pass.maxFreezeDays })})</span>}
        </KeyValue>
        <KeyValue label={t("Paid")}>
          {formatMoney(pass.pricePaid)} · {PAYMENT_LABEL[pass.paymentMethod]}
        </KeyValue>
      </div>
      {pass.freezes.length > 0 && (
        <div className="text-[13px] text-muted">
          {t("Frozen:")} {pass.freezes.map((f) => `${formatDay(f.startsOn)} – ${formatDay(f.endsOn)}${f.reason ? ` (${f.reason})` : ""}`).join("; ")}
        </div>
      )}
      {canFreeze && (
        <div>
          <Button onClick={onFreeze}>
            <Snowflake size={15} aria-hidden="true" /> {t("Freeze")}
          </Button>
        </div>
      )}
    </div>
  );
}

/**
 * Personal data: consent status, and for the owner the client's rights under the personal data law
 * (download everything we store, erase it on request).
 */
function PersonalData({ client }: { client: ClientDetail["client"] }) {
  const user = useUser();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["client", client.id] }), queryClient.invalidateQueries({ queryKey: ["clients"] })]);
  const consent = useMutation({ mutationFn: () => api(`/clients/${client.id}/consent`, { method: "POST", body: {} }), onSuccess: refresh });
  const erase = useMutation({
    mutationFn: () => api(`/clients/${client.id}/personal-data`, { method: "DELETE" }),
    onSuccess: async () => {
      await refresh();
      navigate("/clients");
    },
  });

  if (client.anonymizedAt) {
    return <Notice kind="info" title={t("Personal data erased")}>{t("This client's name, phone and chats were erased on request. Passes and visits stay without the name for reports.")}</Notice>;
  }
  return (
    <Panel title={t("Personal data")}>
      <div className="flex flex-col gap-3 p-5">
        {client.consentAt ? (
          <p className="m-0 flex items-center gap-2 text-sm">
            <ShieldCheck size={16} aria-hidden="true" className="text-ok" />
            {t("Consent given")} {formatDay(String(client.consentAt).slice(0, 10))}
            {client.consentNote && <span className="text-muted">· {client.consentNote}</span>}
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <Tag tone="warn">{t("No consent")}</Tag>
            <span className="text-sm text-muted">{t("Ask the client and record their agreement.")}</span>
            <Button onClick={() => consent.mutate()} disabled={consent.isPending}>
              {t("Client agreed")}
            </Button>
          </div>
        )}
        {user.role === "OWNER" && (
          <div className="flex flex-wrap gap-2 border-t border-rule-2 pt-3">
            <a className="inline-flex items-center gap-1.5 rounded border border-field px-3 py-1.5 text-[13px] font-medium hover:bg-hover" href={`/api/clients/${client.id}/export`} download>
              <Download size={15} aria-hidden="true" /> {t("Download client's data")}
            </a>
            <Button
              variant="danger"
              className="!py-1.5 !text-[13px]"
              disabled={erase.isPending}
              onClick={() =>
                window.confirm(t("Erase {name}'s personal data? Name, phone, birthday, notes and chats are deleted for good. Passes and visits stay without the name.", { name: client.fullName })) &&
                erase.mutate()
              }
            >
              <Trash2 size={15} aria-hidden="true" /> {t("Erase personal data")}
            </Button>
          </div>
        )}
        <ErrorNotice error={consent.error ?? erase.error} />
      </div>
    </Panel>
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
        crumb={{ label: t("Clients"), to: "/clients" }}
        subtitle={
          <span className="flex items-center gap-2">
            {client.phone} {client.isTrial && <TrialTag />}
            {client.importedAt && <Tag>{t("Imported")}</Tag>}
          </span>
        }
        actions={
          <>
            <Button variant="primary" onClick={() => setSelling(true)}>
              {t("Sell a pass")}
            </Button>
            <ButtonLink to={`/check-in?clientId=${client.id}`} variant="commit">
              <ScanLine size={16} aria-hidden="true" /> {t("Check in")}
            </ButtonLink>
          </>
        }
      />
      <PageBody>
        <div className="grid items-start gap-[18px] lg:grid-cols-[1.6fr_1fr]">
          <Panel title={t("Current pass")}>
            {currentPass ? (
              <CurrentPass pass={currentPass} onFreeze={() => setFreezing(currentPass)} />
            ) : (
              <Empty>{client.isTrial ? t("Trial client — no pass yet.") : t("No pass.")}</Empty>
            )}
          </Panel>
          <Panel title={t("Details")}>
            <div className="flex items-start gap-4 p-5">
              <Avatar name={client.fullName} size={52} />
              <div className="grid flex-1 grid-cols-2 gap-4">
                <KeyValue label={t("Date of birth")}>{formatDay(client.birthDate)}</KeyValue>
                <KeyValue label={t("Source")}>{client.source ? SOURCE_LABEL[client.source] : "—"}</KeyValue>
                <KeyValue label={t("Client since")}>{formatDay(String(client.createdAt).slice(0, 10))}</KeyValue>
                <KeyValue label={t("Visits")}>{visits.length}</KeyValue>
                {client.notes && (
                  <div className="col-span-2">
                    <KeyValue label={t("Notes")}>{client.notes}</KeyValue>
                  </div>
                )}
              </div>
            </div>
          </Panel>
        </div>
        <PersonalData client={client} />

        <Tabs
          label={t("Client history")}
          items={[
            { value: "passes", label: t("Passes ({n})", { n: passes.length }) },
            { value: "visits", label: t("Visits ({n})", { n: visits.length }) },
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
                      <th>{t("Pass")}</th>
                      <th>{t("Sold")}</th>
                      <th>{t("Valid")}</th>
                      <th>{t("Used")}</th>
                      <th>{t("Status")}</th>
                      <th className="num">{t("Paid")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {passes.map((p) => (
                      <tr key={p.id}>
                        <td className="font-semibold">{p.name}</td>
                        <td>{formatDay(p.soldAt.slice(0, 10))}</td>
                        <td className="whitespace-nowrap">{p.startsOn ? `${formatDay(p.startsOn)} – ${formatDay(p.endsOn)}` : t("Not started")}</td>
                        <td>
                          <span className="flex items-center gap-2.5 whitespace-nowrap">
                            <PassMeter pass={p} />
                            <span className="text-[13px] text-muted">{p.kind === "SESSIONS" ? `${p.sessionsUsed}/${p.sessionsTotal}` : t("unlimited")}</span>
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
              <Empty>{t("No passes yet.")}</Empty>
            ))}
          {tab === "visits" &&
            (visits.length ? (
              <div className="overflow-x-auto">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{t("Date")}</th>
                      <th>{t("Time")}</th>
                      <th>{t("Class")}</th>
                      <th>{t("Teacher")}</th>
                      <th>{t("Pass")}</th>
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
              <Empty>{t("No visits yet.")}</Empty>
            ))}
        </Panel>
      </PageBody>

      {selling && <SellPassDialog clientId={client.id} clientName={client.fullName} onClose={() => setSelling(false)} />}
      {freezing && <FreezeDialog pass={freezing} onClose={() => setFreezing(null)} />}
    </>
  );
}
