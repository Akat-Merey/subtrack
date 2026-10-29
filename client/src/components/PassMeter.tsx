import type { Pass, PassStatus } from "../api/types.ts";
import { periodUsedPercent, STATUS_LABEL } from "../lib/format.ts";

/**
 * The punch strip: one square per lesson on a pass.
 * Used = filled ink, the next lesson = saffron, remaining = empty.
 */
export function PunchStrip({ total, used, size = 12, gap = 3, showNext = true }: { total: number; used: number; size?: number; gap?: number; showNext?: boolean }) {
  return (
    <span role="img" aria-label={`${used} of ${total} sessions used`} className="inline-flex shrink-0" style={{ gap }}>
      {Array.from({ length: total }, (_, i) => {
        const cls =
          i < used ? "bg-ink border-ink" : i === used && showNext ? "bg-saffron border-saffron-edge" : "bg-transparent border-field";
        return <span key={i} className={`box-border rounded-[2px] border ${cls}`} style={{ width: size, height: size }} />;
      })}
    </span>
  );
}

/** Unlimited passes: the share of the period already used, with today marked. */
export function TimeTrack({ percent, width = 110, warn = false }: { percent: number; width?: number; warn?: boolean }) {
  return (
    <span role="img" aria-label={`${percent}% of the period used`} className="relative inline-block h-3.5 shrink-0" style={{ width }}>
      <span className="absolute top-1.5 left-0 h-0.5 w-full bg-field" />
      <span className={`absolute top-[5px] left-0 h-1 ${warn ? "bg-[#c2580f]" : "bg-ink"}`} style={{ width: `${percent}%` }} />
      <span className="absolute top-0 h-3.5 w-[3px] bg-saffron" style={{ left: `calc(${percent}% - 1px)` }} />
    </span>
  );
}

/** Picks the right meter for a pass. */
export function PassMeter({ pass, size = 10 }: { pass: Pass; size?: number }) {
  if (pass.kind === "SESSIONS" && pass.sessionsTotal) {
    return <PunchStrip total={pass.sessionsTotal} used={pass.sessionsUsed} size={size} gap={size > 14 ? 4 : 2} showNext={pass.usable} />;
  }
  return <TimeTrack percent={periodUsedPercent(pass)} width={size > 14 ? 220 : 96} warn={pass.status === "ENDING_SOON"} />;
}

const TONE: Record<PassStatus, string> = {
  ACTIVE: "bg-ok-bg text-ok",
  NOT_STARTED: "bg-neutral-bg text-neutral",
  ENDING_SOON: "bg-warn-bg text-warn",
  FROZEN: "bg-ice-bg text-ice",
  EXPIRED: "bg-bad-bg text-bad",
};

export function StatusTag({ status }: { status: PassStatus }) {
  return <span className={`inline-flex rounded-[3px] px-2 py-0.5 text-xs leading-[18px] font-semibold whitespace-nowrap ${TONE[status]}`}>{STATUS_LABEL[status]}</span>;
}

/** Trial clients get a dashed outline: a trial is not a membership yet. */
export function TrialTag() {
  return <span className="inline-flex rounded-[3px] border border-dashed border-ink px-[7px] py-px text-xs leading-[18px] font-semibold whitespace-nowrap">Trial</span>;
}

export function Tag({ children, tone = "neutral" }: { children: React.ReactNode; tone?: "ok" | "neutral" | "warn" }) {
  const cls = tone === "ok" ? "bg-ok-bg text-ok" : tone === "warn" ? "bg-warn-bg text-warn" : "bg-neutral-bg text-neutral";
  return <span className={`inline-flex rounded-[3px] px-2 py-0.5 text-xs leading-[18px] font-semibold whitespace-nowrap ${cls}`}>{children}</span>;
}
