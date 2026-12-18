/**
 * Everything about one employee for the employee record: details, department, every placement with its pay (CTC),
 * salary revisions, transfers, exits, leave balances and requests, joining documents, where they came from, and the
 * attendance of one month day by day (daily marks, or the uploaded muster codes when there are no daily marks).
 */
import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import type { DB } from "../db";
import {
  attendance, dailyAttendance, departments, employees, exits, joinings, leaveBalances, leaveRequests, maternityRecords, payrollRecords, periods, placements, salaryRevisions, sites, transfers,
} from "../db/schema";
import { candidateOf } from "./lifecycle";
import { UserError } from "./monthly";

export async function employeeRecord(db: DB, tenantId: number, id: number, siteIds: number[] | null) {
  const [e] = await db.select({ e: employees, dept: departments.name }).from(employees).leftJoin(departments, eq(departments.id, employees.departmentId))
    .where(and(eq(employees.tenantId, tenantId), eq(employees.id, id)));
  if (!e) throw new UserError("Employee not found.");
  const pls = await db.select({ p: placements, site: sites.siteName, siteCode: sites.siteCode, state: sites.stateName }).from(placements)
    .innerJoin(sites, eq(sites.id, placements.siteId)).where(and(eq(placements.tenantId, tenantId), eq(placements.employeeId, id))).orderBy(desc(placements.dateOfJoining));
  // a Site HR or Division Manager sees only employees placed at their sites
  if (siteIds && !pls.some((x) => siteIds.includes(x.p.siteId))) throw new UserError("Employee not found.");
  const plIds = pls.map((x) => x.p.id);
  const none = [-1];
  const [revs, trs, exs, bal, reqs, join, cand] = await Promise.all([
    db.select().from(salaryRevisions).where(and(eq(salaryRevisions.tenantId, tenantId), inArray(salaryRevisions.placementId, plIds.length ? plIds : none))).orderBy(desc(salaryRevisions.effectiveFrom)),
    db.select().from(transfers).where(and(eq(transfers.tenantId, tenantId), inArray(transfers.placementId, plIds.length ? plIds : none))).orderBy(desc(transfers.effectiveDate)),
    db.select().from(exits).where(and(eq(exits.tenantId, tenantId), inArray(exits.placementId, plIds.length ? plIds : none))),
    db.select().from(leaveBalances).where(and(eq(leaveBalances.tenantId, tenantId), eq(leaveBalances.employeeId, id))).orderBy(desc(leaveBalances.year), asc(leaveBalances.leaveType)),
    db.select().from(leaveRequests).where(and(eq(leaveRequests.tenantId, tenantId), eq(leaveRequests.employeeId, id))).orderBy(desc(leaveRequests.id)).limit(20),
    db.select().from(joinings).where(and(eq(joinings.tenantId, tenantId), eq(joinings.employeeId, id))).limit(1),
    candidateOf(db, tenantId, id),
  ]);
  const maternity = await db.select().from(maternityRecords).where(and(eq(maternityRecords.tenantId, tenantId), inArray(maternityRecords.placementId, plIds.length ? plIds : none))).orderBy(desc(maternityRecords.leaveFrom));
  const matPay = plIds.length ? await db.select({ y: periods.year, m: periods.month, days: payrollRecords.maternityDays, pay: payrollRecords.maternityPay }).from(payrollRecords).innerJoin(periods, eq(periods.id, payrollRecords.periodId))
    .where(and(eq(payrollRecords.tenantId, tenantId), inArray(payrollRecords.placementId, plIds), gt(payrollRecords.maternityDays, 0))).orderBy(periods.year, periods.month) : [];
  const current = pls.find((x) => x.p.status === "Active") ?? pls[0] ?? null;
  return { e: e.e, department: e.dept, placements: pls, current, revisions: revs, transfers: trs, exits: exs, balances: bal, leaveRequests: reqs, joining: join[0] ?? null, candidate: cand, maternity, matPay };
}

export type DayMark = { day: string; code: string; ot?: number };

/** The month's attendance of one employee, day by day. */
export async function monthCalendar(db: DB, tenantId: number, employeeId: number, y: number, m: number): Promise<{ days: DayMark[]; source: "daily" | "upload" | "totals" | "none"; totals?: { present: number; lop: number; leave: number; off: number } }> {
  const from = `${y}-${String(m).padStart(2, "0")}-01`;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const to = `${y}-${String(m).padStart(2, "0")}-${String(last).padStart(2, "0")}`;
  const pls = (await db.select({ id: placements.id }).from(placements).where(and(eq(placements.tenantId, tenantId), eq(placements.employeeId, employeeId)))).map((x) => x.id);
  if (!pls.length) return { days: [], source: "none" };
  const daily = await db.select({ day: dailyAttendance.day, code: dailyAttendance.code, ot: dailyAttendance.otHours }).from(dailyAttendance)
    .where(and(eq(dailyAttendance.tenantId, tenantId), inArray(dailyAttendance.placementId, pls), sql`${dailyAttendance.day} between ${from} and ${to}`));
  if (daily.length) return { days: daily.map((d) => ({ day: d.day, code: d.code, ot: Number(d.ot) || 0 })), source: "daily" };
  const [up] = await db.select({ codes: attendance.musterCodes, worked: attendance.worked, lop: attendance.lop, cl: attendance.cl, sl: attendance.sl, el: attendance.el, ml: attendance.maternity, paidLeave: attendance.paidLeave, wo: attendance.weeklyOffs, ph: attendance.holidays }).from(attendance).innerJoin(periods, eq(periods.id, attendance.periodId))
    .where(and(eq(attendance.tenantId, tenantId), inArray(attendance.placementId, pls), eq(periods.year, y), eq(periods.month, m))).limit(1);
  if (up?.codes) {
    const codes = up.codes.split(",").map((c) => c.trim());
    return { days: codes.map((c, i) => ({ day: `${y}-${String(m).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`, code: c === "P/2" ? "HD" : c })).filter((d) => d.code && d.code !== "-"), source: "upload" };
  }
  // the month was entered as totals only (no day-by-day codes): show the totals
  if (up) {
    const n = (v: string | number | null) => Number(v) || 0;
    return { days: [], source: "totals", totals: { present: n(up.worked), lop: n(up.lop), leave: n(up.cl) + n(up.sl) + n(up.el) + n(up.ml) + n(up.paidLeave), off: n(up.wo) + n(up.ph) } };
  }
  return { days: [], source: "none" };
}
