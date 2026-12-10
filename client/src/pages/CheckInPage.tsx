import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Search, Undo2, UserPlus } from "lucide-react";
import { api, ApiError, qs } from "../api/client.ts";
import type { CheckinClient, ClientDetail, Pass, TodaySession } from "../api/types.ts";
import { Avatar, Button, ButtonLink, Empty, ErrorNotice, Loading, Notice, PageBody, PageHeader, Panel } from "../components/ui.tsx";
import { PassMeter, StatusTag, TrialTag } from "../components/PassMeter.tsx";
import { SellPassDialog } from "../components/PassDialogs.tsx";
import { useRefreshPasses } from "../lib/queries.ts";
import { useDebounced } from "../lib/hooks.ts";
import { formatDay, minutesNowInStudio, passLeftLabel } from "../lib/format.ts";
import { t } from "../i18n/index.ts";

interface TodayVisit {
  id: number;
  time: string;
  client: string;
  clientId: number;
  classType: string;
  isTrial: boolean;
}

interface Done {
  visitId: number;
  clientName: string;
  classLabel: string;
  isTrial: boolean;
  pass: Pass | null;
}

/** Same choice as the server's choosePass: a pass that allows this class, the one that ends first. */
function passFor(passes: Pass[], classTypeId: number): Pass | null {
  const fits = passes.filter((p) => p.classTypeIds.length === 0 || p.classTypeIds.includes(classTypeId));
  fits.sort((a, b) => (a.endsOn ?? "9999-12-31").localeCompare(b.endsOn ?? "9999-12-31"));
  return fits[0] ?? null;
}

const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** The class an administrator most likely wants: the first one that started less than an hour ago or is still ahead. */
function defaultSession(sessions: TodaySession[]): number | null {
  const now = minutesNowInStudio();
  const next = sessions.find((s) => toMinutes(s.time) >= now - 60);
  return (next ?? sessions.at(-1))?.id ?? null;
}

/** Turns a full client record into the shape the search returns, for ?clientId= links. */
function fromDetail(d: ClientDetail): CheckinClient {
  return {
    id: d.client.id,
    fullName: d.client.fullName,
    phone: d.client.phone,
    pass: d.currentPass,
    usablePass: d.passes.find((p) => p.usable) ?? null,
    usablePasses: d.passes.filter((p) => p.usable),
    trialAvailable: d.client.isTrial && d.visits.length === 0,
  };
}

export function CheckInPage() {
  const queryClient = useQueryClient();
  const refreshPasses = useRefreshPasses();
  const [params] = useSearchParams();
  const [q, setQ] = useState("");
  const query = useDebounced(q.trim());
  // undefined = nothing picked yet, so a client from the link (?clientId=) is shown
  const [picked, setSelected] = useState<CheckinClient | null | undefined>(undefined);
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const [selling, setSelling] = useState(false);

  const sessions = useQuery({ queryKey: ["checkin-sessions"], queryFn: () => api<{ sessions: TodaySession[] }>("/checkin/sessions") });
  const results = useQuery({
    queryKey: ["checkin-clients", query],
    queryFn: () => api<{ clients: CheckinClient[] }>(`/checkin/clients${qs({ q: query })}`),
    enabled: query.length >= 2,
  });
  const todayVisits = useQuery({ queryKey: ["checkin-today"], queryFn: () => api<{ visits: TodayVisit[] }>("/checkin/today") });

  // Pick a sensible class once today's classes arrive.
  const list = sessions.data?.sessions ?? [];
  const effectiveSessionId = sessionId ?? defaultSession(list);
  const session = list.find((s) => s.id === effectiveSessionId) ?? null;

  // Preselect a client when arriving from a profile (/check-in?clientId=12).
  const presetId = Number(params.get("clientId")) || null;
  const preset = useQuery({
    queryKey: ["client", presetId],
    queryFn: () => api<ClientDetail>(`/clients/${presetId}`),
    enabled: !!presetId,
  });
  const selected = picked === undefined ? (preset.data ? fromDetail(preset.data) : null) : picked;

  const checkedInToday = useMemo(() => new Set((todayVisits.data?.visits ?? []).map((v) => v.clientId)), [todayVisits.data]);

  const checkIn = useMutation({
    mutationFn: () => api<{ visitId: number; isTrial: boolean; pass: Pass | null }>("/checkin", { method: "POST", body: { clientId: selected!.id, sessionId: session!.id } }),
    onSuccess: async (r) => {
      setDone({ visitId: r.visitId, clientName: selected!.fullName, classLabel: `${session!.time} ${session!.classType}`, isTrial: r.isTrial, pass: r.pass });
      setSelected(null);
      setQ("");
      await Promise.all([
        refreshPasses(),
        queryClient.invalidateQueries({ queryKey: ["checkin-today"] }),
        queryClient.invalidateQueries({ queryKey: ["checkin-sessions"] }),
      ]);
    },
  });

  const undo = useMutation({
    mutationFn: (visitId: number) => api(`/checkin/${visitId}`, { method: "DELETE" }),
    onSuccess: async (_r, visitId) => {
      if (done?.visitId === visitId) setDone(null);
      await Promise.all([
        refreshPasses(),
        queryClient.invalidateQueries({ queryKey: ["checkin-today"] }),
        queryClient.invalidateQueries({ queryKey: ["checkin-sessions"] }),
      ]);
    },
  });

  function choose(c: CheckinClient) {
    setSelected(c);
    setDone(null);
    checkIn.reset();
  }

  // The pass that will be charged for the chosen class: same rule as the server (covers the class, ends first).
  const passForClass = session && selected ? passFor(selected.usablePasses, session.classTypeId) : null;
  const pass = passForClass ?? selected?.usablePass ?? selected?.pass ?? null;
  const coversClass = !selected?.usablePass || !session || !!passForClass;
  const canCheckIn = !!selected && !!session && (!!selected.usablePass || selected.trialAvailable) && coversClass && session.booked < session.capacity;
  const needsPass = !!selected && !selected.usablePass && !selected.trialAvailable;
  const errorCode = checkIn.error instanceof ApiError ? checkIn.error.code : null;

  return (
    <>
      <PageHeader title={t("Check-in")} subtitle={t("Find the client, pick the class, confirm. One session is deducted.")} />
      <PageBody>
        {done && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-[#a9cdb6] bg-ok-bg px-4 py-3 text-[#134a2e]" role="status">
            <span className="flex items-center gap-3 text-sm">
              <Check size={18} aria-hidden="true" />
              <span>
                <strong>{done.clientName}</strong> {t("checked in to")} {done.classLabel}.{" "}
                {done.isTrial ? t("Trial lesson — no pass used.") : done.pass ? passLeftLabel(done.pass) + "." : ""}
              </span>
            </span>
            <Button onClick={() => undo.mutate(done.visitId)} disabled={undo.isPending}>
              <Undo2 size={15} aria-hidden="true" /> {t("Undo")}
            </Button>
          </div>
        )}

        <div className="grid items-start gap-[18px] lg:grid-cols-[1fr_1.15fr]">
          {/* Left: search */}
          <Panel title={t("1. Find the client")}>
            <div className="flex flex-col gap-3 p-4">
              <label className="relative block">
                <span className="sr-only">{t("Name or phone")}</span>
                <Search size={17} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
                <input
                  autoFocus
                  className="control !py-3 !pl-10 text-[15px]"
                  placeholder={t("Name or last digits of the phone")}
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </label>
              {query.length < 2 && <span className="text-[13px] text-muted">{t("Type at least 2 characters.")}</span>}
              {results.isFetching && !results.data && <Loading label={t("Searching…")} />}
              {query.length >= 2 && results.data && !results.data.clients.length && (
                <Empty>
                  {t("No client found.")}{" "}
                  <Link className="link" to="/clients/new?trial=1">
                    {t("Add a trial client")}
                  </Link>
                </Empty>
              )}
              {query.length >= 2 && (
                <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                  {results.data?.clients.map((c) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => choose(c)}
                        className={`flex w-full cursor-pointer items-center gap-3 rounded border px-3 py-2.5 text-left ${selected?.id === c.id ? "border-ink bg-saffron-tint" : "border-rule bg-paper hover:bg-hover"}`}
                      >
                        <Avatar name={c.fullName} size={36} />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="text-sm font-semibold">{c.fullName}</span>
                          <span className="text-xs text-muted">
                            {c.phone}
                            {checkedInToday.has(c.id) && t(" · came today")}
                          </span>
                        </span>
                        {c.pass ? <StatusTag status={c.pass.status} /> : c.trialAvailable ? <TrialTag /> : <span className="text-xs text-muted">{t("No pass")}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Panel>

          {/* Right: class + confirm */}
          <Panel title={t("2. Class and confirmation")}>
            <div className="flex flex-col gap-4 p-4">
              <label className="flex flex-col gap-1.5">
                <span className="text-[13px] font-medium">{t("Class today")}</span>
                {sessions.isLoading ? (
                  <Loading />
                ) : list.length ? (
                  <select className="control" value={effectiveSessionId ?? ""} onChange={(e) => setSessionId(Number(e.target.value))}>
                    {list.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.time} · {s.classType} · {s.teacher} · {s.hall} ({s.booked}/{s.capacity}){s.appBookings ? ` · ${t("{n} booked in app", { n: s.appBookings })}` : ""}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Notice kind="info" title={t("There are no classes today.")} />
                )}
              </label>

              {!selected && <Empty>{t("Choose a client on the left.")}</Empty>}

              {selected && (
                <div className="flex flex-col gap-4 rounded border border-rule p-4">
                  <div className="flex items-center gap-3">
                    <Avatar name={selected.fullName} size={48} />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <Link to={`/clients/${selected.id}`} className="link text-base font-semibold">
                        {selected.fullName}
                      </Link>
                      <span className="text-[13px] text-muted">{selected.phone}</span>
                    </div>
                    {pass ? <StatusTag status={pass.status} /> : selected.trialAvailable ? <TrialTag /> : null}
                  </div>

                  {pass ? (
                    <div className="flex flex-col gap-2">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                        <span className="flex flex-col">
                          <strong>{pass.name}</strong>
                          <span className="text-xs text-muted">{pass.classNames.length ? pass.classNames.join(", ") : t("All classes")}</span>
                        </span>
                        <span className="text-muted">
                          {passLeftLabel(pass)}
                          {pass.endsOn && pass.kind === "SESSIONS" && ` · ${t("until {date}", { date: formatDay(pass.endsOn) })}`}
                        </span>
                      </div>
                      <PassMeter pass={pass} size={18} />
                    </div>
                  ) : selected.trialAvailable ? (
                    <Notice kind="info" title={t("Trial lesson")}>
                      {t("This client has no pass yet. The visit will be recorded as a free trial.")}
                    </Notice>
                  ) : null}

                  {checkedInToday.has(selected.id) && <Notice kind="warn" title={t("This client has already been checked in today.")} />}
                  {!coversClass && <Notice kind="warn" title={t("{pass} does not include {class}.", { pass: pass?.name ?? "", class: session?.classType ?? "" })} />}
                  {session && session.booked >= session.capacity && <Notice kind="bad" title={t("This class is full.")} />}
                  {needsPass && (
                    <Notice kind="bad" title={pass?.status === "FROZEN" ? t("The pass is frozen.") : t("No active pass.")}>
                      {t("Sell a new pass to check this client in.")}
                    </Notice>
                  )}
                  {checkIn.error && errorCode !== "NO_ACTIVE_PASS" ? <ErrorNotice error={checkIn.error} /> : null}

                  <div className="flex flex-wrap gap-2.5">
                    {needsPass ? (
                      <Button variant="primary" size="lg" onClick={() => setSelling(true)}>
                        {t("Sell a pass")}
                      </Button>
                    ) : (
                      <Button variant="commit" size="lg" disabled={!canCheckIn || checkIn.isPending} onClick={() => checkIn.mutate()}>
                        <Check size={18} aria-hidden="true" />
                        {checkIn.isPending ? t("Checking in…") : selected.usablePass ? t("Check in · −1 session") : t("Check in (trial)")}
                      </Button>
                    )}
                    <Button size="lg" onClick={() => setSelected(null)}>
                      {t("Cancel")}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </Panel>
        </div>

        <Panel title={t("Checked in today")} action={<ButtonLink to="/clients/new?trial=1"><UserPlus size={15} aria-hidden="true" /> {t("Trial client")}</ButtonLink>}>
          {todayVisits.data?.visits.length ? (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>{t("Time")}</th>
                    <th>{t("Client")}</th>
                    <th>{t("Class")}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {todayVisits.data.visits.map((v) => (
                    <tr key={v.id}>
                      <td>{v.time}</td>
                      <td>
                        <Link className="link" to={`/clients/${v.clientId}`}>
                          {v.client}
                        </Link>{" "}
                        {v.isTrial && <TrialTag />}
                      </td>
                      <td>{v.classType}</td>
                      <td className="num">
                        <button type="button" className="cursor-pointer border-0 bg-transparent text-[13px] text-muted underline hover:text-ink" onClick={() => undo.mutate(v.id)} disabled={undo.isPending}>
                          {t("Undo")}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <Empty>{t("No visits yet today.")}</Empty>
          )}
          {undo.error ? (
            <div className="p-4">
              <ErrorNotice error={undo.error} />
            </div>
          ) : null}
        </Panel>
      </PageBody>

      {selling && selected && (
        <SellPassDialog
          clientId={selected.id}
          clientName={selected.fullName}
          onClose={() => setSelling(false)}
          onSold={(p) => {
            checkIn.reset();
            setSelected({ ...selected, pass: p, usablePass: p.usable ? p : null, usablePasses: p.usable ? [...selected.usablePasses, p] : selected.usablePasses, trialAvailable: false });
          }}
        />
      )}
    </>
  );
}
