/**
 * The bank's own Excel template: uploaded once, its headings are matched to the salary details, and every month the
 * same file is filled in (its look, other sheets and notes stay as they are).
 */
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { and, desc, eq } from "drizzle-orm";
import type { DB } from "../db";
import { bankTemplates } from "../db/schema";
import { MONTHS } from "../seeds";
import { UserError } from "./monthly";
import { payrollRows } from "./outputs";

export const BANK_TOKENS: { key: string; label: string }[] = [
  { key: "SNO", label: "Serial number" }, { key: "EMPID", label: "Employee ID" }, { key: "NAME", label: "Employee name" }, { key: "ACCOUNT", label: "Employee's account number" },
  { key: "IFSC", label: "IFSC" }, { key: "BANK", label: "Employee's bank" }, { key: "AMOUNT", label: "Net salary" }, { key: "NARRATION", label: "Narration (Salary Dec 2026)" },
  { key: "DEBIT_ACCOUNT", label: "Our debit account" }, { key: "PAYDATE", label: "Payment date" }, { key: "MODE", label: "Payment mode" }, { key: "MOBILE", label: "Mobile" }, { key: "EMAIL", label: "Email" },
];
const MAX = 2 * 1024 * 1024;

/** What a heading most likely asks for. */
export function guessToken(heading: string): string | null {
  const h = heading.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (!h) return null;
  if (/^(s|sl|sr|serial)( ?no| ?number)?$/.test(h)) return "SNO";
  if (/\b(debit|remitter|payer|sender|company|our)\b/.test(h) && /\b(a c|ac|acc|acct|account)\b/.test(h)) return "DEBIT_ACCOUNT";
  if (/ifsc|ifs code/.test(h)) return "IFSC";
  if (/\bbank( name)?$/.test(h)) return "BANK";
  if (/mobile|phone/.test(h)) return "MOBILE";
  if (/e ?mail/.test(h)) return "EMAIL";
  if (/\b(amount|amt|net (pay|salary))\b/.test(h)) return "AMOUNT";
  if (/\b(employee|emp|staff)\b.*\b(id|code|no|number)\b/.test(h)) return "EMPID";
  if (/narration|remark|particular|purpose|payment detail/.test(h)) return "NARRATION";
  if (/\bdate\b/.test(h)) return "PAYDATE";
  if (/\b(mode|payment type|transaction type|txn type|product code)\b/.test(h)) return "MODE";
  if (/\b(account|acct|acc|a c)\b/.test(h) && !/name|type/.test(h)) return "ACCOUNT";
  if (/name/.test(h)) return "NAME";
  return null;
}

async function open(bytes: Uint8Array): Promise<ExcelJS.Workbook> {
  try {
    // a small file can unpack to gigabytes: check before reading it
    const zip = await JSZip.loadAsync(bytes);
    const full = Object.values(zip.files).reduce((s, f) => s + ((f as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0), 0);
    if (full > 40 * 1024 * 1024) throw new UserError("This Excel file is too big inside. Save a copy with only the template and upload that.");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(bytes) as unknown as ArrayBuffer);
    return wb;
  } catch (e) {
    if (e instanceof UserError) throw e;
    throw new UserError("This file could not be read. Upload the bank's template as an Excel .xlsx file (open an old .xls in Excel and use Save as).");
  }
}

/** The heading row: the one in the first 30 rows of any sheet whose cells match the most salary details. */
function findHeadings(wb: ExcelJS.Workbook) {
  let best: { sheet: string; row: number; columns: Record<string, string>; score: number } | null = null;
  for (const ws of wb.worksheets) for (let r = 1; r <= Math.min(ws.rowCount, 30); r++) {
    const columns: Record<string, string> = {}, used = new Set<string>();
    ws.getRow(r).eachCell((c, i) => { const t = guessToken(c.text ?? ""); if (t && !used.has(t)) { columns[i] = t; used.add(t); } });
    const score = used.size + (used.has("ACCOUNT") ? 2 : 0) + (used.has("AMOUNT") ? 2 : 0);
    if (!best || score > best.score) best = { sheet: ws.name, row: r, columns, score };
  }
  return best && best.score >= 4 ? best : null;
}

export async function addBankTemplate(db: DB, tenantId: number, i: { bankName: string; fileName: string; bytes: Uint8Array; debitAccount?: string; paymentMode?: string }) {
  const bankName = i.bankName.trim().slice(0, 100);
  if (!bankName) throw new UserError("Enter the bank's name.");
  if (!i.bytes.length) throw new UserError("Choose the bank's template.");
  if (i.bytes.length > MAX) throw new UserError("The template is larger than 2 MB.");
  const at = findHeadings(await open(i.bytes));
  if (!at) throw new UserError("No heading row was found. The template needs a row with headings such as Name, Account number, IFSC and Amount.");
  const [row] = await db.insert(bankTemplates).values({
    tenantId, bankName, fileName: i.fileName.replace(/[^\w.\- ()]/g, "_").slice(-120), data: Buffer.from(i.bytes).toString("base64"), sheet: at.sheet, headerRow: at.row, columns: at.columns,
    debitAccount: i.debitAccount?.trim().slice(0, 40) || null, paymentMode: i.paymentMode?.trim().slice(0, 40) || null,
  }).returning({ id: bankTemplates.id });
  return row.id;
}

export const bankTemplateList = (db: DB, tenantId: number) => db.select({ id: bankTemplates.id, bankName: bankTemplates.bankName, fileName: bankTemplates.fileName, createdAt: bankTemplates.createdAt })
  .from(bankTemplates).where(eq(bankTemplates.tenantId, tenantId)).orderBy(desc(bankTemplates.id));

async function row(db: DB, tenantId: number, id: number) {
  const [t] = await db.select().from(bankTemplates).where(and(eq(bankTemplates.tenantId, tenantId), eq(bankTemplates.id, id)));
  if (!t) throw new UserError("Bank template not found.");
  return t;
}

/** The template with its headings, to match them by hand. */
export async function bankTemplateView(db: DB, tenantId: number, id: number) {
  const t = await row(db, tenantId, id);
  const ws = (await open(Buffer.from(t.data, "base64"))).getWorksheet(t.sheet);
  const headings: { col: number; text: string }[] = [];
  ws?.getRow(t.headerRow).eachCell((c, col) => { if (c.text?.trim()) headings.push({ col, text: c.text.trim().slice(0, 80) }); });
  return { id: t.id, bankName: t.bankName, sheet: t.sheet, headerRow: t.headerRow, columns: t.columns, debitAccount: t.debitAccount, paymentMode: t.paymentMode, headings };
}

export async function saveBankColumns(db: DB, tenantId: number, id: number, i: { columns: Record<string, string>; debitAccount?: string; paymentMode?: string }) {
  await row(db, tenantId, id);
  const ok = new Set(BANK_TOKENS.map((t) => t.key));
  const columns = Object.fromEntries(Object.entries(i.columns).filter(([c, v]) => /^\d{1,3}$/.test(c) && (ok.has(v) || /^=./.test(v))).map(([c, v]) => [c, v.slice(0, 100)]));
  const has = new Set(Object.values(columns));
  for (const need of ["ACCOUNT", "AMOUNT"]) if (!has.has(need)) throw new UserError(`Choose the column for: ${BANK_TOKENS.find((t) => t.key === need)!.label}.`);
  await db.update(bankTemplates).set({ columns, debitAccount: i.debitAccount?.trim().slice(0, 40) || null, paymentMode: i.paymentMode?.trim().slice(0, 40) || null }).where(and(eq(bankTemplates.tenantId, tenantId), eq(bankTemplates.id, id)));
}

export async function removeBankTemplate(db: DB, tenantId: number, id: number) {
  await db.delete(bankTemplates).where(and(eq(bankTemplates.tenantId, tenantId), eq(bankTemplates.id, id)));
}

/** The bank's file with one row per worker. Workers without an account or IFSC are left out and listed. */
export async function fillBankTemplate(db: DB, tenantId: number, id: number, periodIds: number[], payDate = new Date().toISOString().slice(0, 10)) {
  const t = await row(db, tenantId, id);
  const wb = await open(Buffer.from(t.data, "base64"));
  const ws = wb.getWorksheet(t.sheet);
  if (!ws) throw new UserError("The template's sheet was not found. Upload the template again.");
  const cols = Object.entries(t.columns).map(([c, v]) => ({ col: Number(c), v }));
  const acc = cols.find((c) => c.v === "ACCOUNT")?.col ?? 1;
  // the bank's sample rows under the headings are emptied
  for (let r = t.headerRow + 1; r <= ws.rowCount && ws.getCell(r, acc).text?.trim(); r++) ws.getRow(r).eachCell((c) => { c.value = null; });
  const missing: { code: string; name: string; reason: string }[] = [];
  let n = 0, total = 0;
  for (const { r, e, per } of await payrollRows(db, tenantId, periodIds)) {
    if (r.netPay <= 0) continue;
    if (!e.accountNumber || !e.ifsc) { missing.push({ code: e.employeeCode, name: e.name, reason: "No bank account or IFSC" }); continue; }
    n++; total += r.netPay;
    const v: Record<string, string | number> = {
      SNO: n, EMPID: e.employeeCode, NAME: e.name, ACCOUNT: e.accountNumber, IFSC: e.ifsc, BANK: e.bankName ?? "", AMOUNT: r.netPay, NARRATION: `Salary ${MONTHS[per.month - 1].slice(0, 3)} ${per.year}`,
      DEBIT_ACCOUNT: t.debitAccount ?? "", PAYDATE: payDate.split("-").reverse().join("/"), MODE: t.paymentMode ?? "NEFT", MOBILE: e.contactNo ?? "", EMAIL: e.email ?? "",
    };
    for (const { col, v: token } of cols) {
      const c = ws.getCell(t.headerRow + n, col);
      c.value = token.startsWith("=") ? token.slice(1) : v[token] ?? "";
      // long numbers stay as typed, not 1.23E+15
      if (["ACCOUNT", "DEBIT_ACCOUNT", "MOBILE", "EMPID"].includes(token)) c.numFmt = "@";
      if (token === "AMOUNT") c.numFmt = "0.00";
    }
  }
  return { body: Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer), missing, count: n, total: Math.round(total * 100) / 100, bankName: t.bankName };
}
