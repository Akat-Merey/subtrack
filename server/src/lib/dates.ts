import { config } from "../config.ts";

/**
 * Days are handled as "YYYY-MM-DD" strings in the studio's time zone.
 * Strings in this format compare correctly with < and >, which keeps the rules simple.
 */
export type Day = string;

const DAY_MS = 24 * 60 * 60 * 1000;

function parts(date: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  return { year: +p.year, month: +p.month, day: +p.day, hour: +p.hour, minute: +p.minute, second: +p.second };
}

/** The studio-local day of a moment in time. */
export function dayOf(date: Date, timeZone = config.timeZone): Day {
  const p = parts(date, timeZone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Studio-local time of day, "HH:MM". */
export function timeOf(date: Date, timeZone = config.timeZone): string {
  const p = parts(date, timeZone);
  return `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

export function today(now = new Date()): Day {
  return dayOf(now);
}

export function addDays(day: Day, n: number): Day {
  return new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: Day, b: Day): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
}

/** A DATE column (stored as UTC midnight) to a Day string. */
export function fromDbDate(date: Date | null): Day | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

/** A Day string to the value Prisma expects for a DATE column. */
export function toDbDate(day: Day): Date {
  return new Date(`${day}T00:00:00Z`);
}

/** Converts a studio-local day and time ("19:00") to an exact moment in time. */
export function zonedToUtc(day: Day, time: string, timeZone = config.timeZone): Date {
  const [y, m, d] = day.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const asIfUtc = Date.UTC(y, m - 1, d, hh, mm);
  // How far the time zone is from UTC at that moment
  const p = parts(new Date(asIfUtc), timeZone);
  const offset = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - asIfUtc;
  return new Date(asIfUtc - offset);
}

/** Start of a studio-local day as an exact moment. */
export function startOfDay(day: Day): Date {
  return zonedToUtc(day, "00:00");
}

export function startOfMonth(day: Day): Day {
  return `${day.slice(0, 8)}01`;
}

export function endOfMonth(day: Day): Day {
  const [y, m] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** Monday of the week that contains the day. */
export function startOfWeek(day: Day): Day {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(day, weekday === 0 ? -6 : 1 - weekday);
}

export const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));

const RU_MONTHS = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];

/** "2026-12-05" → "5 декабря", for messages to clients. */
export function formatDayRu(day: Day): string {
  return `${Number(day.slice(8, 10))} ${RU_MONTHS[Number(day.slice(5, 7)) - 1]}`;
}
