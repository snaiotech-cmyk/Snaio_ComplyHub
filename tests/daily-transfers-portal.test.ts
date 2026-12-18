/**
 * Step 7 and 8: daily attendance and the one-button month run, transfers with approval, and the employee portal
 * (logins, check-in, payslips, tax declaration). Pure rules first; the rest needs TEST_DATABASE_URL.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { countsAsLogin, featureForPath, FEATURES, limitForRole } from "@/lib/plans";
import { canApproveTransfer, creatableRoles, homeFor, roleAllowsPath, roleLabel } from "@/lib/roles";
import { dayRoster, localToday, monthGrid, rollUpMonth, runMonth, saveDay, totalsFromCodes } from "@/lib/services/daily";
import { approveAttendance, runPayroll, setPeriodStatus } from "@/lib/services/monthly";
import { exitPreview, recordExit } from "@/lib/services/people";
import { setTenantPlan, usage } from "@/lib/services/plans";
import { checkInOut, myPayslip, myPayslips, portalHome, saveDeclaration } from "@/lib/services/portal";
import { decideTransfer, listTransfers, mayDecide, requestTransfer } from "@/lib/services/transfers";
import { addUser, type Actor } from "@/lib/services/users";
import { decemberCompany, freshDb, testUrl } from "./helpers/db";

describe("daily attendance, transfer and portal rules", () => {
  it("adds up day codes into month totals; unmarked days count as absent", () => {
    const t = totalsFromCodes(["P", "P", "HD", "WO", "PH", "CL", "SL", "EL", "A", "", "-", "-", "~", "~"]);
    expect(t).toEqual({ worked: 2.5, weeklyOffs: 1, holidays: 1, cl: 1, sl: 1, el: 1, ml: 0, lop: 2.5, unmarked: 1, future: 2 });
  });

  it("gives Site HR the new simple screens and keeps them from approving transfers", () => {
    for (const p of ["/attendance", "/run-month", "/documents", "/transfers"]) {
      expect(roleAllowsPath("sitehr", p), p).toBe(true);
      expect(roleAllowsPath("division", p), p).toBe(true);
    }
    expect(featureForPath("/attendance")).toBe("payroll");
    expect(featureForPath("/transfers")).toBe("exits");
    expect(canApproveTransfer("owner") && canApproveTransfer("division")).toBe(true);
    expect(canApproveTransfer("sitehr") || canApproveTransfer("employee")).toBe(false);
    expect(mayDecide({ id: 1, role: "division", allowedSiteIds: [1, 2] }, { fromSiteId: 1, toSiteId: 2 })).toBe(true);
    expect(mayDecide({ id: 1, role: "division", allowedSiteIds: [1] }, { fromSiteId: 1, toSiteId: 2 })).toBe(false);
  });

  it("offers employee portal logins only on plans with the portal, outside the admin-login limit", () => {
    expect(roleLabel("employee")).toBe("Employee");
    expect(creatableRoles("owner", ["site-access"])).not.toContain("employee");
    expect(creatableRoles("owner", ["employee-portal"])).toContain("employee");
    expect(creatableRoles("hr", ["employee-portal"])).toEqual([]);
    expect(countsAsLogin("employee")).toBe(false);
    expect(countsAsLogin("hr") && limitForRole("hr") === "users").toBe(true);
    expect(homeFor("employee")).toBe("/me");
    expect(homeFor("superadmin")).toBe("/admin");
    expect(homeFor("owner")).toBe("/dashboard");
    for (const k of ["daily-attendance", "employee-portal", "mobile-checkin"]) expect(FEATURES.find((f) => f.key === k)?.status, k).toBe("live");
  });

  it("works out today in India, not in UTC", () => {
    expect(localToday(new Date("2026-12-15T19:00:00Z"))).toBe("2026-12-16");
    expect(localToday(new Date("2026-12-15T18:00:00Z"))).toBe("2026-12-15");
  });
});

const d = testUrl ? describe : describe.skip;

d("daily attendance, transfers and portal on Postgres", () => {
  let client: ReturnType<typeof postgres>;
  let db: DB;
  let tenantId: number;
  let ownerId: number;
  let tn: number, ka: number, mh: number;
  const placementOf = async (code: string) => {
    const [r] = await db.select({ p: schema.placements }).from(schema.placements).innerJoin(schema.employees, eq(schema.employees.id, schema.placements.employeeId))
      .where(and(eq(schema.placements.tenantId, tenantId), eq(schema.employees.employeeCode, code), eq(schema.placements.status, "Active")));
    return r.p;
  };

  beforeAll(async () => {
    ({ client, db } = await freshDb());
    tenantId = await decemberCompany(db);
    await setTenantPlan(db, tenantId, { planCode: "enterprise", quantity: 10 });
    const s = await db.select().from(schema.sites).where(eq(schema.sites.tenantId, tenantId));
    const id = (code: string) => s.find((x) => x.siteCode === code)!.id;
    tn = id("FT-TN-01"); ka = id("FT-KA-01"); mh = id("FT-MH-01");
    const [o] = await db.select().from(schema.users).where(eq(schema.users.tenantId, tenantId));
    ownerId = o.id;
  }, 120000);
  afterAll(async () => { await client?.end(); });

  it("marks November days for a site, adds them up and runs payroll with one button", async () => {
    const roster = await dayRoster(db, tenantId, tn, "2026-11-02", [tn]);
    expect(roster.rows.length).toBeGreaterThan(0);
    const [a, b] = roster.rows;
    // every day of November: a works except Sundays (weekly off) and 2 days of CL; b has one half day
    for (let day = 1; day <= 30; day++) {
      const iso = `2026-11-${String(day).padStart(2, "0")}`;
      const sunday = new Date(iso + "T00:00:00Z").getUTCDay() === 0;
      await saveDay(db, tenantId, ownerId, tn, iso, [
        { placementId: a.placementId, code: sunday ? "WO" : day === 10 || day === 11 ? "CL" : "P", otHours: day === 3 ? 2 : 0 },
        { placementId: b.placementId, code: sunday ? "WO" : day === 5 ? "HD" : "P" },
      ], [tn]);
    }
    const g = await monthGrid(db, tenantId, tn, 2026, 11, [tn]);
    const ga = g.rows.find((r) => r.placementId === a.placementId)!;
    expect(ga.codes.filter((c) => c === "WO").length).toBe(5);
    expect(ga.otHours).toBe(2);

    const roll = await rollUpMonth(db, tenantId, tn, 2026, 11, [tn]);
    expect(roll.workers).toBe(2);
    const [att] = await db.select().from(schema.attendance).where(and(eq(schema.attendance.periodId, roll.periodId), eq(schema.attendance.placementId, a.placementId)));
    expect(att).toMatchObject({ worked: 23, weeklyOffs: 5, cl: 2, lop: 0, paidDays: 30, otHours: 2 });
    expect(att.musterCodes!.split(",").length).toBe(30);
    const [attB] = await db.select().from(schema.attendance).where(and(eq(schema.attendance.periodId, roll.periodId), eq(schema.attendance.placementId, b.placementId)));
    expect(attB).toMatchObject({ worked: 24.5, lop: 0.5 });

    // the process: 1 the button makes the attendance register; 2 HR approves it; 3 the button runs payroll
    const first = await runMonth(db, tenantId, 2026, 11, [tn]);
    expect(first[0]).toMatchObject({ ok: true, needsApproval: true });
    expect(first[0].message).toMatch(/Attendance register ready for 2 workers/);
    await expect(runPayroll(db, tenantId, roll.periodId)).rejects.toThrow(/Approve the attendance register first/);
    // a leave request still waiting blocks the approval
    const [pl0] = await db.select().from(schema.placements).where(eq(schema.placements.id, a.placementId));
    const [lr] = await db.insert(schema.leaveRequests).values({ tenantId, employeeId: pl0.employeeId, placementId: pl0.id, leaveType: "CL", fromDate: "2026-11-20", toDate: "2026-11-20", days: 1, requestedBy: ownerId }).returning();
    await expect(approveAttendance(db, tenantId, roll.periodId, "HR")).rejects.toThrow(/1 leave request/);
    await db.delete(schema.leaveRequests).where(eq(schema.leaveRequests.id, lr.id));
    await approveAttendance(db, tenantId, roll.periodId, "HR");
    const res = await runMonth(db, tenantId, 2026, 11, [tn]);
    expect(res).toHaveLength(1);
    expect(res[0].ok).toBe(true);
    expect(res[0].message).toMatch(/Payroll done for 2 workers/);
    const [per] = await db.select().from(schema.periods).where(eq(schema.periods.id, roll.periodId));
    expect(per.status).toBe("Payroll Processed");
  });

  it("refuses future days, other people's sites and closed months", async () => {
    const roster = await dayRoster(db, tenantId, tn, "2026-11-02", [tn]);
    const one = [{ placementId: roster.rows[0].placementId, code: "P" }];
    await expect(saveDay(db, tenantId, ownerId, tn, "2099-01-01", one, [tn])).rejects.toThrow(/future/);
    await expect(saveDay(db, tenantId, ownerId, tn, "2026-11-02", one, [ka])).rejects.toThrow(/not one of your sites/);
    await expect(saveDay(db, tenantId, ownerId, tn, "2026-11-02", [{ placementId: roster.rows[0].placementId, code: "XX" }], [tn])).rejects.toThrow(/Unknown attendance code/);
    const kaWorker = (await dayRoster(db, tenantId, ka, "2026-11-02", null)).rows[0];
    await expect(saveDay(db, tenantId, ownerId, tn, "2026-11-02", [{ placementId: kaWorker.placementId, code: "P" }], [tn])).rejects.toThrow(/not placed at this site/);
    const [dec] = await db.select().from(schema.periods).where(and(eq(schema.periods.tenantId, tenantId), eq(schema.periods.siteId, tn), eq(schema.periods.month, 12)));
    await setPeriodStatus(db, tenantId, dec.id, "approve", "test");
    await expect(saveDay(db, tenantId, ownerId, tn, "2026-12-01", one, [tn])).rejects.toThrow(/Approved/);
  });

  it("says plainly when a site has no attendance for the month", async () => {
    const res = await runMonth(db, tenantId, 2026, 10, [mh]);
    expect(res[0].ok).toBe(false);
    expect(res[0].message).toMatch(/No attendance yet/);
  });

  it("transfers a worker only after approval by someone over both sites", async () => {
    const p = await placementOf("FT-E005");
    const siteHr = { id: 900, role: "sitehr", allowedSiteIds: [p.siteId] };
    const to = p.siteId === ka ? mh : ka;
    await expect(requestTransfer(db, tenantId, { ...siteHr, allowedSiteIds: [to] }, { placementId: p.id, toSiteId: mh, effectiveDate: "2027-01-01", reason: "need" })).rejects.toThrow(/your own sites/);
    const t = await requestTransfer(db, tenantId, siteHr, { placementId: p.id, toSiteId: to, effectiveDate: "2027-01-01", reason: "Client asked", designation: "Senior Guard" });
    expect(t.status).toBe("Pending");
    await expect(requestTransfer(db, tenantId, siteHr, { placementId: p.id, toSiteId: to, effectiveDate: "2027-01-01", reason: "again" })).rejects.toThrow(/already has a transfer/);
    await expect(decideTransfer(db, tenantId, siteHr, t.id, true)).rejects.toThrow(/approves transfers/);
    await expect(decideTransfer(db, tenantId, { id: 901, role: "division", allowedSiteIds: [p.siteId] }, t.id, true)).rejects.toThrow(/both sites/);
    const r = await decideTransfer(db, tenantId, { id: ownerId, role: "owner", allowedSiteIds: null }, t.id, true, "ok");
    expect(r.status).toBe("Approved");
    const [old] = await db.select().from(schema.placements).where(eq(schema.placements.id, p.id));
    expect(old).toMatchObject({ status: "Completed", dateOfExit: "2026-12-31" });
    const [np] = await db.select().from(schema.placements).where(eq(schema.placements.id, r.status === "Approved" ? r.newPlacementId : 0));
    expect(np).toMatchObject({ siteId: to, dateOfJoining: "2027-01-01", status: "Active", designation: "Senior Guard", basic: p.basic, employeeId: p.employeeId });
    const list = await listTransfers(db, tenantId, [to]);
    expect(list.some((x) => x.t.id === t.id && x.t.status === "Approved")).toBe(true);
    expect(await listTransfers(db, tenantId, [tn === p.siteId || tn === to ? -1 : tn])).toHaveLength(0);
    await expect(decideTransfer(db, tenantId, { id: ownerId, role: "owner", allowedSiteIds: null }, t.id, false)).rejects.toThrow(/already approved/);
  });

  it("gives a worker a portal login with check-in, payslips of approved months and their own tax declaration", async () => {
    const owner: Actor = { id: ownerId, tenantId, role: "owner", features: ["employee-portal", "site-access", "divisions"], allowedSiteIds: null };
    const before = await usage(db, tenantId);
    const uid = await addUser(db, owner, { name: "Worker One", email: "worker1@sunrise.example", role: "employee", passwordHash: "x", employeeCode: "ft-e001" });
    await expect(addUser(db, owner, { name: "Again", email: "worker1b@sunrise.example", role: "employee", passwordHash: "x", employeeCode: "FT-E001" })).rejects.toThrow(/already has a portal login/);
    await expect(addUser(db, owner, { name: "Nobody", email: "nobody@sunrise.example", role: "employee", passwordHash: "x", employeeCode: "NOPE" })).rejects.toThrow(/No employee/);
    expect((await usage(db, tenantId)).users).toBe(before.users);
    const [login] = await db.select().from(schema.users).where(eq(schema.users.id, uid));
    const empId = login.employeeId!;
    expect(login.role).toBe("employee");

    // check-in marks today present (if the month is open), check-in twice is refused, then check-out
    const at = new Date();
    await checkInOut(db, tenantId, empId, "in", { lat: 13.0827, lng: 80.2707 }, at);
    await expect(checkInOut(db, tenantId, empId, "in", {}, at)).rejects.toThrow(/already checked in/);
    await checkInOut(db, tenantId, empId, "out", { lat: 999 }, new Date(at.getTime() + 1000));
    const h = await portalHome(db, tenantId, empId);
    expect(h.todays.map((c) => c.kind)).toEqual(["in", "out"]);
    expect(h.todays[0].latitude).toBeCloseTo(13.0827);
    expect(h.todays[1].latitude).toBeNull();
    expect(h.checkedIn).toBe(false);

    // December for Tamil Nadu was approved above, so FT-E001 (Chennai) sees exactly that payslip
    const slips = await myPayslips(db, tenantId, empId);
    expect(slips.length).toBe(1);
    expect(await myPayslip(db, tenantId, empId, slips[0].id)).not.toBeNull();
    const other = await placementOf("FT-E002");
    const [otherSlip] = await db.select().from(schema.payrollRecords).where(eq(schema.payrollRecords.employeeId, other.employeeId));
    expect(await myPayslip(db, tenantId, empId, otherSlip.id)).toBeNull();

    await expect(saveDeclaration(db, tenantId, empId, { taxRegime: "Maybe", declared80C: 0, otherDeclarations: 0 })).rejects.toThrow(/New or Old/);
    await expect(saveDeclaration(db, tenantId, empId, { taxRegime: "Old", declared80C: -5, otherDeclarations: 0 })).rejects.toThrow(/0 or more/);
    await saveDeclaration(db, tenantId, empId, { taxRegime: "Old", declared80C: 150000, otherDeclarations: 25000 });
    const [e] = await db.select().from(schema.employees).where(eq(schema.employees.id, empId));
    expect(e).toMatchObject({ taxRegime: "Old", declared80C: 150000, otherDeclarations: 25000 });

    // a leaver's portal login is switched off
    const p1 = await placementOf("FT-E001");
    // the preview lists the advance still to recover before anything is saved (bug #3)
    await db.insert(schema.advances).values({ tenantId, placementId: p1.id, kind: "Salary Advance", entryDate: "2026-12-05", totalAmount: 3000, installment: 1000, balance: 2000 });
    const pv = await exitPreview(db, tenantId, p1.id, "2026-12-31", "Resigned", 0);
    expect(pv.advances).toEqual([expect.objectContaining({ kind: "Salary Advance", amount: 3000, balance: 2000 })]);
    expect(pv.calc.pendingAdvance).toBe(2000);
    await recordExit(db, tenantId, { placementId: p1.id, exitDate: "2026-12-31", exitReason: "Resigned", noticeDaysShort: 0 });
    const [after] = await db.select().from(schema.users).where(eq(schema.users.id, uid));
    expect(after.active).toBe(false);
  });
});
