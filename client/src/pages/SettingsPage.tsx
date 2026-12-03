import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, QrCode, Send } from "lucide-react";
import { api } from "../api/client.ts";
import type { ChannelStatus, ReminderLog, ReminderRun, StudioSettings } from "../api/types.ts";
import { Button, Checkbox, Empty, ErrorNotice, Field, Loading, Notice, PageBody, PageHeader, Panel } from "../components/ui.tsx";
import { Tag } from "../components/PassMeter.tsx";
import { CHANNEL_LABEL, formatWhen } from "../lib/format.ts";
import { t } from "../i18n/index.ts";

const KIND_LABEL = { ENDING_SOON: "Pass ending soon", EXPIRED: "Pass expired" } as const;

function Reminders({ settings }: { settings: StudioSettings }) {
  const queryClient = useQueryClient();
  const [hour, setHour] = useState(settings.reminderHour);
  const save = useMutation({
    mutationFn: (body: Partial<StudioSettings>) => api("/settings", { method: "PUT", body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["settings"] }),
  });
  const run = useMutation({
    mutationFn: () => api<{ run: ReminderRun }>("/settings/reminders/run", { method: "POST" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["reminders"] }),
  });
  const log = useQuery({ queryKey: ["reminders"], queryFn: () => api<{ reminders: ReminderLog[] }>("/settings/reminders") });

  return (
    <Panel title={t("Automatic reminders")}>
      <div className="flex flex-col gap-4 p-5">
        <p className="m-0 text-sm text-muted">
          {t("Once a day SubTrack writes to clients whose pass is ending soon or has just expired, through the messenger they used to write to the studio. Each pass gets each reminder only once. Clients with no chat in a connected messenger are listed so the admin can call them.")}
        </p>
        <div className="flex flex-wrap items-end gap-5">
          <Checkbox label={t("Send reminders automatically")} checked={settings.remindersEnabled} onChange={(e) => save.mutate({ remindersEnabled: e.target.checked })} />
          <Field label={t("Every day at")} hint={t("Studio time")}>
            {(id, d) => (
              <select
                id={id}
                aria-describedby={d}
                className="control !w-28"
                value={hour}
                onChange={(e) => {
                  setHour(Number(e.target.value));
                  save.mutate({ reminderHour: Number(e.target.value) });
                }}
              >
                {Array.from({ length: 15 }, (_, i) => i + 7).map((h) => (
                  <option key={h} value={h}>
                    {String(h).padStart(2, "0")}:00
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Button onClick={() => run.mutate()} disabled={!settings.remindersEnabled || run.isPending}>
            <Send size={15} aria-hidden="true" /> {t("Send due reminders now")}
          </Button>
        </div>
        <ErrorNotice error={save.error ?? run.error} />
        {run.data && (
          <Notice kind={run.data.run.failed ? "warn" : run.data.run.noChannel.length ? "info" : "good"} title={t("Sent {sent}, failed {failed}.", { sent: run.data.run.sent, failed: run.data.run.failed })}>
            {run.data.run.noChannel.length > 0 ? (
              <>
                {t("These clients have no chat in a connected messenger — call them:")}{" "}
                {run.data.run.noChannel.map((c, i) => (
                  <span key={c.clientId}>
                    {i > 0 && ", "}
                    <Link className="link" to={`/clients/${c.clientId}`}>
                      {c.client}
                    </Link>
                  </span>
                ))}
              </>
            ) : (
              t("Nobody else needs a reminder today.")
            )}
          </Notice>
        )}
        <div>
          <h3 className="m-0 mb-2 text-sm font-semibold">{t("Sent reminders")}</h3>
          {log.isLoading ? (
            <Loading />
          ) : !log.data?.reminders.length ? (
            <Empty>{t("No reminders sent yet.")}</Empty>
          ) : (
            <div className="max-h-72 overflow-auto rounded border border-rule">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t("When")}</th>
                    <th>{t("Client")}</th>
                    <th>{t("Reason")}</th>
                    <th>{t("Messenger")}</th>
                    <th>{t("Result")}</th>
                  </tr>
                </thead>
                <tbody>
                  {log.data.reminders.map((r) => (
                    <tr key={r.id}>
                      <td className="whitespace-nowrap">{formatWhen(r.createdAt)}</td>
                      <td>
                        <Link className="link" to={`/clients/${r.client.id}`}>
                          {r.client.fullName}
                        </Link>
                      </td>
                      <td className="text-[13px]">
                        {t(KIND_LABEL[r.kind])} · {r.passName}
                      </td>
                      <td>{r.channel ? CHANNEL_LABEL[r.channel] : "—"}</td>
                      <td>
                        {r.result === "SENT" ? <Tag tone="ok">{t("Sent")}</Tag> : <Tag tone="warn">{t("Failed")}</Tag>}
                        {r.error && <span className="ml-2 text-xs text-muted">{r.error}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
}

function Messengers() {
  const { data } = useQuery({ queryKey: ["inbox-channels"], queryFn: () => api<{ channels: ChannelStatus[] }>("/inbox/channels") });
  return (
    <Panel title={t("Messengers")}>
      <div className="flex flex-col gap-3 p-5">
        {data?.channels.map((c) => (
          <div key={c.channel} className="flex flex-wrap items-center gap-3 border-b border-rule-2 pb-3 last:border-0 last:pb-0">
            <span className="w-24 text-sm font-semibold">{CHANNEL_LABEL[c.channel]}</span>
            {c.connected ? <Tag tone="ok">{t("Connected")}</Tag> : <Tag>{t("Not connected")}</Tag>}
            <span className="text-[13px] text-muted">{c.connected ? c.account : t(c.note)}</span>
          </div>
        ))}
        <p className="m-0 text-xs text-muted">
          {t("Telegram needs only a bot token. WhatsApp Business and Instagram need a Meta business account; the code is ready and switches on when the tokens are added (see docs/MESSENGERS.md).")}
        </p>
      </div>
    </Panel>
  );
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

function KaspiSettings({ settings }: { settings: StudioSettings }) {
  const queryClient = useQueryClient();
  const [tooBig, setTooBig] = useState(false);
  const save = useMutation({
    mutationFn: (kaspiQr: string | null) => api("/settings", { method: "PUT", body: { kaspiQr } }),
    onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: ["settings"] }), queryClient.invalidateQueries({ queryKey: ["kaspi-qr"] })]),
  });
  return (
    <Panel title={t("Kaspi QR")}>
      <div className="flex flex-col gap-3 p-5">
        <p className="m-0 text-sm text-muted">
          {t("Upload the studio's QR from the Kaspi Pay app. Admins see it when a client pays for a pass with Kaspi; they confirm the sale after the payment arrives. Automatic payment confirmation needs a Kaspi merchant agreement and is not connected.")}
        </p>
        <div className="flex flex-wrap items-center gap-4">
          {settings.kaspiQr ? (
            <img src={settings.kaspiQr} alt={t("Current Kaspi QR")} className="h-32 w-32 rounded border border-rule bg-white object-contain" />
          ) : (
            <span className="flex h-32 w-32 items-center justify-center rounded border border-dashed border-field text-muted">
              <QrCode size={32} aria-hidden="true" />
            </span>
          )}
          <div className="flex flex-col gap-2">
            <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded border border-field px-3 py-1.5 text-sm font-medium hover:bg-hover">
              {settings.kaspiQr ? t("Replace picture") : t("Upload picture")}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setTooBig(file.size > 1_400_000);
                  if (file.size <= 1_400_000) save.mutate(await readAsDataUrl(file));
                }}
              />
            </label>
            {settings.kaspiQr && (
              <Button className="!w-fit" onClick={() => save.mutate(null)}>
                {t("Remove")}
              </Button>
            )}
          </div>
        </div>
        {tooBig && <Notice kind="warn" title={t("The picture is too big")}>{t("Use a PNG or JPG under 1.4 MB (a screenshot of the QR is enough).")}</Notice>}
        <ErrorNotice error={save.error} />
      </div>
    </Panel>
  );
}

export function SettingsPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["settings"], queryFn: () => api<{ settings: StudioSettings }>("/settings") });
  return (
    <>
      <PageHeader title={t("Settings")} subtitle={<span className="flex items-center gap-1.5"><BellRing size={14} aria-hidden="true" /> {t("Reminders, messengers and payments")}</span>} />
      <PageBody>
        <ErrorNotice error={error} />
        {isLoading && <Loading />}
        {data && (
          <>
            <Reminders settings={data.settings} />
            <div className="grid items-start gap-[18px] lg:grid-cols-2">
              <Messengers />
              <KaspiSettings settings={data.settings} />
            </div>
          </>
        )}
      </PageBody>
    </>
  );
}
