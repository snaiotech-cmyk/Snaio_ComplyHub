import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { calcQuick, parseQuick, QUICK_HEADERS, QUICK_SAMPLE, quickDate, quickRegRow, quickSiteCodes, type QuickRules } from "@/lib/quick";
import { clmSheets } from "@/lib/registers/clm";
import { PERIOD_BUILDERS } from "@/lib/registers/builders";
import { staticResolver } from "@/lib/registers/load";
import { renderPdf } from "@/lib/registers/render-pdf";
import { plainXlsx } from "@/lib/registers/render-xlsx";
import { SEED_STATUTORY, SEED_TAX_CONFIG } from "@/lib/seeds";
import { quickTemplateCsv, quickTemplateXlsx, readSheet } from "@/lib/services/quick";
import { letterheadFrom } from "@/lib/services/snapshot";

const rec = (vals: string[]) => Object.fromEntries(QUICK_HEADERS.map((h, i) => [h, vals[i] ?? ""]));
const sample = QUICK_SAMPLE.map(rec);

const rules: QuickRules = {
  statutory: { ...SEED_STATUTORY[SEED_STATUTORY.length - 1], lwfEmployee: 20, lwfEmployer: 40, lwfMonths: [12] },
  pt: [], tax: { ...SEED_TAX_CONFIG, slabs: [] } as unknown as QuickRules["tax"], bonusFloor: 7000, bonusEligibility: 21000, minimumWage: 14500,
};

describe("Quick Generate sheet", () => {
  it("reads dates in the usual Indian formats", () => {
    expect(quickDate("02-03-1990")).toBe("1990-03-02");
    expect(quickDate("02/03/1990")).toBe("1990-03-02");
    expect(quickDate("1990-03-02")).toBe("1990-03-02");
    expect(quickDate("2-Mar-1990")).toBe("1990-03-02");
    expect(quickDate("45000")).toBe("2023-03-15");
    expect(quickDate("31-02-2026")).toBe("invalid");
    expect(quickDate("")).toBe("");
  });

  it("accepts the template's example rows", () => {
    const { rows, errors } = parseQuick(sample);
    expect(errors).toEqual([]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ state: "Tamil Nadu", month: 11, year: 2026, code: "E001", gender: "Male", doj: "2025-04-01", basicDa: 15500 });
  });

  it("matches headers loosely and month names", () => {
    const loose = sample.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.toLowerCase().replace(/_/g, " "), k === "Wage_Month" ? "Nov" : v])));
    const { rows, errors } = parseQuick(loose);
    expect(errors).toEqual([]);
    expect(rows[1].month).toBe(11);
  });

  it("reports every problem with its line number", () => {
    const bad = rec([...QUICK_SAMPLE[0]]);
    bad.State = "Goa"; bad.Wage_Month = "13"; bad.Days_Worked = "29"; bad.Gender = "x"; bad.Date_of_Joining = "2027-01-01"; bad.Basic_DA_Rate = "abc";
    const dup = rec([...QUICK_SAMPLE[0]]);
    const { rows, errors } = parseQuick([sample[0], bad, dup]);
    expect(rows).toHaveLength(1);
    const lines = new Set(errors.map((e) => e.line));
    expect([...lines]).toEqual([3, 4]);
    const msgs = errors.filter((e) => e.line === 3).map((e) => e.message).join(" | ");
    expect(msgs).toMatch(/State/);
    expect(msgs).toMatch(/Wage_Month/);
    expect(msgs).toMatch(/Gender/);
    expect(msgs).toMatch(/Basic_DA_Rate/);
    expect(errors.find((e) => e.line === 4)!.message).toMatch(/twice/);
  });

  it("days cannot exceed the month, and a missing column stops the upload", () => {
    const over = rec([...QUICK_SAMPLE[0]]);
    over.Days_Worked = "27";
    expect(parseQuick([over]).errors[0].message).toMatch(/more than the 30 days/);
    const { Employee_ID: _drop, ...noId } = sample[0];
    void _drop;
    expect(parseQuick([noId]).errors[0].message).toMatch(/Missing columns: Employee_ID/);
  });

  it("calculates with the rules: bonus ceiling is the higher of Rs 7,000 or the state minimum wage", () => {
    const { rows } = parseQuick(sample);
    const p = calcQuick(rows[0], rules);
    expect(p.paidDays).toBe(30);
    expect(p.gross).toBeGreaterThan(17550);
    expect(p.epfEmployee).toBeGreaterThan(0);
    expect(p.bonusEligible).toBe(true);
    expect(p.bonusWages).toBeCloseTo(14500, 0);
    expect(calcQuick(rows[0], { ...rules, minimumWage: 0 }).bonusWages).toBeCloseTo(7000, 0);
    // other deductions reach the payslip
    expect(calcQuick(rows[1], rules).otherDeductions).toBe(200);
  });

  it("workers without UAN or ESI number pay no PF or ESI", () => {
    const { rows } = parseQuick(sample);
    const code = quickSiteCodes(rows);
    const reg = quickRegRow(rows[1], calcQuick(rows[1], rules), code(rows[1]));
    expect(reg.pay.epfEmployee).toBe(0);
    expect(reg.pay.esiEmployee).toBe(0);
    expect(reg.pay.netPay).toBeCloseTo(reg.pay.gross - reg.pay.totalDeductions, 2);
    expect(reg.muster.slice(0, 9).every((c) => c === "-")).toBe(true);
    expect(reg.site.code).toBe("Q01");
  });

  it("every register builds from a Quick sheet", async () => {
    const { rows } = parseQuick(sample);
    const code = quickSiteCodes(rows);
    const reg = rows.map((r) => quickRegRow(r, calcQuick(r, rules), code(r)));
    const lh = letterheadFrom({ companyName: "Quick Co" });
    for (const [k, b] of Object.entries(PERIOD_BUILDERS)) {
      const doc = b({ rows: reg, lh, forms: staticResolver, label: "Nov 2026", fy: 2026, year: 2026, half: { year: 2026, half: 2 } });
      expect((await renderPdf(doc)).length, k).toBeGreaterThan(500);
    }
  });

  it("template round trip: Excel and CSV templates read back into the same rows", async () => {
    const x = await readSheet("t.xlsx", new Uint8Array(await quickTemplateXlsx()));
    expect(parseQuick(x).errors).toEqual([]);
    expect(parseQuick(x).rows[0].uan).toBe("101200000001");
    const c = await readSheet("t.csv", new TextEncoder().encode("﻿" + quickTemplateCsv()));
    expect(parseQuick(c).rows).toHaveLength(2);
  });

  it("reads typed Excel cells (numbers and real dates)", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Data");
    ws.addRow([...QUICK_HEADERS]);
    const v: (string | number | Date)[] = [...QUICK_SAMPLE[0]];
    v[9] = new Date(Date.UTC(1990, 2, 2)); v[10] = new Date(Date.UTC(2025, 3, 1)); v[15] = 25; v[21] = 15500; v[13] = 101200000001;
    ws.addRow(v);
    const recs = await readSheet("typed.xlsx", new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer));
    const { rows, errors } = parseQuick(recs);
    expect(errors).toEqual([]);
    expect(rows[0]).toMatchObject({ dob: "1990-03-02", doj: "2025-04-01", worked: 25, uan: "101200000001" });
  });
});

describe("CLM export", () => {
  it("has the documented sheets and one line per worker-month", async () => {
    const { rows } = parseQuick(sample);
    const code = quickSiteCodes(rows);
    const reg = rows.map((r) => quickRegRow(r, calcQuick(r, rules), code(r)));
    const sheets = clmSheets(reg, letterheadFrom({ companyName: "Quick Co", panNo: "ABCDE1234F" }));
    expect(sheets.map((s) => s.name)).toEqual(["Contractor", "Sites", "Employees", "Attendance", "Wages", "Statutory", "Summary"]);
    expect(sheets.find((s) => s.name === "Wages")!.rows).toHaveLength(2);
    expect(sheets.find((s) => s.name === "Attendance")!.headers).toContain("D31");
    expect(sheets.find((s) => s.name === "Summary")!.rows[0].slice(4, 7)).toEqual([2, 1, 1]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await plainXlsx(sheets)) as unknown as ArrayBuffer);
    expect(wb.getWorksheet("Employees")!.getCell("K2").value).toBe("101200000001");
  });
});
