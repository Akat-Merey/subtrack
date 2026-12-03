import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, FileUp } from "lucide-react";
import { api } from "../api/client.ts";
import type { ImportPreview } from "../api/types.ts";
import { Button, ErrorNotice, Figures, Notice, PageBody, PageHeader, Panel } from "../components/ui.tsx";
import { Tag } from "../components/PassMeter.tsx";
import { formatDay } from "../lib/format.ts";
import { t } from "../i18n/index.ts";

const TEMPLATE = "ФИО;Телефон;Источник;Абонемент;Осталось;Действует до;Согласие;Заметки\nМадина Жаксыбекова;+7 701 555 24 18;Instagram;8 sessions;3;31.12.2026;да;\n";

/**
 * Russian Excel saves "CSV" in the Windows-1251 encoding, newer Excel in UTF-8.
 * Try UTF-8 first and fall back to Windows-1251, so Cyrillic names are never broken.
 */
async function readText(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1251").decode(bytes);
  }
}

function downloadTemplate() {
  // BOM so Excel opens the Cyrillic headers correctly
  const blob = new Blob(["﻿" + TEMPLATE], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "subtrack-clients-template.csv";
  a.click();
  URL.revokeObjectURL(a.href);
}

export function ImportClientsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");

  const preview = useMutation({ mutationFn: (text: string) => api<ImportPreview>("/clients/import", { method: "POST", body: { csv: text, dryRun: true } }) });
  const commit = useMutation({
    mutationFn: () => api<{ created: number; passes: number }>("/clients/import", { method: "POST", body: { csv, dryRun: false } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["clients"] }),
  });

  async function onFile(file: File | undefined) {
    if (!file) return;
    commit.reset();
    const text = await readText(file);
    setCsv(text);
    setFileName(file.name);
    preview.mutate(text);
  }

  const p = preview.data;

  return (
    <>
      <PageHeader title={t("Import clients")} crumb={{ label: t("Clients"), to: "/clients" }} subtitle={t("Bring in the studio's list from Excel")} />
      <PageBody>
        <Panel title={t("1. Prepare the file")}>
          <div className="flex flex-col gap-3 p-5 text-sm">
            <p className="m-0">
              {t("In Excel choose")} <strong>{t("File → Save as → CSV")}</strong>{t(". The first row must name the columns.")} <strong>{t("Name")}</strong> {t("and")} <strong>{t("Phone")}</strong> {t("are required; the rest is optional: source, pass (the exact name of a pass type in SubTrack), sessions left, valid until (31.12.2026) and consent (yes / да).")}
            </p>
            <p className="m-0 text-muted">{t("Clients whose phone is already in SubTrack are skipped. Imported passes are saved with price 0, because they were paid before SubTrack.")}</p>
            <div>
              <Button onClick={downloadTemplate}>
                <Download size={16} aria-hidden="true" /> {t("Download a template")}
              </Button>
            </div>
          </div>
        </Panel>

        <Panel title={t("2. Check the rows")}>
          <div className="flex flex-col gap-4 p-5">
            <label className="inline-flex w-fit cursor-pointer items-center gap-2 rounded border border-field px-3.5 py-2 text-sm font-medium hover:bg-hover">
              <FileUp size={16} aria-hidden="true" />
              {fileName || t("Choose a CSV file")}
              <input type="file" accept=".csv,text/csv,.txt" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} />
            </label>
            <ErrorNotice error={preview.error} />
            {p?.error && <Notice kind="bad" title={t("The file cannot be read")}>{p.error}</Notice>}
            {p && !p.error && (
              <>
                <Figures
                  items={[
                    { label: t("Will be added"), value: p.summary.new, note: t("{n} with a pass", { n: p.summary.withPass }) },
                    { label: t("Already in SubTrack"), value: p.summary.duplicate },
                    { label: t("Need fixing"), value: p.summary.error },
                  ]}
                />
                <div className="max-h-[420px] overflow-auto rounded border border-rule">
                  <table className="tbl">
                    <thead>
                      <tr>
                        <th className="num">{t("Row")}</th>
                        <th>{t("Name")}</th>
                        <th>{t("Phone")}</th>
                        <th>{t("Pass")}</th>
                        <th>{t("Result")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {p.rows.map((r) => (
                        <tr key={r.line}>
                          <td className="num text-muted">{r.line}</td>
                          <td>{r.name || <span className="text-muted">—</span>}</td>
                          <td className="whitespace-nowrap">{r.phone || <span className="text-muted">—</span>}</td>
                          <td className="text-[13px]">
                            {r.pass ? `${r.pass.name} · ${r.pass.sessionsLeft !== null ? t("{n} left", { n: r.pass.sessionsLeft }) + " · " : ""}${t("until {date}", { date: formatDay(r.pass.endsOn) })}` : <span className="text-muted">—</span>}
                          </td>
                          <td>
                            {r.status === "new" ? <Tag tone="ok">{t("Will be added")}</Tag> : r.status === "duplicate" ? <Tag>{t("Skipped")}</Tag> : <Tag tone="warn">{t("Error")}</Tag>}
                            {r.message && <span className="ml-2 text-[13px] text-muted">{r.message}</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </Panel>

        {p && !p.error && (
          <Panel title={t("3. Import")}>
            <div className="flex flex-col gap-3 p-5">
              {commit.data ? (
                <Notice kind="good" title={t("Added {clients} clients and {passes} passes.", { clients: commit.data.created, passes: commit.data.passes })}>
                  <button type="button" className="link cursor-pointer border-0 bg-transparent p-0" onClick={() => navigate("/clients")}>
                    {t("Open the client list")}
                  </button>
                </Notice>
              ) : (
                <>
                  <p className="m-0 text-sm">
                    {p.summary.error > 0 ? t("Rows with errors are left out. Fix them in Excel and import the file again later — added clients will be skipped then.") : t("All rows are fine.")}
                  </p>
                  <div>
                    <Button variant="primary" disabled={p.summary.new === 0 || commit.isPending} onClick={() => commit.mutate()}>
                      {t("Add {n} clients", { n: p.summary.new })}
                    </Button>
                  </div>
                </>
              )}
              <ErrorNotice error={commit.error} />
            </div>
          </Panel>
        )}
      </PageBody>
    </>
  );
}
