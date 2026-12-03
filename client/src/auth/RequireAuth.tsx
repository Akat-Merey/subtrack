import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext.tsx";
import type { Role } from "../api/types.ts";
import { Notice } from "../components/ui.tsx";
import { t } from "../i18n/index.ts";

/** Shows the page only to logged-in users, and only to the listed roles if given. */
export function RequireAuth({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <div className="p-10 text-muted">{t("Loading…")}</div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(user.role)) {
    return (
      <div className="p-9 max-w-xl">
        <Notice kind="bad" title={t("This section is not available for your role")}>
          {t("Ask the studio owner if you need access.")}
        </Notice>
      </div>
    );
  }
  return <>{children}</>;
}
