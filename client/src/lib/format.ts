import type { AttentionItem, Pass, PassStatus, PayRule, Role } from "../api/types.ts";
import { getLang, getLocale, plural, t, translated } from "../i18n/index.ts";

export const STUDIO_TIME_ZONE = "Asia/Almaty";

const money = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });

/** 28000 -> "28 000 ₸" */
export function formatMoney(value: number): string {
  return `${money.format(value)} ₸`;
}

// Dates are written in the interface language (English, Russian or Kazakh).
const asDate = (day: string) => new Date(`${day}T00:00:00Z`);
const KK_MONTHS = ["қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан"];
const KK_MONTHS_SHORT = ["қаң.", "ақп.", "нау.", "сәу.", "мам.", "мау.", "шіл.", "там.", "қыр.", "қаз.", "қар.", "жел."];
const KK_WEEKDAYS = ["жексенбі", "дүйсенбі", "сейсенбі", "сәрсенбі", "бейсенбі", "жұма", "сенбі"];
const KK_WEEKDAYS_SHORT = ["Жс", "Дс", "Сс", "Ср", "Бс", "Жм", "Сб"];

/**
 * Date formatter in the interface language. Browsers often lack Kazakh date names,
 * so Kazakh is written from our own lists.
 */
const fmt = (opts: Intl.DateTimeFormatOptions) => {
  if (getLang() !== "kk") return new Intl.DateTimeFormat(getLocale(), { timeZone: "UTC", ...opts });
  return {
    format: (d: Date) => {
      if (opts.weekday) return (opts.weekday === "long" ? KK_WEEKDAYS : KK_WEEKDAYS_SHORT)[d.getUTCDay()];
      if (opts.day) return `${d.getUTCDate()} ${(opts.month === "long" ? KK_MONTHS : KK_MONTHS_SHORT)[d.getUTCMonth()]}`;
      return KK_MONTHS[d.getUTCMonth()];
    },
  };
};
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "2026-10-15" -> "15 Oct" (or "Thu 15 Oct" with the weekday); "15 окт." in Russian */
export function formatDay(day: string | null, withWeekday = false): string {
  if (!day) return "—";
  const text = fmt({ day: "numeric", month: "short" }).format(asDate(day));
  if (!withWeekday) return text;
  return `${capital(fmt({ weekday: "short" }).format(asDate(day)))} ${text}`;
}

export function formatLongDay(day: string): string {
  const d = asDate(day);
  return `${capital(fmt({ weekday: "long" }).format(d))}, ${fmt({ day: "numeric", month: "long" }).format(d)}`;
}

/** "November 2026" / "Ноябрь 2026" */
export function monthName(day: string): string {
  const d = asDate(day);
  return `${capital(fmt({ month: "long" }).format(d).replace(/\.$/, ""))} ${d.getUTCFullYear()}`;
}

/** Short weekday names Monday first, in the interface language. */
export function weekdayNames(): string[] {
  // 2026-11-23 is a Monday
  return Array.from({ length: 7 }, (_, i) => capital(fmt({ weekday: "short" }).format(asDate(`2026-11-${23 + i}`))));
}

/** Today in the studio's time zone, as "YYYY-MM-DD". */
export function todayInStudio(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: STUDIO_TIME_ZONE }).format(now);
}

/** Current studio time as minutes since midnight. */
export function minutesNowInStudio(now = new Date()): number {
  const t = new Intl.DateTimeFormat(getLocale(), { timeZone: STUDIO_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export function monthRange(day: string): { from: string; to: string } {
  const [y, m] = day.split("-").map(Number);
  const from = `${y}-${String(m).padStart(2, "0")}-01`;
  const to = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return { from, to };
}

export function shiftMonth(day: string, n: number): string {
  const [y, m] = day.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 10);
}

export const STATUS_LABEL: Record<PassStatus, string> = translated({
  NOT_STARTED: "Not started",
  ACTIVE: "Active",
  ENDING_SOON: "Ending soon",
  FROZEN: "Frozen",
  EXPIRED: "Expired",
});

export const ROLE_LABEL: Record<Role, string> = translated({ OWNER: "Owner", ADMIN: "Administrator", TEACHER: "Teacher" });

export const PAY_RULE_LABEL: Record<PayRule, string> = translated({ PER_STUDENT: "Per student", PER_CLASS: "Per class" });

export const PAYMENT_LABEL = translated({ CASH: "Cash", CARD: "Card (recorded only)", KASPI: "Kaspi QR", TRANSFER: "Bank transfer" });

/** "1 of 8 left", "Until 24 Oct" or "Starts on first visit". */
export function passLeftLabel(pass: Pass): string {
  if (pass.kind === "SESSIONS") return t("{left} of {total} left", { left: pass.sessionsLeft ?? 0, total: pass.sessionsTotal ?? 0 });
  if (!pass.endsOn) return t("Starts on first visit");
  return t("Until {date}", { date: formatDay(pass.endsOn) });
}

/** Share of an unlimited pass period already used, 0–100. */
export function periodUsedPercent(pass: Pass, today = todayInStudio()): number {
  if (!pass.startsOn || !pass.endsOn) return 0;
  const total = daysBetween(pass.startsOn, pass.endsOn) + 1;
  const used = daysBetween(pass.startsOn, today) + 1;
  return Math.max(0, Math.min(100, Math.round((used / total) * 100)));
}

export const SOURCE_LABEL: Record<string, string> = translated({
  INSTAGRAM: "Instagram",
  FRIEND: "Friend",
  WALK_IN: "Walked in",
  WEBSITE: "Website",
  OTHER: "Other",
  TELEGRAM: "Telegram",
  WHATSAPP: "WhatsApp",
  UNKNOWN: "Not recorded",
});

export const CHANNEL_LABEL = { TELEGRAM: "Telegram", WHATSAPP: "WhatsApp", INSTAGRAM: "Instagram" } as const;

export const LEAD_LABEL = translated({
  NEW: "New",
  IN_PROGRESS: "In progress",
  TRIAL_BOOKED: "Trial booked",
  WON: "Bought a pass",
  LOST: "Lost",
});

/** "14:05" for today, "11 Nov" for earlier days, in studio time. */
export function formatWhen(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const day = todayInStudio(d);
  if (day === todayInStudio(now)) {
    return new Intl.DateTimeFormat("en-GB", { timeZone: STUDIO_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  }
  return formatDay(day);
}

/** Why a client needs a call, in the interface language: "1 session left", "pass ends in 2 days"… */
export function attentionText(it: Pick<AttentionItem, "kind" | "sessionsLeft" | "daysLeft">): string {
  if (it.kind === "EXPIRED") return t("Pass expired, not renewed");
  if (it.kind === "TRIAL") return t("Came for a trial, no pass yet");
  if (it.sessionsLeft !== null && it.sessionsLeft <= 1) return plural(it.sessionsLeft, "{n} session left", "{n} sessions left");
  if (it.daysLeft === 0) return t("Pass ends today");
  return t("Pass ends in {days}", { days: plural(it.daysLeft ?? 0, "{n} day", "{n} days") });
}
