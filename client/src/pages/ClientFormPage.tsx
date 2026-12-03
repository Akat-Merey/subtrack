import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../api/client.ts";
import { Button, Checkbox, ErrorNotice, Field, Notice, PageBody, PageHeader, Panel } from "../components/ui.tsx";
import { addDays, todayInStudio } from "../lib/format.ts";
import { t } from "../i18n/index.ts";

const SOURCES = [
  ["INSTAGRAM", "Instagram"],
  ["FRIEND", "A friend"],
  ["WALK_IN", "Walked in"],
  ["WEBSITE", "Website"],
  ["TELEGRAM", "Telegram"],
  ["WHATSAPP", "WhatsApp"],
  ["OTHER", "Other"],
] as const;

const schema = z.object({
  fullName: z.string().trim().min(2, "Enter the client's full name."),
  phone: z
    .string()
    .trim()
    .refine((v) => v.replace(/\D/g, "").length >= 10, "Enter a phone number with at least 10 digits."),
  birthDate: z.string().optional(),
  source: z.string().optional(),
  notes: z.string().max(500).optional(),
  trial: z.boolean(),
  followUpOn: z.string().optional(),
  consent: z.boolean().refine((v) => v, "The client must agree before we save their data."),
});
type Form = z.infer<typeof schema>;

export function ClientFormPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [error, setError] = useState<unknown>(null);
  const [duplicateId, setDuplicateId] = useState<number | null>(null);

  const { register, handleSubmit, control, setError: setFieldError, formState } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { trial: params.get("trial") === "1", followUpOn: addDays(todayInStudio(), 2), source: "", consent: false },
  });
  const trial = useWatch({ control, name: "trial" });
  const { errors } = formState;

  const onSubmit = handleSubmit(async (v) => {
    setError(null);
    setDuplicateId(null);
    try {
      const { client } = await api<{ client: { id: number } }>("/clients", {
        method: "POST",
        body: {
          fullName: v.fullName,
          phone: v.phone,
          birthDate: v.birthDate || undefined,
          source: v.source || undefined,
          notes: v.notes || undefined,
          trial: v.trial,
          followUpOn: v.trial ? v.followUpOn || undefined : undefined,
          consent: v.consent,
        },
      });
      await queryClient.invalidateQueries({ queryKey: ["clients"] });
      await queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      // A trial client usually goes straight to the class; others usually buy a pass first.
      navigate(v.trial ? `/check-in?clientId=${client.id}` : `/clients/${client.id}?sell=1`);
    } catch (e) {
      if (e instanceof ApiError && e.code === "DUPLICATE_PHONE") {
        setDuplicateId(Number(e.data.clientId));
        setFieldError("phone", { message: e.message });
        return;
      }
      if (e instanceof ApiError) {
        for (const [field, message] of Object.entries(e.fields)) setFieldError(field as keyof Form, { message });
      }
      setError(e);
    }
  });

  return (
    <>
      <PageHeader title={trial ? t("New trial client") : t("New client")} crumb={{ label: t("Clients"), to: "/clients" }} />
      <PageBody>
        <form onSubmit={onSubmit} noValidate className="flex max-w-[720px] flex-col gap-[18px]">
          <Panel>
            <div className="flex flex-col gap-4 p-5">
              {error && !duplicateId ? <ErrorNotice error={error} /> : null}
              <div className="flex flex-wrap gap-4">
                <Field label={t("Full name")} error={errors.fullName?.message} className="min-w-[240px]">
                  {(id, d) => <input id={id} aria-describedby={d} className="control" autoFocus aria-invalid={!!errors.fullName} {...register("fullName")} />}
                </Field>
                <Field label={t("Phone")} error={errors.phone?.message} hint="+7 701 123 45 67" className="min-w-[200px]">
                  {(id, d) => <input id={id} aria-describedby={d} type="tel" className="control" aria-invalid={!!errors.phone} {...register("phone")} />}
                </Field>
              </div>
              {duplicateId && (
                <Notice kind="warn" title={t("This phone number is already registered.")}>
                  <Link className="link" to={`/clients/${duplicateId}`}>
                    {t("Open the existing client")}
                  </Link>
                </Notice>
              )}
              <div className="flex flex-wrap gap-4">
                <Field label={t("Date of birth (optional)")} className="min-w-[200px]">
                  {(id) => <input id={id} type="date" className="control" max={todayInStudio()} {...register("birthDate")} />}
                </Field>
                <Field label={t("How did they hear about us?")} className="min-w-[200px]">
                  {(id) => (
                    <select id={id} className="control" {...register("source")}>
                      <option value="">{t("Not specified")}</option>
                      {SOURCES.map(([v, l]) => (
                        <option key={v} value={v}>
                          {t(l)}
                        </option>
                      ))}
                    </select>
                  )}
                </Field>
              </div>
              <Field label={t("Notes (optional)")}>{(id) => <textarea id={id} rows={3} className="control" {...register("notes")} />}</Field>
            </div>
          </Panel>

          <Panel>
            <div className="flex flex-col gap-3 p-5">
              <Checkbox label={t("Came for a free trial lesson")} {...register("trial")} />
              {trial && (
                <Field label={t("Follow up on")} hint={t("When to call and offer a pass.")} className="max-w-[240px]">
                  {(id, d) => <input id={id} aria-describedby={d} type="date" className="control" {...register("followUpOn")} />}
                </Field>
              )}
            </div>
          </Panel>

          <Panel>
            <div className="flex flex-col gap-1.5 p-5">
              <Checkbox label={t("The client agrees to the processing of personal data")} {...register("consent")} />
              <span className="pl-7 text-xs text-muted">{t("Required by the personal data law of Kazakhstan. Ask the client before saving.")}</span>
              {errors.consent && (
                <span role="alert" className="pl-7 text-[13px] text-bad">
                  {errors.consent.message}
                </span>
              )}
            </div>
          </Panel>

          <div className="flex gap-2.5">
            <Button type="submit" variant="primary" disabled={formState.isSubmitting}>
              {trial ? t("Save and check in") : t("Save and sell a pass")}
            </Button>
            <Button onClick={() => navigate(-1)}>{t("Cancel")}</Button>
          </div>
        </form>
      </PageBody>
    </>
  );
}
