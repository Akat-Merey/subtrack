import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FlaskConical, Link2, Search, Send, UserPlus } from "lucide-react";
import { api, ApiError, qs } from "../api/client.ts";
import type { Channel, ChannelStatus, ClientRow, ConversationDetail, ConversationRow, LeadStatus, Lookups, Message, PassType } from "../api/types.ts";
import { Button, Checkbox, Dialog, Empty, ErrorNotice, Field, Loading, Notice, PageHeader, Tabs } from "../components/ui.tsx";
import { PassMeter, StatusTag } from "../components/PassMeter.tsx";
import { useDebounced } from "../lib/hooks.ts";
import { CHANNEL_LABEL, formatDay, formatMoney, formatWhen, LEAD_LABEL, passLeftLabel } from "../lib/format.ts";
import { t } from "../i18n/index.ts";

type Filter = "all" | "unread" | "mine" | "leads";

const CHANNEL_TONE: Record<Channel, string> = {
  TELEGRAM: "bg-[#e0ebf4] text-[#255479]",
  WHATSAPP: "bg-[#e1efe6] text-[#1c6b43]",
  INSTAGRAM: "bg-[#f6e3ec] text-[#8a2457]",
};

function ChannelTag({ channel }: { channel: Channel }) {
  return <span className={`inline-flex rounded-[3px] px-1.5 py-px text-[11px] leading-4 font-semibold ${CHANNEL_TONE[channel]}`}>{CHANNEL_LABEL[channel]}</span>;
}

const LEAD_TONE: Record<LeadStatus, string> = {
  NEW: "bg-saffron-tint text-saffron-deep",
  IN_PROGRESS: "bg-neutral-bg text-neutral",
  TRIAL_BOOKED: "bg-ice-bg text-ice",
  WON: "bg-ok-bg text-ok",
  LOST: "bg-bad-bg text-bad",
};

function LeadTag({ status }: { status: LeadStatus }) {
  return <span className={`inline-flex rounded-[3px] px-1.5 py-px text-[11px] leading-4 font-semibold whitespace-nowrap ${LEAD_TONE[status]}`}>{LEAD_LABEL[status]}</span>;
}

function refreshInbox(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all(["conversations", "conversation", "inbox-unread"].map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
}

// ---------------------------------------------------------------- channel status

function ChannelStrip() {
  const { data } = useQuery({ queryKey: ["inbox-channels"], queryFn: () => api<{ channels: ChannelStatus[] }>("/inbox/channels"), staleTime: 60_000 });
  if (!data) return null;
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
      {data.channels.map((c) => (
        <span key={c.channel} className="flex items-center gap-1.5" title={t(c.note)}>
          <span aria-hidden="true" className={`h-2 w-2 rounded-full ${c.connected ? "bg-ok" : "border border-field"}`} />
          <span className="font-semibold">{CHANNEL_LABEL[c.channel]}</span>
          <span className="text-muted">{c.connected ? c.account : t("not connected")}</span>
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- dialogs

function SimulateDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: number) => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ channel: "WHATSAPP" as Channel, name: "", phone: "", text: "Здравствуйте! Сколько стоит абонемент на 8 занятий?" });
  const send = useMutation({
    mutationFn: () => api<{ conversationId: number }>("/inbox/simulate", { method: "POST", body: { ...form, phone: form.phone || undefined } }),
    onSuccess: async (r) => {
      await refreshInbox(queryClient);
      onCreated(r.conversationId);
      onClose();
    },
  });
  const fields = send.error instanceof ApiError ? send.error.fields : {};
  return (
    <Dialog title={t("Demo: simulate an incoming message")} onClose={onClose}>
      <Notice kind="info" title={t("For demonstrations only")}>
        {t("WhatsApp and Instagram are not connected yet. This adds a message as if a person had written to the studio.")}
      </Notice>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          send.mutate();
        }}
      >
        <div className="flex flex-wrap gap-4">
          <Field label={t("Messenger")}>
            {(id) => (
              <select id={id} className="control" value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value as Channel })}>
                <option value="WHATSAPP">{t("WhatsApp")}</option>
                <option value="INSTAGRAM">{t("Instagram")}</option>
                <option value="TELEGRAM">{t("Telegram")}</option>
              </select>
            )}
          </Field>
          <Field label={t("Name")} error={fields.name}>
            {(id) => <input id={id} className="control" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}
          </Field>
        </div>
        <Field label={t("Phone (optional)")} hint={t("If it matches a client, the chat is linked to them automatically.")}>
          {(id, d) => <input id={id} aria-describedby={d} className="control" placeholder="+7 701 555 24 18" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />}
        </Field>
        <Field label={t("Message")} error={fields.text}>
          {(id) => <textarea id={id} className="control" value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />}
        </Field>
        {send.error && !Object.keys(fields).length && <ErrorNotice error={send.error} />}
        <div className="flex justify-end gap-2.5">
          <Button onClick={onClose}>{t("Cancel")}</Button>
          <Button type="submit" variant="primary" disabled={send.isPending}>
            {t("Add message")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function NewClientDialog({ conversation, onClose }: { conversation: ConversationDetail; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [fullName, setFullName] = useState(conversation.displayName.startsWith("+") ? "" : conversation.displayName);
  const [phone, setPhone] = useState(conversation.phone ?? "");
  const [trial, setTrial] = useState(true);
  const [consent, setConsent] = useState(false);
  const create = useMutation({
    mutationFn: () => api(`/inbox/conversations/${conversation.id}/client`, { method: "POST", body: { fullName, phone, trial, consent } }),
    onSuccess: async () => {
      await Promise.all([refreshInbox(queryClient), queryClient.invalidateQueries({ queryKey: ["clients"] })]);
      onClose();
    },
  });
  const err = create.error instanceof ApiError ? create.error : null;
  const existingId = err?.code === "DUPLICATE_PHONE" ? Number(err.data.clientId) : null;
  const link = useMutation({
    mutationFn: () => api(`/inbox/conversations/${conversation.id}`, { method: "PATCH", body: { clientId: existingId } }),
    onSuccess: async () => {
      await refreshInbox(queryClient);
      onClose();
    },
  });

  return (
    <Dialog title={t("Create a client from this chat")} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <Field label={t("Full name")} error={err?.fields.fullName}>
          {(id) => <input id={id} className="control" value={fullName} onChange={(e) => setFullName(e.target.value)} />}
        </Field>
        <Field label={t("Phone")} error={err?.fields.phone} hint={conversation.phone ? undefined : t("Ask the person for their number in the chat.")}>
          {(id, d) => <input id={id} aria-describedby={d} className="control" value={phone} onChange={(e) => setPhone(e.target.value)} />}
        </Field>
        <Checkbox label={t("Coming for a trial lesson")} checked={trial} onChange={(e) => setTrial(e.target.checked)} />
        <Checkbox label={t("The client agreed to the processing of personal data")} checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        {err?.fields.consent && (
          <span role="alert" className="text-[13px] text-bad">
            {err.fields.consent}
          </span>
        )}
        <p className="m-0 text-[13px] text-muted">{t("The source will be set to")} {CHANNEL_LABEL[conversation.channel]}{t(", so marketing reports count this client correctly.")}</p>
        {err && !Object.keys(err.fields).length && <ErrorNotice error={err} />}
        <div className="flex flex-wrap justify-end gap-2.5">
          {existingId ? (
            <Button variant="primary" onClick={() => link.mutate()} disabled={link.isPending}>
              <Link2 size={16} aria-hidden="true" /> {t("Link chat to the existing client")}
            </Button>
          ) : (
            <>
              <Button onClick={onClose}>{t("Cancel")}</Button>
              <Button type="submit" variant="primary" disabled={create.isPending}>
                {t("Create client")}
              </Button>
            </>
          )}
        </div>
      </form>
    </Dialog>
  );
}

function LinkClientDialog({ conversation, onClose }: { conversation: ConversationDetail; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [q, setQ] = useState(conversation.phone ?? "");
  const query = useDebounced(q.trim());
  const results = useQuery({
    queryKey: ["clients", query, "all"],
    queryFn: () => api<{ clients: ClientRow[] }>(`/clients${qs({ q: query })}`),
    enabled: query.length >= 2,
  });
  const link = useMutation({
    mutationFn: (clientId: number) => api(`/inbox/conversations/${conversation.id}`, { method: "PATCH", body: { clientId } }),
    onSuccess: async () => {
      await refreshInbox(queryClient);
      onClose();
    },
  });
  return (
    <Dialog title={t("Link to an existing client")} onClose={onClose}>
      <label className="relative block">
        <span className="sr-only">{t("Search clients")}</span>
        <Search size={16} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
        <input className="control !pl-9" placeholder={t("Name or phone")} value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <ErrorNotice error={link.error} />
      <ul className="m-0 max-h-72 list-none overflow-y-auto p-0">
        {results.data?.clients.slice(0, 20).map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-3 border-b border-rule-2 py-2 last:border-0">
            <span className="text-sm">
              <span className="font-semibold">{c.fullName}</span> <span className="text-muted">{c.phone}</span>
            </span>
            <Button onClick={() => link.mutate(c.id)} disabled={link.isPending}>
              {t("Link")}
            </Button>
          </li>
        ))}
        {results.data && !results.data.clients.length && <Empty>{t("No clients match.")}</Empty>}
      </ul>
    </Dialog>
  );
}

// ---------------------------------------------------------------- thread

function reminderText(c: ConversationDetail): string {
  const first = c.client?.fullName.split(" ")[0] ?? c.displayName.split(" ")[0];
  const pass = c.client?.pass;
  if (!pass) return `Здравствуйте, ${first}! Будем рады видеть вас на занятиях. Подобрать вам абонемент?`;
  const when =
    pass.kind === "SESSIONS" && pass.sessionsLeft !== null
      ? `осталось занятий: ${pass.sessionsLeft}`
      : pass.endsOn
        ? `абонемент действует до ${formatDay(pass.endsOn)}`
        : "абонемент ещё не начат";
  return `Здравствуйте, ${first}! Напоминаем: ${when}. Продлить абонемент можно у администратора или здесь в чате.`;
}

/** The price list is built from the pass types on sale, so it never goes out of date. */
function pricesText(types: PassType[]): string {
  const lines = types.filter((t) => t.onSale).map((t) => `• ${t.name} — ${formatMoney(t.price)}`);
  return lines.length ? `Наши абонементы:\n${lines.join("\n")}\nНа пробное занятие можно записаться здесь в чате.` : "Уточню цены и напишу вам.";
}

const TEMPLATES: { label: string; text: (c: ConversationDetail, types: PassType[]) => string }[] = [
  { label: "Pass reminder", text: reminderText },
  { label: "Prices", text: (_c, types) => pricesText(types) },
  { label: "Trial invite", text: () => "Приходите на пробное занятие! Напишите, какой день вам удобен, и я вас запишу." },
];

const DELIVERY_NOTE: Record<Message["status"], string | null> = {
  RECEIVED: null,
  SENT: "Sent",
  FAILED: "Not delivered",
  NOT_CONNECTED: "Saved only — channel not connected",
};

function Thread({ conversationId }: { conversationId: number }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const [dialog, setDialog] = useState<"new-client" | "link" | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const lookups = useQuery({ queryKey: ["lookups"], queryFn: () => api<Lookups>("/lookups"), staleTime: Infinity });
  const passTypes = useQuery({ queryKey: ["pass-types"], queryFn: () => api<{ passTypes: PassType[] }>("/pass-types") });

  const { data, isLoading, error } = useQuery({
    queryKey: ["conversation", conversationId],
    queryFn: async () => {
      const r = await api<{ conversation: ConversationDetail }>(`/inbox/conversations/${conversationId}`);
      // opening a chat marks it read, so the counters elsewhere change too
      void queryClient.invalidateQueries({ queryKey: ["inbox-unread"] });
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
      return r;
    },
    refetchInterval: 5_000,
  });
  const c = data?.conversation;
  const count = c?.messages.length ?? 0;
  // keep the newest message in view; scroll only the message list, not the page
  useEffect(() => {
    const list = bottom.current?.parentElement;
    if (list) list.scrollTop = list.scrollHeight;
  }, [count, conversationId]);

  const send = useMutation({
    mutationFn: () => api(`/inbox/conversations/${conversationId}/messages`, { method: "POST", body: { text } }),
    onSuccess: async () => {
      setText("");
      await refreshInbox(queryClient);
    },
  });
  const patch = useMutation({
    mutationFn: (body: { status?: LeadStatus; assigneeId?: number | null }) => api(`/inbox/conversations/${conversationId}`, { method: "PATCH", body }),
    onSuccess: () => refreshInbox(queryClient),
  });

  if (isLoading) return <Loading />;
  if (error || !c) return <div className="p-4"><ErrorNotice error={error} /></div>;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-3 border-b border-rule px-5 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="flex items-center gap-2">
              <h2 className="m-0 truncate text-base font-bold">{c.displayName}</h2>
              <ChannelTag channel={c.channel} />
            </div>
            <span className="text-xs text-muted">
              {[c.username && `@${c.username}`, c.phone].filter(Boolean).join(" · ") || t("No phone number yet")}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs">
              <span className="text-muted">{t("Status")}</span>
              <select className="control !h-8 !w-36 !text-[13px]" value={c.status} onChange={(e) => patch.mutate({ status: e.target.value as LeadStatus })}>
                {(Object.keys(LEAD_LABEL) as LeadStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {LEAD_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-xs">
              <span className="text-muted">{t("Handled by")}</span>
              <select
                className="control !h-8 !w-32 !text-[13px]"
                value={c.assigneeId ?? ""}
                onChange={(e) => patch.mutate({ assigneeId: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="">{t("Nobody")}</option>
                {lookups.data?.frontDesk.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
        {c.client ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded border border-rule-2 bg-hover px-3 py-2 text-[13px]">
            <Link to={`/clients/${c.client.id}`} className="link">
              {c.client.fullName}
            </Link>
            {c.client.pass ? (
              <>
                <span>{c.client.pass.name}</span>
                <PassMeter pass={c.client.pass} />
                <span className="text-muted">{passLeftLabel(c.client.pass)}</span>
                <StatusTag status={c.client.pass.status} />
              </>
            ) : (
              <span className="text-muted">{t("No pass yet")}</span>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-[13px]">
            <span className="text-muted">{t("Not linked to a client.")}</span>
            <Button className="!py-1" onClick={() => setDialog("new-client")}>
              <UserPlus size={15} aria-hidden="true" /> {t("Create client")}
            </Button>
            <Button className="!py-1" onClick={() => setDialog("link")}>
              <Link2 size={15} aria-hidden="true" /> {t("Link existing")}
            </Button>
          </div>
        )}
        <ErrorNotice error={patch.error} />
      </div>

      <div className="flex min-h-[240px] flex-1 flex-col gap-2 overflow-y-auto bg-chalk px-5 py-4">
        {c.messages.map((m) => (
          <div key={m.id} className={`flex max-w-[78%] flex-col gap-0.5 ${m.direction === "OUT" ? "items-end self-end" : "items-start self-start"}`}>
            <div
              className={`rounded-lg px-3 py-2 text-sm leading-5 whitespace-pre-wrap ${
                m.direction === "OUT" ? (m.status === "FAILED" ? "border border-[#e4a8a2] bg-bad-bg" : "bg-ink text-white") : "border border-rule bg-paper"
              }`}
            >
              {m.text}
            </div>
            <span className="text-[11px] text-muted">
              {formatWhen(m.createdAt)}
              {m.sentBy ? ` · ${m.sentBy.name}` : ""}
              {DELIVERY_NOTE[m.status] ? ` · ${t(DELIVERY_NOTE[m.status]!)}` : ""}
              {m.status === "FAILED" && m.error ? `: ${m.error}` : ""}
            </span>
          </div>
        ))}
        <div ref={bottom} />
      </div>

      <form
        className="flex flex-col gap-2 border-t border-rule px-5 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) send.mutate();
        }}
      >
        <div className="flex flex-wrap gap-1.5">
          {TEMPLATES.map((tpl) => (
            <button
              key={tpl.label}
              type="button"
              onClick={() => setText(tpl.text(c, passTypes.data?.passTypes ?? []))}
              className="cursor-pointer rounded-full border border-rule bg-paper px-2.5 py-1 text-xs font-medium hover:bg-hover"
            >
              {t(tpl.label)}
            </button>
          ))}
        </div>
        <div className="flex items-end gap-2">
          <label className="flex-1">
            <span className="sr-only">{t("Reply")}</span>
            <textarea
              className="control !h-[64px]"
              placeholder={t("Reply in {channel}…", { channel: CHANNEL_LABEL[c.channel] })}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && text.trim()) {
                  e.preventDefault();
                  send.mutate();
                }
              }}
            />
          </label>
          <Button type="submit" variant="primary" disabled={!text.trim() || send.isPending} aria-label={t("Send")}>
            <Send size={16} aria-hidden="true" />
          </Button>
        </div>
        <ErrorNotice error={send.error} />
      </form>

      {dialog === "new-client" && <NewClientDialog conversation={c} onClose={() => setDialog(null)} />}
      {dialog === "link" && <LinkClientDialog conversation={c} onClose={() => setDialog(null)} />}
    </div>
  );
}

// ---------------------------------------------------------------- page

export function InboxPage() {
  const navigate = useNavigate();
  const params = useParams();
  const selected = params.id ? Number(params.id) : null;
  const [filter, setFilter] = useState<Filter>("all");
  const [channel, setChannel] = useState<"" | Channel>("");
  const [q, setQ] = useState("");
  const [simulating, setSimulating] = useState(false);
  const query = useDebounced(q.trim());

  const { data, isLoading, error } = useQuery({
    queryKey: ["conversations", filter, channel, query],
    queryFn: () => api<{ conversations: ConversationRow[] }>(`/inbox/conversations${qs({ filter, channel, q: query })}`),
    placeholderData: (prev) => prev,
    refetchInterval: 5_000,
  });
  const open = (id: number) => navigate(`/inbox/${id}`);

  return (
    <>
      <PageHeader
        title={t("Inbox")}
        subtitle={<ChannelStrip />}
        actions={
          <Button onClick={() => setSimulating(true)}>
            <FlaskConical size={16} aria-hidden="true" /> {t("Demo message")}
          </Button>
        }
      />
      <div className="px-6 pb-8 md:px-9">
        <div className="grid min-h-[620px] overflow-hidden rounded-md border border-rule bg-paper md:h-[calc(100vh-150px)] md:grid-cols-[340px_1fr]">
          <div className={`flex min-h-0 flex-col border-rule md:border-r ${selected ? "hidden md:flex" : "flex"}`}>
            <div className="flex flex-col gap-2.5 border-b border-rule px-4 pt-3 pb-2">
              <div className="flex gap-2">
                <label className="relative block flex-1">
                  <span className="sr-only">{t("Search chats")}</span>
                  <Search size={15} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted" />
                  <input className="control !h-9 !pl-8" placeholder={t("Name or phone")} value={q} onChange={(e) => setQ(e.target.value)} />
                </label>
                <select aria-label={t("Messenger")} className="control !h-9 !w-[118px]" value={channel} onChange={(e) => setChannel(e.target.value as "" | Channel)}>
                  <option value="">{t("All")}</option>
                  <option value="TELEGRAM">{t("Telegram")}</option>
                  <option value="WHATSAPP">{t("WhatsApp")}</option>
                  <option value="INSTAGRAM">{t("Instagram")}</option>
                </select>
              </div>
              <Tabs
                label={t("Show chats")}
                value={filter}
                onChange={setFilter}
                items={[
                  { value: "all", label: t("All") },
                  { value: "unread", label: t("Unread") },
                  { value: "leads", label: t("Open leads") },
                  { value: "mine", label: t("Mine") },
                ]}
              />
            </div>
            <ErrorNotice error={error} />
            <ul className="m-0 min-h-0 flex-1 list-none overflow-y-auto p-0">
              {isLoading && <Loading />}
              {data && !data.conversations.length && <Empty>{t("No chats here.")}</Empty>}
              {data?.conversations.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => open(c.id)}
                    aria-current={selected === c.id ? "true" : undefined}
                    className={`flex w-full cursor-pointer flex-col gap-1 border-0 border-b border-rule-2 px-4 py-3 text-left ${
                      selected === c.id ? "bg-saffron-tint shadow-[inset_3px_0_0_var(--color-saffron)]" : "bg-paper hover:bg-hover"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <span className={`min-w-0 flex-1 truncate text-sm ${c.unread ? "font-bold" : "font-semibold"}`}>{c.client?.fullName ?? c.displayName}</span>
                      <span className="text-[11px] text-muted">{formatWhen(c.lastMessageAt)}</span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className={`min-w-0 flex-1 truncate text-[13px] ${c.unread ? "text-ink" : "text-muted"}`}>
                        {c.lastMessage?.direction === "OUT" ? t("You: ") : ""}
                        {c.lastMessage?.text}
                      </span>
                      {c.unread > 0 && (
                        <span className="rounded-full bg-ink px-1.5 text-[11px] leading-[18px] font-bold text-white" aria-label={`${c.unread} unread`}>
                          {c.unread}
                        </span>
                      )}
                    </span>
                    <span className="flex items-center gap-1.5">
                      <ChannelTag channel={c.channel} />
                      <LeadTag status={c.status} />
                      {c.assignee && <span className="truncate text-[11px] text-muted">· {c.assignee.name}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className={`min-h-0 flex-col ${selected ? "flex" : "hidden md:flex"}`}>
            {selected ? (
              <>
                <button type="button" onClick={() => navigate("/inbox")} className="cursor-pointer border-0 border-b border-rule bg-paper px-5 py-2 text-left text-[13px] text-muted md:hidden">
                  {t("← All chats")}
                </button>
                <Thread key={selected} conversationId={selected} />
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-muted">
                {t("Choose a chat on the left.")}
                <br />
                {t("Messages from Telegram, WhatsApp and Instagram arrive here.")}
              </div>
            )}
          </div>
        </div>
      </div>
      {simulating && <SimulateDialog onClose={() => setSimulating(false)} onCreated={open} />}
    </>
  );
}
