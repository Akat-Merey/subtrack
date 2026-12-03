import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, MessageCircle, Minus, Phone, Plus, Trash2 } from "lucide-react";
import { api, ApiError, qs } from "../api/client.ts";
import type { CallListItem, Lookups, Task } from "../api/types.ts";
import { useUser } from "../auth/AuthContext.tsx";
import { Button, Dialog, Empty, ErrorNotice, Field, Loading, PageBody, PageHeader, Panel, Tabs } from "../components/ui.tsx";
import { Tag } from "../components/PassMeter.tsx";
import { addDays, attentionText, formatDay, todayInStudio } from "../lib/format.ts";
import { t as tr } from "../i18n/index.ts";

type Filter = "open" | "done" | "all";

/** A thin bar showing progress towards a target, e.g. 20 of 50 calls. */
function Progress({ value, target }: { value: number; target: number }) {
  const pct = Math.min(100, Math.round((value / target) * 100));
  return (
    <span role="img" aria-label={`${value} of ${target}`} className="relative inline-block h-1.5 w-20 shrink-0 rounded-full bg-rule">
      <span className="absolute inset-y-0 left-0 rounded-full bg-ink" style={{ width: `${pct}%` }} />
    </span>
  );
}

function dueLabel(t: Task) {
  const today = todayInStudio();
  if (t.status === "DONE") return <span className="text-muted">{tr("Done")} {t.completedAt ? formatDay(todayInStudio(new Date(t.completedAt))) : ""}</span>;
  if (t.overdue) return <Tag tone="warn">{tr("Overdue ·")} {formatDay(t.dueOn)}</Tag>;
  if (t.dueOn === today) return <span className="font-semibold">{tr("Today")}</span>;
  if (t.dueOn === addDays(today, 1)) return <span>{tr("Tomorrow")}</span>;
  return <span>{formatDay(t.dueOn, true)}</span>;
}

export function TaskRow({ task, canEdit, canDelete }: { task: Task; canEdit: boolean; canDelete: boolean }) {
  const queryClient = useQueryClient();
  const update = useMutation({
    mutationFn: (body: { progress?: number; status?: "OPEN" | "DONE" }) => api(`/tasks/${task.id}`, { method: "PATCH", body }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tasks"] }),
  });
  const remove = useMutation({
    mutationFn: () => api(`/tasks/${task.id}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["tasks"] }),
  });
  const done = task.status === "DONE";

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-rule-2 px-4 py-3 last:border-0 sm:flex-nowrap">
      <button
        type="button"
        disabled={!canEdit || update.isPending}
        aria-label={done ? tr("Mark \"{title}\" as not done", { title: task.title }) : tr("Mark \"{title}\" as done", { title: task.title })}
        aria-pressed={done}
        onClick={() => update.mutate({ status: done ? "OPEN" : "DONE" })}
        className={`flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-[3px] border ${done ? "border-ink bg-ink text-white" : "border-field bg-paper"} disabled:cursor-default`}
      >
        {done && <Check size={13} strokeWidth={3} aria-hidden="true" />}
      </button>
      <div className="flex min-w-0 flex-1 basis-[180px] flex-col gap-0.5">
        <span className={`text-sm font-semibold ${done ? "text-muted line-through" : ""}`}>{task.title}</span>
        <span className="text-xs text-muted">
          {task.assignee.name}
          {task.notes ? ` · ${task.notes}` : ""}
        </span>
      </div>
      {task.target !== null && (
        <span className="flex shrink-0 items-center gap-2">
          {canEdit && !done && (
            <Button aria-label={tr("One less")} className="!h-7 !w-7 !p-0" disabled={task.progress === 0 || update.isPending} onClick={() => update.mutate({ progress: task.progress - 1 })}>
              <Minus size={14} />
            </Button>
          )}
          <Progress value={task.progress} target={task.target} />
          <span className="w-14 text-[13px] whitespace-nowrap">
            {task.progress} / {task.target}
          </span>
          {canEdit && !done && (
            <Button aria-label={tr("One more")} className="!h-7 !w-7 !p-0" disabled={update.isPending} onClick={() => update.mutate({ progress: task.progress + 1 })}>
              <Plus size={14} />
            </Button>
          )}
        </span>
      )}
      <span className="w-[104px] shrink-0 text-[13px]">{dueLabel(task)}</span>
      {canDelete && (
        <Button
          aria-label={tr("Delete \"{title}\"", { title: task.title })}
          variant="danger"
          className="!h-8 !w-8 !p-0"
          disabled={remove.isPending}
          onClick={() => window.confirm(tr("Delete the task \"{title}\"?", { title: task.title })) && remove.mutate()}
        >
          <Trash2 size={15} />
        </Button>
      )}
      {(update.error || remove.error) && (
        <div className="basis-full">
          <ErrorNotice error={update.error ?? remove.error} />
        </div>
      )}
    </li>
  );
}

function NewTaskDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const lookups = useQuery({ queryKey: ["lookups"], queryFn: () => api<Lookups>("/lookups"), staleTime: Infinity });
  const admins = lookups.data?.frontDesk ?? [];
  const [form, setForm] = useState({ title: "", notes: "", assigneeId: "", dueOn: todayInStudio(), target: "" });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  const create = useMutation({
    mutationFn: () =>
      api("/tasks", {
        method: "POST",
        body: {
          title: form.title,
          notes: form.notes || undefined,
          assigneeId: Number(form.assigneeId || admins.find((a) => a.role === "ADMIN")?.id),
          dueOn: form.dueOn,
          target: form.target ? Number(form.target) : null,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["tasks"] });
      onClose();
    },
  });
  const fields = create.error instanceof ApiError ? create.error.fields : {};

  return (
    <Dialog title={tr("New task")} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <Field label={tr("Task")} error={fields.title}>
          {(id, d) => <input id={id} aria-describedby={d} className="control" placeholder={tr("e.g. Call 50 clients about the new class")} value={form.title} onChange={set("title")} />}
        </Field>
        <div className="flex flex-wrap gap-4">
          <Field label={tr("Who does it")} error={fields.assigneeId}>
            {(id) => (
              <select id={id} className="control" value={form.assigneeId || admins.find((a) => a.role === "ADMIN")?.id || ""} onChange={set("assigneeId")}>
                {admins.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                    {a.role === "OWNER" ? tr(" (owner)") : ""}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={tr("Due")} error={fields.dueOn}>
            {(id) => <input id={id} type="date" className="control" value={form.dueOn} onChange={set("dueOn")} />}
          </Field>
        </div>
        <Field label={tr("Target (optional)")} hint={tr("A number to count towards, e.g. 50 calls. Leave empty for a simple to-do.")} error={fields.target}>
          {(id, d) => <input id={id} aria-describedby={d} type="number" min={1} className="control max-w-[160px]" value={form.target} onChange={set("target")} />}
        </Field>
        <Field label={tr("Notes (optional)")} error={fields.notes}>
          {(id) => <textarea id={id} className="control" value={form.notes} onChange={set("notes")} />}
        </Field>
        {create.error && !Object.keys(fields).length && <ErrorNotice error={create.error} />}
        <div className="flex justify-end gap-2.5">
          <Button onClick={onClose}>{tr("Cancel")}</Button>
          <Button type="submit" variant="primary" disabled={create.isPending}>
            {tr("Create task")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function reason(it: CallListItem) {
  if (it.kind === "ENDING_SOON") return `${tr("Ending soon")} · ${attentionText(it)}`;
  if (it.kind === "EXPIRED") return "Pass expired, not renewed";
  return "Came for a trial, no pass yet";
}

/** Clients the front desk should contact today, with call and WhatsApp buttons. */
export function CallList() {
  const { data, isLoading, error } = useQuery({ queryKey: ["call-list"], queryFn: () => api<{ items: CallListItem[] }>("/tasks/call-list") });
  return (
    <Panel title={tr("Who to contact today")} action={data && <span className="text-[13px] text-muted">{data.items.length} {tr("clients")}</span>}>
      <ErrorNotice error={error} />
      {isLoading ? (
        <Loading />
      ) : !data?.items.length ? (
        <Empty>{tr("Nobody to call today.")}</Empty>
      ) : (
        <ul className="m-0 max-h-[520px] list-none overflow-y-auto p-0">
          {data.items.map((it) => (
            <li key={`${it.kind}-${it.clientId}`} className="flex flex-wrap items-center gap-3 border-b border-rule-2 px-4 py-2.5 last:border-0">
              <div className="flex min-w-[160px] flex-1 flex-col">
                <Link to={`/clients/${it.clientId}`} className="link text-sm">
                  {it.client}
                </Link>
                <span className="text-xs text-muted">{tr(reason(it))}</span>
              </div>
              <a href={it.telUrl} className="inline-flex h-8 w-8 items-center justify-center rounded border border-field hover:bg-hover" aria-label={`Call ${it.client}`}>
                <Phone size={15} aria-hidden="true" />
              </a>
              <a
                href={it.whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 w-8 items-center justify-center rounded border border-field hover:bg-hover"
                aria-label={tr("Write to {name} on WhatsApp", { name: it.client })}
              >
                <MessageCircle size={15} aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function TasksPage() {
  const user = useUser();
  const isOwner = user.role === "OWNER";
  const [filter, setFilter] = useState<Filter>("open");
  const [assigneeId, setAssigneeId] = useState("");
  const [creating, setCreating] = useState(false);
  const lookups = useQuery({ queryKey: ["lookups"], queryFn: () => api<Lookups>("/lookups"), staleTime: Infinity, enabled: isOwner });

  const { data, isLoading, error } = useQuery({
    queryKey: ["tasks", filter, assigneeId],
    queryFn: () => api<{ tasks: Task[] }>(`/tasks${qs({ status: filter, assigneeId })}`),
    placeholderData: (prev) => prev,
  });
  const open = data?.tasks.filter((t) => t.status === "OPEN") ?? [];

  return (
    <>
      <PageHeader
        title={isOwner ? tr("Tasks") : tr("My tasks")}
        subtitle={data ? tr("{n} open", { n: open.length }) + (open.some((t) => t.overdue) ? ", " + tr("{n} overdue", { n: open.filter((t) => t.overdue).length }) : "") : undefined}
        actions={
          isOwner && (
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus size={16} aria-hidden="true" /> {tr("New task")}
            </Button>
          )
        }
      />
      <PageBody>
        <div className="grid items-start gap-[18px] lg:grid-cols-[1.5fr_1fr]">
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <Tabs
                label={tr("Show tasks")}
                value={filter}
                onChange={setFilter}
                items={[
                  { value: "open", label: tr("Open") },
                  { value: "done", label: tr("Done") },
                  { value: "all", label: tr("All") },
                ]}
              />
              {isOwner && (
                <label className="flex items-center gap-2 text-[13px]">
                  <span className="text-muted">{tr("Person")}</span>
                  <select className="control !h-9 !w-44" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
                    <option value="">{tr("Everyone")}</option>
                    {lookups.data?.frontDesk.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <ErrorNotice error={error} />
            <Panel>
              {isLoading ? (
                <Loading />
              ) : !data?.tasks.length ? (
                <Empty>{filter === "open" ? tr("No open tasks.") : tr("No tasks here.")}</Empty>
              ) : (
                <ul className="m-0 list-none p-0">
                  {data.tasks.map((t) => (
                    <TaskRow key={t.id} task={t} canEdit={isOwner || t.assignee.id === user.id} canDelete={isOwner} />
                  ))}
                </ul>
              )}
            </Panel>
          </div>
          <CallList />
        </div>
      </PageBody>
      {creating && <NewTaskDialog onClose={() => setCreating(false)} />}
    </>
  );
}
