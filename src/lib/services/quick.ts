/** Quick Generate batches: upload a sheet, calculate with the company's rules, build documents from it. */
import ExcelJS from "exceljs";
import { getDocDef } from "../docs";
import Papa from "papaparse";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { DB } from "../db";
import { companyProfile, minimumWages, quickBatches, quickRows } from "../db/schema";
import type { PayrollResult } from "../payroll/engine";
import { r2 } from "../payroll/round";
import { calcQuick, parseQuick, QUICK_HEADERS, QUICK_HELP, QUICK_SAMPLE, quickRegRow, quickSiteCodes, type QuickError, type QuickInput } from "../quick";
import { PERIOD_BUILDERS } from "../registers/builders";
import { formResolver } from "../registers/load";
import type { DocModel } from "../registers/model";
import type { RegRow } from "../registers/types";
import { UserError } from "./monthly";
import { monthEnd, rulesLoader } from "./rules";
import { letterheadFrom, loadLetterhead } from "./snapshot";

export const QUICK_MAX_ROWS = 10000;

/** Reads a CSV or XLSX upload into header -> value records. */
export async function readSheet(fileName: string, bytes: Uint8Array): Promise<Record<string, string>[]> {
  const isXlsx = /\.xlsx$/i.test(fileName) || (bytes[0] === 0x50 && bytes[1] === 0x4b);
  if (!isXlsx) {
    const decoded = new TextDecoder("utf-8").decode(bytes);
    const text = decoded.charCodeAt(0) === 0xfeff ? decoded.slice(1) : decoded;
    return Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: true, transform: (v) => v.trim() }).data;
  }
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes as unknown as ArrayBuffer);
  const ws = wb.worksheets.find((w) => w.name.toLowerCase().startsWith("data")) ?? wb.worksheets[0];
  if (!ws) return [];
  const cellText = (v: ExcelJS.CellValue): string => {
    if (v == null) return "";
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if (typeof v === "object") {
      if ("result" in v) return cellText(v.result as ExcelJS.CellValue);
      if ("richText" in v) return v.richText.map((t) => t.text).join("");
      if ("text" in v) return String(v.text);
      return "";
    }
    return String(v);
  };
  const header: string[] = [];
  ws.getRow(1).eachCell({ includeEmpty: true }, (c, i) => { header[i - 1] = cellText(c.value).trim(); });
  const out: Record<string, string>[] = [];
  ws.eachRow({ includeEmpty: false }, (row, n) => {
    if (n === 1) return;
    const rec: Record<string, string> = {};
    header.forEach((h, i) => { if (h) rec[h] = cellText(row.getCell(i + 1).value).trim(); });
    out.push(rec);
  });
  return out;
}

/** The template workbook: a Data sheet with the 24 columns and two example rows, and a Help sheet. */
export async function quickTemplateXlsx(): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Data");
  ws.addRow([...QUICK_HEADERS]).font = { bold: true };
  for (const r of QUICK_SAMPLE) ws.addRow(r);
  QUICK_HEADERS.forEach((h, i) => { ws.getColumn(i + 1).width = Math.max(12, h.length + 2); ws.getColumn(i + 1).numFmt = "@"; });
  ws.views = [{ state: "frozen", ySplit: 1 }];
  const help = wb.addWorksheet("Help");
  help.addRow(["Column", "What to enter"]).font = { bold: true };
  for (const h of QUICK_HEADERS) help.addRow([h, QUICK_HELP[h]]);
  help.addRow([]);
  help.addRow(["", "One row per worker per site per month. Replace the two example rows with your data. Days must not add up to more than the days in the month."]);
  help.getColumn(1).width = 24;
  help.getColumn(2).width = 80;
  return Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

export const quickTemplateCsv = () => [QUICK_HEADERS.join(","), ...QUICK_SAMPLE.map((r) => r.join(","))].join("\n") + "\n";

interface StoredRow { input: QuickInput; pay: PayrollResult; site: string }

/** Parses, checks and calculates a sheet; saves the batch even when some lines fail. */
export async function createQuickBatch(db: DB, tenantId: number, opts: { userId: number; name: string; fileName: string; bytes: Uint8Array }) {
  const records = await readSheet(opts.fileName, opts.bytes);
  if (records.length > QUICK_MAX_ROWS) throw new UserError(`The sheet has ${records.length} rows; the limit is ${QUICK_MAX_ROWS}. Split it by month or site.`);
  const { rows, errors } = parseQuick(records);
  const rules = rulesLoader(db, tenantId);
  const mw = await db.select().from(minimumWages).where(and(eq(minimumWages.tenantId, tenantId), eq(minimumWages.active, true)));
  /** bonus ceiling: the state's lowest unskilled minimum wage in force at the month end */
  const stateMw = (state: string, y: number, m: number) => {
    const on = monthEnd(y, m);
    const rs = mw.filter((r) => r.stateName === state && r.skill === "Unskilled" && r.effectiveFrom <= on && (!r.effectiveTo || r.effectiveTo >= on));
    return rs.length ? Math.min(...rs.map((r) => r2(r.basicPerMonth + r.vdaPerMonth))) : 0;
  };
  const tax = await rules.tax();
  const siteOf = quickSiteCodes(rows);
  const stored: StoredRow[] = [];
  for (const r of rows) {
    const { statutory, pt, bonus } = await rules.forState(r.state, r.year, r.month);
    const pay = calcQuick(r, { statutory, pt, tax, bonusFloor: bonus.calcFloor, bonusEligibility: bonus.eligibilityLimit, minimumWage: stateMw(r.state, r.year, r.month) });
    stored.push({ input: r, pay, site: siteOf(r) });
  }
  const [co] = await db.select().from(companyProfile).where(eq(companyProfile.tenantId, tenantId));
  return db.transaction(async (tx) => {
    const t = tx as unknown as DB;
    const [b] = await t.insert(quickBatches).values({
      tenantId, name: opts.name.slice(0, 120) || opts.fileName, fileName: opts.fileName, rowsOk: stored.length, rowsFailed: new Set(errors.map((e) => e.line)).size,
      errors: errors.slice(0, 2000), company: co ?? {}, createdBy: opts.userId,
      events: { template: "", upload: new Date().toISOString() } as Record<string, string>,
    }).returning();
    for (let i = 0; i < stored.length; i += 500) {
      await t.insert(quickRows).values(stored.slice(i, i + 500).map((s) => ({ tenantId, batchId: b.id, line: s.input.line, data: s })));
    }
    return { batch: b, ok: stored.length, errors };
  });
}

export async function getBatch(db: DB, tenantId: number, id: number) {
  const [b] = await db.select().from(quickBatches).where(and(eq(quickBatches.tenantId, tenantId), eq(quickBatches.id, id)));
  return b ?? null;
}

export async function listBatches(db: DB, tenantId: number) {
  return db.select({ id: quickBatches.id, name: quickBatches.name, fileName: quickBatches.fileName, rowsOk: quickBatches.rowsOk, rowsFailed: quickBatches.rowsFailed, createdAt: quickBatches.createdAt, events: quickBatches.events })
    .from(quickBatches).where(eq(quickBatches.tenantId, tenantId)).orderBy(desc(quickBatches.id)).limit(50);
}

export async function batchRegRows(db: DB, tenantId: number, batchId: number): Promise<RegRow[]> {
  const rows = await db.select({ data: quickRows.data }).from(quickRows).where(and(eq(quickRows.tenantId, tenantId), eq(quickRows.batchId, batchId))).orderBy(asc(quickRows.line));
  return rows.map(({ data }) => {
    const s = data as StoredRow;
    return quickRegRow(s.input, s.pay, s.site);
  }).sort((a, b) => a.site.code.localeCompare(b.site.code) || a.year - b.year || a.month - b.month || a.emp.code.localeCompare(b.emp.code));
}

/** Records a guide step of the batch (documents viewed, pack downloaded, ...). */
export async function markBatchEvent(db: DB, tenantId: number, batchId: number, key: string) {
  await db.update(quickBatches).set({ events: sql`${quickBatches.events} || jsonb_build_object(${key}::text, ${new Date().toISOString()}::text)` })
    .where(and(eq(quickBatches.tenantId, tenantId), eq(quickBatches.id, batchId)));
}

export const QUICK_DOCS = Object.keys(PERIOD_BUILDERS);

/** The Quick documents the company switched on under Statutory (all of them while it has no acts at all). */
export async function enabledQuickDocs(db: DB, tenantId: number) {
  const { listActs } = await import("./statutory");
  const list = await listActs(db, tenantId);
  if (!list.length) return QUICK_DOCS;
  const on = new Set(list.flatMap((x) => x.docs).filter((d) => d.kind === "builtin" && d.builderKey).map((d) => d.builderKey!));
  return QUICK_DOCS.filter((k) => on.has(k));
}

/** Records a Quick document in the generated documents archive, with the wage months of the batch. */
export async function logQuick(db: DB, u: { id: number; name: string; tenantId: number }, batchId: number, docKey: string, title: string, format: "view" | "pdf" | "xlsx" | "zip") {
  const b = await getBatch(db, u.tenantId, batchId);
  if (!b) return;
  const months = batchSummary(await batchRegRows(db, u.tenantId, batchId)).flatMap((s) => s.months);
  const { logGenerated } = await import("./statutory");
  await logGenerated(db, u, { docKey, title, format, periodIds: [], months: [...new Set(months)].sort(), query: { batch: String(batchId) }, label: `Quick Generate · ${b.name}` });
}

/** Builds a register from a batch. Year returns use the months in the batch. */
export async function buildQuickDocument(db: DB, tenantId: number, batchId: number, doc: string): Promise<{ model: DocModel; unverified: boolean } | { error: string }> {
  const b = await getBatch(db, tenantId, batchId);
  if (!b) return { error: "Batch not found." };
  const build = PERIOD_BUILDERS[doc];
  if (!build) return { error: "Unknown document." };
  const rows = await batchRegRows(db, tenantId, batchId);
  if (!rows.length) return { error: "This batch has no valid rows." };
  const base = await formResolver(db, tenantId);
  let unverified = false;
  const forms = (k: string, s?: string) => { const f = base(k, s); if (!f.verified) unverified = true; return f; };
  const current = await loadLetterhead(db, tenantId);
  const lh = { ...letterheadFrom((b.company ?? {}) as Record<string, string>, current.logo) };
  if (!lh.name) Object.assign(lh, current);
  const first = rows[0];
  const fy = first.month >= 4 ? first.year : first.year - 1;
  const model = build({
    rows, lh, forms, label: b.name, fy, year: first.year, half: getDocDef(doc)?.fyHalf ? { year: first.month <= 3 ? first.year - 1 : first.year, half: first.month >= 4 && first.month <= 9 ? 1 : 2 } : { year: first.year, half: first.month <= 6 ? 1 : 2 },
    bonusPct: 8.33, recoveries: [], accidents: [], maternity: [],
  });
  model.fileName = `${model.fileName}`;
  return { model, unverified };
}

export function batchSummary(rows: RegRow[]) {
  const sites = new Map<string, { code: string; name: string; client: string; state: string; months: Set<string>; heads: number; gross: number; net: number; pf: number; esi: number }>();
  for (const r of rows) {
    const s = sites.get(r.site.code) ?? { code: r.site.code, name: r.site.name, client: r.client.name, state: r.site.state, months: new Set<string>(), heads: 0, gross: 0, net: 0, pf: 0, esi: 0 };
    s.months.add(`${r.year}-${String(r.month).padStart(2, "0")}`);
    s.heads++; s.gross += r.pay.gross; s.net += r.pay.netPay; s.pf += r.pay.epfEmployee + r.pay.epfEmployer; s.esi += r.pay.esiEmployee + r.pay.esiEmployer;
    sites.set(r.site.code, s);
  }
  return [...sites.values()].map((s) => ({ ...s, months: [...s.months].sort(), gross: r2(s.gross), net: r2(s.net), pf: r2(s.pf), esi: r2(s.esi) }));
}

export type { QuickError };
