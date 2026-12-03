/**
 * Interface languages: English, Russian, Kazakh.
 *
 * Texts are written in English in the code and wrapped in t("…"). The Russian and Kazakh
 * dictionaries (ru.ts, kk.ts) use the English text as the key. A text missing from a dictionary
 * simply shows in English, so nothing breaks when a new text is added.
 * Placeholders: t("Sell for {price}", { price }) — the translation keeps {price}.
 */
import { ru } from "./ru.ts";
import { kk } from "./kk.ts";

export type Lang = "en" | "ru" | "kk";
export const LANGS: { value: Lang; label: string; locale: string }[] = [
  { value: "ru", label: "Рус", locale: "ru-RU" },
  { value: "kk", label: "Қаз", locale: "kk-KZ" },
  { value: "en", label: "Eng", locale: "en-GB" },
];

/** A translation is a string, or for counted words the plural forms (see plural()). */
export type Dict = Record<string, string | string[]>;
const DICTS: Record<Lang, Dict> = { en: {}, ru, kk };
const STORAGE_KEY = "subtrack.lang";

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "en" || saved === "ru" || saved === "kk") return saved;
  } catch {
    // storage can be blocked; fall back to the browser language
  }
  const nav = typeof navigator !== "undefined" ? navigator.language.toLowerCase() : "";
  return nav.startsWith("kk") ? "kk" : nav.startsWith("ru") ? "ru" : "en";
}

let current: Lang = initialLang();

/** Switches the language; LanguageProvider calls this and re-renders the screens. */
export function setCurrentLang(l: Lang) {
  current = l;
  try {
    localStorage.setItem(STORAGE_KEY, l);
  } catch {
    // not saved; the choice still applies until the page reloads
  }
}

export function getLang(): Lang {
  return current;
}
export function getLocale(): string {
  return LANGS.find((l) => l.value === current)!.locale;
}

function fill(text: string, vars?: Record<string, string | number>) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** Translates an English text into the current language. */
export function t(text: string, vars?: Record<string, string | number>): string {
  const found = DICTS[current][text];
  return fill(typeof found === "string" ? found : text, vars);
}

/**
 * A count with the right word form: plural(3, "{n} day", "{n} days") → "3 дня" in Russian.
 * The dictionary keeps the forms under the English plural text, in Intl.PluralRules order
 * (Russian: one, few, many; Kazakh: one form for all).
 */
export function plural(n: number, one: string, other: string): string {
  const forms = DICTS[current][other];
  if (Array.isArray(forms)) {
    const rule = new Intl.PluralRules(getLocale()).select(n);
    const idx = { one: 0, few: 1, many: 2, other: 2, zero: 2, two: 1 }[rule] ?? 0;
    return fill(forms[Math.min(idx, forms.length - 1)], { n });
  }
  return fill(n === 1 ? one : other, { n });
}

/** A label map ({ ACTIVE: "Active" }) that is translated every time a value is read. */
export function translated<T extends Record<string, string>>(labels: T): T {
  return new Proxy(labels, { get: (target, key) => (typeof key === "string" && key in target ? t(target[key as keyof T]) : undefined) }) as T;
}

