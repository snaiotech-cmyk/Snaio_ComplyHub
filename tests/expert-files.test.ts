/**
 * The compliance expert's file changes (December 2026): bank salary sheet and the bank's own template, PF and ESI
 * papers, acts and documents per site, and the masters on the guide map.
 */
import ExcelJS from "exceljs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { filingsComplete } from "@/lib/filings";
import { monthGuide, type MonthFacts } from "@/lib/guide";
import { MASTERS } from "@/lib/masters-guide";
import { featureForPath } from "@/lib/plans";
import { buildDocument, PACK_DOCS } from "@/lib/registers/load";
import { renderPdf } from "@/lib/registers/render-pdf";
import { addBankTemplate, bankTemplateView, fillBankTemplate, guessToken, saveBankColumns } from "@/lib/services/bank-templates";
import { addFiling, listFilings, openFiling, removeFiling } from "@/lib/services/filings";
import { mastersFor, monthFacts } from "@/lib/services/guide";
import { allowedPeriods, setSiteDoc, siteSetup, siteSummary } from "@/lib/services/site-docs";
import { ensureCompanyActs, monthTracker } from "@/lib/services/statutory";
import { decemberCompany, freshDb, periodFor, testUrl } from "./helpers/db";

describe("bank headings", () => {
  it("knows what the usual headings ask for", () => {
    const want: Record<string, string | null> = { "Sl. No": "SNO", "Beneficiary Name": "NAME", "Beneficiary Account Number": "ACCOUNT", "A/C No": "ACCOUNT", "Debit Account No.": "DEBIT_ACCOUNT", "IFSC Code": "IFSC", "Bank Name": "BANK",
      "Amount (Rs.)": "AMOUNT", "Net Salary": "AMOUNT", "Employee ID": "EMPID", Remarks: "NARRATION", "Value Date": "PAYDATE", "Transaction Type": "MODE", "Account Type": null, "Beneficiary Account Name": "NAME", Branch: null };
    for (const [h, t] of Object.entries(want)) expect(guessToken(h), h).toBe(t);
  });
});

describe("guide map papers", () => {
  const f = (o: Partial<MonthFacts>): MonthFacts => ({ year: 2026, month: 12, today: "2027-01-08", activeSites: 1, periods: [{ status: "Approved", hasAttendance: true }], tasks: {}, totals: { tds: 0, pt: 0, lwf: 0, pf: 100, esi: 0 }, ...o });
  const st = (x: MonthFacts, k: string) => monthGuide(x).find((s) => s.key === k)!.state;
  it("ticks when every needed paper is there, and does not make old months late", () => {
    expect(st(f({}), "pf-proof")).toBe("due");
    expect(st(f({ filings: ["pf-challan", "pf-ecr"] }), "pf-proof")).toBe("due");
    expect(st(f({ filings: ["pf-challan", "pf-ecr", "pf-payment"] }), "pf-proof")).toBe("done");
    expect(st(f({}), "esi-proof")).toBe("na");
    expect(st(f({ month: 8 }), "pf-proof")).toBe("na");
    expect(filingsComplete("ESI", ["esi-challan", "esi-contribution"])).toBe(true);
  });
});

const d = testUrl ? describe : describe.skip;
d("files on Postgres", () => {
  let client: postgres.Sql, db: DB, t: number;
  let tn: Awaited<ReturnType<typeof periodFor>>;
  beforeAll(async () => { ({ client, db } = await freshDb()); t = await decemberCompany(db); tn = await periodFor(db, t, "FT-TN-01"); await ensureCompanyActs(db, t); }, 120_000);
  afterAll(async () => { await client?.end(); });

  it("bank salary sheet: every paid worker, the total, signed, and not in the register pack", async () => {
    const r = await buildDocument(db, t, { doc: "bank-sheet", periods: String(tn.p.id) });
    if ("error" in r) throw new Error(r.error);
    const recs = await db.select().from(schema.payrollRecords).where(eq(schema.payrollRecords.periodId, tn.p.id));
    const s = r.model.sections[0];
    expect(s.table!.footer![6]).toBeCloseTo(s.table!.rows.reduce((a, x) => a + (x[6] as number), 0), 2);
    expect(s.table!.rows.length + (r.model.notes?.[0].split(", ").length ?? 1) - 1).toBeGreaterThan(0);
    expect(s.table!.rows.length).toBeLessThanOrEqual(recs.length);
    expect(s.signature).toBe(true);
    expect((await renderPdf(r.model)).length).toBeGreaterThan(1000);
    expect(PACK_DOCS).not.toContain("bank-sheet");
  });

  it("fills the bank's own template and keeps the rest of the file", async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("Read me").getCell("A1").value = "Bank instructions";
    const ws = wb.addWorksheet("Bulk");
    ws.getCell("A1").value = "INDIAN BANK BULK UPLOAD";
    ws.getRow(3).values = ["S.No", "Beneficiary Name", "Beneficiary Account No", "IFSC Code", "Amount", "Remarks", "Branch code"];
    ws.getRow(3).font = { bold: true };
    ws.getRow(4).values = [1, "SAMPLE", "123", "IDIB000X", 1, "sample", "001"];
    const bytes = new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer);
    await expect(addBankTemplate(db, t, { bankName: "X", fileName: "x.xlsx", bytes: new TextEncoder().encode("not excel") })).rejects.toThrow(/could not be read/);
    const empty = new ExcelJS.Workbook(); empty.addWorksheet("A").getCell("A1").value = "hello";
    await expect(addBankTemplate(db, t, { bankName: "X", fileName: "x.xlsx", bytes: new Uint8Array((await empty.xlsx.writeBuffer()) as ArrayBuffer) })).rejects.toThrow(/No heading row/);
    const id = await addBankTemplate(db, t, { bankName: "Indian Bank", fileName: "bulk.xlsx", bytes, debitAccount: "999" });
    const v = await bankTemplateView(db, t, id);
    expect(v).toMatchObject({ sheet: "Bulk", headerRow: 3, columns: { 1: "SNO", 2: "NAME", 3: "ACCOUNT", 4: "IFSC", 5: "AMOUNT", 6: "NARRATION" } });
    await expect(saveBankColumns(db, t, id, { columns: { 2: "NAME" } })).rejects.toThrow(/account number/);
    await saveBankColumns(db, t, id, { columns: { ...v.columns, 7: "=00123", 99999: "NAME", 8: "DROP TABLE" }, debitAccount: "999" });
    const r = await fillBankTemplate(db, t, id, [tn.p.id]);
    const out = new ExcelJS.Workbook(); await out.xlsx.load(r.body as unknown as ArrayBuffer);
    expect(out.getWorksheet("Read me")!.getCell("A1").text).toBe("Bank instructions");
    const o = out.getWorksheet("Bulk")!;
    expect(o.getCell("A1").text).toBe("INDIAN BANK BULK UPLOAD");
    expect(r.count).toBeGreaterThan(0);
    expect(o.getCell(4, 2).text).not.toBe("SAMPLE");
    expect(typeof o.getCell(4, 3).value).toBe("string");
    expect(o.getCell(4, 7).text).toBe("00123");
    let sum = 0; for (let i = 0; i < r.count; i++) sum += Number(o.getCell(4 + i, 5).value);
    expect(sum).toBeCloseTo(r.total, 2);
    expect(o.getCell(4 + r.count, 3).text).toBe("");
    await expect(fillBankTemplate(db, t + 1, id, [tn.p.id])).rejects.toThrow(/not found/);
  });

  it("PF and ESI papers are kept per month, for the company only", async () => {
    const pdf = new TextEncoder().encode("%PDF-1.4 test");
    const add = (kind: string, o = {}) => addFiling(db, t, { year: 2026, month: 12, kind, name: "challan.pdf", bytes: pdf, ...o }, "Owner");
    await expect(add("nope")).rejects.toThrow(/which paper/);
    await expect(add("pf-challan", { name: "a.exe" })).rejects.toThrow();
    await expect(add("pf-challan", { name: "a.png" })).rejects.toThrow(/does not look/);
    const r = await add("pf-challan", { amount: "12,345", refNo: "TRRN1", paidOn: "2027-01-10" });
    expect(r).toMatchObject({ amount: 12345, refNo: "TRRN1", paidOn: "2027-01-10" });
    await add("pf-ecr"); await add("pf-payment");
    expect((await monthFacts(db, t, 2026, 12)).filings!.sort()).toEqual(["pf-challan", "pf-ecr", "pf-payment"]);
    expect(await listFilings(db, t, 2026, 11)).toHaveLength(0);
    expect(await openFiling(db, t + 1, r.id)).toBeNull();
    await expect(removeFiling(db, t + 1, r.id)).rejects.toThrow(/not found/);
    await removeFiling(db, t, r.id);
    expect(await listFilings(db, t, 2026, 12)).toHaveLength(2);
  });

  it("a document switched off for a site is not made there", async () => {
    const all = (await db.select({ id: schema.periods.id }).from(schema.periods).where(and(eq(schema.periods.tenantId, t), eq(schema.periods.month, 12)))).map((x) => x.id);
    expect((await allowedPeriods(db, t, "overtime-register", all)).sort()).toEqual([...all].sort());
    const s = await siteSetup(db, t, tn.s.id);
    const x = s.list.flatMap((a) => a.docs.map((d) => ({ ...d, act: a.act }))).find((d) => d.doc.builderKey === "overtime-register")!;
    const before = (await monthTracker(db, t, 2026, 12, null)).rows.find((r) => r.doc.id === x.doc.id)!;
    await setSiteDoc(db, t, tn.s.id, "doc", x.doc.id, false);
    expect(await allowedPeriods(db, t, "overtime-register", all)).not.toContain(tn.p.id);
    expect(await buildDocument(db, t, { doc: "overtime-register", periods: String(tn.p.id) })).toMatchObject({ off: true });
    expect("error" in (await buildDocument(db, t, { doc: "wage-register", periods: String(tn.p.id) }))).toBe(false);
    const after = (await monthTracker(db, t, 2026, 12, null)).rows.find((r) => r.doc.id === x.doc.id);
    expect(after?.siteCount ?? 0).toBe(before.siteCount - 1);
    expect((await siteSummary(db, t, [tn.s.id]))[0]).toMatchObject({ total: s.total, on: s.total - 1 });
    // the whole act off, and on again
    await setSiteDoc(db, t, tn.s.id, "act", x.act.id, false);
    expect(await buildDocument(db, t, { doc: "wage-register", periods: String(tn.p.id) })).toMatchObject({ off: true });
    const [w] = await db.select().from(schema.placements).where(eq(schema.placements.siteId, tn.s.id)).limit(1);
    expect(await buildDocument(db, t, { doc: "employment-card", employee: String(w.employeeId) })).toMatchObject({ off: true });
    expect("error" in (await buildDocument(db, t, { doc: "statutory-dues", periods: String(tn.p.id) }))).toBe(false);
    await setSiteDoc(db, t, tn.s.id, "act", x.act.id, true); await setSiteDoc(db, t, tn.s.id, "doc", x.doc.id, true);
    expect((await siteSetup(db, t, tn.s.id)).on).toBe(s.total);
    await expect(setSiteDoc(db, t + 1, tn.s.id, "act", x.act.id, false)).rejects.toThrow(/not found/);
  });

  it("lists the masters of the plan with their counts", async () => {
    const full = await mastersFor(db, t, [...new Set(MASTERS.map((m) => featureForPath(m.href)).filter(Boolean))] as string[]);
    expect(full).toHaveLength(MASTERS.length);
    expect(full.find((m) => m.key === "sites")!.count).toBe(6);
    expect((await mastersFor(db, t, ["masters", "payroll"])).some((m) => m.key === "designations")).toBe(false);
  });
});
