import { useEffect, useId, useRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { X } from "lucide-react";
import { ApiError } from "../api/client.ts";
import { t } from "../i18n/index.ts";

// ---------------------------------------------------------------- buttons

type Variant = "primary" | "secondary" | "commit" | "danger";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-ink text-white border-ink hover:bg-ink-2",
  secondary: "bg-paper text-ink border-field hover:bg-hover",
  // "commit" is saffron and reserved for the most frequent action: confirming a visit
  commit: "bg-saffron text-ink border-saffron-edge hover:brightness-95",
  danger: "bg-paper text-bad border-[#d9a39e] hover:bg-bad-bg",
};

function buttonClass(variant: Variant, size: "md" | "lg", full?: boolean) {
  return [
    "inline-flex items-center justify-center gap-2 rounded border font-semibold whitespace-nowrap transition-colors",
    "disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer",
    size === "lg" ? "px-5 py-3 text-[15px]" : "px-4 py-2 text-sm",
    full ? "w-full" : "",
    VARIANTS[variant],
  ].join(" ");
}

export function Button({
  variant = "secondary",
  size = "md",
  full,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "md" | "lg"; full?: boolean }) {
  return <button type="button" className={`${buttonClass(variant, size, full)} ${className}`} {...props} />;
}

export function ButtonLink({
  to,
  variant = "secondary",
  size = "md",
  full,
  children,
}: {
  to: string;
  variant?: Variant;
  size?: "md" | "lg";
  full?: boolean;
  children: ReactNode;
}) {
  return (
    <Link to={to} className={buttonClass(variant, size, full)}>
      {children}
    </Link>
  );
}

export function TextLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="link text-[13px]">
      {children}
    </Link>
  );
}

// ---------------------------------------------------------------- layout pieces

export function PageHeader({
  title,
  subtitle,
  crumb,
  actions,
}: {
  title: string;
  subtitle?: ReactNode;
  crumb?: { label: string; to: string };
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 px-6 pt-6 pb-4 md:px-9">
      <div className="flex min-w-0 flex-col gap-1.5">
        {crumb && (
          <Link to={crumb.to} className="text-[13px] text-muted underline underline-offset-3">
            {crumb.label}
          </Link>
        )}
        <h1 className="m-0 font-display text-2xl font-medium tracking-tight">{title}</h1>
        {subtitle && <span className="text-sm text-muted">{subtitle}</span>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
    </header>
  );
}

export function PageBody({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-[18px] px-6 pb-8 md:px-9">{children}</div>;
}

export function Panel({
  title,
  action,
  children,
  className = "",
}: {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`flex flex-col rounded-md border border-rule bg-paper ${className}`}>
      {title && (
        <div className="flex items-center justify-between gap-3 border-b border-rule px-4 py-3">
          <h2 className="m-0 text-[15px] font-bold">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** A row of key numbers, separated by rules instead of separate cards. */
export function Figures({ items }: { items: { label: string; value: ReactNode; note?: ReactNode }[] }) {
  return (
    <div className="grid grid-cols-2 rounded-md border border-rule bg-paper py-3.5 md:flex">
      {items.map((it, i) => (
        <div key={it.label} className={`flex min-w-0 flex-1 flex-col gap-1 px-5 py-1 ${i ? "md:border-l md:border-rule" : ""}`}>
          <span className="text-[13px] text-muted">{it.label}</span>
          <span className="font-display text-[19px] leading-7 font-medium whitespace-nowrap md:text-[22px]">{it.value}</span>
          {it.note && <span className="text-xs text-muted">{it.note}</span>}
        </div>
      ))}
    </div>
  );
}

/** Filter tabs with a saffron underline on the selected one. */
export function Tabs<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  items: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-x-5 border-b border-rule">
      {items.map((it) => {
        const on = it.value === value;
        return (
          <button
            key={it.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(it.value)}
            className={`cursor-pointer border-0 bg-transparent px-0.5 py-2 text-sm ${
              on ? "font-bold text-ink shadow-[inset_0_-3px_0_var(--color-saffron)]" : "font-medium text-muted hover:text-ink"
            }`}
          >
            {t(it.label)}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- messages

const NOTICE: Record<"info" | "good" | "warn" | "bad", string> = {
  info: "bg-[#e8ece5] border-[#c9d0c5] text-ink",
  good: "bg-ok-bg border-[#a9cdb6] text-[#134a2e]",
  warn: "bg-warn-bg border-[#e9b98f] text-[#5e2a04]",
  bad: "bg-bad-bg border-[#e4a8a2] text-[#6e1712]",
};

export function Notice({ kind, title, children }: { kind: keyof typeof NOTICE; title: ReactNode; children?: ReactNode }) {
  return (
    <div role={kind === "bad" ? "alert" : "status"} className={`flex flex-col gap-0.5 rounded border px-3.5 py-3 text-sm leading-5 ${NOTICE[kind]}`}>
      <strong>{title}</strong>
      {children && <span>{children}</span>}
    </div>
  );
}

export function ErrorNotice({ error }: { error: unknown }) {
  if (!error) return null;
  // server messages are in English; the dictionary translates the known ones
  const message = error instanceof ApiError ? t(error.message) : t("Something went wrong.");
  return <Notice kind="bad" title={message} />;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="px-4 py-8 text-center text-sm text-muted">{children}</div>;
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="px-4 py-8 text-sm text-muted" role="status">
      {t(label)}
    </div>
  );
}

// ---------------------------------------------------------------- forms

export function Field({
  label,
  error,
  hint,
  children,
  className = "",
}: {
  label: string;
  error?: string;
  hint?: string;
  children: (id: string, describedBy?: string) => ReactNode;
  className?: string;
}) {
  const id = useId();
  const msgId = `${id}-msg`;
  return (
    <div className={`flex min-w-0 flex-1 flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-[13px] font-medium">
        {label}
      </label>
      {children(id, error || hint ? msgId : undefined)}
      {error ? (
        <span id={msgId} className="text-xs text-bad">
          {t(error)}
        </span>
      ) : hint ? (
        <span id={msgId} className="text-xs text-muted">
          {hint}
        </span>
      ) : null}
    </div>
  );
}

export function Checkbox({ label, ...props }: { label: ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex cursor-pointer items-center gap-2.5 text-sm">
      <input type="checkbox" className="m-0 h-4 w-4 accent-ink" {...props} />
      {label}
    </label>
  );
}

export function KeyValue({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 text-sm">
      <span className="text-xs text-muted">{label}</span>
      <span>{children}</span>
    </div>
  );
}

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded bg-[#dce0d8] font-semibold"
      style={{ width: size, height: size, fontSize: size >= 48 ? 17 : 12 }}
    >
      {initials}
    </span>
  );
}

// ---------------------------------------------------------------- dialog

/** A modal dialog. Closes with Escape or the close button. */
export function Dialog({ title, onClose, children, width = 540 }: { title: string; onClose: () => void; children: ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const first = ref.current?.querySelector<HTMLElement>("input, select, textarea, button:not([aria-label='Close'])");
    first?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(23,31,34,0.55)] p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-[calc(100vh-32px)] w-full flex-col gap-4 overflow-y-auto rounded-lg bg-paper px-7 py-6 shadow-[0_18px_50px_rgba(23,31,34,0.35)]"
        style={{ maxWidth: width }}
      >
        <div className="flex items-center justify-between">
          <h2 className="m-0 font-display text-[19px] font-medium">{title}</h2>
          <button type="button" aria-label={t("Close")} onClick={onClose} className="flex h-8 w-8 cursor-pointer items-center justify-center rounded border-0 bg-transparent hover:bg-hover">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
