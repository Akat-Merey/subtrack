import type { Pass, PassStatus, PayRule, Role } from "../api/types.ts";

export const STUDIO_TIME_ZONE = "Asia/Almaty";

const money = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });

/** 28000 -> "28 000 ₸" */
export function formatMoney(value: number): string {
  return `${money.format(value)} ₸`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "2026-10-15" -> "15 Oct" (or "Thu 15 Oct" with the weekday) */
export function formatDay(day: string | null, withWeekday = false): string {
  if (!day) return "—";
  const [y, m, d] = day.split("-").map(Number);
  const text = `${d} ${MONTHS[m - 1]}`;
  if (!withWeekday) return text;
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday} ${text}`;
}

export function formatLongDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
  return `${weekday}, ${d} ${MONTHS_LONG[m - 1]}`;
}

export function monthName(day: string): string {
  const [y, m] = day.split("-").map(Number);
  return `${MONTHS_LONG[m - 1]} ${y}`;
}

/** Today in the studio's time zone, as "YYYY-MM-DD". */
export function todayInStudio(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: STUDIO_TIME_ZONE }).format(now);
}

/** Current studio time as minutes since midnight. */
export function minutesNowInStudio(now = new Date()): number {
  const t = new Intl.DateTimeFormat("en-GB", { timeZone: STUDIO_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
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

export const STATUS_LABEL: Record<PassStatus, string> = {
  NOT_STARTED: "Not started",
  ACTIVE: "Active",
  ENDING_SOON: "Ending soon",
  FROZEN: "Frozen",
  EXPIRED: "Expired",
};

export const ROLE_LABEL: Record<Role, string> = { OWNER: "Owner", ADMIN: "Administrator", TEACHER: "Teacher" };

export const PAY_RULE_LABEL: Record<PayRule, string> = { PER_STUDENT: "Per student", PER_CLASS: "Per class" };

export const PAYMENT_LABEL = { CASH: "Cash", CARD: "Card (recorded only)", TRANSFER: "Bank transfer" } as const;

/** "1 of 8 left", "Until 24 Oct" or "Starts on first visit". */
export function passLeftLabel(pass: Pass): string {
  if (pass.kind === "SESSIONS") return `${pass.sessionsLeft ?? 0} of ${pass.sessionsTotal ?? 0} left`;
  if (!pass.endsOn) return "Starts on first visit";
  return `Until ${formatDay(pass.endsOn)}`;
}

/** Share of an unlimited pass period already used, 0–100. */
export function periodUsedPercent(pass: Pass, today = todayInStudio()): number {
  if (!pass.startsOn || !pass.endsOn) return 0;
  const total = daysBetween(pass.startsOn, pass.endsOn) + 1;
  const used = daysBetween(pass.startsOn, today) + 1;
  return Math.max(0, Math.min(100, Math.round((used / total) * 100)));
}

export const SOURCE_LABEL: Record<string, string> = {
  INSTAGRAM: "Instagram",
  FRIEND: "Friend",
  WALK_IN: "Walked in",
  WEBSITE: "Website",
  OTHER: "Other",
  TELEGRAM: "Telegram",
  WHATSAPP: "WhatsApp",
  UNKNOWN: "Not recorded",
};

export const CHANNEL_LABEL = { TELEGRAM: "Telegram", WHATSAPP: "WhatsApp", INSTAGRAM: "Instagram" } as const;

export const LEAD_LABEL = {
  NEW: "New",
  IN_PROGRESS: "In progress",
  TRIAL_BOOKED: "Trial booked",
  WON: "Bought a pass",
  LOST: "Lost",
} as const;

/** "14:05" for today, "11 Nov" for earlier days, in studio time. */
export function formatWhen(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const day = todayInStudio(d);
  if (day === todayInStudio(now)) {
    return new Intl.DateTimeFormat("en-GB", { timeZone: STUDIO_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  }
  return formatDay(day);
}
