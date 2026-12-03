import { ChevronLeft, ChevronRight } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { monthName, monthRange, shiftMonth, todayInStudio } from "../lib/format.ts";
import { Button } from "./ui.tsx";
import { t } from "../i18n/index.ts";

/** The selected month lives in the URL (?month=2026-10-01), so links and reloads keep it. */
// eslint-disable-next-line react-refresh/only-export-components
export function useMonth() {
  const [params, setParams] = useSearchParams();
  const month = params.get("month") ?? shiftMonth(todayInStudio(), 0);
  const { from, to } = monthRange(month);
  const setMonth = (m: string) => setParams({ month: m }, { replace: true });
  return { month, from, to, setMonth };
}

export function MonthSwitcher() {
  const { month, setMonth } = useMonth();
  const current = shiftMonth(todayInStudio(), 0);
  return (
    <div className="flex items-center gap-2">
      <Button aria-label={t("Previous month")} onClick={() => setMonth(shiftMonth(month, -1))}>
        <ChevronLeft size={16} aria-hidden="true" />
      </Button>
      <span className="min-w-[130px] text-center text-sm font-semibold">{monthName(month)}</span>
      <Button aria-label={t("Next month")} disabled={month >= current} onClick={() => setMonth(shiftMonth(month, 1))}>
        <ChevronRight size={16} aria-hidden="true" />
      </Button>
    </div>
  );
}
