import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, ApiError } from "../api/client.ts";
import type { Lookups, PassType } from "../api/types.ts";
import { Button, Checkbox, ErrorNotice, Field, Loading, Notice, PageBody, PageHeader, Panel } from "../components/ui.tsx";
import { PunchStrip, TimeTrack } from "../components/PassMeter.tsx";
import { formatMoney } from "../lib/format.ts";
import { plural, t } from "../i18n/index.ts";

const int = (min: number, msg: string) => z.coerce.number<string | number>().int(msg).min(min, msg);

const schema = z
  .object({
    name: z.string().trim().min(2, "Give the pass a name."),
    kind: z.enum(["SESSIONS", "UNLIMITED"]),
    price: int(0, "Enter a price."),
    sessions: z.union([z.literal(""), int(1, "At least 1 session.")]),
    validDays: int(1, "At least 1 day."),
    startRule: z.enum(["ON_PURCHASE", "ON_FIRST_VISIT"]),
    maxVisitsPerDay: z.union([z.literal(""), int(1, "At least 1.")]),
    freezesAllowed: int(0, "0 or more."),
    maxFreezeDays: int(0, "0 or more."),
    onSale: z.boolean(),
    classTypeIds: z.array(z.number()),
  })
  .refine((v) => v.kind === "UNLIMITED" || v.sessions !== "", { path: ["sessions"], message: "Enter the number of sessions." })
  .refine((v) => Number(v.freezesAllowed) === 0 || Number(v.maxFreezeDays) > 0, { path: ["maxFreezeDays"], message: "Set how long a freeze can last." });

type FormIn = z.input<typeof schema>;
type FormOut = z.output<typeof schema>;

const EMPTY: FormIn = {
  name: "",
  kind: "SESSIONS",
  price: "",
  sessions: 8,
  validDays: 30,
  startRule: "ON_FIRST_VISIT",
  maxVisitsPerDay: "",
  freezesAllowed: 1,
  maxFreezeDays: 7,
  onSale: true,
  classTypeIds: [],
};

function toForm(t: PassType): FormIn {
  return {
    name: t.name,
    kind: t.kind,
    price: t.price,
    sessions: t.sessions ?? "",
    validDays: t.validDays,
    startRule: t.startRule,
    maxVisitsPerDay: t.maxVisitsPerDay ?? "",
    freezesAllowed: t.freezesAllowed,
    maxFreezeDays: t.maxFreezeDays,
    onSale: t.onSale,
    classTypeIds: t.classTypes.map((c) => c.id),
  };
}

/** Pass Builder form: create or edit a pass type. */
export function PassTypeFormPage() {
  const { id } = useParams();
  const editing = !!id;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [error, setError] = useState<unknown>(null);

  const lookups = useQuery({ queryKey: ["lookups"], queryFn: () => api<Lookups>("/lookups"), staleTime: Infinity });
  const existing = useQuery({ queryKey: ["pass-type", id], queryFn: () => api<{ passType: PassType }>(`/pass-types/${id}`), enabled: editing });

  const { register, handleSubmit, control, reset, setValue, setError: setFieldError, formState } = useForm<FormIn, unknown, FormOut>({
    resolver: zodResolver(schema),
    defaultValues: EMPTY,
  });
  useEffect(() => {
    if (existing.data) reset(toForm(existing.data.passType));
  }, [existing.data, reset]);

  const v = useWatch({ control }) as FormIn;
  const { errors } = formState;

  const onSubmit = handleSubmit(async (out) => {
    setError(null);
    const body = {
      ...out,
      sessions: out.kind === "SESSIONS" ? out.sessions : null,
      maxVisitsPerDay: out.maxVisitsPerDay === "" ? null : out.maxVisitsPerDay,
    };
    try {
      await api(editing ? `/pass-types/${id}` : "/pass-types", { method: editing ? "PUT" : "POST", body });
      await queryClient.invalidateQueries({ queryKey: ["pass-types"] });
      await queryClient.invalidateQueries({ queryKey: ["pass-type"] });
      navigate("/pass-types");
    } catch (e) {
      if (e instanceof ApiError) for (const [f, m] of Object.entries(e.fields)) setFieldError(f as keyof FormIn, { message: m });
      setError(e);
    }
  });

  if (editing && existing.isLoading) return <Loading />;

  const toggleClass = (cid: number) => {
    const next = v.classTypeIds.includes(cid) ? v.classTypeIds.filter((x) => x !== cid) : [...v.classTypeIds, cid];
    setValue("classTypeIds", next, { shouldDirty: true });
  };
  const sessionsNum = Number(v.sessions) || 0;

  return (
    <>
      <PageHeader title={editing ? t("Edit: {name}", { name: existing.data?.passType.name ?? "" }) : t("New pass type")} crumb={{ label: t("Pass types"), to: "/pass-types" }} />
      <PageBody>
        <form onSubmit={onSubmit} noValidate className="grid items-start gap-[18px] lg:grid-cols-[1.5fr_1fr]">
          <div className="flex flex-col gap-[18px]">
            <ErrorNotice error={error} />
            <Panel title={t("Basics")}>
              <div className="flex flex-col gap-4 p-5">
                <Field label={t("Name")} error={errors.name?.message}>
                  {(fid, d) => <input id={fid} aria-describedby={d} className="control" placeholder={t("8 sessions")} {...register("name")} />}
                </Field>
                <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
                  <legend className="mb-2 text-[13px] font-medium">{t("Type")}</legend>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        ["SESSIONS", "Fixed number of sessions"],
                        ["UNLIMITED", "Unlimited for a period"],
                      ] as const
                    ).map(([val, label]) => (
                      <label key={val} className={`flex cursor-pointer items-center gap-2 rounded border px-3 py-2 text-sm ${v.kind === val ? "border-ink bg-saffron-tint" : "border-rule"}`}>
                        <input type="radio" value={val} className="accent-ink" {...register("kind")} />
                        {t(label)}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <div className="flex flex-wrap gap-4">
                  <Field label={t("Price, ₸")} error={errors.price?.message}>
                    {(fid, d) => <input id={fid} aria-describedby={d} type="number" min={0} step={500} className="control" {...register("price")} />}
                  </Field>
                  {v.kind === "SESSIONS" ? (
                    <Field label={t("Sessions")} error={errors.sessions?.message}>
                      {(fid, d) => <input id={fid} aria-describedby={d} type="number" min={1} max={200} className="control" {...register("sessions")} />}
                    </Field>
                  ) : (
                    <Field label={t("Max visits per day")} hint={t("Leave empty for no limit.")} error={errors.maxVisitsPerDay?.message}>
                      {(fid, d) => <input id={fid} aria-describedby={d} type="number" min={1} max={10} className="control" {...register("maxVisitsPerDay")} />}
                    </Field>
                  )}
                  <Field label={t("Valid for, days")} error={errors.validDays?.message}>
                    {(fid, d) => <input id={fid} aria-describedby={d} type="number" min={1} className="control" {...register("validDays")} />}
                  </Field>
                </div>
                <Field label={t("Validity starts")}>
                  {(fid) => (
                    <select id={fid} className="control" {...register("startRule")}>
                      <option value="ON_FIRST_VISIT">{t("On the first visit")}</option>
                      <option value="ON_PURCHASE">{t("On the day of purchase")}</option>
                    </select>
                  )}
                </Field>
              </div>
            </Panel>

            <Panel title={t("Freezes")}>
              <div className="flex flex-wrap gap-4 p-5">
                <Field label={t("Freezes allowed")} error={errors.freezesAllowed?.message}>
                  {(fid, d) => <input id={fid} aria-describedby={d} type="number" min={0} max={10} className="control" {...register("freezesAllowed")} />}
                </Field>
                <Field label={t("Max days per freeze")} error={errors.maxFreezeDays?.message}>
                  {(fid, d) => <input id={fid} aria-describedby={d} type="number" min={0} max={90} className="control" disabled={Number(v.freezesAllowed) === 0} {...register("maxFreezeDays")} />}
                </Field>
              </div>
            </Panel>

            <Panel title={t("Classes included")}>
              <div className="flex flex-col gap-3 p-5">
                <span className="text-[13px] text-muted">{t("Tick none to allow all classes.")}</span>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {lookups.data?.classTypes.map((c) => (
                    <Checkbox key={c.id} label={c.name} checked={v.classTypeIds.includes(c.id)} onChange={() => toggleClass(c.id)} />
                  ))}
                </div>
              </div>
            </Panel>
          </div>

          <div className="flex flex-col gap-[18px] lg:sticky lg:top-6">
            <Panel title={t("Preview")}>
              <div className="flex flex-col gap-3 p-5">
                <span className="text-base font-bold">{v.name || t("Untitled pass")}</span>
                {v.kind === "SESSIONS" ? <PunchStrip total={Math.min(sessionsNum, 40)} used={0} size={14} showNext={false} /> : <TimeTrack percent={0} width={180} />}
                <span className="font-display text-[22px] font-medium">{formatMoney(Number(v.price) || 0)}</span>
                <span className="text-[13px] text-muted">
                  {v.kind === "SESSIONS" ? plural(sessionsNum, "{n} session", "{n} sessions") : t("Unlimited")} · {plural(Number(v.validDays) || 0, "{n} day", "{n} days")} ·{" "}
                  {v.startRule === "ON_FIRST_VISIT" ? t("starts on first visit") : t("starts on purchase")}
                </span>
                {v.kind === "SESSIONS" && sessionsNum > 0 && Number(v.price) > 0 && (
                  <span className="text-[13px] text-muted">{formatMoney(Math.round(Number(v.price) / sessionsNum))} {t("per session")}</span>
                )}
              </div>
            </Panel>
            <Panel>
              <div className="flex flex-col gap-3 p-5">
                <Checkbox label={t("On sale (administrators can sell it)")} {...register("onSale")} />
                {editing && <Notice kind="info" title={t("Passes already sold keep their old rules.")} />}
                <div className="flex gap-2.5">
                  <Button type="submit" variant="primary" disabled={formState.isSubmitting}>
                    {editing ? t("Save changes") : t("Create pass type")}
                  </Button>
                  <Button onClick={() => navigate("/pass-types")}>{t("Cancel")}</Button>
                </div>
              </div>
            </Panel>
          </div>
        </form>
      </PageBody>
    </>
  );
}
