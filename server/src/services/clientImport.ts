/**
 * Import of the studio's existing client list (from Excel saved as CSV).
 * Step 1 checks every row and shows what will happen; step 2 saves the good rows.
 * Rows with a phone that already exists are skipped, never duplicated.
 */
import { prisma } from "../db.ts";
import { parseCsv } from "../lib/csv.ts";
import { addDays, isDay, toDbDate, type Day } from "../lib/dates.ts";
import { normalizePhone } from "../lib/validate.ts";
import type { ClientSource } from "../generated/prisma/enums.ts";

type Field = "name" | "phone" | "source" | "pass" | "sessionsLeft" | "endsOn" | "consent" | "notes";

/** Column names we recognise, in English, Russian and Kazakh. Compared in lower case. */
const HEADERS: Record<Field, string[]> = {
  name: ["name", "full name", "fullname", "client", "имя", "фио", "клиент", "аты-жөні", "аты"],
  phone: ["phone", "phone number", "телефон", "номер", "номер телефона", "телефон нөмірі"],
  source: ["source", "источник", "откуда", "дереккөз"],
  pass: ["pass", "pass type", "абонемент", "тип абонемента"],
  sessionsLeft: ["sessions left", "left", "осталось", "осталось занятий", "қалды"],
  endsOn: ["ends", "end date", "ends on", "valid until", "until", "действует до", "окончание", "дата окончания", "дейін"],
  consent: ["consent", "согласие", "келісім"],
  notes: ["notes", "note", "comment", "заметки", "комментарий", "примечание"],
};

const SOURCES: [RegExp, ClientSource][] = [
  [/insta|инста/i, "INSTAGRAM"],
  [/whats|ватс|вотс/i, "WHATSAPP"],
  [/teleg|телег/i, "TELEGRAM"],
  [/friend|друг|знаком|дос/i, "FRIEND"],
  [/walk|пришл|сам|улиц/i, "WALK_IN"],
  [/site|web|сайт|2gis|2гис/i, "WEBSITE"],
];

const YES = /^(yes|y|да|д|1|\+|true|иә|ия)$/i;

export interface ImportRow {
  line: number;
  status: "new" | "duplicate" | "error";
  name: string;
  phone: string;
  message?: string;
  pass?: { name: string; sessionsLeft: number | null; endsOn: Day };
}

interface ParsedRow extends ImportRow {
  source?: ClientSource;
  consent: boolean;
  notes?: string;
  passTypeId?: number;
}

/** "31.12.2026", "31/12/2026" or "2026-12-31" → "2026-12-31". */
function toDay(raw: string): Day | null {
  const s = raw.trim();
  if (isDay(s)) return s;
  const m = s.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})$/);
  if (!m) return null;
  const year = m[3].length === 2 ? `20${m[3]}` : m[3];
  const d = `${year}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return isDay(d) ? d : null;
}

async function analyse(csv: string) {
  const rows = parseCsv(csv);
  if (rows.length < 2) return { error: "The file has no rows under the header.", rows: [] as ParsedRow[], columns: {} };
  const header = rows[0].map((h) => h.toLowerCase().replace(/\s+/g, " ").trim());
  const col: Partial<Record<Field, number>> = {};
  for (const [field, names] of Object.entries(HEADERS) as [Field, string[]][]) {
    const i = header.findIndex((h) => names.includes(h));
    if (i >= 0) col[field] = i;
  }
  if (col.name === undefined || col.phone === undefined) {
    return { error: "The first row must name the columns, at least «Name» and «Phone» (or «ФИО» and «Телефон»).", rows: [] as ParsedRow[], columns: col };
  }

  const passTypes = await prisma.passType.findMany();
  const phonesInDb = new Set((await prisma.client.findMany({ select: { phone: true } })).map((c) => c.phone));
  const seen = new Set<string>();
  const get = (r: string[], f: Field) => (col[f] !== undefined ? (r[col[f]!] ?? "").trim() : "");

  const out: ParsedRow[] = rows.slice(1).map((r, i) => {
    const line = i + 2;
    const name = get(r, "name");
    const rawPhone = get(r, "phone");
    const phone = rawPhone ? normalizePhone(rawPhone) : "";
    const base: ParsedRow = { line, status: "new", name, phone, consent: YES.test(get(r, "consent")), notes: get(r, "notes") || undefined };
    const err = (message: string): ParsedRow => ({ ...base, status: "error", message });

    if (name.length < 2) return err("No name.");
    if (rawPhone.replace(/\D/g, "").length < 10) return err("No full phone number.");
    if (phonesInDb.has(phone)) return { ...base, status: "duplicate", message: "Already in SubTrack." };
    if (seen.has(phone)) return { ...base, status: "duplicate", message: "Same phone earlier in the file." };
    seen.add(phone);

    const rawSource = get(r, "source");
    base.source = rawSource ? (SOURCES.find(([re]) => re.test(rawSource))?.[1] ?? "OTHER") : undefined;

    const passName = get(r, "pass");
    if (passName) {
      const type = passTypes.find((t) => t.name.toLowerCase() === passName.toLowerCase());
      if (!type) return err(`No pass type called «${passName}». Create it in Passes or fix the name.`);
      const endsOn = toDay(get(r, "endsOn"));
      if (!endsOn) return err("The pass needs an end date (e.g. 31.12.2026).");
      let sessionsLeft: number | null = null;
      if (type.kind === "SESSIONS") {
        const left = Number(get(r, "sessionsLeft"));
        if (!Number.isInteger(left) || left < 0 || left > (type.sessions ?? 0)) {
          return err(`Sessions left must be a number from 0 to ${type.sessions}.`);
        }
        sessionsLeft = left;
      }
      base.passTypeId = type.id;
      base.pass = { name: type.name, sessionsLeft, endsOn };
    }
    return base;
  });
  return { error: null, rows: out, columns: col };
}

export async function previewImport(csv: string) {
  const { error, rows, columns } = await analyse(csv);
  return {
    error,
    columns: Object.keys(columns),
    summary: {
      new: rows.filter((r) => r.status === "new").length,
      withPass: rows.filter((r) => r.status === "new" && r.pass).length,
      duplicate: rows.filter((r) => r.status === "duplicate").length,
      error: rows.filter((r) => r.status === "error").length,
    },
    rows: rows.map(({ line, status, name, phone, message, pass }) => ({ line, status, name, phone, message, pass })),
  };
}

/** Saves every "new" row. Imported passes have price 0: they were paid before SubTrack, so they do not count as sales. */
export async function commitImport(csv: string, userId: number) {
  const { error, rows } = await analyse(csv);
  if (error) return { error, created: 0, passes: 0 };
  const good = rows.filter((r) => r.status === "new");
  const passTypes = new Map((await prisma.passType.findMany()).map((t) => [t.id, t]));
  const now = new Date();
  let passes = 0;
  await prisma.$transaction(async (tx) => {
    for (const r of good) {
      const client = await tx.client.create({
        data: {
          fullName: r.name,
          phone: r.phone,
          source: r.source,
          notes: r.notes,
          importedAt: now,
          consentAt: r.consent ? now : null,
          consentNote: r.consent ? "Imported from the studio's list: consent given earlier" : null,
        },
      });
      if (r.pass && r.passTypeId) {
        const t = passTypes.get(r.passTypeId)!;
        await tx.pass.create({
          data: {
            clientId: client.id,
            passTypeId: t.id,
            soldById: userId,
            soldAt: now,
            pricePaid: 0,
            paymentMethod: "CASH",
            kind: t.kind,
            sessionsTotal: t.kind === "SESSIONS" ? t.sessions : null,
            sessionsUsed: t.kind === "SESSIONS" ? (t.sessions ?? 0) - (r.pass.sessionsLeft ?? 0) : 0,
            validDays: t.validDays,
            startsOn: toDbDate(addDays(r.pass.endsOn, -(t.validDays - 1))),
            endsOn: toDbDate(r.pass.endsOn),
          },
        });
        passes++;
      }
    }
  }, { timeout: 60_000 });
  return { error: null, created: good.length, passes };
}
