import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRefreshPasses } from "../lib/queries.ts";
import { api } from "../api/client.ts";
import type { Pass, PassType, PaymentMethod } from "../api/types.ts";
import { addDays, daysBetween, formatDay, formatMoney, PAYMENT_LABEL, todayInStudio } from "../lib/format.ts";
import { Button, Dialog, ErrorNotice, Field, Loading, Notice } from "./ui.tsx";
import { plural, t } from "../i18n/index.ts";

function passTypeSummary(pt: PassType): string {
  const what = pt.kind === "SESSIONS" ? plural(pt.sessions ?? 0, "{n} session", "{n} sessions") : t("Unlimited");
  const start = pt.startRule === "ON_FIRST_VISIT" ? t("starts on first visit") : t("starts today");
  return `${what} · ${plural(pt.validDays, "{n} day", "{n} days")} · ${start}`;
}

/**
 * The studio's own Kaspi QR (uploaded by the owner in Settings). The client scans it with the Kaspi app,
 * the admin sees the payment in Kaspi Pay and then confirms the sale here.
 */
function KaspiQr() {
  const { data, isLoading } = useQuery({ queryKey: ["kaspi-qr"], queryFn: () => api<{ kaspiQr: string | null }>("/settings/kaspi-qr") });
  if (isLoading) return <Loading />;
  if (!data?.kaspiQr) {
    return <Notice kind="info" title={t("No Kaspi QR yet")}>{t("The owner can upload the studio's Kaspi QR in Settings, so it shows here when a client pays.")}</Notice>;
  }
  return (
    <div className="flex items-start gap-4 rounded border border-rule p-3">
      <img src={data.kaspiQr} alt={t("Studio Kaspi QR")} className="h-40 w-40 rounded bg-white object-contain" />
      <ol className="m-0 flex flex-col gap-1.5 pl-4 text-[13px]">
        <li>{t("Ask the client to scan the QR in the Kaspi app.")}</li>
        <li>{t("Wait until the payment shows in your Kaspi Pay app.")}</li>
        <li>{t("Then press Sell below.")}</li>
      </ol>
    </div>
  );
}

export function SellPassDialog({
  clientId,
  clientName,
  onClose,
  onSold,
  initialTypeId = null,
  initialMethod = "CASH",
}: {
  clientId: number;
  clientName: string;
  onClose: () => void;
  onSold?: (pass: Pass) => void;
  /** preselected pass type and payment, e.g. from a Kaspi payment request sent from the client app */
  initialTypeId?: number | null;
  initialMethod?: PaymentMethod;
}) {
  const refresh = useRefreshPasses();
  const types = useQuery({ queryKey: ["pass-types"], queryFn: () => api<{ passTypes: PassType[] }>("/pass-types") });
  const onSale = types.data?.passTypes.filter((t) => t.onSale) ?? [];
  const [typeId, setTypeId] = useState<number | null>(initialTypeId);
  const [method, setMethod] = useState<PaymentMethod>(initialMethod);
  const chosen = onSale.find((t) => t.id === typeId) ?? null;

  const sell = useMutation({
    mutationFn: () => api<{ pass: Pass }>("/passes", { method: "POST", body: { clientId, passTypeId: typeId, paymentMethod: method } }),
    onSuccess: async ({ pass }) => {
      await refresh();
      onSold?.(pass);
      onClose();
    },
  });

  return (
    <Dialog title={t("Sell a pass")} onClose={onClose} width={600}>
      <p className="m-0 text-sm text-muted">
        {t("For")} <strong className="text-ink">{clientName}</strong>
      </p>
      {types.isLoading && <Loading />}
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-2 text-[13px] font-medium">{t("Pass")}</legend>
        {onSale.map((t) => (
          <label
            key={t.id}
            className={`flex cursor-pointer items-center gap-3 rounded border px-3.5 py-3 ${typeId === t.id ? "border-ink bg-saffron-tint" : "border-rule hover:bg-hover"}`}
          >
            <input type="radio" name="passType" className="accent-ink" checked={typeId === t.id} onChange={() => setTypeId(t.id)} />
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-semibold">{t.name}</span>
              <span className="text-xs text-muted">{passTypeSummary(t)}</span>
            </span>
            <span className="text-sm font-semibold whitespace-nowrap">{formatMoney(t.price)}</span>
          </label>
        ))}
      </fieldset>

      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="mb-2 text-[13px] font-medium">{t("Payment")}</legend>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(PAYMENT_LABEL) as PaymentMethod[]).map((m) => (
            <label key={m} className={`flex cursor-pointer items-center gap-2 rounded border px-3 py-2 text-sm ${method === m ? "border-ink bg-saffron-tint" : "border-rule"}`}>
              <input type="radio" name="method" className="accent-ink" checked={method === m} onChange={() => setMethod(m)} />
              {PAYMENT_LABEL[m]}
            </label>
          ))}
        </div>
        {method === "KASPI" ? <KaspiQr /> : <span className="text-xs text-muted">{t("SubTrack records the payment method only; no money goes through SubTrack.")}</span>}
      </fieldset>

      <ErrorNotice error={sell.error} />
      <div className="flex justify-end gap-2.5">
        <Button onClick={onClose}>{t("Cancel")}</Button>
        <Button variant="primary" disabled={!chosen || sell.isPending} onClick={() => sell.mutate()}>
          {chosen ? t("Sell for {price}", { price: formatMoney(chosen.price) }) : t("Choose a pass")}
        </Button>
      </div>
    </Dialog>
  );
}

export function FreezeDialog({ pass, onClose }: { pass: Pass; onClose: () => void }) {
  const refresh = useRefreshPasses();
  const today = todayInStudio();
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(addDays(today, Math.max(0, Math.min(6, pass.maxFreezeDays - 1))));
  const [reason, setReason] = useState("");
  const days = from && to && to >= from ? daysBetween(from, to) + 1 : 0;

  const freeze = useMutation({
    mutationFn: () => api(`/passes/${pass.id}/freeze`, { method: "POST", body: { from, to, reason: reason || undefined } }),
    onSuccess: async () => {
      await refresh();
      onClose();
    },
  });

  return (
    <Dialog title={t("Freeze pass")} onClose={onClose}>
      <Notice kind="info" title={`${pass.name}: ${plural(pass.freezesLeft, "{n} freeze left", "{n} freezes left")}, ${t("up to {n} days each", { n: pass.maxFreezeDays })}`}>
        {t("The end date moves forward by the number of frozen days.")}
      </Notice>
      <div className="flex flex-wrap gap-3">
        <Field label={t("From")}>{(id) => <input id={id} type="date" className="control" min={today} value={from} onChange={(e) => setFrom(e.target.value)} />}</Field>
        <Field label={t("To")}>{(id) => <input id={id} type="date" className="control" min={from} value={to} onChange={(e) => setTo(e.target.value)} />}</Field>
      </div>
      <Field label={t("Reason (optional)")}>
        {(id) => <input id={id} className="control" value={reason} maxLength={120} placeholder={t("Illness, trip…")} onChange={(e) => setReason(e.target.value)} />}
      </Field>
      {days > 0 && pass.endsOn && (
        <p className="m-0 text-sm">
          {plural(days, "{n} day", "{n} days")} · {t("new end date")} <strong>{formatDay(addDays(pass.endsOn, days))}</strong>
        </p>
      )}
      <ErrorNotice error={freeze.error} />
      <div className="flex justify-end gap-2.5">
        <Button onClick={onClose}>{t("Cancel")}</Button>
        <Button variant="primary" disabled={!days || freeze.isPending} onClick={() => freeze.mutate()}>
          {t("Freeze for {days}", { days: plural(days, "{n} day", "{n} days") })}
        </Button>
      </div>
    </Dialog>
  );
}
