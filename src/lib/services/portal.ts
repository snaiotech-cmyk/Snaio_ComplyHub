/**
 * Employee portal (Enterprise): a worker's own login. They see only their own record: profile, payslips of
 * approved months, leave balances, this month's attendance, and they check in and out. Every query here is
 * limited to the worker's own employee id.
 */
import { and, asc, desc, eq, gte, inArray, lte } from "drizzle-orm";
import type { DB } from "../db";
import { checkins, clients, dailyAttendance, employees, leaveBalances, payrollRecords, periods, placements, sites } from "../db/schema";
import { CLOSED, UserError } from "./monthly";
import { localToday, markFromCheckin } from "./daily";
import { monthEnd, monthStart } from "./rules";

async function employeeOf(db: DB, tenantId: number, employeeId: number) {
  const [e] = await db.select().from(employees).where(and(eq(employees.tenantId, tenantId), eq(employees.id, employeeId)));
  if (!e) throw new UserError("Your employee record was not found. Ask your HR.");
  return e;
}

/** The worker's current placement (latest active one), with its site and client. */
async function currentPlacement(db: DB, tenantId: number, employeeId: number) {
  const [r] = await db.select({ p: placements, site: sites.siteName, siteCode: sites.siteCode, state: sites.stateName, client: clients.clientName })
    .from(placements).innerJoin(sites, eq(sites.id, placements.siteId)).innerJoin(clients, eq(clients.id, sites.clientId))
    .where(and(eq(placements.tenantId, tenantId), eq(placements.employeeId, employeeId), eq(placements.status, "Active")))
    .orderBy(desc(placements.dateOfJoining)).limit(1);
  return r ?? null;
}

/** Payslips: only months that are approved or locked, so a worker never sees figures that may still change. */
export async function myPayslips(db: DB, tenantId: number, employeeId: number) {
  return db.select({ id: payrollRecords.id, year: periods.year, month: periods.month, site: sites.siteName, gross: payrollRecords.gross, net: payrollRecords.netPay, paidDays: payrollRecords.paidDays })
    .from(payrollRecords).innerJoin(periods, eq(periods.id, payrollRecords.periodId)).innerJoin(sites, eq(sites.id, periods.siteId))
    .where(and(eq(payrollRecords.tenantId, tenantId), eq(payrollRecords.employeeId, employeeId), inArray(periods.status, CLOSED)))
    .orderBy(desc(periods.year), desc(periods.month));
}

export async function myPayslip(db: DB, tenantId: number, employeeId: number, id: number) {
  const [r] = await db.select({ pr: payrollRecords, per: periods, site: sites.siteName, siteCode: sites.siteCode, designation: placements.designation })
    .from(payrollRecords).innerJoin(periods, eq(periods.id, payrollRecords.periodId)).innerJoin(sites, eq(sites.id, periods.siteId))
    .innerJoin(placements, eq(placements.id, payrollRecords.placementId))
    .where(and(eq(payrollRecords.tenantId, tenantId), eq(payrollRecords.employeeId, employeeId), eq(payrollRecords.id, id), inArray(periods.status, CLOSED)));
  return r ?? null;
}

export async function myCheckins(db: DB, tenantId: number, employeeId: number, from: string, to: string) {
  return db.select().from(checkins).where(and(eq(checkins.tenantId, tenantId), eq(checkins.employeeId, employeeId),
    gte(checkins.at, new Date(from + "T00:00:00+05:30")), lte(checkins.at, new Date(to + "T23:59:59+05:30")))).orderBy(asc(checkins.at));
}

/** Everything on the portal home page. */
export async function portalHome(db: DB, tenantId: number, employeeId: number, today = localToday()) {
  const e = await employeeOf(db, tenantId, employeeId);
  const cur = await currentPlacement(db, tenantId, employeeId);
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  const [slips, leave, todays, marks] = await Promise.all([
    myPayslips(db, tenantId, employeeId),
    db.select().from(leaveBalances).where(and(eq(leaveBalances.tenantId, tenantId), eq(leaveBalances.employeeId, employeeId), eq(leaveBalances.year, y))).orderBy(asc(leaveBalances.leaveType)),
    myCheckins(db, tenantId, employeeId, today, today),
    cur ? db.select({ day: dailyAttendance.day, code: dailyAttendance.code }).from(dailyAttendance)
      .where(and(eq(dailyAttendance.tenantId, tenantId), eq(dailyAttendance.placementId, cur.p.id), gte(dailyAttendance.day, monthStart(y, m)), lte(dailyAttendance.day, monthEnd(y, m)))) : Promise.resolve([]),
  ]);
  const count = (c: string) => marks.filter((x) => x.code === c).length;
  const last = todays[todays.length - 1];
  return {
    e, cur, slips, leave, todays, today,
    checkedIn: last?.kind === "in",
    month: { present: count("P") + count("HD") / 2, absent: count("A"), leave: count("CL") + count("SL") + count("EL"), offs: count("WO") + count("PH"), marked: marks.length },
  };
}

/** Check in or out. Checking in also marks today present in daily attendance (unless HR already marked the day). */
export async function checkInOut(db: DB, tenantId: number, employeeId: number, kind: "in" | "out", loc?: { lat?: number | null; lng?: number | null }, now = new Date()) {
  const cur = await currentPlacement(db, tenantId, employeeId);
  if (!cur) throw new UserError("You are not placed at a site now, so you cannot check in. Ask your HR.");
  const today = localToday(now);
  const todays = await myCheckins(db, tenantId, employeeId, today, today);
  const last = todays[todays.length - 1];
  if (kind === "in" && last?.kind === "in") throw new UserError("You are already checked in.");
  if (kind === "out" && last?.kind !== "in") throw new UserError("Check in first.");
  const okLoc = (v: number | null | undefined, max: number) => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= max ? Math.round(v * 1e6) / 1e6 : null);
  const [row] = await db.insert(checkins).values({ tenantId, employeeId, placementId: cur.p.id, kind, at: now, latitude: okLoc(loc?.lat, 90), longitude: okLoc(loc?.lng, 180) }).returning();
  if (kind === "in") await markFromCheckin(db, tenantId, cur.p.id, today);
  return row;
}

export const TAX_REGIMES = ["New", "Old"] as const;

/** The worker updates their own tax regime and declarations; payroll uses them for TDS from the next run. */
export async function saveDeclaration(db: DB, tenantId: number, employeeId: number, d: { taxRegime: string; declared80C: number; otherDeclarations: number }) {
  if (!(TAX_REGIMES as readonly string[]).includes(d.taxRegime)) throw new UserError("Pick New or Old tax regime.");
  const clean = (n: number) => (Number.isFinite(n) && n >= 0 ? Math.min(Math.round(n * 100) / 100, 10000000) : NaN);
  const c80 = clean(d.declared80C), other = clean(d.otherDeclarations);
  if (Number.isNaN(c80) || Number.isNaN(other)) throw new UserError("Enter amounts as numbers of 0 or more.");
  await employeeOf(db, tenantId, employeeId);
  await db.update(employees).set({ taxRegime: d.taxRegime, declared80C: c80, otherDeclarations: other }).where(and(eq(employees.tenantId, tenantId), eq(employees.id, employeeId)));
}
