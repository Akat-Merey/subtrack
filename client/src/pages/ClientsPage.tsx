import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Search, UserPlus } from "lucide-react";
import { api, qs } from "../api/client.ts";
import type { ClientRow } from "../api/types.ts";
import { ButtonLink, Empty, ErrorNotice, Loading, PageBody, PageHeader, Panel, Tabs } from "../components/ui.tsx";
import { PassMeter, StatusTag, TrialTag } from "../components/PassMeter.tsx";
import { useDebounced } from "../lib/hooks.ts";
import { formatDay, passLeftLabel } from "../lib/format.ts";

type Filter = "all" | "active" | "ending" | "expired" | "frozen" | "trial";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "ending", label: "Ending soon" },
  { value: "frozen", label: "Frozen" },
  { value: "expired", label: "Expired" },
  { value: "trial", label: "Trial" },
];

export function ClientsPage() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<Filter>("all");
  const query = useDebounced(q.trim());

  const { data, isLoading, error } = useQuery({
    queryKey: ["clients", query, status],
    queryFn: () => api<{ clients: ClientRow[] }>(`/clients${qs({ q: query, status })}`),
    placeholderData: (prev) => prev,
  });

  return (
    <>
      <PageHeader
        title="Clients"
        subtitle={data ? `${data.clients.length} shown` : undefined}
        actions={
          <>
            <ButtonLink to="/clients/new?trial=1">Trial client</ButtonLink>
            <ButtonLink to="/clients/new" variant="primary">
              <UserPlus size={16} aria-hidden="true" /> New client
            </ButtonLink>
          </>
        }
      />
      <PageBody>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <Tabs label="Filter by status" items={FILTERS} value={status} onChange={setStatus} />
          <label className="relative block w-full max-w-[300px]">
            <span className="sr-only">Search clients</span>
            <Search size={16} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" />
            <input className="control !pl-9" placeholder="Name or phone" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
        </div>
        <ErrorNotice error={error} />
        <Panel>
          {isLoading ? (
            <Loading />
          ) : !data?.clients.length ? (
            <Empty>No clients match.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Client</th>
                    <th>Phone</th>
                    <th>Pass</th>
                    <th>Left</th>
                    <th>Status</th>
                    <th>Last visit</th>
                  </tr>
                </thead>
                <tbody>
                  {data.clients.map((c) => (
                    <tr key={c.id} className="cursor-pointer" onClick={() => navigate(`/clients/${c.id}`)}>
                      <td>
                        <a
                          href={`/clients/${c.id}`}
                          className="link font-semibold"
                          onClick={(e) => {
                            e.preventDefault();
                            navigate(`/clients/${c.id}`);
                          }}
                        >
                          {c.fullName}
                        </a>
                      </td>
                      <td className="whitespace-nowrap text-muted">{c.phone}</td>
                      <td>{c.pass?.name ?? <span className="text-muted">—</span>}</td>
                      <td>
                        {c.pass && (
                          <span className="flex items-center gap-2.5 whitespace-nowrap">
                            <PassMeter pass={c.pass} />
                            <span className="text-[13px] text-muted">{passLeftLabel(c.pass)}</span>
                          </span>
                        )}
                      </td>
                      <td>{c.isTrial ? <TrialTag /> : c.pass ? <StatusTag status={c.pass.status} /> : <span className="text-muted">No pass</span>}</td>
                      <td className="whitespace-nowrap">{formatDay(c.lastVisit)}</td>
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
