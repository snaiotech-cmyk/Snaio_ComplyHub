/**
 * Scale check: 3,000 workers across the six test sites, one month end to end
 * (import, attendance, payroll, approve, lock with snapshot, registers, PDF, Excel, dashboard, guide).
 * Limits are generous so the test is stable on a slow CI machine; timings are printed for the record.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { getResource } from "@/lib/resources";
import { buildDocument } from "@/lib/registers/load";
import { renderPdf } from "@/lib/registers/render-pdf";
import { renderXlsx } from "@/lib/registers/render-xlsx";
import { dashboard } from "@/lib/services/dashboard";
import { dailyTasks, monthGuideFor } from "@/lib/services/guide";
import { importAttendance, openMonth, runPayroll, setPeriodStatus } from "@/lib/services/monthly";
import { importCsv } from "@/lib/services/records";
import { createCompany } from "@/lib/tenant-setup";
import { readText } from "./helpers/fixtures";
import { freshDb, testUrl } from "./helpers/db";

const d = testUrl ? describe : describe.skip;
const N = 3000;

/** Repeats the fixture rows (after the header) until there are n, giving each a new Employee ID. */
function scale(file: string, n: number, recode: (cols: string[], code: string, i: number) => string[]) {
  const [head, ...rows] = readText(file).trim().split(/\r?\n/);
  const out = [head];
  for (let i = 0; i < n; i++) out.push(recode(rows[i % rows.length].split(","), `PX-${String(i + 1).padStart(5, "0")}`, i).join(","));
  return out.join("\n");
}

d(`performance with ${N} workers`, () => {
  let client: ReturnType<typeof postgres>;
  let db: DB;
  let tenantId: number;
  const times: Record<string, number> = {};
  const timed = async <T,>(label: string, f: () => Promise<T>) => {
    const t = performance.now();
    const r = await f();
    times[label] = Math.round(performance.now() - t);
    return r;
  };

  beforeAll(async () => {
    ({ client, db } = await freshDb());
    ({ tenant: { id: tenantId } } = await createCompany(db, { companyName: "Scale Test Pvt Ltd", ownerName: "Owner", ownerEmail: "owner@scale.example", passwordHash: "x" }));
    const files: [string, string][] = [["clients", "01_Clients.csv"], ["sites", "02_Sites.csv"], ["minimum-wages", "03_Minimum_Wages.csv"], ["pay-components", "04_Pay_Components_new.csv"],
      ["salary-templates", "05_Salary_Templates.csv"], ["template-components", "06_Template_Lines.csv"], ["holidays", "07_Holidays.csv"]];
    for (const [k, f] of files) await importCsv(db, tenantId, getResource(k)!, readText(f));
  });
  afterAll(async () => {
    console.log(`timings for ${N} workers (ms):`, times);
    await client?.end();
  });

  it("imports 3,000 workers and placements", async () => {
    const emp = scale("09_Employees.csv", N, (c, code, i) => { c[1] = code; c[3] = `Worker ${i + 1}`; c[11] = String(800000000000 + i); c[13] = c[13] ? String(200000000000 + i) : ""; c[14] = c[14] ? String(4400000000 + i) : ""; c[17] = String(900000000000 + i); return c; });
    const pl = scale("10_Placements.csv", N, (c, code, i) => { c[0] = `${code} - Worker ${i + 1}`; c[17] = ""; c[18] = `Worker ${i + 1}`; return c; });
    const r1 = await timed("import employees", () => importCsv(db, tenantId, getResource("employees")!, emp));
    expect(r1.errors.slice(0, 3)).toEqual([]);
    const r2 = await timed("import placements", () => importCsv(db, tenantId, getResource("placements")!, pl));
    expect(r2.errors.slice(0, 3)).toEqual([]);
    expect(r1.inserted + r2.inserted).toBe(2 * N);
    expect(times["import employees"] + times["import placements"]).toBeLessThan(180_000);
  });

  it("runs the month for every site", async () => {
    await openMonth(db, tenantId, 2026, 12);
    // attendance follows each placement's site: the fixture's row i % 24 matches placement row i % 24
    const pls = readText("10_Placements.csv").trim().split(/\r?\n/).slice(1).map((l) => l.split(","));
    const att = readText("11_Attendance_Dec2026_all_sites.csv").trim().split(/\r?\n/);
    const byEmp = new Map(att.slice(1).map((l) => [l.split(",")[3], l.split(",")]));
    const lines = [att[0]];
    for (let i = 0; i < N; i++) {
      const src = byEmp.get(pls[i % pls.length][0].split(" - ")[0]);
      if (!src) continue;
      const c = [...src];
      c[3] = `PX-${String(i + 1).padStart(5, "0")}`;
      lines.push(c.join(","));
    }
    const r = await timed("attendance import", () => importAttendance(db, tenantId, 1, "scale.csv", lines.join("\n")));
    expect(r.errors.slice(0, 3)).toEqual([]);
    const pers = await db.select().from(schema.periods).where(eq(schema.periods.tenantId, tenantId));
    await timed("payroll (all sites)", async () => { for (const p of pers) await runPayroll(db, tenantId, p.id); });
    const lines2 = await db.select({ id: schema.payrollRecords.id }).from(schema.payrollRecords).where(eq(schema.payrollRecords.tenantId, tenantId));
    expect(lines2.length).toBeGreaterThanOrEqual(lines.length - 1);
    await timed("approve + lock (snapshots)", async () => {
      for (const p of pers) { await setPeriodStatus(db, tenantId, p.id, "approve", "Owner"); await setPeriodStatus(db, tenantId, p.id, "lock", "Owner"); }
    });
    expect(times["payroll (all sites)"]).toBeLessThan(180_000);
    expect(times["approve + lock (snapshots)"]).toBeLessThan(120_000);
  });

  it("builds registers, PDF and Excel, dashboard and guide quickly", async () => {
    const pers = await db.select().from(schema.periods).where(eq(schema.periods.tenantId, tenantId));
    const periods = pers.map((p) => p.id).join(",");
    const wage = await timed("wage register model", () => buildDocument(db, tenantId, { doc: "wage-register", periods }));
    if (!("model" in wage)) throw new Error(wage.error);
    const pdf = await timed("wage register PDF", () => renderPdf(wage.model));
    expect(pdf.byteLength).toBeGreaterThan(10_000);
    const xlsx = await timed("wage register Excel", () => renderXlsx(wage.model));
    expect(xlsx.byteLength).toBeGreaterThan(10_000);
    const slips = await timed("wage slips model", () => buildDocument(db, tenantId, { doc: "wage-slips", periods }));
    if (!("model" in slips)) throw new Error(slips.error);
    await timed("wage slips PDF", () => renderPdf(slips.model));
    const dash = await timed("dashboard", () => dashboard(db, tenantId));
    expect(JSON.stringify(dash)).toBeTruthy();
    await timed("guide + daily tasks", async () => { await monthGuideFor(db, tenantId, 2026, 12); await dailyTasks(db, tenantId); });
    expect(times["wage register model"] + times["wage register PDF"] + times["wage register Excel"]).toBeLessThan(120_000);
    expect(times["wage slips model"] + times["wage slips PDF"]).toBeLessThan(180_000);
    expect(times.dashboard).toBeLessThan(5_000);
    expect(times["guide + daily tasks"]).toBeLessThan(5_000);
  // the budgets above add up to more than the 60 s default, so the test gets a limit to match them
  }, 300_000);
});
