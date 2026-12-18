/**
 * Change #5: amounts in words, the employee lifecycle (recruitment -> onboarding -> employee), the payroll approval
 * chain (Site HR -> Division Manager -> Super Admin), leave marking the daily attendance, a Division Manager's new
 * site waiting for approval, and the report builder staying inside the person's sites.
 * The words check runs always; the rest needs TEST_DATABASE_URL.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import type postgres from "postgres";
import * as schema from "@/lib/db/schema";
import type { DB } from "@/lib/db";
import { rupeesInWords } from "@/lib/format";
import { approvePayrollStep, decideSite, pendingApprovals, requestAttendance, requestLeave, submitPayroll } from "@/lib/services/approvals";
import { convertToEmployee, createCandidate, releaseOffer, saveOnboarding, setOfferAnswer, toOnboarding } from "@/lib/services/lifecycle";
import { setPeriodStatus } from "@/lib/services/monthly";
import { setTenantPlan } from "@/lib/services/plans";
import { runReport } from "@/lib/services/report-builder";
import { saveDivision } from "@/lib/services/users";
import { decemberCompany, freshDb, periodFor, testUrl } from "./helpers/db";

describe("amount in words", () => {
  it("writes rupees the Indian way", () => {
    expect(rupeesInWords(12311.67)).toBe("Rupees twelve thousand three hundred eleven and paise sixty-seven only");
    expect(rupeesInWords(1250000)).toBe("Rupees twelve lakh fifty thousand only");
    expect(rupeesInWords(0)).toBe("Rupees zero only");
  });
});

const d = testUrl ? describe : describe.skip;

d("HR management on Postgres", () => {
  let client: postgres.Sql;
  let db: DB;
  let t: number;
  let ownerId: number;
  let tn: number;
  let ka: number;
  const feats = ["divisions", "site-access", "employee-portal"];

  beforeAll(async () => {
    ({ client, db } = await freshDb());
    t = await decemberCompany(db);
    await setTenantPlan(db, t, { planCode: "enterprise", limitsOverride: { employees: null, sites: null } });
    [{ id: ownerId }] = await db.select({ id: schema.users.id }).from(schema.users).where(and(eq(schema.users.tenantId, t), eq(schema.users.role, "owner")));
    tn = (await periodFor(db, t, "FT-TN-01")).s.id;
    ka = (await periodFor(db, t, "FT-KA-01")).s.id;
  });
  afterAll(async () => { await client?.end(); });

  it("takes a candidate from recruitment to employee", async () => {
    const c = await createCandidate(db, t, { name: "Meena R", email: "", position: "Housekeeper", siteId: tn, expectedJoining: "2026-12-01", offer: { basic: 12000, da: 1500, hra: 1000 } }, ownerId, null);
    await expect(toOnboarding(db, t, c.id, null)).rejects.toThrow(/accept the offer/);
    expect(await releaseOffer(db, t, c.id, null, "Sunrise")).toBe(false);
    await setOfferAnswer(db, t, c.id, true, null);
    await toOnboarding(db, t, c.id, null);
    const [on] = await db.select().from(schema.candidates).where(eq(schema.candidates.id, c.id));
    expect(on.data).toMatchObject({ name: "Meena R", designation: "Housekeeper", basic: "12000", siteId: String(tn), dateOfJoining: "2026-12-01" });
    await expect(convertToEmployee(db, t, c.id, null)).rejects.toThrow(/policies and the NDA/);
    await saveOnboarding(db, t, c.id, { ...on.data, employeeCode: "NEW-001", aadhaar: "888800001111", pan: "ABCDE1234F", gender: "Female", dateOfBirth: "1995-01-01", skill: "Unskilled", wageType: "Monthly", zone: "All Zones", schedule: "Security Services" },
      ["aadhaar", "bank"], { policies: true, nda: true }, null);
    const r = await convertToEmployee(db, t, c.id, null);
    const [e] = await db.select().from(schema.employees).where(eq(schema.employees.id, r.employeeId));
    expect(e).toMatchObject({ employeeCode: "NEW-001", name: "Meena R" });
    const [j] = await db.select().from(schema.joinings).where(eq(schema.joinings.id, r.joiningId));
    expect(j.checklist).toMatchObject({ aadhaar: true, bank: true });
  });

  it("runs the payroll approval chain: Site HR, Division Manager, then the Super Admin", async () => {
    const south = await saveDivision(db, t, { name: "South", siteIds: [tn, ka] });
    await db.insert(schema.users).values({ tenantId: t, email: "dm@sunrise.example", name: "DM", passwordHash: "x", role: "division", divisionId: south });
    const per = (await periodFor(db, t, "FT-TN-01")).p;
    const owner = { id: ownerId, tenantId: t, role: "owner", siteIds: null, features: feats };
    const dm = { id: 0, tenantId: t, role: "division", siteIds: [tn, ka], features: feats };
    await submitPayroll(db, t, per.id, "Site HR");
    expect((await pendingApprovals(db, dm)).some((i) => i.kind === "payroll" && i.id === per.id)).toBe(true);
    expect((await pendingApprovals(db, owner)).some((i) => i.kind === "payroll" && i.id === per.id)).toBe(false);
    await expect(approvePayrollStep(db, owner, per.id, "Owner")).rejects.toThrow(/Division Manager approves first/);
    expect(await approvePayrollStep(db, dm, per.id, "DM")).toBe("division");
    expect((await pendingApprovals(db, owner)).some((i) => i.kind === "payroll" && i.id === per.id)).toBe(true);
    expect(await approvePayrollStep(db, owner, per.id, "Owner")).toBe("final");
    await setPeriodStatus(db, t, per.id, "approve", "Owner");
    const [after] = await db.select().from(schema.periods).where(eq(schema.periods.id, per.id));
    expect(after.status).toBe("Approved");
  });

  it("marks approved leave in the daily attendance", async () => {
    const kaPer = (await periodFor(db, t, "FT-KA-01")).p;
    const [pl] = await db.select().from(schema.placements).where(and(eq(schema.placements.tenantId, t), eq(schema.placements.siteId, ka), eq(schema.placements.status, "Active"))).limit(1);
    await requestLeave(db, t, { employeeId: pl.employeeId, leaveType: "CL", from: "2026-12-10", to: "2026-12-11" }, ownerId, { approveNow: true, siteIds: null });
    const marks = await db.select().from(schema.dailyAttendance).where(eq(schema.dailyAttendance.placementId, pl.id));
    expect(marks.map((m) => `${m.day}:${m.code}`).sort()).toEqual(["2026-12-10:CL", "2026-12-11:CL"]);
    expect(kaPer.status).toBe("Payroll Processed");
  });

  it("refuses leave and day corrections in a month that is already approved", async () => {
    // the Chennai month was approved in the payroll chain test above
    const [pl] = await db.select().from(schema.placements).where(and(eq(schema.placements.tenantId, t), eq(schema.placements.siteId, tn), eq(schema.placements.status, "Active"))).limit(1);
    await expect(requestLeave(db, t, { employeeId: pl.employeeId, leaveType: "CL", from: "2026-12-22", to: "2026-12-23" }, ownerId, { approveNow: false, siteIds: null })).rejects.toThrow(/already approved or locked/);
    await expect(requestAttendance(db, t, { employeeId: pl.employeeId, day: "2026-12-05", code: "P" }, ownerId, { approveNow: true, siteIds: null })).rejects.toThrow(/already approved or locked/);
    const left = await db.select().from(schema.leaveRequests).where(eq(schema.leaveRequests.employeeId, pl.employeeId));
    expect(left).toHaveLength(0);
  });

  it("keeps a Division Manager's new site waiting for the Super Admin", async () => {
    const [cl] = await db.select().from(schema.clients).where(eq(schema.clients.tenantId, t)).limit(1);
    const [s] = await db.insert(schema.sites).values({ tenantId: t, clientId: cl.id, siteCode: "NEW-01", siteName: "New Site", stateName: "Tamil Nadu", status: "Pending approval" }).returning();
    const owner = { id: ownerId, tenantId: t, role: "owner", siteIds: null, features: feats };
    expect((await pendingApprovals(db, owner)).some((i) => i.kind === "site" && i.id === s.id)).toBe(true);
    await expect(decideSite(db, { ...owner, role: "division" }, s.id, true)).rejects.toThrow(/Super Admin approves/);
    await decideSite(db, owner, s.id, true);
    expect((await db.select().from(schema.sites).where(eq(schema.sites.id, s.id)))[0].status).toBe("Active");
  });

  it("keeps a custom report inside the person's sites", async () => {
    const all = await runReport(db, t, null, "payroll", ["code", "site", "net"], {});
    const mine = await runReport(db, t, [tn], "payroll", ["code", "site", "net"], {});
    expect(all.rows.length).toBeGreaterThan(mine.rows.length);
    expect(new Set(mine.rows.map((r) => r.site))).toEqual(new Set(["Alpha Chennai Plant"]));
    expect(mine.totals.net).toBeGreaterThan(0);
  });
});
