import { useState } from "react";
import { useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../api/client.ts";
import type { PayRule, Role } from "../api/types.ts";
import { Button, ErrorNotice, Loading, Notice, PageBody, PageHeader, Panel } from "../components/ui.tsx";
import { ROLE_LABEL } from "../lib/format.ts";
import { t } from "../i18n/index.ts";

interface RateRow {
  classTypeId: number;
  classType: string;
  rule: PayRule | null;
  amount: number | null;
  minimumPerClass: number | null;
}

interface StaffDetail {
  user: { id: number; name: string; email: string; phone: string | null; role: Role };
  rates: RateRow[];
}

const num = (s: string) => (s.trim() === "" ? null : Number(s));

/** Pay rates for one teacher: per class type, per student (with an optional minimum) or a fixed amount per class. */
export function StaffRatesPage() {
  const { id } = useParams();
  const { data, isLoading, error } = useQuery({ queryKey: ["staff", id], queryFn: () => api<StaffDetail>(`/staff/${id}`) });
  if (isLoading) return <Loading />;
  if (!data) return <ErrorNotice error={error} />;
  return <RatesEditor key={data.user.id} data={data} />;
}

function RatesEditor({ data }: { data: StaffDetail }) {
  const id = data.user.id;
  const queryClient = useQueryClient();
  const [rows, setRows] = useState<RateRow[]>(data.rates);
  const [saved, setSaved] = useState(false);

  const update = (i: number, patch: Partial<RateRow>) => {
    setSaved(false);
    setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  };

  const save = useMutation({
    mutationFn: () => api(`/staff/${id}/rates`, { method: "PUT", body: { rates: rows } }),
    onSuccess: async () => {
      setSaved(true);
      await queryClient.invalidateQueries({ queryKey: ["staff"] });
      await queryClient.invalidateQueries({ queryKey: ["payroll"] });
    },
  });

  return (
    <>
      <PageHeader title={data.user.name} subtitle={`${ROLE_LABEL[data.user.role]} · ${data.user.email}`} crumb={{ label: t("Staff"), to: "/staff" }} />
      <PageBody>
        <Panel title={t("Pay rates")}>
          <div className="overflow-x-auto">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t("Class")}</th>
                  <th>{t("Rule")}</th>
                  <th>{t("Amount, ₸")}</th>
                  <th>{t("Minimum per class, ₸")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.classTypeId}>
                    <td className="font-semibold">{r.classType}</td>
                    <td>
                      <select
                        aria-label={t("Pay rule for {name}", { name: r.classType })}
                        className="control !w-auto"
                        value={r.rule ?? ""}
                        onChange={(e) => update(i, { rule: (e.target.value || null) as PayRule | null })}
                      >
                        <option value="">{t("Does not teach")}</option>
                        <option value="PER_STUDENT">{t("Per student")}</option>
                        <option value="PER_CLASS">{t("Per class")}</option>
                      </select>
                    </td>
                    <td>
                      <input
                        aria-label={t("Amount for {name}", { name: r.classType })}
                        type="number"
                        min={0}
                        step={100}
                        className="control !w-32"
                        disabled={!r.rule}
                        value={r.amount ?? ""}
                        onChange={(e) => update(i, { amount: num(e.target.value) })}
                      />
                    </td>
                    <td>
                      <input
                        aria-label={t("Minimum for {name}", { name: r.classType })}
                        type="number"
                        min={0}
                        step={500}
                        className="control !w-32"
                        disabled={r.rule !== "PER_STUDENT"}
                        placeholder={r.rule === "PER_STUDENT" ? t("none") : ""}
                        value={r.rule === "PER_STUDENT" ? (r.minimumPerClass ?? "") : ""}
                        onChange={(e) => update(i, { minimumPerClass: num(e.target.value) })}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-col gap-3 border-t border-rule p-4">
            <span className="text-[13px] text-muted">{t("Per student: amount × students who came, but not less than the minimum. Classes with no students are not paid.")}</span>
            <ErrorNotice error={save.error} />
            {saved && <Notice kind="good" title={t("Pay rates saved.")} />}
            <div>
              <Button variant="primary" disabled={save.isPending} onClick={() => save.mutate()}>
                {t("Save rates")}
              </Button>
            </div>
          </div>
        </Panel>
      </PageBody>
    </>
  );
}
