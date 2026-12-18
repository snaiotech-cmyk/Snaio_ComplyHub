/**
 * End to end on a real Postgres database: create a company, import the v19 test pack CSVs
 * through the same import code the screens use, upload December attendance, run payroll for
 * all six sites and compare with the expected payroll, leave balances and statutory files.
 *
 * Needs TEST_DATABASE_URL (a throwaway database: the test drops and recreates its tables).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { getResource } from "@/lib/resources";
import { importCsv } from "@/lib/services/records";
import { importAttendance, openMonth, runPayroll, setPeriodStatus, approveAttendance } from "@/lib/services/monthly";
import { createCompany } from "@/lib/tenant-setup";
import { bankFile, ecrFile, esiFile } from "@/lib/services/outputs";
import { num, readCsv, readText } from "./helpers/fixtures";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

d("full monthly run on Postgres (Sunrise Facility Services, Dec 2026)", () => {
  let client: ReturnType<typeof postgres>;
  let db: DB;
  let tenantId: number;

  beforeAll(async () => {
    client = postgres(url!, { max: 4, onnotice: () => {} });
    await client.unsafe("drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;");
    db = drizzle(client, { schema }) as unknown as DB;
    await migrate(db, { migrationsFolder: "./drizzle" });
    const { tenant } = await createCompany(db, { companyName: "Sunrise Facility Services Pvt Ltd", ownerName: "Test Owner", ownerEmail: "owner@sunrise.example", passwordHash: "x" });
    tenantId = tenant.id;
    // the v19 pack's expected sheet has PF on Basic + DA; the new wage definition is tested in expert-payroll.test.ts
    await db.update(schema.statutoryConfigs).set({ epfWageBasis: "Basic + DA" }).where(eq(schema.statutoryConfigs.tenantId, tenantId));
  });
  afterAll(async () => {
    await client?.end();
  });

  const load = async (key: string, file: string, expectRows: number) => {
    const r = await importCsv(db, tenantId, getResource(key)!, readText(file));
    expect(r.errors, `${file}`).toEqual([]);
    expect(r.inserted + r.updated).toBe(expectRows);
  };

  it("imports masters and people from the test pack", async () => {
    await load("clients", "01_Clients.csv", 3);
    await load("sites", "02_Sites.csv", 6);
    await load("minimum-wages", "03_Minimum_Wages.csv", 17);
    await load("pay-components", "04_Pay_Components_new.csv", 2);
    await load("salary-templates", "05_Salary_Templates.csv", 2);
    await load("template-components", "06_Template_Lines.csv", 3);
    await load("holidays", "07_Holidays.csv", 3);
    await load("employees", "09_Employees.csv", 24);
    await load("placements", "10_Placements.csv", 24);
  });

  it("flags the worker paid below minimum wage (FT-E018)", async () => {
    const rows = await db.select({ code: schema.employees.employeeCode, check: schema.placements.minWageCheck })
      .from(schema.placements).innerJoin(schema.employees, eq(schema.employees.id, schema.placements.employeeId))
      .where(eq(schema.placements.tenantId, tenantId));
    const below = rows.filter((r) => r.check?.startsWith("BELOW")).map((r) => r.code);
    expect(below).toEqual(["FT-E018"]);
  });

  it("opens December for all 6 sites", async () => {
    expect(await openMonth(db, tenantId, 2026, 12)).toBe(6);
    expect(await openMonth(db, tenantId, 2026, 12)).toBe(0);
  });

  it("rejects the error file and accepts the 24-row file", async () => {
    const bad = await importAttendance(db, tenantId, 1, "errors.csv", readText("12_Attendance_Dec2026_errors.csv"));
    expect(bad.saved).toBe(0);
    expect(bad.errors).toHaveLength(6);
    const ok = await importAttendance(db, tenantId, 1, "dec.csv", readText("11_Attendance_Dec2026_all_sites.csv"));
    expect(ok.errors).toEqual([]);
    expect(ok.saved).toBe(24);
    expect(ok.periodIds).toHaveLength(6);
  });

  it("adds monthly inputs and the festival advance", async () => {
    const pl = await db.select({ id: schema.placements.id, code: schema.employees.employeeCode, siteId: schema.placements.siteId })
      .from(schema.placements).innerJoin(schema.employees, eq(schema.employees.id, schema.placements.employeeId)).where(eq(schema.placements.tenantId, tenantId));
    const comps = await db.select().from(schema.payComponents).where(eq(schema.payComponents.tenantId, tenantId));
    const pers = await db.select().from(schema.periods).where(eq(schema.periods.tenantId, tenantId));
    for (const m of readCsv("17_Manual_Monthly_Inputs_Dec2026.csv")) {
      const code = m.Worker.match(/\((FT-E\d+)\)/)![1];
      const p = pl.find((x) => x.code === code)!;
      await db.insert(schema.monthlyInputs).values({
        tenantId, placementId: p.id, periodId: pers.find((x) => x.siteId === p.siteId)!.id,
        componentId: comps.find((c) => c.name === m["Pay Component"])!.id, amount: num(m.Amount), remarks: m.Remarks,
      });
    }
    const a = readCsv("18_Manual_Advance.csv")[0];
    await db.insert(schema.advances).values({
      tenantId, placementId: pl.find((x) => x.code === "FT-E003")!.id, kind: a["Entry Type"], entryDate: "2026-12-05",
      totalAmount: num(a["Total Amount"]), installment: num(a["Monthly Installment"]), balance: num(a["Total Amount"]),
    });
  });

  it("runs payroll for every site and matches 14_Expected_Payroll_Dec2026.csv", async () => {
    const pers = await db.select().from(schema.periods).where(eq(schema.periods.tenantId, tenantId));
    for (const p of pers) await approveAttendance(db, tenantId, p.id, "HR").then(() => runPayroll(db, tenantId, p.id));
    // running twice must not recover the advance twice
    for (const p of pers) await approveAttendance(db, tenantId, p.id, "HR").then(() => runPayroll(db, tenantId, p.id));
    const rows = await db.select({ r: schema.payrollRecords, code: schema.employees.employeeCode })
      .from(schema.payrollRecords).innerJoin(schema.employees, eq(schema.employees.id, schema.payrollRecords.employeeId))
      .where(eq(schema.payrollRecords.tenantId, tenantId));
    expect(rows).toHaveLength(24);
    for (const exp of readCsv("14_Expected_Payroll_Dec2026.csv")) {
      const got = rows.find((x) => x.code === exp.Employee)!.r;
      expect.soft(got.gross, `${exp.Employee} gross`).toBeCloseTo(num(exp.Gross), 2);
      expect.soft(got.epfEmployee, `${exp.Employee} EPF`).toBeCloseTo(num(exp["EPF employee"]), 2);
      expect.soft(got.esiEmployee, `${exp.Employee} ESI`).toBeCloseTo(num(exp["ESI employee"]), 2);
      expect.soft(got.pt, `${exp.Employee} PT`).toBeCloseTo(num(exp.PT), 2);
      expect.soft(got.lwfEmployee, `${exp.Employee} LWF`).toBeCloseTo(num(exp["LWF employee"]), 2);
      expect.soft(got.tds, `${exp.Employee} TDS`).toBeCloseTo(num(exp.TDS), 2);
      expect.soft(got.advanceDeduction, `${exp.Employee} advance`).toBeCloseTo(num(exp["Advance recovery"]), 2);
      expect.soft(got.netPay, `${exp.Employee} net`).toBeCloseTo(num(exp["Net pay"]), 2);
      expect.soft(got.ctc, `${exp.Employee} CTC`).toBeCloseTo(num(exp["Total CTC"]), 2);
    }
    const [t] = await db.select({ g: sql<string>`sum(gross)`, n: sql<string>`sum(net_pay)` }).from(schema.payrollRecords).where(eq(schema.payrollRecords.tenantId, tenantId));
    expect(Number(t.g)).toBeCloseTo(621678.49, 2);
    expect(Number(t.n)).toBeCloseTo(553980.49, 2);
    const [adv] = await db.select().from(schema.advances).where(eq(schema.advances.tenantId, tenantId));
    expect(adv.balance).toBe(2000);
  });

  it("posts leave balances that match 15_Expected_Leave_Balances_2026.csv", async () => {
    const rows = await db.select({ b: schema.leaveBalances, code: schema.employees.employeeCode })
      .from(schema.leaveBalances).innerJoin(schema.employees, eq(schema.employees.id, schema.leaveBalances.employeeId))
      .where(and(eq(schema.leaveBalances.tenantId, tenantId), eq(schema.leaveBalances.year, 2026)));
    const exp = readCsv("15_Expected_Leave_Balances_2026.csv");
    expect(rows).toHaveLength(exp.length);
    for (const e of exp) {
      const got = rows.find((r) => r.code === e.Employee && r.b.leaveType === e["Leave type"])!;
      expect.soft(got.b.closing, `${e.Employee} ${e["Leave type"]}`).toBeCloseTo(num(e.Closing), 1);
    }
  });

  it("builds the bank file, PF ECR and ESI file", async () => {
    const [per] = await db.select().from(schema.periods).innerJoin(schema.sites, eq(schema.sites.id, schema.periods.siteId))
      .where(and(eq(schema.periods.tenantId, tenantId), eq(schema.sites.siteCode, "FT-KL-01")));
    const bank = await bankFile(db, tenantId, [per.periods.id], null);
    // FT-E022 has no bank details: listed as a problem, not in the file
    expect(bank.missing.map((m) => m.code)).toEqual(["FT-E022"]);
    expect(bank.text.split("\n").filter(Boolean)).toHaveLength(1 + 2);
    const ecr = await ecrFile(db, tenantId, [per.periods.id]);
    expect(ecr.text.split("\n").filter(Boolean).length).toBe(3);
    expect(ecr.text).toContain("#~#");
    const esi = await esiFile(db, tenantId, [per.periods.id]);
    expect(esi.text.split("\n")[0]).toContain("IP Number");
  });

  it("approves and locks, then refuses attendance changes until reopened", async () => {
    const [per] = await db.select().from(schema.periods).innerJoin(schema.sites, eq(schema.sites.id, schema.periods.siteId))
      .where(and(eq(schema.periods.tenantId, tenantId), eq(schema.sites.siteCode, "FT-KL-01")));
    await setPeriodStatus(db, tenantId, per.periods.id, "approve", "test");
    await setPeriodStatus(db, tenantId, per.periods.id, "lock", "test");
    const again = await importAttendance(db, tenantId, 1, "old.csv", readText("13_Attendance_Dec2026_old_12col_KL.csv"));
    expect(again.saved).toBe(0);
    expect(again.errors[0].message).toMatch(/Locked/);
    await expect(approveAttendance(db, tenantId, per.periods.id, "HR").then(() => runPayroll(db, tenantId, per.periods.id))).rejects.toThrow(/Locked/);
    await setPeriodStatus(db, tenantId, per.periods.id, "reopen", "test", "Correction from client");
    const ok = await importAttendance(db, tenantId, 1, "old.csv", readText("13_Attendance_Dec2026_old_12col_KL.csv"));
    expect(ok.saved).toBe(1);
  });

  it("keeps companies apart", async () => {
    const other = await createCompany(db, { companyName: "Other Co", ownerName: "O", ownerEmail: "o@other.example", passwordHash: "x" });
    const r = await importAttendance(db, other.tenant.id, 1, "dec.csv", readText("11_Attendance_Dec2026_all_sites.csv"));
    expect(r.saved).toBe(0);
    expect(r.errors[0].message).toMatch(/Unknown site/);
  });
});
