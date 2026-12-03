import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { api, qs } from "../api/client.ts";
import type { Lookups, ScheduleSession } from "../api/types.ts";
import { useUser } from "../auth/AuthContext.tsx";
import { Button, Dialog, ErrorNotice, Field, Loading, PageBody, PageHeader } from "../components/ui.tsx";
import { useNow } from "../lib/hooks.ts";
import { addDays, formatDay, minutesNowInStudio, todayInStudio } from "../lib/format.ts";
import { t } from "../i18n/index.ts";

const START_HOUR = 9;
const END_HOUR = 22;
const HOUR_PX = 56;
const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

function AddClassDialog({ weekStart, onClose }: { weekStart: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const lookups = useQuery({ queryKey: ["lookups"], queryFn: () => api<Lookups>("/lookups"), staleTime: Infinity });
  const teachers = useQuery({ queryKey: ["teachers"], queryFn: () => api<{ teachers: { id: number; name: string }[] }>("/staff/teachers") });
  const today = todayInStudio();
  const [form, setForm] = useState({
    classTypeId: "",
    teacherId: "",
    hallId: "",
    firstDay: weekStart > today ? weekStart : addDays(today, 1),
    time: "19:00",
    durationMin: "60",
    capacity: "16",
    repeatWeeks: "1",
  });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

  const save = useMutation({
    mutationFn: () => api<{ created: number }>("/schedule", { method: "POST", body: form }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["schedule"] });
      onClose();
    },
  });
  const ready = form.classTypeId && form.teacherId && form.hallId && form.firstDay && form.time;

  return (
    <Dialog title={t("Add a class")} onClose={onClose} width={600}>
      <div className="flex flex-wrap gap-3">
        <Field label={t("Class")}>
          {(id) => (
            <select id={id} className="control" value={form.classTypeId} onChange={set("classTypeId")}>
              <option value="">{t("Choose…")}</option>
              {lookups.data?.classTypes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t("Teacher")}>
          {(id) => (
            <select id={id} className="control" value={form.teacherId} onChange={set("teacherId")}>
              <option value="">{t("Choose…")}</option>
              {teachers.data?.teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <div className="flex flex-wrap gap-3">
        <Field label={t("Hall")}>
          {(id) => (
            <select id={id} className="control" value={form.hallId} onChange={set("hallId")}>
              <option value="">{t("Choose…")}</option>
              {lookups.data?.halls.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t("First date")}>{(id) => <input id={id} type="date" min={today} className="control" value={form.firstDay} onChange={set("firstDay")} />}</Field>
        <Field label={t("Start time")}>{(id) => <input id={id} type="time" step={900} className="control" value={form.time} onChange={set("time")} />}</Field>
      </div>
      <div className="flex flex-wrap gap-3">
        <Field label={t("Length, min")}>{(id) => <input id={id} type="number" min={15} max={240} step={15} className="control" value={form.durationMin} onChange={set("durationMin")} />}</Field>
        <Field label={t("Places")}>{(id) => <input id={id} type="number" min={1} max={200} className="control" value={form.capacity} onChange={set("capacity")} />}</Field>
        <Field label={t("Repeat weekly")} hint={t("1 = this date only")}>
          {(id, d) => <input id={id} aria-describedby={d} type="number" min={1} max={12} className="control" value={form.repeatWeeks} onChange={set("repeatWeeks")} />}
        </Field>
      </div>
      <ErrorNotice error={save.error} />
      <div className="flex justify-end gap-2.5">
        <Button onClick={onClose}>{t("Cancel")}</Button>
        <Button variant="primary" disabled={!ready || save.isPending} onClick={() => save.mutate()}>
          {Number(form.repeatWeeks) > 1 ? t("Add {n} classes", { n: form.repeatWeeks }) : t("Add class")}
        </Button>
      </div>
    </Dialog>
  );
}

export function SchedulePage() {
  const user = useUser();
  const navigate = useNavigate();
  useNow();
  const [week, setWeek] = useState(todayInStudio());
  const [adding, setAdding] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["schedule", week],
    queryFn: () => api<{ weekStart: string; today: string; sessions: ScheduleSession[] }>(`/schedule${qs({ week })}`),
    placeholderData: (prev) => prev,
  });

  const weekStart = data?.weekStart ?? week;
  const today = data?.today ?? todayInStudio();
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const hours = Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i);
  const nowMin = minutesNowInStudio();
  const nowTop = ((nowMin - START_HOUR * 60) / 60) * HOUR_PX;
  const isTeacher = user.role === "TEACHER";

  return (
    <>
      <PageHeader
        title={t("Schedule")}
        subtitle={`${formatDay(days[0])} – ${formatDay(days[6])}`}
        actions={
          <>
            <Button aria-label={t("Previous week")} onClick={() => setWeek(addDays(weekStart, -7))}>
              <ChevronLeft size={16} aria-hidden="true" />
            </Button>
            <Button onClick={() => setWeek(todayInStudio())}>{t("This week")}</Button>
            <Button aria-label={t("Next week")} onClick={() => setWeek(addDays(weekStart, 7))}>
              <ChevronRight size={16} aria-hidden="true" />
            </Button>
            {user.role === "OWNER" && (
              <Button variant="primary" onClick={() => setAdding(true)}>
                <Plus size={16} aria-hidden="true" /> {t("Add class")}
              </Button>
            )}
          </>
        }
      />
      <PageBody>
        <ErrorNotice error={error} />
        {isLoading && <Loading />}
        {isTeacher && <span className="text-[13px] text-muted">{t("Your classes are highlighted. Open one to see who came.")}</span>}
        <div className="overflow-x-auto rounded-md border border-rule bg-paper">
          <div className="grid min-w-[880px]" style={{ gridTemplateColumns: "56px repeat(7, 1fr)" }}>
            <div className="border-b border-rule" />
            {days.map((d) => (
              <div key={d} className={`border-b border-l border-rule px-2.5 py-2 text-[13px] ${d === today ? "font-bold shadow-[inset_0_-3px_0_var(--color-saffron)]" : "text-muted"}`}>
                {formatDay(d, true)}
              </div>
            ))}

            <div className="relative" style={{ height: hours.length * HOUR_PX }}>
              {hours.map((h, i) => (
                <span key={h} className="absolute right-2 text-[11px] text-muted" style={{ top: i * HOUR_PX + 2 }}>
                  {String(h).padStart(2, "0")}:00
                </span>
              ))}
            </div>

            {days.map((d) => (
              <div key={d} className={`relative border-l border-rule ${d === today ? "bg-[#fbfbf7]" : ""}`} style={{ height: hours.length * HOUR_PX }}>
                {hours.map((h, i) => (
                  <div key={h} className="absolute inset-x-0 border-t border-rule-2" style={{ top: i * HOUR_PX }} />
                ))}
                {d === today && nowTop > 0 && nowTop < hours.length * HOUR_PX && (
                  <div aria-hidden="true" className="absolute inset-x-0 z-10 h-0.5 bg-bad" style={{ top: nowTop }}>
                    <span className="absolute -top-[3px] -left-[3px] h-2 w-2 rounded-full bg-bad" />
                  </div>
                )}
                {data?.sessions
                  .filter((s) => s.day === d)
                  .map((s) => {
                    const top = ((toMinutes(s.time) - START_HOUR * 60) / 60) * HOUR_PX;
                    const height = Math.max((s.durationMin / 60) * HOUR_PX - 3, 26);
                    const mine = s.teacherId === user.id;
                    const openable = !isTeacher || mine;
                    const past = d < today || (d === today && toMinutes(s.time) + s.durationMin < nowMin);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        disabled={!openable}
                        onClick={() => navigate(`/schedule/${s.id}`)}
                        title={`${s.time} ${s.classType} · ${s.teacher} · ${s.hall} · ${s.booked}/${s.capacity}`}
                        className={`absolute inset-x-1 flex flex-col overflow-hidden rounded border-0 px-2 py-1 text-left text-[11px] leading-[14px] ${
                          isTeacher && !mine
                            ? "cursor-default bg-rule-2 text-muted"
                            : `cursor-pointer ${past ? "bg-[#dfe3dc] text-ink" : "bg-ink text-white"} hover:brightness-110`
                        } ${mine && isTeacher ? "shadow-[inset_3px_0_0_var(--color-saffron)]" : ""}`}
                        style={{ top, height }}
                      >
                        <span className="font-semibold">
                          {s.time} {s.classType}
                        </span>
                        <span className="opacity-80">
                          {s.teacher.split(" ")[0]} · {s.hall.replace("Hall ", "")} · {s.booked}/{s.capacity}
                        </span>
                      </button>
                    );
                  })}
              </div>
            ))}
          </div>
        </div>
      </PageBody>
      {adding && <AddClassDialog weekStart={weekStart} onClose={() => setAdding(false)} />}
    </>
  );
}
