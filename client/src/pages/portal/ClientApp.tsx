import { useEffect, useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CalendarDays, Check, CreditCard, Home, LogOut, QrCode, Snowflake } from "lucide-react";
import { api, ApiError } from "../../api/client.ts";
import type { Pass } from "../../api/types.ts";
import { Button, Dialog, ErrorNotice, Field, Loading, Notice } from "../../components/ui.tsx";
import { PunchStrip, StatusTag, TimeTrack } from "../../components/PassMeter.tsx";
import { LanguageSwitch } from "../../i18n/LanguageSwitch.tsx";
import { plural, t } from "../../i18n/index.ts";
import { formatDay, formatLongDay, formatMoney, periodUsedPercent, todayInStudio } from "../../lib/format.ts";

/**
 * The client app: what a studio's client sees on their phone.
 * Opened with a personal link /my/<token> that the front desk sends; the token is kept on the phone,
 * so the app added to the home screen opens at /my and finds it again.
 */

const TOKEN_KEY = "subtrack.portal";

interface PortalClass {
  sessionId: number;
  day: string;
  time: string;
  endTime: string;
  classType: string;
  teacher: string;
  hall: string;
}

interface Offer {
  id: number;
  name: string;
  price: number;
  kind: "SESSIONS" | "UNLIMITED";
  sessions: number | null;
  validDays: number;
  classNames: string[];
}

type NoticeKind = "PASS_ENDING" | "PASS_EXPIRED" | "PAY_PENDING" | "PAY_DONE" | "PAY_DECLINED" | "CLASS_SOON";

interface Overview {
  client: { firstName: string; fullName: string };
  today: string;
  currentPass: Pass | null;
  passes: Pass[];
  visits: (PortalClass & { id: number; isTrial: boolean })[];
  bookings: PortalClass[];
  notices: { id: string; kind: NoticeKind; at: string; params: Record<string, string | number | null> }[];
  payments: { id: number; passType: string; amount: number; status: "PENDING" | "DONE" | "DECLINED"; createdAt: string }[];
  kaspiQr: string | null;
  offers: Offer[];
}

interface Schedule {
  days: number;
  classes: (PortalClass & { capacity: number; placesLeft: number; booked: boolean; block: "STARTED" | "FULL" | "NO_PASS" | null; passName: string | null })[];
}

type Tab = "home" | "schedule" | "news";

function saveToken(token: string) {
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // private mode: the link still works, it is just not remembered
  }
}

/** /my without a token: the app opened from the home screen. */
function savedToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function ClientAppStart() {
  const token = savedToken();
  return <Navigate to={token ? `/my/${token}` : "/my/login"} replace />;
}

function forgetToken() {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    // nothing stored
  }
}

/** Login for clients: phone number + the 6-digit code from the studio. */
export function ClientAppLogin() {
  const navigate = useNavigate();
  const [phone, setPhone] = useState("");
  const [pin, setPin] = useState("");
  const demo = useQuery({ queryKey: ["portal-demo"], queryFn: () => api<{ demo: { phone: string; pin: string } | null }>("/portal/demo") });
  const login = useMutation({
    mutationFn: () => api<{ token: string }>("/portal/login", { method: "POST", body: { phone, pin } }),
    onSuccess: ({ token }) => {
      saveToken(token);
      navigate(`/my/${token}`, { replace: true });
    },
  });

  return (
    <Shell
      header={
        <div className="flex items-center justify-between gap-3">
          <p className="m-0 text-lg font-semibold">SubTrack</p>
          <LanguageSwitch dark />
        </div>
      }
    >
      <form
        className="flex flex-col gap-4 rounded-lg border border-rule bg-paper p-5"
        onSubmit={(e) => {
          e.preventDefault();
          login.mutate();
        }}
      >
        <div className="flex flex-col gap-1">
          <h1 className="m-0 font-display text-2xl font-medium">{t("Your studio app")}</h1>
          <p className="m-0 text-sm text-muted">{t("Log in with your phone number and the 6-digit code from the studio.")}</p>
        </div>
        <ErrorNotice error={login.error} />
        <Field label={t("Phone")}>
          {(id) => <input id={id} type="tel" inputMode="tel" autoComplete="tel" className="control" placeholder="+7 701 000 00 00" value={phone} onChange={(e) => setPhone(e.target.value)} />}
        </Field>
        <Field label={t("Code")}>
          {(id) => (
            <input
              id={id}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              className="control tracking-[0.3em]"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
            />
          )}
        </Field>
        <Button type="submit" variant="primary" size="lg" full disabled={login.isPending || !phone || pin.length !== 6}>
          {login.isPending ? t("Logging in…") : t("Log in")}
        </Button>
        <p className="m-0 text-xs text-muted">{t("No code yet? Ask the front desk; they will send you a personal link and a code.")}</p>
        {demo.data?.demo && (
          <div className="flex flex-col gap-2 rounded border border-rule bg-chalk p-3 text-[13px]">
            <strong>{t("Demo account")}</strong>
            <button
              type="button"
              className="w-fit cursor-pointer rounded border border-field bg-paper px-2.5 py-1.5 text-[13px] hover:bg-hover"
              onClick={() => {
                setPhone(demo.data!.demo!.phone);
                setPin(demo.data!.demo!.pin);
              }}
            >
              {t("Client")}
            </button>
          </div>
        )}
      </form>
      <Link to="/login" className="text-center text-sm text-muted">
        {t("Studio staff? Log in here")}
      </Link>
    </Shell>
  );
}

export function ClientApp() {
  const { token = "" } = useParams();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>("home");
  const overview = useQuery({ queryKey: ["portal", token], queryFn: () => api<Overview>(`/portal/${token}`) });

  useEffect(() => {
    if (overview.data) saveToken(token);
  }, [overview.data, token]);

  useEffect(() => {
    // the service worker makes the app installable on Android; not used while developing
    if (import.meta.env.PROD && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  if (overview.isLoading) return <Shell><Loading /></Shell>;
  if (overview.error || !overview.data) {
    const invalid = overview.error instanceof ApiError && overview.error.code === "INVALID_LINK";
    return (
      <Shell>
        <div className="p-5">
          {invalid ? <Notice kind="warn" title={t("This link does not work")}>{t("Ask the studio to send you a new link.")}</Notice> : <ErrorNotice error={overview.error} />}
          <div className="mt-4">
            <Button
              variant="primary"
              full
              onClick={() => {
                forgetToken();
                navigate("/my/login");
              }}
            >
              {t("Log in with phone and code")}
            </Button>
          </div>
        </div>
      </Shell>
    );
  }
  const data = overview.data;
  const unread = data.notices.filter((n) => n.kind !== "PAY_DONE").length;

  return (
    <Shell
      header={
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="m-0 text-xs text-white/60">SubTrack</p>
            <p className="m-0 text-lg font-semibold">{t("Hi, {name}!", { name: data.client.firstName })}</p>
          </div>
          <div className="flex items-center gap-2">
            <LanguageSwitch dark />
            <button
              type="button"
              aria-label={t("Log out")}
              title={t("Log out")}
              onClick={() => {
                forgetToken();
                navigate("/my/login", { replace: true });
              }}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded border border-white/25 bg-transparent text-white/70 hover:text-white"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      }
      nav={
        <nav aria-label={t("Client app")} className="grid grid-cols-3 border-t border-rule bg-paper">
          <TabButton active={tab === "home"} onClick={() => setTab("home")} icon={<Home size={20} />} label={t("My pass")} />
          <TabButton active={tab === "schedule"} onClick={() => setTab("schedule")} icon={<CalendarDays size={20} />} label={t("Schedule")} />
          <TabButton active={tab === "news"} onClick={() => setTab("news")} icon={<Bell size={20} />} label={t("Notifications")} badge={unread} />
        </nav>
      }
    >
      {tab === "home" && <HomeTab token={token} data={data} onSchedule={() => setTab("schedule")} />}
      {tab === "schedule" && <ScheduleTab token={token} />}
      {tab === "news" && <NewsTab data={data} />}
    </Shell>
  );
}

function Shell({ header, nav, children }: { header?: ReactNode; nav?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-[100dvh] justify-center bg-chalk">
      <div className="flex w-full max-w-[480px] flex-col bg-chalk">
        <header className="bg-ink px-5 pt-[max(16px,env(safe-area-inset-top))] pb-4 text-white">{header ?? <p className="m-0 font-semibold">SubTrack</p>}</header>
        <main className="flex flex-1 flex-col gap-4 px-4 py-4 pb-24">{children}</main>
        {nav && <div className="fixed inset-x-0 bottom-0 flex justify-center pb-[env(safe-area-inset-bottom)]"><div className="w-full max-w-[480px]">{nav}</div></div>}
      </div>
    </div>
  );
}

function TabButton({ active, onClick, icon, label, badge = 0 }: { active: boolean; onClick: () => void; icon: ReactNode; label: string; badge?: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`relative flex cursor-pointer flex-col items-center gap-0.5 border-0 bg-transparent py-2.5 text-[11px] font-semibold ${active ? "text-ink" : "text-muted"}`}
    >
      {icon}
      {label}
      {badge > 0 && <span className="absolute top-1.5 left-[calc(50%+6px)] min-w-4 rounded-full bg-saffron px-1 text-[10px] leading-4 text-ink">{badge}</span>}
      {active && <span className="absolute top-0 h-0.5 w-10 bg-saffron" />}
    </button>
  );
}

function Card({ title, children, action }: { title?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="rounded-lg border border-rule bg-paper p-4">
      {(title || action) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="m-0 text-sm font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

function PassCard({ pass }: { pass: Pass }) {
  const frozen = pass.status === "FROZEN";
  const today = todayInStudio();
  const freeze = frozen ? pass.freezes.find((f) => f.startsOn <= today && today <= f.endsOn) : undefined;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="m-0 text-lg font-semibold">{pass.name}</p>
          <p className="m-0 text-xs text-muted">{pass.classNames.length ? pass.classNames.join(", ") : t("All classes")}</p>
        </div>
        <StatusTag status={pass.status} />
      </div>
      {pass.kind === "SESSIONS" && pass.sessionsTotal !== null ? (
        <div className="flex flex-col gap-1.5">
          <p className="m-0 text-3xl font-bold">
            {pass.sessionsLeft ?? 0}
            <span className="text-base font-medium text-muted"> / {pass.sessionsTotal} {t("left")}</span>
          </p>
          <PunchStrip total={pass.sessionsTotal} used={pass.sessionsUsed} size={pass.sessionsTotal > 12 ? 14 : 18} gap={4} />
        </div>
      ) : (
        <div className="flex flex-col gap-1.5">
          <p className="m-0 text-xl font-bold">{t("Unlimited")}</p>
          <TimeTrack percent={periodUsedPercent(pass)} width={240} warn={pass.status === "ENDING_SOON"} />
        </div>
      )}
      <p className="m-0 text-sm text-muted">
        {pass.endsOn ? t("Valid until {date}", { date: formatDay(pass.endsOn) }) : t("Starts on your first visit")}
        {pass.daysLeft !== null && pass.daysLeft >= 0 && pass.endsOn ? ` · ${plural(pass.daysLeft, "{n} day left", "{n} days left")}` : ""}
      </p>
      {frozen && (
        <p className="m-0 flex items-center gap-1.5 rounded bg-ice-bg px-3 py-2 text-sm text-ice">
          <Snowflake size={16} aria-hidden="true" />
          {freeze ? t("Frozen: {from} – {to}", { from: formatDay(freeze.startsOn), to: formatDay(freeze.endsOn) }) : t("Frozen")}
        </p>
      )}
    </div>
  );
}

function ClassRow({ c, right }: { c: PortalClass; right?: ReactNode }) {
  return (
    <li className="flex items-center gap-3 border-b border-rule-2 py-2.5 last:border-0">
      <div className="w-14 shrink-0">
        <p className="m-0 font-semibold">{c.time}</p>
        <p className="m-0 text-xs text-muted">{c.endTime}</p>
      </div>
      <div className="min-w-0 flex-1">
        <p className="m-0 font-semibold">{c.classType}</p>
        <p className="m-0 truncate text-xs text-muted">
          {c.teacher} · {c.hall}
        </p>
      </div>
      {right}
    </li>
  );
}

function useCancel(token: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: number) => api(`/portal/${token}/bookings/${sessionId}`, { method: "DELETE" }),
    onSuccess: () => Promise.all([queryClient.invalidateQueries({ queryKey: ["portal", token] }), queryClient.invalidateQueries({ queryKey: ["portal-schedule", token] })]),
  });
}

function HomeTab({ token, data, onSchedule }: { token: string; data: Overview; onSchedule: () => void }) {
  const [paying, setPaying] = useState(false);
  const cancel = useCancel(token);
  const pending = data.payments.find((p) => p.status === "PENDING");
  const pass = data.currentPass;
  const needsRenewal = !pass || pass.status === "ENDING_SOON" || pass.status === "EXPIRED";

  return (
    <>
      <Card>
        {pass ? <PassCard pass={pass} /> : <p className="m-0 text-muted">{t("You have no pass yet.")}</p>}
        <div className="mt-4">
          {pending ? (
            <Notice kind="info" title={t("Payment is being checked")}>
              {t("{pass}, {amount}. The studio will confirm it soon.", { pass: pending.passType, amount: formatMoney(pending.amount) })}
            </Notice>
          ) : (
            <Button variant={needsRenewal ? "commit" : "secondary"} full size="lg" onClick={() => setPaying(true)}>
              <CreditCard size={18} aria-hidden="true" /> {pass ? t("Renew with Kaspi") : t("Buy a pass with Kaspi")}
            </Button>
          )}
        </div>
      </Card>

      <Card title={t("My bookings")} action={<button type="button" onClick={onSchedule} className="cursor-pointer border-0 bg-transparent text-sm font-semibold text-ink underline">{t("Book a class")}</button>}>
        {data.bookings.length === 0 ? (
          <p className="m-0 text-sm text-muted">{t("No bookings yet.")}</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {data.bookings.map((b) => (
              <ClassRow
                key={b.sessionId}
                c={b}
                right={
                  <div className="flex flex-col items-end gap-1">
                    <span className="text-xs font-semibold">{formatDay(b.day, true)}</span>
                    <button type="button" disabled={cancel.isPending} onClick={() => cancel.mutate(b.sessionId)} className="cursor-pointer border-0 bg-transparent p-0 text-xs text-bad underline">
                      {t("Cancel")}
                    </button>
                  </div>
                }
              />
            ))}
          </ul>
        )}
        <ErrorNotice error={cancel.error} />
      </Card>

      <Card title={t("Recent visits")}>
        {data.visits.length === 0 ? (
          <p className="m-0 text-sm text-muted">{t("No visits yet.")}</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {data.visits.slice(0, 5).map((v) => (
              <ClassRow key={v.id} c={v} right={<span className="text-xs text-muted">{formatDay(v.day)}</span>} />
            ))}
          </ul>
        )}
      </Card>

      {paying && <PayDialog token={token} data={data} onClose={() => setPaying(false)} />}
    </>
  );
}

function PayDialog({ token, data, onClose }: { token: string; data: Overview; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [offerId, setOfferId] = useState<number | null>(data.offers.find((o) => o.name === data.currentPass?.name)?.id ?? data.offers[0]?.id ?? null);
  const offer = data.offers.find((o) => o.id === offerId);
  const pay = useMutation({
    mutationFn: () => api(`/portal/${token}/payments`, { method: "POST", body: { passTypeId: offerId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["portal", token] }),
  });

  return (
    <Dialog title={t("Renew with Kaspi")} onClose={onClose} width={440}>
      {pay.isSuccess ? (
        <>
          <Notice kind="good" title={t("Thank you!")}>
            {t("The studio will check the payment and add the pass to your account.")}
          </Notice>
          <Button variant="primary" full onClick={onClose}>
            {t("Close")}
          </Button>
        </>
      ) : !data.kaspiQr ? (
        <Notice kind="info" title={t("Kaspi is not set up yet")}>{t("Please pay at the front desk.")}</Notice>
      ) : (
        <>
          <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
            <legend className="mb-2 text-sm font-semibold">{t("1. Choose a pass")}</legend>
            {data.offers.map((o) => (
              <label key={o.id} className={`flex cursor-pointer items-center gap-3 rounded border px-3 py-2.5 ${o.id === offerId ? "border-ink bg-hover" : "border-rule"}`}>
                <input type="radio" name="offer" checked={o.id === offerId} onChange={() => setOfferId(o.id)} />
                <span className="flex-1">
                  <span className="block font-semibold">{o.name}</span>
                  <span className="block text-xs text-muted">
                    {o.kind === "SESSIONS" ? plural(o.sessions ?? 0, "{n} session", "{n} sessions") : t("Unlimited")} · {plural(o.validDays, "{n} day", "{n} days")} · {o.classNames.length ? o.classNames.join(", ") : t("All classes")}
                  </span>
                </span>
                <span className="font-semibold">{formatMoney(o.price)}</span>
              </label>
            ))}
          </fieldset>
          {offer && (
            <div className="flex flex-col items-center gap-2 rounded border border-rule p-4 text-center">
              <p className="m-0 text-sm font-semibold">{t("2. Scan in the Kaspi app and pay {amount}", { amount: formatMoney(offer.price) })}</p>
              <img src={data.kaspiQr} alt={t("Studio Kaspi QR")} className="h-48 w-48 object-contain" />
              <p className="m-0 flex items-center gap-1 text-xs text-muted">
                <QrCode size={14} aria-hidden="true" /> {t("3. Then press the button below")}
              </p>
            </div>
          )}
          <ErrorNotice error={pay.error} />
          <Button variant="commit" full size="lg" disabled={!offer || pay.isPending} onClick={() => pay.mutate()}>
            <Check size={18} aria-hidden="true" /> {t("I paid")}
          </Button>
        </>
      )}
    </Dialog>
  );
}

function ScheduleTab({ token }: { token: string }) {
  const queryClient = useQueryClient();
  const schedule = useQuery({ queryKey: ["portal-schedule", token], queryFn: () => api<Schedule>(`/portal/${token}/schedule`) });
  const refresh = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["portal", token] }), queryClient.invalidateQueries({ queryKey: ["portal-schedule", token] })]);
  const book = useMutation({ mutationFn: (sessionId: number) => api(`/portal/${token}/bookings`, { method: "POST", body: { sessionId } }), onSuccess: refresh });
  const cancel = useCancel(token);

  if (schedule.isLoading) return <Loading />;
  if (schedule.error || !schedule.data) return <ErrorNotice error={schedule.error} />;
  const byDay = new Map<string, Schedule["classes"]>();
  for (const c of schedule.data.classes) byDay.set(c.day, [...(byDay.get(c.day) ?? []), c]);
  const busy = book.isPending || cancel.isPending;

  return (
    <>
      <ErrorNotice error={book.error ?? cancel.error} />
      {[...byDay.entries()].map(([day, classes]) => (
        <Card key={day} title={formatLongDay(day)}>
          <ul className="m-0 list-none p-0">
            {classes.map((c) => (
              <ClassRow
                key={c.sessionId}
                c={c}
                right={
                  c.booked ? (
                    <div className="flex flex-col items-end gap-1">
                      <span className="flex items-center gap-1 text-xs font-semibold text-ok">
                        <Check size={14} aria-hidden="true" /> {t("Booked")}
                      </span>
                      {c.block !== "STARTED" && (
                        <button type="button" disabled={busy} onClick={() => cancel.mutate(c.sessionId)} className="cursor-pointer border-0 bg-transparent p-0 text-xs text-bad underline">
                          {t("Cancel")}
                        </button>
                      )}
                    </div>
                  ) : c.block ? (
                    <span className="max-w-24 text-right text-xs text-muted">{c.block === "FULL" ? t("Full") : c.block === "NO_PASS" ? t("No pass") : t("Started")}</span>
                  ) : (
                    <div className="flex flex-col items-end gap-1">
                      <Button variant="primary" disabled={busy} onClick={() => book.mutate(c.sessionId)}>
                        {t("Book")}
                      </Button>
                      <span className="text-[11px] text-muted">{plural(c.placesLeft, "{n} place left", "{n} places left")}</span>
                    </div>
                  )
                }
              />
            ))}
          </ul>
        </Card>
      ))}
      {byDay.size === 0 && <p className="text-center text-muted">{t("No classes in the next two weeks.")}</p>}
    </>
  );
}

function noticeText(n: Overview["notices"][number]): { title: string; body: string } {
  const p = n.params;
  switch (n.kind) {
    case "PASS_ENDING":
      return {
        title: t("Your pass ends soon"),
        body:
          p.sessionsLeft !== null && p.sessionsLeft !== undefined
            ? t("{name}: {left}. Renew it so you don't miss classes.", { name: String(p.name), left: plural(Number(p.sessionsLeft), "{n} session left", "{n} sessions left") })
            : t("{name}. Renew it so you don't miss classes.", { name: String(p.name) }),
      };
    case "PASS_EXPIRED":
      return { title: t("Your pass has ended"), body: t("{name}. Renew it in the app with Kaspi.", { name: String(p.name) }) };
    case "PAY_PENDING":
      return { title: t("Payment is being checked"), body: t("{pass}, {amount}. The studio will confirm it soon.", { pass: String(p.name), amount: formatMoney(Number(p.amount)) }) };
    case "PAY_DONE":
      return { title: t("Payment confirmed"), body: t("{name} is added to your account.", { name: String(p.name) }) };
    case "PAY_DECLINED":
      return { title: t("Payment not found"), body: t("The studio could not find your payment for {name}. Please contact the front desk.", { name: String(p.name) }) };
    case "CLASS_SOON":
      return { title: t("Class soon"), body: `${p.classType} · ${formatDay(String(p.day), true)}, ${p.time}` };
  }
}

function NewsTab({ data }: { data: Overview }) {
  if (data.notices.length === 0) return <p className="text-center text-muted">{t("No notifications.")}</p>;
  return (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {data.notices.map((n) => {
        const { title, body } = noticeText(n);
        const warn = n.kind === "PASS_EXPIRED" || n.kind === "PAY_DECLINED";
        return (
          <li key={n.id} className={`rounded-lg border bg-paper p-4 ${warn ? "border-l-4 border-rule border-l-bad" : n.kind === "PASS_ENDING" ? "border-l-4 border-rule border-l-saffron" : "border-rule"}`}>
            <p className="m-0 font-semibold">{title}</p>
            <p className="m-0 mt-1 text-sm text-muted">{body}</p>
            {n.kind !== "CLASS_SOON" && <p className="m-0 mt-1 text-xs text-muted">{formatDay(n.at.slice(0, 10))}</p>}
          </li>
        );
      })}
    </ul>
  );
}
