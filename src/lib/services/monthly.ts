/**
 * Monthly run: open month, upload attendance, post leave, run payroll, approve, lock, reopen.
 * Every function takes tenantId and only touches that company's rows.
 */
import { and, desc, eq, inArray, lte, or, sql } from "drizzle-orm";
import type { DB } from "../db";
import {
  advanceRecoveries, advances, attendance, attendanceUploads, companyProfile, employees, leaveBalances, leavePolicies, maternityRecords, monthlyInputs, payComponents,
  payrollRecords, periods, placements, sites, templateComponents,
} from "../db/schema";
import { maternityOverlap } from "../maternity";
import { daysInMonth, parseAttendanceCsv } from "../attendance";
import { leaveAccrued } from "../leave-exit";
import { calculatePayroll, paidDaysOf, type ComponentDef, type WageBasis } from "../payroll/engine";
import { r1, r2 } from "../payroll/round";
import type { LeaveAccrual } from "../seeds";
import { monthEnd, monthStart, rulesLoader } from "./rules";
import { freezePeriod, unfreezePeriod } from "./snapshot";

export const PERIOD_FLOW = ["Open", "Attendance Validated", "Payroll Processed", "Approved", "Locked"] as const;
export type PeriodStatus = (typeof PERIOD_FLOW)[number];
export const CLOSED: string[] = ["Approved", "Locked"];

export class UserError extends Error {}

async function getPeriod(db: DB, tenantId: number, periodId: number) {
  const [p] = await db.select().from(periods).where(and(eq(periods.tenantId, tenantId), eq(periods.id, periodId)));
  if (!p) throw new UserError("Month not found.");
  return p;
}

/** Creates the month for every active site (skips sites that already have it). */
export async function openMonth(db: DB, tenantId: number, year: number, month: number, siteIds?: number[]) {
  const ss = await db.select({ id: sites.id }).from(sites).where(and(eq(sites.tenantId, tenantId), eq(sites.status, "Active")));
  const ids = ss.map((s) => s.id).filter((id) => !siteIds || siteIds.includes(id));
  if (!ids.length) return 0;
  const res = await db.insert(periods).values(ids.map((siteId) => ({ tenantId, siteId, year, month })))
    .onConflictDoNothing().returning({ id: periods.id });
  return res.length;
}

/** Placements that overlap the month: joined on or before month end, not exited before month start. */
function overlaps(p: { dateOfJoining: string; dateOfExit: string | null }, year: number, month: number) {
  return p.dateOfJoining <= monthEnd(year, month) && (!p.dateOfExit || p.dateOfExit >= monthStart(year, month));
}

export async function importAttendance(db: DB, tenantId: number, userId: number, fileName: string, text: string, siteIds?: number[] | null) {
  const siteRows = await db.select().from(sites).where(eq(sites.tenantId, tenantId));
  const siteByCode = new Map(siteRows.map((s) => [s.siteCode.toUpperCase(), s]));
  const empRows = await db.select({ id: employees.id, code: employees.employeeCode }).from(employees).where(eq(employees.tenantId, tenantId));
  const empByCode = new Map(empRows.map((e) => [e.code.toUpperCase(), e.id]));
  const plRows = await db.select().from(placements).where(eq(placements.tenantId, tenantId));
  const perRows = await db.select().from(periods).where(eq(periods.tenantId, tenantId));
  const perKey = (siteId: number, y: number, m: number) => `${siteId}|${y}|${m}`;
  const perMap = new Map(perRows.map((p) => [perKey(p.siteId, p.year, p.month), p]));

  // the first pass only checks site + employee; month overlap is checked per row below
  const result = parseAttendanceCsv(text, {
    siteExists: (c) => siteByCode.has(c.toUpperCase()),
    employeeExists: (c) => empByCode.has(c.toUpperCase()),
    placedAtSite: (e, s) => {
      const eid = empByCode.get(e.toUpperCase());
      const sid = siteByCode.get(s.toUpperCase())?.id;
      return plRows.some((p) => p.employeeId === eid && p.siteId === sid);
    },
    periodClosed: (s, m, y) => {
      const site = siteByCode.get(s.toUpperCase());
      const p = site && perMap.get(perKey(site.id, y, m));
      return p && CLOSED.includes(p.status) ? `Month is ${p.status} for site ${s}. Reopen it first.` : null;
    },
  });

  const saved: { periodId: number; employeeId: number; year: number }[] = [];
  const errors = [...result.errors];
  const touched = new Set<number>();
  const batch: (typeof attendance.$inferInsert)[] = [];
  for (const r of result.rows) {
    const site = siteByCode.get(r.siteCode.toUpperCase())!;
    if (siteIds && !siteIds.includes(site.id)) {
      errors.push({ line: r.line, employeeCode: r.employeeCode, siteCode: r.siteCode, message: "This site is not one of your sites" });
      continue;
    }
    const eid = empByCode.get(r.employeeCode.toUpperCase())!;
    const pl = plRows.find((p) => p.employeeId === eid && p.siteId === site.id && overlaps(p, r.year, r.month));
    if (!pl) {
      errors.push({ line: r.line, employeeCode: r.employeeCode, siteCode: r.siteCode, message: "Worker was not placed at this site in this month" });
      continue;
    }
    let per = perMap.get(perKey(site.id, r.year, r.month));
    if (!per) {
      [per] = await db.insert(periods).values({ tenantId, siteId: site.id, year: r.year, month: r.month }).returning();
      perMap.set(perKey(site.id, r.year, r.month), per);
    }
    const paidDays = paidDaysOf({ ...r, holidays: r.holidays }, daysInMonth(r.year, r.month));
    const values = {
      tenantId, periodId: per.id, placementId: pl.id, worked: r.worked, weeklyOffs: r.weeklyOffs, holidays: r.holidays, cl: r.cl, sl: r.sl, el: r.el,
      paidLeave: r.cl + r.sl + r.el > 0 ? r.cl + r.sl + r.el : r.paidLeave, lop: r.lop, paidDays, otHours: r.otHours, musterCodes: r.musterCodes || null, remarks: r.remarks || null,
    };
    batch.push(values);
    touched.add(per.id);
    saved.push({ periodId: per.id, employeeId: eid, year: r.year });
  }
  // the month may have been closed while the file was checked: refuse those rows
  if (touched.size) {
    const closedNow = await db.select({ id: periods.id }).from(periods)
      .where(and(eq(periods.tenantId, tenantId), inArray(periods.id, [...touched]), inArray(periods.status, CLOSED)));
    if (closedNow.length) {
      const bad = new Set(closedNow.map((x) => x.id));
      for (let i = batch.length - 1; i >= 0; i--) if (bad.has(batch[i].periodId)) { batch.splice(i, 1); saved.splice(i, 1); }
      for (const id of bad) touched.delete(id);
      errors.push({ line: 0, employeeCode: "", siteCode: "", message: "Some months were approved or locked while the file was checked; their rows were not saved." });
    }
  }
  const up = (c: string) => sql.raw(`excluded.${c}`);
  for (let i = 0; i < batch.length; i += 500) {
    await db.insert(attendance).values(batch.slice(i, i + 500)).onConflictDoUpdate({
      target: [attendance.periodId, attendance.placementId],
      set: {
        worked: up("worked"), weeklyOffs: up("weekly_offs"), holidays: up("holidays"), cl: up("cl"), sl: up("sl"), el: up("el"), paidLeave: up("paid_leave"),
        maternity: up("maternity"), lop: up("lop"), paidDays: up("paid_days"), otHours: up("ot_hours"), musterCodes: up("muster_codes"), remarks: up("remarks"),
      },
    });
  }
  // attendance changed: the month goes back to "Attendance Validated", HR approves the register again, payroll runs again
  if (touched.size) {
    await db.update(periods).set({ status: "Attendance Validated", attendanceApprovedAt: null, attendanceApprovedBy: null })
      .where(and(eq(periods.tenantId, tenantId), inArray(periods.id, [...touched]), sql`${periods.status} not in ('Approved','Locked')`));
  }
  const years = new Map<number, Set<number>>();
  for (const s of saved) {
    if (!years.has(s.year)) years.set(s.year, new Set());
    years.get(s.year)!.add(s.employeeId);
  }
  for (const [y, ids] of years) await postLeave(db, tenantId, y, [...ids]);

  const first = result.rows[0];
  const [log] = await db.insert(attendanceUploads).values({
    tenantId, fileName, year: first?.year, month: first?.month, format: result.format, rowsOk: saved.length, rowsFailed: errors.length,
    errors: errors.slice(0, 500), uploadedBy: userId,
  }).returning();
  return { uploadId: log.id, saved: saved.length, errors, format: result.format, periodIds: [...touched] };
}

/** Recalculates CL/SL/EL balances for the year from all attendance (keeps opening and encashed). */
export async function postLeave(db: DB, tenantId: number, year: number, employeeIds: number[]) {
  if (!employeeIds.length) return;
  const rows = await db
    .select({
      employeeId: placements.employeeId, state: sites.stateName, month: periods.month,
      worked: attendance.worked, cl: attendance.cl, sl: attendance.sl, el: attendance.el, maternity: attendance.maternity,
    })
    .from(attendance)
    .innerJoin(periods, eq(periods.id, attendance.periodId))
    .innerJoin(placements, eq(placements.id, attendance.placementId))
    .innerJoin(sites, eq(sites.id, placements.siteId))
    .where(and(eq(attendance.tenantId, tenantId), eq(periods.year, year), inArray(placements.employeeId, employeeIds)));
  const pols = await db.select().from(leavePolicies).where(and(eq(leavePolicies.tenantId, tenantId), eq(leavePolicies.active, true)));
  const existing = await db.select().from(leaveBalances)
    .where(and(eq(leaveBalances.tenantId, tenantId), eq(leaveBalances.year, year), inArray(leaveBalances.employeeId, employeeIds)));

  const agg = new Map<number, { state: string; lastMonth: number; worked: number; CL: number; SL: number; EL: number }>();
  for (const r of rows) {
    const a = agg.get(r.employeeId) ?? { state: r.state, lastMonth: 0, worked: 0, CL: 0, SL: 0, EL: 0 };
    if (r.month >= a.lastMonth) { a.lastMonth = r.month; a.state = r.state; }
    a.worked += r.worked; a.CL += r.cl; a.SL += r.sl; a.EL += r.el;
    agg.set(r.employeeId, a);
  }
  const exMap = new Map(existing.map((x) => [`${x.employeeId}|${x.leaveType}`, x]));
  const out: (typeof leaveBalances.$inferInsert)[] = [];
  // maternity leave: the days of the leave that fall in this year, and those already taken
  const mats = await db.select({ employeeId: placements.employeeId, leaveFrom: maternityRecords.leaveFrom, leaveTo: maternityRecords.leaveTo, eventType: maternityRecords.eventType, twoChildren: maternityRecords.twoChildren })
    .from(maternityRecords).innerJoin(placements, eq(placements.id, maternityRecords.placementId)).where(and(eq(maternityRecords.tenantId, tenantId), inArray(placements.employeeId, employeeIds)));
  const mlTaken = new Map<number, number>();
  for (const r of rows) if (r.maternity) mlTaken.set(r.employeeId, (mlTaken.get(r.employeeId) ?? 0) + r.maternity);
  for (const employeeId of new Set([...mlTaken.keys(), ...mats.map((x) => x.employeeId)])) {
    const accrued = mats.filter((x) => x.employeeId === employeeId).reduce((s, x) => s + maternityOverlap(x, `${year}-01-01`, `${year}-12-31`), 0);
    const taken = mlTaken.get(employeeId) ?? 0;
    const opening = existing.find((x) => x.employeeId === employeeId && x.leaveType === "ML")?.opening ?? 0;
    if (accrued || taken || opening) out.push({ tenantId, employeeId, year, leaveType: "ML", opening, accrued, taken, encashed: 0, closing: r1(opening + accrued - taken) });
  }
  for (const [employeeId, a] of agg) {
    for (const lt of ["CL", "SL", "EL"] as const) {
      const pol = pols.find((p) => p.stateName === a.state && p.leaveType === lt);
      const accrued = pol ? leaveAccrued(pol.accrual as LeaveAccrual, pol.daysPerYear, a.lastMonth, a.worked) : 0;
      const taken = a[lt];
      const ex = exMap.get(`${employeeId}|${lt}`);
      const opening = ex?.opening ?? 0;
      const encashed = ex?.encashed ?? 0;
      const closing = r1(opening + accrued - taken - encashed);
      out.push({ tenantId, employeeId, year, leaveType: lt, opening, accrued, taken, encashed, closing });
    }
  }
  // one upsert per 500 balances (keeps opening and encashed as entered)
  for (let i = 0; i < out.length; i += 500) {
    await db.insert(leaveBalances).values(out.slice(i, i + 500)).onConflictDoUpdate({
      target: [leaveBalances.tenantId, leaveBalances.employeeId, leaveBalances.year, leaveBalances.leaveType],
      set: { accrued: sql.raw("excluded.accrued"), taken: sql.raw("excluded.taken"), closing: sql.raw("excluded.closing") },
    });
  }
}

/** The earlier months of the PT half-year (April-September, October-March) a month belongs to. */
export function halfYearMonths(year: number, month: number): { y: number; m: number }[] {
  const start = month >= 4 && month <= 9 ? { y: year, m: 4 } : { y: month >= 10 ? year : year - 1, m: 10 };
  const out: { y: number; m: number }[] = [];
  for (let y = start.y, m = start.m; y * 12 + m < year * 12 + month; m === 12 ? (y++, m = 1) : m++) out.push({ y, m });
  return out;
}

/** Gross already earned per worker and month in the half-year (all sites), from the payroll run for those months. */
async function halfYearGross(db: DB, tenantId: number, year: number, month: number, employeeIds: number[]) {
  const months = halfYearMonths(year, month), out = new Map<string, number>();
  if (!months.length || !employeeIds.length) return out;
  const rows = await db.select({ e: payrollRecords.employeeId, y: periods.year, m: periods.month, g: payrollRecords.gross }).from(payrollRecords).innerJoin(periods, eq(periods.id, payrollRecords.periodId))
    .where(and(eq(payrollRecords.tenantId, tenantId), inArray(payrollRecords.employeeId, employeeIds), or(...months.map(({ y, m }) => and(eq(periods.year, y), eq(periods.month, m))))));
  for (const r of rows) { const k = `${r.e}|${r.y}|${r.m}`; out.set(k, r2((out.get(k) ?? 0) + r.g)); }
  return out;
}

/** The months of the PT half-year still to come after this one (tax deducted in August or January is for the whole half-year). */
export function halfYearRest(year: number, month: number): { y: number; m: number }[] {
  const n = month >= 4 && month <= 9 ? 9 - month : (15 - month) % 12;
  return Array.from({ length: n }, (_, i) => (month + i + 1 > 12 ? { y: year + 1, m: month + i - 11 } : { y: year, m: month + i + 1 }));
}

/**
 * One worker's gross of the half-year outside this month: earlier months from payroll (months worked but not in ComplyHub
 * count at the monthly salary), and the months still to come at the monthly salary until the last working day.
 */
function halfYearPrior(got: Map<string, number>, employeeId: number, p: typeof placements.$inferSelect, year: number, month: number) {
  const salary = p.wageType === "Daily" ? r2(p.dailyRate * 26) : r2(p.basic + p.da + p.hra + p.conveyance + p.special);
  let gross = 0, estimated = 0;
  for (const { y, m } of halfYearMonths(year, month)) {
    const g = got.get(`${employeeId}|${y}|${m}`);
    if (g != null) gross += g;
    else if (p.dateOfJoining <= monthEnd(y, m)) { gross += salary; estimated++; }
  }
  for (const { y, m } of halfYearRest(year, month)) if (!p.dateOfExit || p.dateOfExit >= monthEnd(y, m)) gross += salary;
  return { gross: r2(gross), estimated };
}

/** Runs payroll for one site-month. Safe to run again: it replaces the month's rows and recoveries. */
export async function runPayroll(db: DB, tenantId: number, periodId: number) {
  const per = await getPeriod(db, tenantId, periodId);
  if (CLOSED.includes(per.status)) throw new UserError(`This month is ${per.status}. Reopen it before running payroll again.`);
  if (per.status === "Open") throw new UserError("Upload attendance for this month first.");
  if (!per.attendanceApprovedAt) throw new UserError("Approve the attendance register first: HR checks the month's days and approves them, then payroll runs.");
  const [site] = await db.select().from(sites).where(eq(sites.id, per.siteId));
  const rules = rulesLoader(db, tenantId);
  const { statutory, pt, bonus } = await rules.forState(site.stateName, per.year, per.month);
  const tax = await rules.tax();
  const cal = daysInMonth(per.year, per.month);

  const att = await db.select({ a: attendance, p: placements, e: employees })
    .from(attendance)
    .innerJoin(placements, eq(placements.id, attendance.placementId))
    .innerJoin(employees, eq(employees.id, placements.employeeId))
    .where(and(eq(attendance.tenantId, tenantId), eq(attendance.periodId, periodId)));
  const comps = await db.select().from(payComponents).where(eq(payComponents.tenantId, tenantId));
  const compById = new Map(comps.map((c) => [c.id, c]));
  const toDef = (c: (typeof comps)[number]): ComponentDef => ({
    code: c.code, name: c.name, type: c.type === "Deduction" ? "Deduction" : "Earning", calculation: c.calculation as ComponentDef["calculation"],
    defaultValue: c.defaultValue, prorate: c.prorate, inPf: c.inPf, excludePf: c.excludePf, inEsi: c.inEsi, inBonus: c.inBonus, taxable: c.taxable,
  });
  const [company] = await db.select({ freq: companyProfile.bonusFrequency, pct: companyProfile.bonusPct }).from(companyProfile).where(eq(companyProfile.tenantId, tenantId));
  const bon = comps.find((c) => c.code === "BON" && c.active && c.type !== "Deduction");
  const monthlyBonus = company?.freq === "Monthly" ? { payMonthlyPct: company.pct || 8.33, payAs: bon ? toDef(bon) : { code: "BON", name: "Bonus", type: "Earning" as const, calculation: "Monthly input" as const, defaultValue: 0, prorate: false, inPf: false, excludePf: true, inEsi: false, inBonus: false, taxable: true } } : {};
  const halfPrior = pt.some((s) => s.basis === "Half-yearly" && s.months.includes(per.month)) ? await halfYearGross(db, tenantId, per.year, per.month, att.map((x) => x.e.id)) : null;
  const tplLines = await db.select().from(templateComponents).where(eq(templateComponents.tenantId, tenantId));
  const inputs = await db.select().from(monthlyInputs).where(and(eq(monthlyInputs.tenantId, tenantId), eq(monthlyInputs.periodId, periodId)));
  const plIds = att.map((x) => x.p.id);
  const matRows = plIds.length ? await db.select().from(maternityRecords).where(and(eq(maternityRecords.tenantId, tenantId), inArray(maternityRecords.placementId, plIds))) : [];
  const advRows = plIds.length
    ? await db.select().from(advances).where(and(eq(advances.tenantId, tenantId), inArray(advances.placementId, plIds), lte(advances.entryDate, monthEnd(per.year, per.month))))
    : [];
  const advIds = advRows.map((a) => a.id);
  // recoveries from other months decide what is still to recover
  const otherRec = advIds.length
    ? await db.select({ advanceId: advanceRecoveries.advanceId, total: sql<string>`sum(${advanceRecoveries.amount})` })
        .from(advanceRecoveries).where(and(inArray(advanceRecoveries.advanceId, advIds), sql`${advanceRecoveries.periodId} <> ${periodId}`))
        .groupBy(advanceRecoveries.advanceId)
    : [];
  const recoveredElsewhere = new Map(otherRec.map((r) => [r.advanceId, Number(r.total)]));
  // hand-typed TDS from an earlier run of this month is kept (one query for the whole month)
  const prevRows = await db.select({ placementId: payrollRecords.placementId, manualTds: payrollRecords.manualTds, tdsManual: payrollRecords.tdsManual })
    .from(payrollRecords).where(and(eq(payrollRecords.tenantId, tenantId), eq(payrollRecords.periodId, periodId)));
  const prevBy = new Map(prevRows.map((r) => [r.placementId, r]));

  const records: (typeof payrollRecords.$inferInsert)[] = [];
  const recoveries: { advanceId: number; amount: number }[] = [];
  for (const { a, p, e } of att) {
    const myAdv = advRows.filter((x) => x.placementId === p.id).map((x) => ({
      id: x.id, kind: x.kind as "Salary Advance", installment: x.installment,
      balance: r2(Math.max(x.totalAmount - (recoveredElsewhere.get(x.id) ?? 0), 0)),
    }));
    const prev = prevBy.get(p.id);
    const [first, last] = [monthStart(per.year, per.month), monthEnd(per.year, per.month)];
    const mat = matRows.find((x) => x.placementId === p.id && maternityOverlap(x, first, last) > 0);
    // marked day by day as ML, else the days of the leave that the month's sheet has as loss of pay
    const mlDays = a.maternity || (mat ? Math.min(a.lop, maternityOverlap(mat, first, last)) : 0);
    const half = halfPrior ? halfYearPrior(halfPrior, e.id, p, per.year, per.month) : null;
    const minimumWage = await rules.minimumWage({ state: site.stateName, zone: p.zone, schedule: p.schedule ?? site.schedule, skill: p.skill, year: per.year, month: per.month });
    const res = calculatePayroll({
      month: per.month, year: per.year, calendarDays: cal, wageBasis: site.wageBasis as WageBasis,
      pay: { wageType: p.wageType === "Daily" ? "Daily" : "Monthly", dailyRate: p.dailyRate, basic: p.basic, da: p.da, hra: p.hra, conveyance: p.conveyance, special: p.special },
      attendance: { worked: a.worked, weeklyOffs: a.weeklyOffs, holidays: a.holidays, cl: a.cl, sl: a.sl, el: a.el, paidLeave: a.paidLeave, lop: a.lop, otHours: a.otHours },
      templateLines: p.salaryTemplateId
        ? tplLines.filter((t) => t.templateId === p.salaryTemplateId && compById.get(t.componentId)?.active).map((t) => ({ component: toDef(compById.get(t.componentId)!), value: t.value }))
        : [],
      monthlyInputs: inputs.filter((i) => i.placementId === p.id && compById.has(i.componentId)).map((i) => ({ component: toDef(compById.get(i.componentId)!), amount: i.amount })),
      advances: myAdv,
      isDisabled: e.isDisabled, taxRegime: e.taxRegime === "Old" ? "Old" : "New", declared80C: e.declared80C, otherDeclarations: e.otherDeclarations,
      manualTds: prev?.tdsManual ? prev.manualTds : null,
      maternity: mlDays ? { days: mlDays, paidBy: mat?.paidBy ?? "Automatic" } : undefined,
      statutory, ptSlabs: pt, tax, halfYearPrior: half?.gross,
      bonus: { calcFloor: bonus.calcFloor, minimumWage, eligibilityLimit: bonus.eligibilityLimit, ...monthlyBonus },
    });
    if (half?.estimated) res.warnings.push(`Professional tax: ${half.estimated} earlier ${half.estimated === 1 ? "month" : "months"} of the half-year ${half.estimated === 1 ? "is" : "are"} not in ComplyHub, so the monthly salary was used for ${half.estimated === 1 ? "it" : "them"}.`);
    for (const rc of res.recoveries) recoveries.push({ advanceId: rc.id, amount: rc.amount });
    records.push({
      tenantId, periodId, placementId: p.id, employeeId: e.id, paidDays: res.paidDays, otHours: a.otHours, contractGross: res.contractGross,
      basic: res.basic, da: res.da, hra: res.hra, conveyance: res.conveyance, special: res.special, otWages: res.otWages, otherEarnings: res.otherEarnings,
      gross: res.gross, pfWages: res.pfWages, esiWages: res.esiWages, epfEmployee: res.epfEmployee, esiEmployee: res.esiEmployee, pt: res.pt,
      lwfEmployee: res.lwfEmployee, tds: res.tds, advanceDeduction: res.advanceDeduction, fineDeduction: res.fineDeduction,
      otherDeductions: res.otherDeductions, totalDeductions: res.totalDeductions, netPay: res.netPay, epfEmployer: res.epfEmployer,
      esiEmployer: res.esiEmployer, lwfEmployer: res.lwfEmployer, ctc: res.ctc, componentBreakup: res.componentBreakup,
      taxRegime: e.taxRegime, manualTds: prev?.manualTds ?? 0, tdsManual: prev?.tdsManual ?? false, warnings: res.warnings.join(" ") || null,
      bonusWages: res.bonusWages, bonusEligible: res.bonusEligible, maternityDays: res.maternityDays, maternityPay: res.maternityPay,
    });
  }

  await db.transaction(async (tx) => {
    // re-check under a row lock: the month may have been approved or locked while payroll was calculating
    const [cur] = await tx.select({ status: periods.status }).from(periods).where(eq(periods.id, periodId)).for("update");
    if (!cur || CLOSED.includes(cur.status)) throw new UserError(`This month is ${cur?.status ?? "gone"}. Reopen it before running payroll again.`);
    await tx.delete(payrollRecords).where(and(eq(payrollRecords.tenantId, tenantId), eq(payrollRecords.periodId, periodId)));
    await tx.delete(advanceRecoveries).where(and(eq(advanceRecoveries.tenantId, tenantId), eq(advanceRecoveries.periodId, periodId)));
    for (let i = 0; i < records.length; i += 500) await tx.insert(payrollRecords).values(records.slice(i, i + 500));
    if (recoveries.length) await tx.insert(advanceRecoveries).values(recoveries.map((r) => ({ tenantId, periodId, ...r })));
    for (const adv of advRows) {
      const done = (recoveredElsewhere.get(adv.id) ?? 0) + recoveries.filter((r) => r.advanceId === adv.id).reduce((s, r) => s + r.amount, 0);
      const balance = r2(Math.max(adv.totalAmount - done, 0));
      await tx.update(advances).set({ balance, status: balance <= 0 ? "Closed" : "Active" }).where(eq(advances.id, adv.id));
    }
    // a new run starts the approval chain again
    await tx.update(periods).set({ status: "Payroll Processed", submittedAt: null, submittedBy: null, divisionApprovedAt: null, divisionApprovedBy: null }).where(eq(periods.id, periodId));
  });
  return { workers: records.length, gross: r2(records.reduce((s, r) => s + (r.gross ?? 0), 0)), net: r2(records.reduce((s, r) => s + (r.netPay ?? 0), 0)) };
}

export async function setPeriodStatus(db: DB, tenantId: number, periodId: number, action: "approve" | "lock" | "reopen", by: string, reason?: string) {
  await getPeriod(db, tenantId, periodId);
  await db.transaction(async (tx) => {
    const t = tx as unknown as DB;
    const [per] = await t.select().from(periods).where(and(eq(periods.tenantId, tenantId), eq(periods.id, periodId))).for("update");
    if (action === "approve") {
      if (per.status !== "Payroll Processed") throw new UserError("Run payroll before approving.");
      await t.update(periods).set({ status: "Approved", approvedAt: new Date() }).where(eq(periods.id, periodId));
      // from here on the registers print the details as they are today
      await freezePeriod(t, tenantId, periodId);
    } else if (action === "lock") {
      if (per.status !== "Approved") throw new UserError("Approve payroll before locking the month.");
      await t.update(periods).set({ status: "Locked", lockedAt: new Date() }).where(eq(periods.id, periodId));
    } else {
      if (!reason || reason.trim().length < 5) throw new UserError("Give a reason (at least 5 characters) to reopen a month.");
      if (!CLOSED.includes(per.status) && per.status !== "Payroll Processed") throw new UserError("Only processed, approved or locked months can be reopened.");
      const log = `${new Date().toISOString().slice(0, 16).replace("T", " ")} ${by}: reopened from ${per.status}. Reason: ${reason.trim()}`;
      await t.update(periods).set({ status: "Attendance Validated", attendanceApprovedAt: null, attendanceApprovedBy: null, lockedAt: null, approvedAt: null, submittedAt: null, submittedBy: null, divisionApprovedAt: null, divisionApprovedBy: null, reopenLog: per.reopenLog ? per.reopenLog + "\n" + log : log }).where(eq(periods.id, periodId));
      await unfreezePeriod(t, tenantId, periodId);
    }
  });
}

export async function latestPeriods(db: DB, tenantId: number, limit = 200, siteIds?: number[] | null) {
  if (siteIds && !siteIds.length) return [];
  return db.select({ p: periods, siteName: sites.siteName, siteCode: sites.siteCode, state: sites.stateName })
    .from(periods).innerJoin(sites, eq(sites.id, periods.siteId))
    .where(and(eq(periods.tenantId, tenantId), siteIds ? inArray(periods.siteId, siteIds) : undefined))
    .orderBy(desc(periods.year), desc(periods.month), sites.siteCode).limit(limit);
}

/** Refuses a site-month outside the user's sites (null = every site allowed). */
export async function assertPeriodInSites(db: DB, tenantId: number, periodId: number, siteIds?: number[] | null) {
  if (!siteIds) return;
  const per = await getPeriod(db, tenantId, periodId);
  if (!siteIds.includes(per.siteId)) throw new UserError("Month not found.");
}

/**
 * HR checks the month's attendance register and approves it. Refused while leave or attendance-correction requests
 * for the site's workers in that month are still waiting, so payroll never runs on attendance that will change.
 */
export async function approveAttendance(db: DB, tenantId: number, periodId: number, by: string) {
  const per = await getPeriod(db, tenantId, periodId);
  if (CLOSED.includes(per.status)) throw new UserError(`This month is ${per.status}.`);
  if (per.status === "Open") throw new UserError("There is no attendance for this month yet. Upload it or generate the register from the daily marks first.");
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(attendance).where(and(eq(attendance.tenantId, tenantId), eq(attendance.periodId, periodId)));
  if (!n) throw new UserError("The attendance register is empty. Upload attendance or generate it from the daily marks first.");
  const { pendingForPeriod } = await import("./approvals");
  const pending = await pendingForPeriod(db, tenantId, per.siteId, per.year, per.month);
  if (pending.leave || pending.attendance) {
    throw new UserError(`Decide the waiting requests first: ${[pending.leave ? `${pending.leave} leave` : "", pending.attendance ? `${pending.attendance} attendance correction` : ""].filter(Boolean).join(" and ")} request(s) for this site and month are under Approvals.`);
  }
  await db.update(periods).set({ attendanceApprovedAt: new Date(), attendanceApprovedBy: by }).where(eq(periods.id, periodId));
  return { workers: n };
}
