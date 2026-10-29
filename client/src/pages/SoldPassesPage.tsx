import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, qs } from "../api/client.ts";
import type { Pass } from "../api/types.ts";
import { useUser } from "../auth/AuthContext.tsx";
import { ButtonLink, Empty, ErrorNotice, Figures, Loading, PageBody, PageHeader, Panel, Tabs } from "../components/ui.tsx";
import { PassMeter, StatusTag } from "../components/PassMeter.tsx";
import { formatDay, formatMoney, passLeftLabel } from "../lib/format.ts";

type Filter = "all" | "active" | "ending" | "frozen" | "expired";
type Row = Pass & { client: { id: number; fullName: string } };

export function SoldPassesPage() {
  const user = useUser();
  const [status, setStatus] = useState<Filter>("all");
  const { data, isLoading, error } = useQuery({
    queryKey: ["passes", status],
    queryFn: () => api<{ passes: Row[]; summary: { active: number; endingSoon: number; frozen: number; soldThisMonth: number } }>(`/passes${qs({ status })}`),
    placeholderData: (prev) => prev,
  });

  return (
    <>
      <PageHeader
        title="Sold passes"
        subtitle="To sell a pass, open the client."
        actions={user.role === "OWNER" && <ButtonLink to="/pass-types">Pass types</ButtonLink>}
      />
      <PageBody>
        <ErrorNotice error={error} />
        {data && (
          <Figures
            items={[
              { label: "Active", value: data.summary.active },
              { label: "Ending soon", value: data.summary.endingSoon },
              { label: "Frozen", value: data.summary.frozen },
              { label: "Sold this month", value: data.summary.soldThisMonth },
            ]}
          />
        )}
        <Tabs
          label="Filter by status"
          value={status}
          onChange={setStatus}
          items={[
            { value: "all", label: "All" },
            { value: "active", label: "Active" },
            { value: "ending", label: "Ending soon" },
            { value: "frozen", label: "Frozen" },
            { value: "expired", label: "Expired" },
          ]}
        />
        <Panel>
          {isLoading ? (
            <Loading />
          ) : !data?.passes.length ? (
            <Empty>No passes match.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Client</th>
                    <th>Pass</th>
                    <th>Sold</th>
                    <th>Valid until</th>
                    <th>Left</th>
                    <th>Status</th>
                    <th className="num">Paid</th>
                  </tr>
                </thead>
                <tbody>
                  {data.passes.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <Link className="link font-semibold" to={`/clients/${p.client.id}`}>
                          {p.client.fullName}
                        </Link>
                      </td>
                      <td>{p.name}</td>
                      <td className="whitespace-nowrap">{formatDay(p.soldAt.slice(0, 10))}</td>
                      <td className="whitespace-nowrap">{p.endsOn ? formatDay(p.endsOn) : "first visit"}</td>
                      <td>
                        <span className="flex items-center gap-2.5 whitespace-nowrap">
                          <PassMeter pass={p} />
                          <span className="text-[13px] text-muted">{passLeftLabel(p)}</span>
                        </span>
                      </td>
                      <td>
                        <StatusTag status={p.status} />
                      </td>
                      <td className="num">{formatMoney(p.pricePaid)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </PageBody>
    </>
  );
}
