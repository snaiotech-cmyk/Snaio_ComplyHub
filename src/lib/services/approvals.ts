/**
 * Approvals. Each role has its own list, and the bell shows how many wait:
 *  - Payroll: the Site HR runs the draft and sends it for approval; the Division Manager approves (when the site is in a
 *    division that has a manager); the Super Admin gives the final approval.
 *  - Transfers: the Division Manager who looks after both sites, or the Super Admin.
 *  - Exit and full & final: shown to the Division Manager (or the Super Admin); the site's HR can also approve and complete it.
 *  - Leave and attendance corrections asked for by employees: the Site HR of the site (or anyone above).
 *  - Sites added by a Division Manager: the Super Admin.
 * On the Professional plan (no employee portal) the Site HR enters leave and corrections directly: no approval needed.
 */
import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { DB } from "../db";
import {
  attendanceRequests, dailyAttendance, divisionSites, employees, exits, leaveRequests, periods, placements, sites, transfers, users,
} from "../db/schema";
import { DAY_CODES } from "./daily";
import { CLOSED, UserError } from "./monthly";
import { notifyCompany } from "./notify";

export interface Approver { id: number; tenantId: number; role: string; siteIds: number[] | null; features: string[] }
export interface ApprovalItem { kind: "payroll" | "transfer" | "exit" | "leave" | "attendance" | "site"; id: number; title: string; detail: string; href: string; at: Date }

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const inSites = (siteIds: number[] | null, siteId: number) => !siteIds || siteIds.includes(siteId);

/** Sites whose division has an active Division Manager (their payroll and exits go to that manager first). */
export async function managedSites(db: DB, tenantId: number) {
  const rows = await db.select({ s: divisionSites.siteId }).from(divisionSites)
    .innerJoin(users, and(eq(users.divisionId, divisionSites.divisionId), eq(users.role, "division"), eq(users.active, true)))
    .where(eq(divisionSites.tenantId, tenantId));
  return new Set(rows.map((r) => r.s));
}

// ------------------------------------------------------------------ payroll chain

/** Site HR (or anyone who ran it): the draft payroll is checked and goes for approval. */
export async function submitPayroll(db: DB, tenantId: number, periodId: number, by: string) {
  const [p] = await db.select().from(periods).where(and(eq(periods.tenantId, tenantId), eq(periods.id, periodId)));
  if (!p) throw new UserError("Month not found.");
  if (p.status !== "Payroll Processed") throw new UserError("Run payroll before sending it for approval.");
  await db.update(periods).set({ submittedAt: new Date(), submittedBy: by }).where(eq(periods.id, periodId));
}

/**
 * Approves the payroll at the actor's level. A Division Manager's approval is recorded (the Super Admin still
 * approves); the Super Admin's approval is final. Returns "division" or "final".
 */
export async function approvePayrollStep(db: DB, a: Approver, periodId: number, by: string): Promise<"division" | "final"> {
  const [p] = await db.select().from(periods).where(and(eq(periods.tenantId, a.tenantId), eq(periods.id, periodId)));
  if (!p || !inSites(a.siteIds, p.siteId)) throw new UserError("Month not found.");
  if (p.status !== "Payroll Processed") throw new UserError("Run payroll before approving.");
  if (a.role === "division") {
    await db.update(periods).set({ divisionApprovedAt: new Date(), divisionApprovedBy: by, submittedAt: p.submittedAt ?? new Date(), submittedBy: p.submittedBy ?? by }).where(eq(periods.id, periodId));
    return "division";
  }
  if (a.role !== "owner") throw new UserError("Your Division Manager or Super Admin approves the payroll.");
  const managed = a.features.includes("divisions") ? await managedSites(db, a.tenantId) : new Set<number>();
  if (managed.has(p.siteId) && !p.divisionApprovedAt) throw new UserError("This site's Division Manager approves first. The month is waiting in their approvals.");
  return "final";
}

// ------------------------------------------------------------------ leave and attendance requests

async function placementOn(db: DB, tenantId: number, employeeId: number, day: string) {
  const [p] = await db.select({ id: placements.id, siteId: placements.siteId }).from(placements)
    .where(and(eq(placements.tenantId, tenantId), eq(placements.employeeId, employeeId), sql`${placements.dateOfJoining} <= ${day}`, sql`(${placements.dateOfExit} is null or ${placements.dateOfExit} >= ${day})`))
    .orderBy(desc(placements.dateOfJoining)).limit(1);
  return p ?? null;
}

async function monthClosed(db: DB, tenantId: number, siteId: number, day: string) {
  const [p] = await db.select({ status: periods.status }).from(periods)
    .where(and(eq(periods.tenantId, tenantId), eq(periods.siteId, siteId), eq(periods.year, Number(day.slice(0, 4))), eq(periods.month, Number(day.slice(5, 7)))));
  return !!p && CLOSED.includes(p.status);
}

function daysBetween(from: string, to: string) {
  const out: string[] = [];
  for (let d = new Date(from + "T00:00:00Z"); d <= new Date(to + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}

/** Writes approved leave (or a corrected day) into the daily attendance. */
async function markDays(db: DB, tenantId: number, employeeId: number, days: string[], code: string, by: number) {
  for (const day of days) {
    const p = await placementOn(db, tenantId, employeeId, day);
    if (!p) throw new UserError(`The employee is not placed at a site on ${day}.`);
    if (await monthClosed(db, tenantId, p.siteId, day)) throw new UserError(`The month of ${day} is approved or locked for the site; reopen it first.`);
    await db.insert(dailyAttendance).values({ tenantId, placementId: p.id, day, code, source: "manual", markedBy: by })
      .onConflictDoUpdate({ target: [dailyAttendance.placementId, dailyAttendance.day], set: { code, source: "manual", markedBy: by, updatedAt: new Date() } });
  }
}

export async function requestLeave(db: DB, tenantId: number, r: { employeeId: number; leaveType: string; from: string; to: string; reason?: string }, by: number, opts: { approveNow: boolean; siteIds: number[] | null }) {
  if (!ISO.test(r.from) || !ISO.test(r.to) || r.to < r.from) throw new UserError("Pick the leave dates (the last day on or after the first).");
  const code = r.leaveType.trim().toUpperCase();
  if (!code) throw new UserError("Pick the leave type.");
  const days = daysBetween(r.from, r.to);
  if (days.length > 200) throw new UserError("A leave request covers at most 200 days.");
  const p = await placementOn(db, tenantId, r.employeeId, r.from);
  if (!p || !inSites(opts.siteIds, p.siteId)) throw new UserError("The employee is not placed at one of your sites on that day.");
  // a closed month cannot take leave: say so now instead of leaving a request nobody can approve
  for (const day of [r.from, ...days.filter((d) => d.endsWith("-01") && d !== r.from)]) if (await monthClosed(db, tenantId, p.siteId, day)) throw new UserError(`The month of ${day} is already approved or locked for the site; ask your HR to reopen it first.`);
  const [row] = await db.insert(leaveRequests).values({ tenantId, employeeId: r.employeeId, placementId: p.id, leaveType: code, fromDate: r.from, toDate: r.to, days: days.length, reason: r.reason?.trim() || null, requestedBy: by }).returning();
  if (opts.approveNow) await decideLeave(db, { id: by, tenantId, role: "owner", siteIds: opts.siteIds, features: [] }, row.id, true, "Entered by HR");
  return row;
}

export async function decideLeave(db: DB, a: Approver, id: number, approve: boolean, note?: string) {
  const [r] = await db.select().from(leaveRequests).where(and(eq(leaveRequests.tenantId, a.tenantId), eq(leaveRequests.id, id)));
  if (!r || r.status !== "Pending") throw new UserError("Leave request not found or already decided.");
  const p = r.placementId ? (await db.select({ siteId: placements.siteId }).from(placements).where(eq(placements.id, r.placementId)))[0] : null;
  if (p && !inSites(a.siteIds, p.siteId)) throw new UserError("Leave request not found.");
  if (approve) {
    const code = (DAY_CODES as readonly string[]).includes(r.leaveType) ? r.leaveType : "EL";
    await markDays(db, a.tenantId, r.employeeId, daysBetween(r.fromDate, r.toDate), code, a.id);
  }
  await db.update(leaveRequests).set({ status: approve ? "Approved" : "Rejected", decidedBy: a.id, decidedAt: new Date(), decisionNote: note?.trim() || null }).where(eq(leaveRequests.id, id));
}

export async function requestAttendance(db: DB, tenantId: number, r: { employeeId: number; day: string; code: string; reason?: string }, by: number, opts: { approveNow: boolean; siteIds: number[] | null }) {
  if (!ISO.test(r.day)) throw new UserError("Pick the day.");
  const code = r.code.trim().toUpperCase();
  if (!(DAY_CODES as readonly string[]).includes(code)) throw new UserError("Pick what the day should be.");
  const p = await placementOn(db, tenantId, r.employeeId, r.day);
  if (!p || !inSites(opts.siteIds, p.siteId)) throw new UserError("The employee is not placed at one of your sites on that day.");
  if (await monthClosed(db, tenantId, p.siteId, r.day)) throw new UserError(`The month of ${r.day} is already approved or locked for the site; ask your HR to reopen it first.`);
  const [row] = await db.insert(attendanceRequests).values({ tenantId, employeeId: r.employeeId, placementId: p.id, day: r.day, code, reason: r.reason?.trim() || null, requestedBy: by }).returning();
  if (opts.approveNow) await decideAttendance(db, { id: by, tenantId, role: "owner", siteIds: opts.siteIds, features: [] }, row.id, true, "Entered by HR");
  return row;
}

export async function decideAttendance(db: DB, a: Approver, id: number, approve: boolean, note?: string) {
  const [r] = await db.select().from(attendanceRequests).where(and(eq(attendanceRequests.tenantId, a.tenantId), eq(attendanceRequests.id, id)));
  if (!r || r.status !== "Pending") throw new UserError("Request not found or already decided.");
  const p = r.placementId ? (await db.select({ siteId: placements.siteId }).from(placements).where(eq(placements.id, r.placementId)))[0] : null;
  if (p && !inSites(a.siteIds, p.siteId)) throw new UserError("Request not found.");
  if (approve) await markDays(db, a.tenantId, r.employeeId, [r.day], r.code, a.id);
  await db.update(attendanceRequests).set({ status: approve ? "Approved" : "Rejected", decidedBy: a.id, decidedAt: new Date(), decisionNote: note?.trim() || null }).where(eq(attendanceRequests.id, id));
}

// ------------------------------------------------------------------ sites added by a Division Manager

export async function decideSite(db: DB, a: Approver, siteId: number, approve: boolean) {
  if (a.role !== "owner") throw new UserError("The Super Admin approves new sites.");
  const [s] = await db.select().from(sites).where(and(eq(sites.tenantId, a.tenantId), eq(sites.id, siteId)));
  if (!s || s.status !== "Pending approval") throw new UserError("Site not found or already decided.");
  await db.update(sites).set({ status: approve ? "Active" : "Closed" }).where(eq(sites.id, siteId));
  return s.siteName;
}

// ------------------------------------------------------------------ the list for one person

export async function pendingApprovals(db: DB, a: Approver): Promise<ApprovalItem[]> {
  const t = a.tenantId;
  const siteFilter = (col: Parameters<typeof inArray>[0]) => (a.siteIds ? inArray(col, a.siteIds.length ? a.siteIds : [-1]) : undefined);
  const out: ApprovalItem[] = [];
  const managed = a.features.includes("divisions") ? await managedSites(db, t) : new Set<number>();

  if (a.role === "owner" || a.role === "division") {
    const ps = await db.select({ p: periods, site: sites.siteName, code: sites.siteCode }).from(periods).innerJoin(sites, eq(sites.id, periods.siteId))
      .where(and(eq(periods.tenantId, t), eq(periods.status, "Payroll Processed"), isNotNull(periods.submittedAt), siteFilter(periods.siteId)));
    for (const { p, site, code } of ps) {
      const mine = a.role === "division" ? !p.divisionApprovedAt : !managed.has(p.siteId) || !!p.divisionApprovedAt;
      if (mine) out.push({ kind: "payroll", id: p.id, title: `Payroll ${p.month}/${p.year} · ${site} (${code})`, detail: p.divisionApprovedAt ? `Division approved by ${p.divisionApprovedBy}` : `Sent by ${p.submittedBy ?? "HR"}`, href: `/monthly/${p.id}`, at: p.submittedAt! });
    }
    const trs = await db.select({ t: transfers, name: employees.name, code: employees.employeeCode }).from(transfers)
      .innerJoin(placements, eq(placements.id, transfers.placementId)).innerJoin(employees, eq(employees.id, placements.employeeId))
      .where(and(eq(transfers.tenantId, t), eq(transfers.status, "Pending")));
    for (const r of trs) if (inSites(a.siteIds, r.t.fromSiteId) && inSites(a.siteIds, r.t.toSiteId)) out.push({ kind: "transfer", id: r.t.id, title: `Transfer · ${r.code} ${r.name}`, detail: `From ${r.t.effectiveDate}: ${r.t.reason}`, href: "/transfers", at: r.t.createdAt });
    const xs = await db.select({ x: exits, name: employees.name, code: employees.employeeCode, siteId: placements.siteId }).from(exits)
      .innerJoin(placements, eq(placements.id, exits.placementId)).innerJoin(employees, eq(employees.id, placements.employeeId))
      .where(and(eq(exits.tenantId, t), eq(exits.status, "Initiated"), siteFilter(placements.siteId)));
    for (const r of xs) {
      // the Division Manager gives the final approval for exits at their sites
      const mine = a.role === "division" || !managed.has(r.siteId);
      if (mine) out.push({ kind: "exit", id: r.x.id, title: `Exit and F&F · ${r.code} ${r.name}`, detail: `Last day ${r.x.exitDate}, net Rs ${Math.round(r.x.netSettlement).toLocaleString("en-IN")}`, href: `/exits/${r.x.id}`, at: r.x.createdAt });
    }
  }
  const lv = await db.select({ r: leaveRequests, name: employees.name, code: employees.employeeCode, siteId: placements.siteId }).from(leaveRequests)
    .innerJoin(employees, eq(employees.id, leaveRequests.employeeId)).leftJoin(placements, eq(placements.id, leaveRequests.placementId))
    .where(and(eq(leaveRequests.tenantId, t), eq(leaveRequests.status, "Pending"), siteFilter(placements.siteId)));
  for (const r of lv) out.push({ kind: "leave", id: r.r.id, title: `Leave · ${r.code} ${r.name}`, detail: `${r.r.leaveType}, ${r.r.fromDate} to ${r.r.toDate} (${r.r.days} days)${r.r.reason ? `: ${r.r.reason}` : ""}`, href: "/approvals", at: r.r.createdAt });
  const at = await db.select({ r: attendanceRequests, name: employees.name, code: employees.employeeCode }).from(attendanceRequests)
    .innerJoin(employees, eq(employees.id, attendanceRequests.employeeId)).leftJoin(placements, eq(placements.id, attendanceRequests.placementId))
    .where(and(eq(attendanceRequests.tenantId, t), eq(attendanceRequests.status, "Pending"), siteFilter(placements.siteId)));
  for (const r of at) out.push({ kind: "attendance", id: r.r.id, title: `Attendance correction · ${r.code} ${r.name}`, detail: `${r.r.day} → ${r.r.code}${r.r.reason ? `: ${r.r.reason}` : ""}`, href: "/approvals", at: r.r.createdAt });
  if (a.role === "owner") {
    const ss = await db.select().from(sites).where(and(eq(sites.tenantId, t), eq(sites.status, "Pending approval")));
    for (const s of ss) out.push({ kind: "site", id: s.id, title: `New site · ${s.siteName} (${s.siteCode})`, detail: `${s.stateName} · added by a Division Manager`, href: "/approvals", at: s.createdAt ?? new Date() });
  }
  return out.sort((x, y) => +y.at - +x.at);
}

/** For the bell: how many approvals wait for this person. */
export async function approvalCount(db: DB, a: Approver) {
  return (await pendingApprovals(db, a)).length;
}

/** Tells the Super Admins (and the division's manager) that something waits for approval. */
export async function tellApprovers(db: DB, tenantId: number, title: string, link: string) {
  await notifyCompany(db, tenantId, { kind: "system", title, link }, { email: false });
}



/** Leave and attendance-correction requests still waiting for a site's workers within a month (they block the attendance register). */
export async function pendingForPeriod(db: DB, tenantId: number, siteId: number, year: number, month: number) {
  const from = `${year}-${String(month).padStart(2, "0")}-01`;
  const to = `${year}-${String(month).padStart(2, "0")}-${String(new Date(Date.UTC(year, month, 0)).getUTCDate()).padStart(2, "0")}`;
  const [lv] = await db.select({ n: sql<number>`count(*)::int` }).from(leaveRequests).innerJoin(placements, eq(placements.id, leaveRequests.placementId))
    .where(and(eq(leaveRequests.tenantId, tenantId), eq(leaveRequests.status, "Pending"), eq(placements.siteId, siteId), sql`${leaveRequests.fromDate} <= ${to} and ${leaveRequests.toDate} >= ${from}`));
  const [at] = await db.select({ n: sql<number>`count(*)::int` }).from(attendanceRequests).innerJoin(placements, eq(placements.id, attendanceRequests.placementId))
    .where(and(eq(attendanceRequests.tenantId, tenantId), eq(attendanceRequests.status, "Pending"), eq(placements.siteId, siteId), sql`${attendanceRequests.day} between ${from} and ${to}`));
  return { leave: lv.n, attendance: at.n };
}
