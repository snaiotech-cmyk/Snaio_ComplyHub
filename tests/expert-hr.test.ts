/**
 * The compliance expert's HR changes (December 2026): the exit in steps with its letters, maternity benefit paid by ESI
 * or the company, and the employment form filled through a private link.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import type postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { lettersAllowed, serviceLength } from "@/lib/leave-exit";
import { maternityDays, maternityEnd, maternityOverlap } from "@/lib/maternity";
import { calculatePayroll, type PayrollInput } from "@/lib/payroll/engine";
import { buildDocument } from "@/lib/registers/load";
import { getResource } from "@/lib/resources";
import { SEED_STATUTORY, SEED_TAX_CONFIG, SEED_TAX_SLABS } from "@/lib/seeds";
import { totalsFromCodes } from "@/lib/services/daily";
import { employeeRecord } from "@/lib/services/employee-record";
import { employmentFields, issueEmploymentForm, openEmploymentForm, submitEmploymentForm } from "@/lib/services/employment-form";
import { buildLetter } from "@/lib/services/letters";
import { convertToEmployee, createCandidate, getCandidate, releaseOffer, saveOnboarding, setOfferAnswer, toOnboarding } from "@/lib/services/lifecycle";
import { approveAttendance, postLeave, runPayroll } from "@/lib/services/monthly";
import { approveExit, cancelExit, completeExit, payExit, startExit } from "@/lib/services/people";
import { saveRecord } from "@/lib/services/records";
import { runReport } from "@/lib/services/report-builder";
import { decemberCompany, freshDb, periodFor, testUrl } from "./helpers/db";

describe("maternity leave", () => {
  const m = (o = {}) => ({ leaveFrom: "2026-11-20", leaveTo: null, eventType: "Delivery", twoChildren: false, ...o });
  it("knows the leave the Act gives and the days in a month", () => {
    expect([maternityDays("Delivery"), maternityDays("Delivery", true), maternityDays("Miscarriage"), maternityDays("Tubectomy")]).toEqual([182, 84, 42, 14]);
    expect(maternityEnd(m())).toBe("2027-05-20");
    expect(maternityOverlap(m(), "2026-11-20", "2027-05-20")).toBe(182);
    expect(maternityOverlap(m(), "2026-11-01", "2026-11-30")).toBe(11);
    expect(maternityOverlap(m({ leaveTo: "2026-12-05" }), "2026-12-01", "2026-12-31")).toBe(5);
    expect(maternityOverlap(m(), "2026-10-01", "2026-10-31")).toBe(0);
  });
  const input = (basic: number, paidBy = "Automatic", wageType: "Monthly" | "Daily" = "Monthly"): PayrollInput => ({
    month: 11, year: 2026, calendarDays: 30, wageBasis: "Calendar days of period", pay: { wageType, dailyRate: wageType === "Daily" ? basic : 0, basic: wageType === "Daily" ? 0 : basic, da: 0, hra: 0, conveyance: 0, special: 0 },
    attendance: { worked: 16, weeklyOffs: 4, holidays: 0, cl: 0, sl: 0, el: 1, paidLeave: 1, lop: 0, otHours: 0 }, maternity: { days: 9, paidBy },
    templateLines: [], monthlyInputs: [], advances: [], isDisabled: false, taxRegime: "New", declared80C: 0, otherDeclarations: 0, statutory: { ...SEED_STATUTORY[1], lwfEmployee: 0, lwfEmployer: 0, lwfMonths: [] }, ptSlabs: [], tax: { ...SEED_TAX_CONFIG, slabs: SEED_TAX_SLABS },
  });
  it("costs the company nothing when ESI covers her, and her salary when it does not", () => {
    expect(calculatePayroll(input(15000))).toMatchObject({ paidDays: 21, gross: 10500, maternityDays: 9, maternityPay: 0 });
    expect(calculatePayroll(input(30000))).toMatchObject({ paidDays: 30, gross: 30000, maternityPay: 9000 });
    expect(calculatePayroll(input(30000, "ESI"))).toMatchObject({ gross: 21000, maternityPay: 0 });
    expect(calculatePayroll(input(15000, "Company"))).toMatchObject({ gross: 15000, maternityPay: 4500 });
    expect(calculatePayroll(input(1200, "Automatic", "Daily"))).toMatchObject({ gross: 36000, maternityPay: 10800 });
  });
  it("is not taken from earned leave", () => expect(totalsFromCodes(["P", "ML", "ML", "EL"])).toMatchObject({ worked: 1, el: 1, ml: 2, lop: 0 }));
});

it("exit letters: only after a completed exit, never for absconding", () => {
  expect(lettersAllowed({ status: "Approved", exitReason: "Resigned" })).toBe(false);
  expect(lettersAllowed({ status: "Exited", exitReason: "Resigned" })).toBe(true);
  expect(lettersAllowed({ status: "Paid", exitReason: "Absconding" })).toBe(false);
  expect(serviceLength("2025-04-01", "2026-12-31")).toBe("1 year 9 months");
  expect(serviceLength("2026-12-01", "2026-12-10")).toBe("10 days");
});

const d = testUrl ? describe : describe.skip;
d("HR changes on Postgres", () => {
  let client: postgres.Sql, db: DB, t: number, siteId: number, perId: number;
  beforeAll(async () => {
    ({ client, db } = await freshDb()); t = await decemberCompany(db);
    const tn = await periodFor(db, t, "FT-TN-01"); siteId = tn.s.id; perId = tn.p.id;
  }, 120_000);
  afterAll(async () => { await client?.end(); });
  const at = async () => db.select({ p: schema.placements, e: schema.employees }).from(schema.placements).innerJoin(schema.employees, eq(schema.employees.id, schema.placements.employeeId))
    .where(and(eq(schema.placements.tenantId, t), eq(schema.placements.siteId, siteId), eq(schema.placements.status, "Active"))).orderBy(schema.placements.id);
  const cert = async (id: number) => (await buildDocument(db, t, { doc: "service-certificate", exit: String(id) })) as { error?: string };
  const experience = async () => (await db.select().from(schema.hrTemplates).where(and(eq(schema.hrTemplates.tenantId, t), eq(schema.hrTemplates.kind, "experience"))))[0];

  it("maternity: pays by the rule, keeps the balance and the report, and needs a woman", async () => {
    const [w, other] = await at();
    await db.update(schema.employees).set({ gender: "Female" }).where(eq(schema.employees.id, w.e.id));
    await db.update(schema.employees).set({ gender: "Male" }).where(eq(schema.employees.id, other.e.id));
    await db.update(schema.periods).set({ status: "Attendance Validated" }).where(eq(schema.periods.id, perId));
    const rec = getResource("maternity")!, v = { leaveFrom: "2026-12-11", leaveTo: null, eventType: "Delivery", twoChildren: false, paidBy: "Automatic" };
    await expect(saveRecord(db, t, rec, null, { ...v, placementId: other.p.id })).rejects.toThrow(/women workers/);
    await expect(saveRecord(db, t, rec, null, { ...v, placementId: w.p.id, leaveTo: "2026-12-01" })).rejects.toThrow(/before it starts/);
    const m = await saveRecord(db, t, rec, null, { ...v, placementId: w.p.id });
    expect(m.leaveTo).toBe("2027-06-10");
    // the sheet has the leave as loss of pay
    await db.update(schema.attendance).set({ worked: 8, weeklyOffs: 2, holidays: 0, cl: 0, sl: 0, el: 0, paidLeave: 0, lop: 21, paidDays: 10 }).where(and(eq(schema.attendance.periodId, perId), eq(schema.attendance.placementId, w.p.id)));
    const run = async () => {
      await approveAttendance(db, t, perId, "HR"); await runPayroll(db, t, perId);
      const [r] = await db.select().from(schema.payrollRecords).where(and(eq(schema.payrollRecords.periodId, perId), eq(schema.payrollRecords.placementId, w.p.id)));
      return r;
    };
    const esi = await run();
    expect(esi).toMatchObject({ maternityDays: 21, maternityPay: 0, paidDays: 10 });
    expect(esi.warnings).toMatch(/paid by ESI/);
    await saveRecord(db, t, rec, m.id as number, { ...m, paidBy: "Company" });
    const own = await run();
    expect(own.paidDays).toBe(31);
    expect(own.maternityPay).toBeGreaterThan(0);
    // marked day by day: counted once, from its own column
    await db.update(schema.attendance).set({ maternity: 21, lop: 0 }).where(and(eq(schema.attendance.periodId, perId), eq(schema.attendance.placementId, w.p.id)));
    expect((await run()).gross).toBe(own.gross);
    await postLeave(db, t, 2026, [w.e.id]);
    const r = await employeeRecord(db, t, w.e.id, null);
    expect(r.balances.find((b) => b.leaveType === "ML")).toMatchObject({ accrued: 21, taken: 21, closing: 0 });
    expect(r.matPay).toEqual([{ y: 2026, m: 12, days: 21, pay: own.maternityPay }]);
    const rep = await runReport(db, t, null, "maternity", ["code", "days", "pay"], {});
    expect(rep.rows).toHaveLength(1);
    expect(Number(rep.rows[0].days)).toBe(21);
    expect((await runReport(db, t, [-1], "maternity", [], {})).rows).toHaveLength(0);
  });

  it("exit: started, approved and completed by the site HR; the worker stays active until then", async () => {
    const [, w] = await at();
    const i = { placementId: w.p.id, exitDate: "2026-12-31", exitReason: "Resigned", noticeDaysShort: 0 };
    const x = await startExit(db, t, i, "Site HR");
    await expect(startExit(db, t, i, "Site HR")).rejects.toThrow(/already started/);
    await expect(completeExit(db, t, x.id, "Site HR")).rejects.toThrow(/Approve the exit first/);
    await expect(payExit(db, t, x.id)).rejects.toThrow(/Complete the exit/);
    const status = async () => (await db.select({ s: schema.employees.status }).from(schema.employees).where(eq(schema.employees.id, w.e.id)))[0].s;
    const letter = async () => buildLetter(db, t, (await experience()).id, { kind: "employee", id: w.e.id }, [siteId]);
    
    expect(await status()).toBe("Active");
    await expect(letter()).rejects.toThrow(/after the exit is completed/);
    expect((await cert(x.id)).error).toMatch(/after the exit is completed/);
    await approveExit(db, t, x.id, "Site HR");
    await expect(approveExit(db, t, x.id, "Site HR")).rejects.toThrow(/already approved/);
    expect(await completeExit(db, t, x.id, "Site HR")).toMatchObject({ status: "Exited", approvedBy: "Site HR", exitedBy: "Site HR" });
    expect(await status()).toBe("Exited");
    const text = (await letter()).blocks.map((b) => (b.type === "text" ? b.text : "")).join(" ");
    expect(text).toContain(w.e.name);
    expect(text).toContain("31-Dec-2026");
    expect(text).not.toMatch(/\{\{|____/);
    expect((await cert(x.id)).error).toBeUndefined();
    await expect(cancelExit(db, t, x.id)).rejects.toThrow(/cannot be cancelled/);
    await payExit(db, t, x.id);
    await expect(completeExit(db, t + 1, x.id, "x")).rejects.toThrow(/not found/);
  });

  it("exit: cancelled leaves the worker as before; absconding gives no letters", async () => {
    const [, w] = await at();
    const i = { placementId: w.p.id, exitDate: "2026-12-31", exitReason: "Absconding", noticeDaysShort: 0 };
    await cancelExit(db, t, (await startExit(db, t, i, "HR")).id);
    expect((await at()).some((x) => x.p.id === w.p.id)).toBe(true);
    const x = await startExit(db, t, i, "HR");
    await approveExit(db, t, x.id, "HR"); await completeExit(db, t, x.id, "HR");
    await expect(buildLetter(db, t, (await experience()).id, { kind: "employee", id: w.e.id }, null)).rejects.toThrow(/Absconding/);
    expect((await cert(x.id)).error).toMatch(/absconding/);
  });

  it("employment form: private link, checked, sent once, and carried into the employee", async () => {
    const offer = { basic: 15000, da: 3000 };
    const { id } = await createCandidate(db, t, { name: "Latha", position: "Security Guard", siteId, expectedJoining: "2026-12-20", offer }, 1, null);
    await expect(issueEmploymentForm(db, t, id, null)).rejects.toThrow(/during onboarding/);
    await releaseOffer(db, t, id, null, "Co"); await setOfferAnswer(db, t, id, true, null); await toOnboarding(db, t, id, null);
    await expect(issueEmploymentForm(db, t, id, [-1])).rejects.toThrow();
    const first = await issueEmploymentForm(db, t, id, null), { token } = await issueEmploymentForm(db, t, id, null);
    const [row] = await db.select().from(schema.candidates).where(eq(schema.candidates.id, id));
    expect(JSON.stringify(row)).not.toContain(token);
    expect(await openEmploymentForm(db, first.token)).toBeNull();
    expect(await openEmploymentForm(db, "x".repeat(43))).toBeNull();
    expect(await openEmploymentForm(db, token, new Date(Date.now() + 15 * 86400000))).toBeNull();
    expect(await openEmploymentForm(db, token)).toMatchObject({ state: "open", values: { name: "Latha" } });
    expect(employmentFields().map((f) => f.name)).not.toContain("employeeCode");
    const good = { name: "Latha M", fatherSpouseName: "Mani", gender: "Female", dateOfBirth: "1999-02-03", contactNo: "9876543210", permanentAddress: "1 Main Road, Chennai", aadhaar: "8888 0000 2222", pan: "abcde1234f",
      bankName: "SBI", accountNumber: "001122334455", ifsc: "sbin0001234", maritalStatus: "Single", nominee: "Mani", nomineeRelation: "Father", confirm: "on" };
    await expect(submitEmploymentForm(db, token, { ...good, aadhaar: "123", confirm: "" })).rejects.toThrow(/12 digits[\s\S]*Tick the box/);
    await expect(submitEmploymentForm(db, token, { ...good, pan: "" })).rejects.toThrow(/PAN/);
    // pay and site cannot be changed through the link
    await submitEmploymentForm(db, token, { ...good, basic: "999999", siteId: "1", employeeCode: "HACK" });
    const c = await getCandidate(db, t, id, null);
    expect(c.data).toMatchObject({ name: "Latha M", aadhaar: "888800002222", pan: "ABCDE1234F", ifsc: "SBIN0001234", basic: "15000", siteId: String(siteId) });
    expect(c.data.employeeCode).toBeUndefined();
    expect(await openEmploymentForm(db, token)).toEqual({ state: "done", company: expect.any(String), name: "Latha M" });
    await expect(submitEmploymentForm(db, token, good)).rejects.toThrow(/already sent/);
    // HR's page was open before the form arrived: its empty fields do not wipe the answers
    await saveOnboarding(db, t, id, { name: "Latha", designation: "Security Guard", skill: "Unskilled", wageType: "Monthly", employeeCode: "NEW-9", siteId: String(siteId), dateOfJoining: "2026-12-20", basic: "15000", da: "3000", aadhaar: "" }, [], { policies: true, nda: true }, null);
    const { employeeId } = await convertToEmployee(db, t, id, null);
    const [e] = await db.select().from(schema.employees).where(inArray(schema.employees.id, [employeeId]));
    expect(e).toMatchObject({ aadhaar: "888800002222", pan: "ABCDE1234F", accountNumber: "001122334455", fatherSpouseName: "Mani" });
    expect(await openEmploymentForm(db, token)).toBeNull();
  });
});
