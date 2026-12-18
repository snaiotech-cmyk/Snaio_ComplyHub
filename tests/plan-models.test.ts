/**
 * Plan models: Basic sheet to documents; Standard one site, employee master and the month's payroll figures
 * uploaded; Professional every module with attendance uploads by period; and the Developer Admin's delete of test
 * companies. DB parts need TEST_DATABASE_URL.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { and, eq, sql } from "drizzle-orm";
import type postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { featureForPath, SYSTEM_PLANS } from "@/lib/plans";
import { buildDocument } from "@/lib/registers/load";
import { importRange, rangeDays, rangeTemplateXlsx } from "@/lib/services/attendance-range";
import { deleteCompanies } from "@/lib/services/companies";
import { ensurePlatform } from "@/lib/services/central";
import { figuresTemplateXlsx, importFigures, parseFigures } from "@/lib/services/payroll-import";
import { createCompany } from "@/lib/tenant-setup";
import { decemberCompany, freshDb, testUrl } from "./helpers/db";

const plan = (c: string) => SYSTEM_PLANS.find((p) => p.code === c)!;

describe("plan models", () => {
  it("Basic: sheet to documents in PDF and Excel, nothing else", () => {
    expect(plan("basic").features).toEqual(["quick", "pdf", "excel"]);
  });
  it("Standard: one site, the employee master, payroll run here or its figures uploaded; no HR modules, approvals or Quick Generate", () => {
    const f = plan("standard").features;
    expect(plan("standard").limits.sites).toBe(1);
    for (const k of ["masters", "payroll", "payroll-import", "registers", "returns", "excel", "assistant"]) expect(f).toContain(k);
    for (const k of ["quick", "hr-modules", "joining", "exits", "daily-attendance", "approvals", "employee-portal"]) expect(f).not.toContain(k);
    for (const p of ["/r/placements", "/r/leave-types", "/r/departments", "/r/designations", "/r/hr-templates", "/leave", "/hr", "/exits", "/transfers", "/approvals", "/quick"]) {
      expect(f.includes(featureForPath(p)!), p).toBe(false);
    }
    for (const p of ["/r/employees", "/r/sites", "/r/clients", "/payroll-upload", "/monthly", "/r/minimum-wages", "/statutory", "/reports"]) {
      const need = featureForPath(p);
      expect(!need || f.includes(need), p).toBe(true);
    }
  });
  it("Professional: every module for Site HRs; Enterprise adds the employee portal", () => {
    const p = plan("professional").features;
    for (const k of ["payroll", "joining", "exits", "daily-attendance", "approvals", "site-access", "report-builder"]) expect(p).toContain(k);
    expect(p).not.toContain("employee-portal");
    expect(p).not.toContain("quick");
    expect(plan("enterprise").features).toEqual(expect.arrayContaining([...p, "employee-portal", "mobile-checkin", "divisions"]));
  });
  it("cuts the attendance period: day, week, half-month, month, never past today", () => {
    expect(rangeDays("day", "2026-11-05", "2026-12-18")).toEqual(["2026-11-05"]);
    expect(rangeDays("week", "2026-11-28", "2026-12-18")).toEqual(["2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]);
    expect(rangeDays("half", "2026-11-20", "2026-12-18")).toHaveLength(15);
    expect(rangeDays("half", "2026-11-03", "2026-12-18")[0]).toBe("2026-11-01");
    expect(rangeDays("month", "2026-12-10", "2026-12-18")).toHaveLength(18);
    expect(() => rangeDays("day", "2026-12-25", "2026-12-18")).toThrow(/still to come/);
  });
  it("reads payroll figures and checks them line by line", () => {
    const { rows, errors } = parseFigures([
      { "Employee ID": "E1", "Paid days": "30", Basic: "10000", DA: "2000", "PF (employee)": "1440", "Payment date": "07-12-2026" },
      { "Employee ID": "E2", "Paid days": "40" },
      { "Employee ID": "E3", Basic: "abc" },
      { "Employee ID": "E4", Basic: "1000", Gross: "1000", "Total deductions": "0", "Net pay": "500" },
      { "Employee ID": "", Basic: "" },
    ], 31);
    expect(rows).toHaveLength(1);
    expect(rows[0].v).toMatchObject({ gross: 12000, totalDeductions: 1440, netPay: 10560 });
    expect(rows[0].paymentDate).toBe("2026-12-07");
    expect(errors.map((e) => e.line)).toEqual([3, 4, 5]);
  });
});

const d = testUrl ? describe : describe.skip;

async function sheet(rows: (string | number)[][]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("s");
  for (const r of rows) ws.addRow(r);
  return new Uint8Array((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

d("plan models on Postgres", () => {
  let client: postgres.Sql;
  let db: DB;
  let tid: number;
  let std: number;

  beforeAll(async () => {
    ({ client, db } = await freshDb());
    await ensurePlatform(db);
    tid = await decemberCompany(db);
    std = (await createCompany(db, { companyName: "Standard Co", ownerName: "S", ownerEmail: "s@std.test", passwordHash: "x" })).tenant.id;
  }, 120_000);
  afterAll(async () => { await client?.end(); });

  it("Standard: uploads the month's figures for the one site and makes the registers from them", async () => {
    const [cl] = await db.insert(schema.clients).values({ tenantId: std, clientCode: "C1", clientName: "Client A" }).returning();
    const [site] = await db.insert(schema.sites).values({ tenantId: std, clientId: cl.id, siteCode: "S1", siteName: "Head office", stateName: "Karnataka" }).returning();
    await db.insert(schema.employees).values([
      { tenantId: std, employeeCode: "E001", name: "Anu", gender: "Female" },
      { tenantId: std, employeeCode: "E002", name: "Bala", gender: "Male" },
    ]);
    // the template lists the employees
    const tpl = new ExcelJS.Workbook();
    await tpl.xlsx.load((await figuresTemplateXlsx(db, std, site.id)) as unknown as ArrayBuffer);
    expect(tpl.worksheets[0].getRow(2).getCell(1).value).toBe("E001");

    const head = ["Employee ID", "Employee name", "Designation", "Date of joining", "Paid days", "Basic", "DA", "HRA", "PF (employee)", "ESI (employee)", "Professional tax"];
    const bad = await importFigures(db, std, { siteId: site.id, year: 2026, month: 11, fileName: "f.xlsx", bytes: await sheet([head, ["E001", "Anu", "Guard", "01-04-2025", 30, 12000, 3000, 1000, 1800, 120, 200], ["E009", "Who", "", "", 30, 1, 0, 0, 0, 0, 0]]) });
    expect(bad.saved).toBe(0);
    expect(bad.errors[0].message).toMatch(/E009 is not in the employee master/);

    const ok = await importFigures(db, std, { siteId: site.id, year: 2026, month: 11, fileName: "f.xlsx", bytes: await sheet([head,
      ["E001", "Anu", "Guard", "01-04-2025", 30, 12000, 3000, 1000, 1800, 120, 200],
      ["E002", "Bala", "Housekeeper", "", 28, 10000, 2000, 0, 1440, 90, 0]]) });
    expect(ok).toMatchObject({ saved: 2, gross: 28000, net: 28000 - 2120 - 1530 });
    const recs = await db.select().from(schema.payrollRecords).where(eq(schema.payrollRecords.tenantId, std));
    expect(recs.map((r) => r.netPay).sort()).toEqual([10470, 13880]);
    const pls = await db.select().from(schema.placements).where(eq(schema.placements.tenantId, std));
    expect(pls.map((p) => p.designation).sort()).toEqual(["Guard", "Housekeeper"]);
    // the register comes from the uploaded figures, nothing recalculated
    const r = await buildDocument(db, std, { doc: "wage-register", periods: String(ok.periodId) });
    if ("error" in r) throw new Error(r.error);
    expect(JSON.stringify(r.model.sections)).toContain("13880");
    // uploading again replaces the month
    await importFigures(db, std, { siteId: site.id, year: 2026, month: 11, fileName: "f.xlsx", bytes: await sheet([head, ["E001", "Anu", "Guard", "", 30, 12000, 3000, 1000, 1800, 120, 200]]) });
    expect(await db.select().from(schema.payrollRecords).where(eq(schema.payrollRecords.tenantId, std))).toHaveLength(1);
  });

  it("Professional: uploads attendance for a period into the daily marks", async () => {
    const [site] = await db.select().from(schema.sites).where(and(eq(schema.sites.tenantId, tid), eq(schema.sites.siteCode, "FT-KA-01")));
    // December 2026 is open in the test company (payroll processed, not approved)
    const days = rangeDays("week", "2026-12-07", "2026-12-18");
    const tpl = new ExcelJS.Workbook();
    await tpl.xlsx.load((await rangeTemplateXlsx(db, tid, site.id, days)) as unknown as ArrayBuffer);
    const ws = tpl.worksheets[0];
    expect(ws.getRow(1).getCell(3).value).toBe("07-12-2026");
    const codes = [ws.getRow(2).getCell(1).value as string];
    // fill: first worker present all week except a CL on the 9th
    ws.getRow(2).getCell(3).value = "P"; ws.getRow(2).getCell(4).value = "P"; ws.getRow(2).getCell(5).value = "CL";
    const wrong = await importRange(db, tid, 1, site.id, "a.xlsx", new Uint8Array((await tpl.xlsx.writeBuffer()) as ArrayBuffer));
    expect(wrong.errors).toEqual([]);
    expect(wrong.saved).toBeGreaterThanOrEqual(3); // plus the weekly offs the sheet came with
    const marks = await db.select({ day: schema.dailyAttendance.day, code: schema.dailyAttendance.code }).from(schema.dailyAttendance)
      .innerJoin(schema.placements, eq(schema.placements.id, schema.dailyAttendance.placementId)).innerJoin(schema.employees, eq(schema.employees.id, schema.placements.employeeId))
      .where(and(eq(schema.dailyAttendance.tenantId, tid), eq(schema.employees.employeeCode, codes[0])));
    expect(marks.map((m) => `${m.day}:${m.code}`)).toEqual(expect.arrayContaining(["2026-12-07:P", "2026-12-08:P", "2026-12-09:CL"]));
    ws.getRow(2).getCell(6).value = "XX";
    const bad = await importRange(db, tid, 1, site.id, "a.xlsx", new Uint8Array((await tpl.xlsx.writeBuffer()) as ArrayBuffer));
    expect(bad.saved).toBe(0);
    expect(bad.errors[0]).toMatch(/"XX" is not a code/);
  });

  it("Developer Admin deletes test companies with everything in them, never the central masters", async () => {
    const platform = await ensurePlatform(db);
    await expect(deleteCompanies(db, [platform])).rejects.toThrow(/central masters/);
    await expect(deleteCompanies(db, [])).rejects.toThrow(/Tick/);
    const names = await deleteCompanies(db, [tid, std]);
    expect(names.sort()).toEqual(["Standard Co", "Sunrise Facility Services Pvt Ltd"]);
    for (const t of [schema.employees, schema.sites, schema.payrollRecords, schema.periods, schema.users, schema.acts]) {
      const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(t).where(sql`tenant_id in (${tid}, ${std})`);
      expect(n).toBe(0);
    }
    const [{ n: left }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.tenants).where(eq(schema.tenants.id, platform));
    expect(left).toBe(1);
  });
});
