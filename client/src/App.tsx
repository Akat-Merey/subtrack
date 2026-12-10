import { Route, Routes } from "react-router-dom";
import { RequireAuth } from "./auth/RequireAuth.tsx";
import { Layout } from "./components/Layout.tsx";
import { LoginPage } from "./pages/LoginPage.tsx";
import { DashboardPage } from "./pages/DashboardPage.tsx";
import { CheckInPage } from "./pages/CheckInPage.tsx";
import { ClientsPage } from "./pages/ClientsPage.tsx";
import { ClientFormPage } from "./pages/ClientFormPage.tsx";
import { ClientProfilePage } from "./pages/ClientProfilePage.tsx";
import { PassTypesPage } from "./pages/PassTypesPage.tsx";
import { PassTypeFormPage } from "./pages/PassTypeFormPage.tsx";
import { SoldPassesPage } from "./pages/SoldPassesPage.tsx";
import { SchedulePage } from "./pages/SchedulePage.tsx";
import { ClassPage } from "./pages/ClassPage.tsx";
import { StaffPage } from "./pages/StaffPage.tsx";
import { StaffRatesPage } from "./pages/StaffRatesPage.tsx";
import { PayrollPage } from "./pages/PayrollPage.tsx";
import { MyPayPage, PayrollDetailPage } from "./pages/PayrollDetailPage.tsx";
import { InboxPage } from "./pages/InboxPage.tsx";
import { TasksPage } from "./pages/TasksPage.tsx";
import { AnalyticsPage } from "./pages/AnalyticsPage.tsx";
import { ImportClientsPage } from "./pages/ImportClientsPage.tsx";
import { ReportsPage } from "./pages/ReportsPage.tsx";
import { SettingsPage } from "./pages/SettingsPage.tsx";
import { NotFoundPage } from "./pages/NotFoundPage.tsx";
import { ClientApp, ClientAppLogin, ClientAppStart } from "./pages/portal/ClientApp.tsx";

const FRONT_DESK = ["OWNER", "ADMIN"] as const;

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      {/* the client app: opened with a personal link, no staff login */}
      <Route path="/my" element={<ClientAppStart />} />
      <Route path="/my/login" element={<ClientAppLogin />} />
      <Route path="/my/:token" element={<ClientApp />} />
      <Route
        element={
          <RequireAuth>
            <Layout />
          </RequireAuth>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="check-in" element={<RequireAuth roles={[...FRONT_DESK]}><CheckInPage /></RequireAuth>} />
        <Route path="clients" element={<RequireAuth roles={[...FRONT_DESK]}><ClientsPage /></RequireAuth>} />
        <Route path="clients/new" element={<RequireAuth roles={[...FRONT_DESK]}><ClientFormPage /></RequireAuth>} />
        <Route path="clients/import" element={<RequireAuth roles={[...FRONT_DESK]}><ImportClientsPage /></RequireAuth>} />
        <Route path="clients/:id" element={<RequireAuth roles={[...FRONT_DESK]}><ClientProfilePage /></RequireAuth>} />
        <Route path="passes" element={<RequireAuth roles={[...FRONT_DESK]}><SoldPassesPage /></RequireAuth>} />
        <Route path="pass-types" element={<RequireAuth roles={["OWNER"]}><PassTypesPage /></RequireAuth>} />
        <Route path="pass-types/new" element={<RequireAuth roles={["OWNER"]}><PassTypeFormPage /></RequireAuth>} />
        <Route path="pass-types/:id" element={<RequireAuth roles={["OWNER"]}><PassTypeFormPage /></RequireAuth>} />
        <Route path="schedule" element={<SchedulePage />} />
        <Route path="schedule/:id" element={<ClassPage />} />
        <Route path="staff" element={<RequireAuth roles={["OWNER"]}><StaffPage /></RequireAuth>} />
        <Route path="staff/:id" element={<RequireAuth roles={["OWNER"]}><StaffRatesPage /></RequireAuth>} />
        <Route path="payroll" element={<RequireAuth roles={["OWNER"]}><PayrollPage /></RequireAuth>} />
        <Route path="payroll/:teacherId" element={<RequireAuth roles={["OWNER"]}><PayrollDetailPage /></RequireAuth>} />
        <Route path="inbox" element={<RequireAuth roles={[...FRONT_DESK]}><InboxPage /></RequireAuth>} />
        <Route path="inbox/:id" element={<RequireAuth roles={[...FRONT_DESK]}><InboxPage /></RequireAuth>} />
        <Route path="tasks" element={<RequireAuth roles={[...FRONT_DESK]}><TasksPage /></RequireAuth>} />
        <Route path="marketing" element={<RequireAuth roles={["OWNER"]}><AnalyticsPage /></RequireAuth>} />
        <Route path="reports" element={<RequireAuth roles={["OWNER"]}><ReportsPage /></RequireAuth>} />
        <Route path="settings" element={<RequireAuth roles={["OWNER"]}><SettingsPage /></RequireAuth>} />
        <Route path="my-pay" element={<RequireAuth roles={["TEACHER"]}><MyPayPage /></RequireAuth>} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
