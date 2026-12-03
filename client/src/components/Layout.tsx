import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, CalendarDays, CreditCard, LayoutGrid, LineChart, ListChecks, LogOut, MessagesSquare, ScanLine, Settings, Users, UserCog, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { api } from "../api/client.ts";
import { useUser, useAuth } from "../auth/AuthContext.tsx";
import type { Role } from "../api/types.ts";
import { ROLE_LABEL } from "../lib/format.ts";
import { t } from "../i18n/index.ts";
import { LanguageSwitch } from "../i18n/LanguageSwitch.tsx";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

/** The menu for each role. The server enforces the same rules, so hiding a link is only a convenience. */
const MENU: Record<Role, NavItem[]> = {
  OWNER: [
    { to: "/", label: "Dashboard", icon: LayoutGrid },
    { to: "/check-in", label: "Check-in", icon: ScanLine },
    { to: "/inbox", label: "Inbox", icon: MessagesSquare },
    { to: "/clients", label: "Clients", icon: Users },
    { to: "/tasks", label: "Tasks", icon: ListChecks },
    { to: "/pass-types", label: "Passes", icon: CreditCard },
    { to: "/schedule", label: "Schedule", icon: CalendarDays },
    { to: "/marketing", label: "Marketing", icon: BarChart3 },
    { to: "/reports", label: "Reports", icon: LineChart },
    { to: "/staff", label: "Staff", icon: UserCog },
    { to: "/payroll", label: "Payroll", icon: Wallet },
    { to: "/settings", label: "Settings", icon: Settings },
  ],
  ADMIN: [
    { to: "/", label: "Dashboard", icon: LayoutGrid },
    { to: "/check-in", label: "Check-in", icon: ScanLine },
    { to: "/inbox", label: "Inbox", icon: MessagesSquare },
    { to: "/clients", label: "Clients", icon: Users },
    { to: "/tasks", label: "My tasks", icon: ListChecks },
    { to: "/passes", label: "Passes", icon: CreditCard },
    { to: "/schedule", label: "Schedule", icon: CalendarDays },
  ],
  TEACHER: [
    { to: "/", label: "Dashboard", icon: LayoutGrid },
    { to: "/schedule", label: "Schedule", icon: CalendarDays },
    { to: "/my-pay", label: "My pay", icon: Wallet },
  ],
};

function Mark() {
  return (
    <span aria-hidden="true" className="inline-flex gap-[3px]">
      <span className="h-2.5 w-2.5 rounded-[2px] bg-white" />
      <span className="h-2.5 w-2.5 rounded-[2px] bg-white" />
      <span className="h-2.5 w-2.5 rounded-[2px] bg-saffron" />
      <span className="h-2.5 w-2.5 rounded-[2px] border border-[#6d7c80]" />
    </span>
  );
}

export function Layout() {
  const user = useUser();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const frontDesk = user.role !== "TEACHER";
  // the unread counter refreshes every 15 seconds so new messenger chats are noticed
  const unread = useQuery({
    queryKey: ["inbox-unread"],
    queryFn: () => api<{ unread: number }>("/inbox/unread-count"),
    enabled: frontDesk,
    refetchInterval: 15_000,
  });
  const unreadCount = unread.data?.unread ?? 0;

  async function onLogout() {
    await logout();
    navigate("/login", { replace: true });
  }

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      <aside className="flex shrink-0 flex-col bg-ink text-nav md:sticky md:top-0 md:h-screen md:w-[216px]">
        <div className="flex items-center gap-2.5 px-5 pt-5 pb-4">
          <Mark />
          <span className="font-display text-[15px] font-medium text-white">{t("SubTrack")}</span>
        </div>
        <nav aria-label={t("Main")} className="flex gap-0.5 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:overflow-visible">
          {MENU[user.role].map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === "/"}
              className={({ isActive }) =>
                `flex shrink-0 items-center gap-3 rounded px-3 py-2.5 text-sm no-underline ${
                  isActive ? "bg-ink-3 font-semibold text-white shadow-[inset_3px_0_0_var(--color-saffron)]" : "text-nav hover:bg-ink-2 hover:text-white"
                }`
              }
            >
              <item.icon size={17} strokeWidth={1.9} aria-hidden="true" />
              {t(item.label)}
              {item.to === "/inbox" && unreadCount > 0 && (
                <span className="ml-auto rounded-full bg-saffron px-1.5 text-[11px] leading-[18px] font-bold text-ink" aria-label={`${unreadCount} unread`}>
                  {unreadCount}
                </span>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="hidden border-t border-ink-3 px-5 py-4 md:block">
          <div className="text-sm font-semibold text-white">{user.name}</div>
          <div className="text-xs">{ROLE_LABEL[user.role]}</div>
          <div className="mt-3">
            <LanguageSwitch dark />
          </div>
          <button type="button" onClick={onLogout} className="mt-3 flex cursor-pointer items-center gap-2 border-0 bg-transparent p-0 text-[13px] text-nav hover:text-white">
            <LogOut size={15} aria-hidden="true" /> {t("Log out")}
          </button>
        </div>
        <div className="mx-6 mb-2 md:hidden">
          <LanguageSwitch dark />
        </div>
        <button type="button" onClick={onLogout} className="mx-3 mb-3 flex cursor-pointer items-center gap-2 border-0 bg-transparent px-3 text-[13px] text-nav md:hidden">
          <LogOut size={15} aria-hidden="true" /> {t("Log out")} ({user.name})
        </button>
      </aside>
      <main className="min-w-0 flex-1">
        <Outlet />
      </main>
    </div>
  );
}
