import { LANGS } from "./index.ts";
import { useLang } from "./LanguageProvider.tsx";

/** Three small buttons: Рус · Қаз · Eng. */
export function LanguageSwitch({ dark = false }: { dark?: boolean }) {
  const { lang, setLang } = useLang();
  return (
    <div role="group" aria-label="Language / Язык / Тіл" className="flex gap-1">
      {LANGS.map((l) => (
        <button
          key={l.value}
          type="button"
          aria-pressed={lang === l.value}
          onClick={() => setLang(l.value)}
          className={`cursor-pointer rounded border px-2 py-0.5 text-xs font-semibold ${
            lang === l.value ? (dark ? "border-saffron bg-saffron text-ink" : "border-ink bg-ink text-white") : dark ? "border-white/25 bg-transparent text-white/70 hover:text-white" : "border-rule bg-paper text-muted hover:text-ink"
          }`}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}
