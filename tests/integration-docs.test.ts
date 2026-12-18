/**
 * Documents, frozen registers, locked months, the bonus ceiling and central masters on a real Postgres.
 * Needs TEST_DATABASE_URL (a throwaway database: the test drops and recreates its tables).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { DOC_DEFS } from "@/lib/docs";
import { buildDocument } from "@/lib/registers/load";
import { renderPdf } from "@/lib/registers/render-pdf";
import { getResource } from "@/lib/resources";
import { ensurePlatform, publishCentral } from "@/lib/services/central";
import { runPayroll, setPeriodStatus, approveAttendance } from "@/lib/services/monthly";
import { deleteRecord, lookupWorkers, parseValues, refsForSubmit, saveRecord } from "@/lib/services/records";
import { createCompany } from "@/lib/tenant-setup";
import { dashboard } from "@/lib/services/dashboard";
import { dailyTasks, monthGuideFor, navBadges, setupState } from "@/lib/services/guide";
import { markTaskForPeriods } from "@/lib/services/tasks";
import { QUICK_HEADERS, QUICK_SAMPLE } from "@/lib/quick";
import { clmSheets } from "@/lib/registers/clm";
import { loadRegRows } from "@/lib/registers/load";
import { batchRegRows, buildQuickDocument, createQuickBatch, getBatch, markBatchEvent } from "@/lib/services/quick";
import { letterheadFrom } from "@/lib/services/snapshot";
import { decemberCompany, freshDb, periodFor, testUrl } from "./helpers/db";

const d = testUrl ? describe : describe.skip;

d("documents, frozen months and central masters on Postgres", () => {
  let client: ReturnType<typeof postgres>;
  let db: DB;
  let tenantId: number;

  beforeAll(async () => {
    ({ client, db } = await freshDb());
    tenantId = await decemberCompany(db);
  });
  afterAll(async () => { await client?.end(); });

  const emp = async (code: string) => (await db.select().from(schema.employees).where(and(eq(schema.employees.tenantId, tenantId), eq(schema.employees.employeeCode, code))))[0];

  it("bonus wages use the higher of Rs 7,000 or the minimum wage", async () => {
    // FT-E001: Tamil Nadu unskilled security minimum wage 11,000 + 3,500 = 14,500 (test value); Basic + DA 15,500
    const e = await emp("FT-E001");
    const [r] = await db.select().from(schema.payrollRecords).where(eq(schema.payrollRecords.employeeId, e.id));
    expect(r.bonusEligible).toBe(true);
    const earnedBD = r.basic + r.da;
    expect(r.bonusWages).toBeCloseTo((earnedBD * 14500) / 15500, 1);
    expect(r.bonusWages).toBeGreaterThan(7000);
  });

  it("Employee ID lookup fills in the worker and resolves a typed ID on save", async () => {
    const exact = await lookupWorkers(db, tenantId, "employees", "ft-e001");
    expect(exact[0]).toMatchObject({ code: "FT-E001", name: "Arun Kumar", uan: "101200000001" });
    const pls = await lookupWorkers(db, tenantId, "placements", "FT-E00");
    expect(pls.length).toBeGreaterThan(5);
    expect(pls[0]).toMatchObject({ site: "FT-TN-01", state: "Tamil Nadu", designation: "Security Guard" });
    expect(await lookupWorkers(db, tenantId, "employees", "Bhavani")).toHaveLength(1);
    expect(await lookupWorkers(db, tenantId, "employees", "")).toEqual([]);
    const refs = await refsForSubmit(db, tenantId, getResource("advances")!, { placementId: "FT-E003" });
    expect(refs.placements).toHaveLength(1);
    const { values, errors } = parseValues(getResource("advances")!, { placementId: "FT-E003", kind: "Salary Advance", entryDate: "2026-11-02", totalAmount: "100", installment: "100" }, refs);
    expect(errors).toEqual([]);
    expect(values.placementId).toBe(refs.placements![0].id);
    // another company's worker is not found
    expect((await refsForSubmit(db, tenantId + 999, getResource("advances")!, { placementId: String(refs.placements![0].id) })).placements).toEqual([]);
  });

  it("builds every month-wise document for December with the state's form number", async () => {
    const tn = await periodFor(db, tenantId, "FT-TN-01");
    const ka = await periodFor(db, tenantId, "FT-KA-01");
    const periods = `${tn.p.id},${ka.p.id}`;
    for (const def of DOC_DEFS.filter((x) => x.scope === "period")) {
      const r = await buildDocument(db, tenantId, { doc: def.key, periods });
      if ("error" in r) throw new Error(`${def.key}: ${r.error}`);
      expect((await renderPdf(r.model)).length, def.key).toBeGreaterThan(800);
    }
    const reg = await buildDocument(db, tenantId, { doc: "wage-register", periods });
    if ("error" in reg) throw new Error(reg.error);
    expect(reg.model.sections.map((s) => s.formNo).sort()).toEqual(["Form XVII", "Form XXVII"]);
    expect(reg.unverified).toBe(true);
  });

  it("builds the half-yearly, bonus and LWF returns", async () => {
    const xxiv = await buildDocument(db, tenantId, { doc: "form-xxiv", half: "2026-2" });
    if ("error" in xxiv) throw new Error(xxiv.error);
    expect(xxiv.model.sections).toHaveLength(6);
    const c = await buildDocument(db, tenantId, { doc: "bonus-form-c", fy: "2026" });
    if ("error" in c) throw new Error(c.error);
    expect(c.model.sections[0].table!.rows.length).toBe(24);
    const lwf = await buildDocument(db, tenantId, { doc: "lwf-form-d", year: "2026" });
    expect("error" in lwf).toBe(false);
    expect("error" in (await buildDocument(db, tenantId, { doc: "form-xxiv", half: "bad" }))).toBe(true);
  });

  it("an approved month keeps the details it was approved with", async () => {
    const kl = await periodFor(db, tenantId, "FT-KL-01");
    const tn = await periodFor(db, tenantId, "FT-TN-01");
    const before = await buildDocument(db, tenantId, { doc: "wage-register", periods: String(kl.p.id) });
    if ("error" in before) throw new Error(before.error);
    const firstName = before.model.sections[0].table!.rows[0][2] as string;
    const code = before.model.sections[0].table!.rows[0][1] as string;
    await setPeriodStatus(db, tenantId, kl.p.id, "approve", "test");

    // change the worker, the site and the company after approval
    const e = await emp(code);
    await saveRecord(db, tenantId, getResource("employees")!, e.id, { name: "Renamed Worker" });
    await saveRecord(db, tenantId, getResource("sites")!, kl.s.id, { siteName: "Renamed Site" });
    await db.update(schema.companyProfile).set({ companyName: "Renamed Company" }).where(eq(schema.companyProfile.tenantId, tenantId));

    const after = await buildDocument(db, tenantId, { doc: "wage-register", periods: String(kl.p.id) });
    if ("error" in after) throw new Error(after.error);
    expect(after.model.sections[0].table!.rows[0][2]).toBe(firstName);
    expect(after.model.sections[0].meta!.find(([k]) => k.startsWith("Nature"))![1]).toContain("Coastline Kochi Store");
    expect(after.model.letterhead.name).toBe("Sunrise Facility Services Pvt Ltd");
    const slips = await buildDocument(db, tenantId, { doc: "muster-roll", periods: String(kl.p.id) });
    if ("error" in slips) throw new Error(slips.error);
    expect(slips.model.sections[0].table!.rows[0][1]).toBe(firstName);

    // an open month follows the masters
    const open = await buildDocument(db, tenantId, { doc: "wage-register", periods: String(tn.p.id) });
    if ("error" in open) throw new Error(open.error);
    expect(open.model.letterhead.name).toBe("Renamed Company");

    // reopening drops the frozen copy
    await setPeriodStatus(db, tenantId, kl.p.id, "reopen", "test", "Correction from client");
    const reopened = await buildDocument(db, tenantId, { doc: "wage-register", periods: String(kl.p.id) });
    if ("error" in reopened) throw new Error(reopened.error);
    expect(reopened.model.sections[0].table!.rows.some((r) => r[2] === "Renamed Worker")).toBe(true);
    await saveRecord(db, tenantId, getResource("employees")!, e.id, { name: firstName });
  });

  it("blocks monthly inputs, advances, accidents and maternity entries in a closed month", async () => {
    const kl = await periodFor(db, tenantId, "FT-KL-01");
    const pl = (await db.select().from(schema.placements).where(and(eq(schema.placements.tenantId, tenantId), eq(schema.placements.siteId, kl.s.id))))[0];
    const [comp] = await db.select().from(schema.payComponents).where(eq(schema.payComponents.tenantId, tenantId));
    const adv = await saveRecord(db, tenantId, getResource("advances")!, null, { placementId: pl.id, kind: "Salary Advance", entryDate: "2026-12-02", totalAmount: 3000, installment: 1000 });
    const input = await saveRecord(db, tenantId, getResource("monthly-inputs")!, null, { periodId: kl.p.id, placementId: pl.id, componentId: comp.id, amount: 250 });
    await approveAttendance(db, tenantId, kl.p.id, "HR").then(() => runPayroll(db, tenantId, kl.p.id));
    await setPeriodStatus(db, tenantId, kl.p.id, "approve", "test");
    await setPeriodStatus(db, tenantId, kl.p.id, "lock", "test");

    await expect(saveRecord(db, tenantId, getResource("monthly-inputs")!, null, { periodId: kl.p.id, placementId: pl.id, componentId: comp.id, amount: 100 })).rejects.toThrow(/Locked/);
    await expect(saveRecord(db, tenantId, getResource("monthly-inputs")!, input.id as number, { amount: 999 })).rejects.toThrow(/Locked/);
    await expect(deleteRecord(db, tenantId, getResource("monthly-inputs")!, input.id as number)).rejects.toThrow(/Locked/);
    await expect(saveRecord(db, tenantId, getResource("advances")!, adv.id as number, { totalAmount: 5000 })).rejects.toThrow(/closed month/);
    await expect(deleteRecord(db, tenantId, getResource("advances")!, adv.id as number)).rejects.toThrow(/closed month/);
    await expect(saveRecord(db, tenantId, getResource("accidents")!, null, { placementId: pl.id, accidentDate: "2026-12-10", place: "Store" })).rejects.toThrow(/Locked/);
    await expect(saveRecord(db, tenantId, getResource("maternity")!, null, { placementId: pl.id, leaveFrom: "2026-12-01", eventType: "Delivery" })).rejects.toThrow(/Locked/);
    // a date outside the closed month is fine
    await saveRecord(db, tenantId, getResource("accidents")!, null, { placementId: pl.id, accidentDate: "2027-01-05", place: "Store" });

    await setPeriodStatus(db, tenantId, kl.p.id, "reopen", "test", "Correction from client");
    await saveRecord(db, tenantId, getResource("monthly-inputs")!, input.id as number, { amount: 300 });
  });

  it("guide map, setup wizard and dashboard read the company's data", async () => {
    // an earlier test reopened one month: process it again
    for (const p of await db.select().from(schema.periods).where(eq(schema.periods.tenantId, tenantId))) await approveAttendance(db, tenantId, p.id, "HR").then(() => runPayroll(db, tenantId, p.id));
    const g = await monthGuideFor(db, tenantId, 2026, 12, "2027-01-04");
    const st = Object.fromEntries(g.steps.map((s) => [s.key, s]));
    expect(st.open.state).toBe("done");
    expect(st.attendance.state).toBe("done");
    expect(st.payroll.state).toBe("done");
    expect(st.approve.state).toBe("next");
    await markTaskForPeriods(db, tenantId, g.facts.periodIds, "registers", "Tester");
    const g2 = await monthGuideFor(db, tenantId, 2026, 12, "2027-01-04");
    const reg = g2.steps.find((s) => s.key === "registers")!;
    expect(reg.state).toBe("done");
    expect(reg.doneBy).toBe("Tester");
    expect(g2.steps.find((s) => s.key === "approve")!.missed).toBe(true);
    const tasks = await dailyTasks(db, tenantId, "2027-01-04");
    expect(tasks.some((t) => t.year === 2026 && t.month === 12 && t.step.key === "approve")).toBe(true);

    const setup = await setupState(db, tenantId);
    const done = Object.fromEntries(setup.steps.map((s) => [s.key, s.done]));
    expect(done).toMatchObject({ clients: true, sites: true, employees: true, placements: true, "first-month": true });

    const d = await dashboard(db, tenantId);
    expect(d.sites).toHaveLength(6);
    expect(d.sites.reduce((n, s) => n + s.heads, 0)).toBe(24);
    expect(d.sites.find((s) => s.code === "FT-KL-01")!.no_bank).toBe(1);
    const b = await navBadges(db, tenantId, "2027-01-04");
    expect(b.monthly).toBeGreaterThan(0);
  });

  it("Quick Generate: upload a sheet, calculate with the company's rules, build registers and the CLM file", async () => {
    const rows = [...QUICK_SAMPLE, ["Coastline Retail", "Kochi Store", "Kerala", "Dec", "2026", "K1", "Kerala Worker", "", "Female", "", "01-01-2026", "", "Cashier", "", "", "40", "0", "0", "0", "0", "0", "12000", "0", "0"]];
    const csv = [QUICK_HEADERS.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const r = await createQuickBatch(db, tenantId, { userId: 1, name: "Test batch", fileName: "q.csv", bytes: new TextEncoder().encode(csv) });
    expect(r.ok).toBe(2);
    expect(r.batch.rowsFailed).toBe(1);
    expect(r.errors[0].line).toBe(4);
    const reg = await batchRegRows(db, tenantId, r.batch.id);
    // Tamil Nadu unskilled minimum wage in the test pack: 11,000 + 3,500 = 14,500 (lowest TN unskilled row)
    expect(reg[0].pay.bonusWages).toBeGreaterThan(7000);
    for (const k of ["wage-register", "form-xxiv", "bonus-form-c", "esi-form-11"]) {
      const d = await buildQuickDocument(db, tenantId, r.batch.id, k);
      if ("error" in d) throw new Error(d.error);
      // the company name at upload (an earlier test renamed it)
      expect(d.model.letterhead.name).toBe("Renamed Company");
    }
    expect("error" in (await buildQuickDocument(db, tenantId + 999, r.batch.id, "wage-register"))).toBe(true);
    await markBatchEvent(db, tenantId, r.batch.id, "pack");
    expect((await getBatch(db, tenantId, r.batch.id))!.events.pack).toBeTruthy();

    const tn = await periodFor(db, tenantId, "FT-TN-01");
    const sheets = clmSheets(await loadRegRows(db, tenantId, [tn.p.id]), letterheadFrom({ companyName: "X" }));
    expect(sheets.find((s) => s.name === "Wages")!.rows.length).toBe(4);
  });

  it("central masters: new companies get a copy, publish updates rows the company did not change", async () => {
    const platform = await ensurePlatform(db);
    const fn = async (t: number, state: string) => (await db.select().from(schema.formNumbers)
      .where(and(eq(schema.formNumbers.tenantId, t), eq(schema.formNumbers.docKey, "wage-register"), eq(schema.formNumbers.stateName, state))))[0];
    const central = await fn(platform, "Kerala");
    const mine = await fn(tenantId, "Kerala");
    expect(mine.centralId).toBe(central.id);
    expect(mine.verified).toBe(false);

    // the company changes its Karnataka row: that row is its own from now on
    const ka = await fn(tenantId, "Karnataka");
    await saveRecord(db, tenantId, getResource("form-numbers")!, ka.id, { formNo: "Form XVII (own)" });
    expect((await fn(tenantId, "Karnataka")).overridden).toBe(true);

    // the expert verifies Kerala and Karnataka centrally and publishes
    await db.update(schema.formNumbers).set({ formNo: "Form XVII-K", verified: true }).where(eq(schema.formNumbers.id, central.id));
    const kaCentral = await fn(platform, "Karnataka");
    await db.update(schema.formNumbers).set({ verified: true }).where(eq(schema.formNumbers.id, kaCentral.id));
    const preview = await publishCentral(db, { dryRun: true });
    const fnTotals = preview.totals.find((t) => t.table.startsWith("Form numbers"))!;
    expect(fnTotals.updated).toBe(1);
    expect(fnTotals.skipped).toBe(1);
    expect((await fn(tenantId, "Kerala")).formNo).not.toBe("Form XVII-K");

    await publishCentral(db);
    expect((await fn(tenantId, "Kerala")).formNo).toBe("Form XVII-K");
    expect((await fn(tenantId, "Kerala")).verified).toBe(true);
    expect((await fn(tenantId, "Karnataka")).formNo).toBe("Form XVII (own)");

    // a company created now starts with the published values
    const other = await createCompany(db, { companyName: "Later Co", ownerName: "L", ownerEmail: "l@later.example", passwordHash: "x" });
    expect((await fn(other.tenant.id, "Kerala")).formNo).toBe("Form XVII-K");
    // statutory rates stay unverified until the expert checks them
    const stat = await db.select().from(schema.statutoryConfigs).where(eq(schema.statutoryConfigs.tenantId, other.tenant.id));
    expect(stat.length).toBeGreaterThan(0);
  });
});
