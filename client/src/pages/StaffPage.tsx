import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { api } from "../api/client.ts";
import type { Role, StaffMember } from "../api/types.ts";
import { Button, Dialog, Empty, ErrorNotice, Field, Loading, PageBody, PageHeader, Panel } from "../components/ui.tsx";
import { Tag } from "../components/PassMeter.tsx";
import { PAY_RULE_LABEL, ROLE_LABEL } from "../lib/format.ts";

function AddStaffDialog({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ name: "", email: "", phone: "", role: "TEACHER" as Role, password: "" });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });
  const save = useMutation({
    mutationFn: () => api("/staff", { method: "POST", body: form }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["staff"] });
      await queryClient.invalidateQueries({ queryKey: ["teachers"] });
      onClose();
    },
  });
  return (
    <Dialog title="Add a staff member" onClose={onClose}>
      <div className="flex flex-wrap gap-3">
        <Field label="Name">{(id) => <input id={id} className="control" value={form.name} onChange={set("name")} />}</Field>
        <Field label="Role">
          {(id) => (
            <select id={id} className="control" value={form.role} onChange={set("role")}>
              <option value="TEACHER">Teacher</option>
              <option value="ADMIN">Administrator</option>
            </select>
          )}
        </Field>
      </div>
      <div className="flex flex-wrap gap-3">
        <Field label="Email (login)">{(id) => <input id={id} type="email" className="control" value={form.email} onChange={set("email")} />}</Field>
        <Field label="Phone (optional)">{(id) => <input id={id} type="tel" className="control" value={form.phone} onChange={set("phone")} />}</Field>
      </div>
      <Field label="Temporary password" hint="At least 8 characters. Share it with the person.">
        {(id, d) => <input id={id} aria-describedby={d} className="control" value={form.password} onChange={set("password")} />}
      </Field>
      <ErrorNotice error={save.error} />
      <div className="flex justify-end gap-2.5">
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={save.isPending} onClick={() => save.mutate()}>
          Add
        </Button>
      </div>
    </Dialog>
  );
}

export function StaffPage() {
  const [adding, setAdding] = useState(false);
  const { data, isLoading, error } = useQuery({ queryKey: ["staff"], queryFn: () => api<{ staff: StaffMember[] }>("/staff") });

  return (
    <>
      <PageHeader
        title="Staff"
        subtitle="Teachers' pay rates are used by payroll."
        actions={
          <Button variant="primary" onClick={() => setAdding(true)}>
            <Plus size={16} aria-hidden="true" /> Add staff
          </Button>
        }
      />
      <PageBody>
        <ErrorNotice error={error} />
        <Panel>
          {isLoading ? (
            <Loading />
          ) : !data?.staff.length ? (
            <Empty>No staff yet.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Role</th>
                    <th>Classes</th>
                    <th>Pay rule</th>
                    <th className="num">Classes this month</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {data.staff.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <div className="font-semibold">{s.name}</div>
                        <div className="text-xs text-muted">{s.email}</div>
                      </td>
                      <td>
                        {ROLE_LABEL[s.role]} {!s.active && <Tag>Inactive</Tag>}
                      </td>
                      <td className="max-w-[260px]">{s.classTypes.join(", ") || <span className="text-muted">—</span>}</td>
                      <td>{s.payRules.map((r) => PAY_RULE_LABEL[r]).join(", ") || <span className="text-muted">—</span>}</td>
                      <td className="num">{s.role === "ADMIN" ? "—" : s.classesThisMonth}</td>
                      <td className="num">
                        {s.role !== "ADMIN" && (
                          <Link className="link text-[13px]" to={`/staff/${s.id}`}>
                            Pay rates
                          </Link>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </PageBody>
      {adding && <AddStaffDialog onClose={() => setAdding(false)} />}
    </>
  );
}
