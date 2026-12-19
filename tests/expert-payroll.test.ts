/**
 * The compliance expert's changes (December 2026): PF on the new wage definition, professional tax on the half-year's
 * earnings, salary from the CTC, bonus paid every month, minimum wages on one screen, the schedules master, vendor
 * code and the CLRA tick. The calculations run always; the rest needs TEST_DATABASE_URL.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { ATTENDANCE_HEADERS, attendanceTemplateCsv } from "@/lib/attendance";
import { calculatePayroll, pfWagesOf, professionalTax, type ComponentDef, type PayrollInput } from "@/lib/payroll/engine";
import { cleanStructure, ctcBreakup, DEFAULT_STRUCTURE, type CtcStructure } from "@/lib/payroll/ctc";
import { getResource, NEW_OPTION } from "@/lib/resources";
import { SEED_PT, SEED_STATUTORY, SEED_TAX_CONFIG, SEED_TAX_SLABS } from "@/lib/seeds";
import { halfYearMonths, halfYearRest, approveAttendance, importAttendance, openMonth, runPayroll } from "@/lib/services/monthly";
import { saveSalary } from "@/lib/services/payroll-import";
import { exitPreview } from "@/lib/services/people";
import { addNewOptions, getRecord, parseValues, refOptions, refsForSubmit, saveRecord } from "@/lib/services/records";
import { breakupFor, saveCtcTemplate } from "@/lib/services/salary";
import { saveWageGrid, wageGroups } from "@/lib/services/wage-grid";
import { decemberCompany, freshDb, periodFor, testUrl } from "./helpers/db";

const st = { ...SEED_STATUTORY[1], lwfEmployee: 0, lwfEmployer: 0, lwfMonths: [] as number[] };
const old = { ...st, epfWageBasis: "Basic + DA" };

describe("PF wages", () => {
  const w = (basicDa: number, others: number, contract = basicDa) => pfWagesOf(st, { basicDa, contractBasicDa: contract, others, marked: 0 });
  it("adds the other components when Basic + DA is below Rs 25,000, up to Rs 25,000", () => {
    expect(w(16000, 4000)).toBe(20000);
    expect(w(22000, 8000)).toBe(25000);
    expect(w(25000, 5000)).toBe(25000);
    expect(w(40000, 5000)).toBe(25000);
  });
  it("adds nothing for a salary at or above the ceiling, even in a month with unpaid days", () => expect(w(13000, 4000, 26000)).toBe(13000));
  it("keeps Basic + DA and the marked components under the old rule", () => {
    expect(pfWagesOf(old, { basicDa: 16000, contractBasicDa: 16000, others: 4000, marked: 500 })).toBe(16500);
    expect(SEED_STATUTORY.map((s) => s.epfWageBasis)).toEqual(["Basic + DA", "All except HRA"]);
  });
  const comp = (o: Partial<ComponentDef>): ComponentDef => ({ code: "OA", name: "Other", type: "Earning", calculation: "Fixed per month", defaultValue: 0, prorate: true, inPf: false, inEsi: true, inBonus: false, taxable: true, ...o });
  const input = (o: Partial<PayrollInput> = {}): PayrollInput => ({
    month: 11, year: 2026, calendarDays: 30, wageBasis: "Calendar days of period", pay: { wageType: "Monthly", dailyRate: 0, basic: 12000, da: 4000, hra: 3000, conveyance: 1000, special: 2000 },
    attendance: { worked: 26, weeklyOffs: 4, holidays: 0, cl: 0, sl: 0, el: 0, paidLeave: 0, lop: 0, otHours: 10 },
    templateLines: [{ component: comp({}), value: 1000 }], monthlyInputs: [{ component: comp({ code: "INC", excludePf: true }), amount: 700 }], advances: [],
    isDisabled: false, taxRegime: "New", declared80C: 0, otherDeclarations: 0, statutory: st, ptSlabs: [], tax: { ...SEED_TAX_CONFIG, slabs: SEED_TAX_SLABS }, ...o,
  });
  it("leaves out HRA, overtime and incentive", () => {
    const r = calculatePayroll(input());
    expect(r.otWages).toBeGreaterThan(0);
    expect(r.pfWages).toBe(20000); // 16,000 + conveyance 1,000 + special 2,000 + other 1,000
    expect(r.epfEmployee).toBe(2400);
  });
  it("pays a monthly bonus on the bonus wages, outside PF, once", () => {
    const bonus = { calcFloor: 7000, minimumWage: 0, eligibilityLimit: 21000, payMonthlyPct: 8.33, payAs: comp({ code: "BON", excludePf: true, inEsi: false }) };
    const a = calculatePayroll(input({ bonus })), b = calculatePayroll(input({ bonus: { ...bonus, payMonthlyPct: undefined } }));
    expect(a.gross - b.gross).toBe(583); // 8.33% of Rs 7,000
    expect(a.pfWages).toBe(b.pfWages);
    expect(a.componentBreakup).toContain("BON 583");
    const typed = calculatePayroll(input({ bonus, monthlyInputs: [{ component: bonus.payAs, amount: 100 }] }));
    expect(typed.componentBreakup).not.toContain("583");
  });
});

describe("professional tax by half-year", () => {
  const tn = SEED_PT["Tamil Nadu"].slabs.map(([fromAmount, toAmount, amount, febAmount]) => ({ basis: "Half-yearly" as const, months: [8, 1], fromAmount, toAmount, amount, febAmount }));
  it("uses what was earned in the half-year, not six months' salary", () => {
    expect(professionalTax(10000, 8, tn)).toBe(930);
    expect(professionalTax(10000, 8, tn, 44000)).toBe(425);
    expect(professionalTax(10000, 9, tn, 44000)).toBe(0);
    // the Greater Chennai Corporation's slabs (notice of 4 August 2026)
    expect([21000, 21001, 30001, 45001, 60001, 75000, 75001, 300000].map((x) => professionalTax(0, 1, tn, x))).toEqual([0, 180, 425, 930, 1025, 1025, 1250, 1250]);
    expect(SEED_PT["Tamil Nadu"].months).toEqual([8, 1]);
  });
  it("knows the half-years", () => {
    expect(halfYearMonths(2026, 9).map((x) => x.m)).toEqual([4, 5, 6, 7, 8]);
    expect(halfYearMonths(2027, 3)).toEqual([{ y: 2026, m: 10 }, { y: 2026, m: 11 }, { y: 2026, m: 12 }, { y: 2027, m: 1 }, { y: 2027, m: 2 }]);
    expect(halfYearMonths(2026, 4)).toEqual([]);
    expect(halfYearRest(2026, 8)).toEqual([{ y: 2026, m: 9 }]);
    expect(halfYearRest(2027, 1)).toEqual([{ y: 2027, m: 2 }, { y: 2027, m: 3 }]);
    expect(halfYearRest(2026, 11)).toEqual([{ y: 2026, m: 12 }, { y: 2027, m: 1 }, { y: 2027, m: 2 }, { y: 2027, m: 3 }]);
    expect([halfYearRest(2026, 9), halfYearRest(2027, 3)]).toEqual([[], []]);
  });
});

describe("salary from the CTC", () => {
  const line = { name: "Washing", calculation: "Fixed per month", value: 500, excludePf: false, inEsi: true };
  it("adds up to the CTC with the employer's PF and ESI inside", () => {
    for (const ctc of [12000, 18000, 23500, 24000, 25000, 30000, 60000, 150000]) {
      const b = ctcBreakup(ctc, DEFAULT_STRUCTURE, [line], st);
      expect(b.error, String(ctc)).toBeUndefined();
      expect(b.basic).toBe(ctc / 2);
      expect(b.gross).toBe(b.basic + b.da + b.hra + b.conveyance + b.special + 500);
      expect(b.ctc).toBe(b.gross + b.employerPf + b.employerEsi);
      expect(b.ctc).toBeLessThanOrEqual(ctc);
      expect(ctc - b.ctc, String(ctc)).toBeLessThanOrEqual(ctc > 23000 && ctc < 24500 ? 700 : 2);
      expect(b.employerEsi > 0).toBe(b.gross <= 21000);
    }
  });
  it("matches what payroll then deducts", () => {
    const b = ctcBreakup(30000, DEFAULT_STRUCTURE, [], st);
    const r = calculatePayroll({ month: 11, year: 2026, calendarDays: 30, wageBasis: "Calendar days of period", pay: { wageType: "Monthly", dailyRate: 0, ...b }, attendance: { worked: 30, weeklyOffs: 0, holidays: 0, cl: 0, sl: 0, el: 0, paidLeave: 0, lop: 0, otHours: 0 },
      templateLines: [], monthlyInputs: [], advances: [], isDisabled: false, taxRegime: "New", declared80C: 0, otherDeclarations: 0, statutory: st, ptSlabs: [], tax: { ...SEED_TAX_CONFIG, slabs: SEED_TAX_SLABS } });
    expect([r.gross, r.epfEmployer, r.esiEmployer, r.epfEmployee]).toEqual([b.gross, b.employerPf, b.employerEsi, b.employeePf]);
  });
  it("says so when the components cost more than the CTC, and cleans what a form sends", () => {
    const s: CtcStructure = { ...DEFAULT_STRUCTURE, basic: { on: true, calc: "% of CTC", value: 95 } };
    expect(ctcBreakup(20000, s, [], st).error).toMatch(/more than the CTC/);
    expect(cleanStructure({ basic: { on: false, calc: "% of Basic", value: -4 }, hra: { on: true, calc: "nonsense", value: "40" } })).toMatchObject({ basic: { on: true, calc: "% of CTC", value: 0 }, hra: { on: true, calc: "% of Basic", value: 40 } });
  });
});

it("the attendance sheet no longer asks for paid leave", () => {
  expect(ATTENDANCE_HEADERS).not.toContain("Paid_Leave_Days");
  const [h, r] = attendanceTemplateCsv([{ siteCode: "S", month: "December", year: 2026, employeeCode: "E1" }]).split("\n");
  expect(r.split(",")).toHaveLength(h.split(",").length);
});

const d = testUrl ? describe : describe.skip;
d("expert changes on Postgres", () => {
  let client: postgres.Sql;
  let db: DB;
  let t: number;
  let tn: Awaited<ReturnType<typeof periodFor>>;
  beforeAll(async () => { ({ client, db } = await freshDb()); t = await decemberCompany(db); tn = await periodFor(db, t, "FT-TN-01"); }, 120_000);
  afterAll(async () => { await client?.end(); });
  const save = async (key: string, id: number | null, raw: Record<string, string>) => {
    const res = getResource(key)!;
    await addNewOptions(db, t, res, raw);
    const { values, errors } = parseValues(res, raw, await refsForSubmit(db, t, res, raw), id != null);
    if (errors.length) throw new Error(errors.join("; "));
    return saveRecord(db, t, res, id, values);
  };

  it("runs December with PF on the new basis", async () => {
    const recs = await db.select().from(schema.payrollRecords).where(and(eq(schema.payrollRecords.tenantId, t), eq(schema.payrollRecords.periodId, tn.p.id)));
    for (const r of recs) expect(r.pfWages).toBeCloseTo(Math.min(25000, r.basic + r.da + r.conveyance + r.special + r.otherEarnings), 0);
  });

  it("saves every skill level of a state together, and again without doubling", async () => {
    const raw = { stateName: "Kerala", zone: "All Zones", schedule: NEW_OPTION, schedule__new: "Plantations", effectiveFrom: "2026-04-01", active: "on", basic_0: "9000", vda_0: "3000", basic_1: "9500", vda_1: "3000", basic_2: "10000", vda_2: "3,000" };
    expect(await saveWageGrid(db, t, { ...raw }, false)).toBe(3);
    expect(await saveWageGrid(db, t, { ...raw, schedule: "Plantations", basic_0: "9100" }, false)).toBe(3);
    const g = (await wageGroups(db, t)).filter((x) => x.schedule === "Plantations");
    expect(g).toHaveLength(1);
    expect(g[0].cells).toMatchObject({ Unskilled: { basic: 9100, vda: 3000 }, Skilled: { basic: 10000, vda: 3000 } });
    expect((await refOptions(db, t, "schedules")).map((o) => o.code)).toContain("Plantations");
    await expect(saveWageGrid(db, t, { stateName: "Kerala", schedule: "Other", effectiveFrom: "2026-04-01" }, false)).rejects.toThrow(/at least one skill/);
  });

  it("keeps the vendor code, adds a schedule from the site form, and the CLRA number only with the tick", async () => {
    const [c] = await db.select().from(schema.clients).where(eq(schema.clients.tenantId, t)).limit(1);
    await save("clients", c.id, { vendorCode: "V-77" });
    expect((await getRecord(db, t, getResource("clients")!, c.id))!.vendorCode).toBe("V-77");
    const base = { clientId: String(c.id), siteName: "New", stateName: "Kerala" };
    const s = await save("sites", null, { ...base, siteCode: "N1", schedule: NEW_OPTION, schedule__new: "  Hospitals ", hasClra: "on", siteLicenceNo: "CLRA/1" });
    expect(s).toMatchObject({ schedule: "Hospitals", hasClra: true, siteLicenceNo: "CLRA/1" });
    expect(await save("sites", null, { ...base, siteCode: "N2", schedule: "Hospitals" })).toMatchObject({ hasClra: false, siteLicenceNo: null });
    await expect(save("sites", null, { ...base, siteCode: "N3", schedule: "Nope" })).rejects.toThrow(/not one of/);
    expect(getResource("sites")!.fields.some((f) => f.name === "payDay")).toBe(false);
  });

  it("fills a placement's pay from the CTC with the chosen components", async () => {
    const [wa] = await db.select().from(schema.payComponents).where(and(eq(schema.payComponents.tenantId, t), eq(schema.payComponents.code, "WA")));
    const id = await saveCtcTemplate(db, t, null, { name: "Office CTC", designation: "", structure: DEFAULT_STRUCTURE, lines: [{ componentId: wa.id, value: 600 }, { componentId: 999999, value: 5 }], active: true });
    const b = (await breakupFor(db, t, id, 30000, tn.s.id))!;
    expect(b.lines).toEqual([{ name: wa.name, amount: 600 }]);
    const [p] = await db.select().from(schema.placements).where(and(eq(schema.placements.tenantId, t), eq(schema.placements.siteId, tn.s.id))).limit(1);
    const saved = await saveRecord(db, t, getResource("placements")!, p.id, { ...p, salaryTemplateId: id, ctcMonthly: 30000, basic: 0, da: 0, hra: 0, conveyance: 0, special: 0 });
    expect(saved).toMatchObject({ basic: 15000, hra: 6000, special: b.special });
    await expect(saveRecord(db, t, getResource("placements")!, p.id, { ...p, salaryTemplateId: id, ctcMonthly: 0, basic: 0 })).rejects.toThrow(/Enter the CTC/);
    expect(await breakupFor(db, t + 1, id, 30000)).toBeNull();
    // the Standard plan's salary form on the employee's page
    const form = { designation: "Guard", doj: "2026-04-01", skill: "Unskilled", basic: 0, da: 0, hra: 0, conveyance: 0, special: 0 };
    await saveSalary(db, t, p.employeeId, tn.s.id, { ...form, salaryTemplateId: id, ctcMonthly: 28000 });
    const [q] = await db.select().from(schema.placements).where(eq(schema.placements.id, p.id));
    expect(q).toMatchObject({ basic: 14000, hra: 5600, salaryTemplateId: id, ctcMonthly: 28000 });
    await expect(saveSalary(db, t, p.employeeId, tn.s.id, { ...form, salaryTemplateId: 999999, ctcMonthly: 28000 })).rejects.toThrow(/not found/);
    await saveRecord(db, t, getResource("placements")!, p.id, { ...p });
  });

  it("takes March PT on the half-year's earnings and warns about months not in the app; monthly bonus is not due again at the exit", async () => {
    await db.update(schema.companyProfile).set({ bonusFrequency: "Monthly", bonusPct: 10 }).where(eq(schema.companyProfile.tenantId, t));
    await openMonth(db, t, 2027, 3, [tn.s.id]);
    const people = await db.select({ code: schema.employees.employeeCode }).from(schema.placements).innerJoin(schema.employees, eq(schema.employees.id, schema.placements.employeeId))
      .where(and(eq(schema.placements.tenantId, t), eq(schema.placements.siteId, tn.s.id), eq(schema.placements.status, "Active")));
    const csv = [ATTENDANCE_HEADERS.join(","), ...people.map((x) => ["FT-TN-01", "January", 2027, x.code, 26, 5, 0, 0, 0, 0, 0, 0, "", ""].join(","))].join("\n");
    const r = await importAttendance(db, t, 1, "jan.csv", csv);
    expect(r.errors).toEqual([]);
    await approveAttendance(db, t, r.periodIds[0], "HR");
    await runPayroll(db, t, r.periodIds[0]);
    const recs = await db.select().from(schema.payrollRecords).where(eq(schema.payrollRecords.periodId, r.periodIds[0]));
    const slabs = SEED_PT["Tamil Nadu"].slabs.map(([fromAmount, toAmount, amount, febAmount]) => ({ basis: "Half-yearly" as const, months: [8, 1], fromAmount, toAmount, amount, febAmount }));
    for (const x of recs) {
      const [dec] = await db.select().from(schema.payrollRecords).where(and(eq(schema.payrollRecords.periodId, tn.p.id), eq(schema.payrollRecords.placementId, x.placementId)));
      expect(x.pt).toBe(professionalTax(0, 1, slabs, dec.gross + x.contractGross * 4 + x.gross));
      expect(x.warnings).toMatch(/[12] earlier months?/);
      if (x.bonusEligible) expect(x.componentBreakup).toContain(`BON ${Math.round(x.bonusWages * 0.1)}`);
    }
    const [p] = await db.select().from(schema.placements).where(and(eq(schema.placements.tenantId, t), eq(schema.placements.status, "Active"))).limit(1);
    expect((await exitPreview(db, t, p.id, "2027-03-31", "Resigned", 0)).calc.bonusDue).toBe(0);
  });
});
