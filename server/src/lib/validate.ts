import { z } from "zod";
import { isDay } from "./dates.ts";

/** Reusable validation pieces. */
export const id = z.coerce.number().int().positive();
export const day = z.string().refine(isDay, "Use the format YYYY-MM-DD.");
export const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use the format HH:MM.");
export const money = z.coerce.number().int("Use whole tenge.").min(0, "Cannot be negative.").max(100_000_000);

/** Keeps only digits and a leading +, so "+7 (701) 555-12-34" and "87015551234" are stored the same way. */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 11 && digits.startsWith("8")) return `+7${digits.slice(1)}`;
  if (digits.length === 10) return `+7${digits}`;
  return `+${digits}`;
}

export const phone = z
  .string()
  .trim()
  .refine((v) => v.replace(/\D/g, "").length >= 10, "Enter a full phone number.")
  .transform(normalizePhone);
