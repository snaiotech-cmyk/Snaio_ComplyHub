/**
 * Turns database rows into document models. Approved and locked months use the details frozen at approval
 * (see services/snapshot.ts), so their registers do not change when a master is edited later.
 */
import { and, asc, eq, gt, gte, inArray, isNull, lte, or } from "drizzle-orm";
import type { DB } from "../db";
import {
  accidentReports, advanceRecoveries, advances, bankLayouts, bankTemplates, clients, dailyAttendance, departments, employees, exits, formNumbers, holidays, joinings, maternityRecords,
  periods, placements, ptSlabs, sites, statutoryConfigs,
  companyProfile,
} from "../db/schema";
import { DOC_DEFS, getDocDef } from "../docs";
import { dmy, monthLabel } from "../format";
import { payrollRows } from "../services/outputs";
import { monthEnd, monthStart } from "../services/rules";
import { loadLetterhead, musterFor, type PeriodSnapshot, type RecordSnapshot } from "../services/snapshot";
import { templateRegister, type TemplateDocDef } from "../statutory";
import { templateDoc, templateVerified } from "../services/statutory";
import { PERIOD_BUILDERS, type BuildCtx } from "./builders";
import type { DocModel } from "./model";
import { PERSON_BUILDERS, type PersonCtx } from "./person";
import { lettersAllowed } from "../leave-exit";
import type { Accident, AdvanceLine, FormResolver, Maternity, Recovery, RegClient, RegEmp, RegPlacement, RegRow, RegSite } from "./types";

type Site = typeof sites.$inferSelect;
type Client = typeof clients.$inferSelect;
type Emp = typeof employees.$inferSelect;
type Pl = typeof placements.$inferSelect;

export const toRegSite = (s: Partial<Site>): RegSite => ({
  code: s.siteCode ?? "", name: s.siteName ?? "", address: s.siteAddress ?? "", location: s.location ?? "", state: s.stateName ?? "",
  natureOfWork: s.natureOfWork ?? "", licenceNo: s.siteLicenceNo ?? "", weeklyOffDay: s.weeklyOffDay ?? "Sunday", ptLocalBody: s.ptLocalBody ?? "",
});
export const toRegClient = (c: Partial<Client>): RegClient => ({
  code: c.clientCode ?? "", name: c.clientName ?? "", address: c.clientAddress ?? "", peRegNo: c.principalEmployerRegNo ?? "",
  contractNo: c.vendorCode ?? (c as { contractNumber?: string | null }).contractNumber ?? "", contractStart: c.contractStart ?? "", contractEnd: c.contractEnd ?? "", natureOfWork: c.natureOfWork ?? "",
});
export const toRegEmp = (e: Partial<Emp>): RegEmp => ({
  code: e.employeeCode ?? "", name: e.name ?? "", father: e.fatherSpouseName ?? "", gender: e.gender ?? "", dob: e.dateOfBirth ?? "",
  permanentAddress: e.permanentAddress ?? "", localAddress: e.localAddress ?? "", uan: e.uan ?? "", esiNo: e.esiNo ?? "",
  bankName: e.bankName ?? "", account: e.accountNumber ?? "", ifsc: e.ifsc ?? "", pan: e.pan ?? "", email: e.email ?? "", mobile: e.contactNo ?? "", departmentId: e.departmentId ?? null,
});
export const toRegPl = (p: Partial<Pl>): RegPlacement => ({
  designation: p.designation ?? "", skill: p.skill ?? "", doj: p.dateOfJoining ?? "", doe: p.dateOfExit ?? "", wageType: p.wageType ?? "Monthly",
  dailyRate: p.dailyRate ?? 0, basic: p.basic ?? 0, da: p.da ?? 0, hra: p.hra ?? 0, conveyance: p.conveyance ?? 0, special: p.special ?? 0,
});

/** Register rows for the given months. */
export async function loadRegRows(db: DB, tenantId: number, periodIds: number[]): Promise<RegRow[]> {
  const rows = await payrollRows(db, tenantId, periodIds);
  if (!rows.length) return [];
  const needMuster = rows.some((x) => !(x.r.snapshot as RecordSnapshot | null)?.muster);
  const hol = needMuster ? await db.select({ stateName: holidays.stateName, holidayDate: holidays.holidayDate }).from(holidays).where(eq(holidays.tenantId, tenantId)) : [];
  return rows.map(({ r, e, p, s, per, a, c }) => ({
    periodKey: String(per.id), year: per.year, month: per.month, status: per.status,
    site: toRegSite(s), client: toRegClient(c), emp: toRegEmp(e), pl: toRegPl(p),
    att: a ? { worked: a.worked, weeklyOffs: a.weeklyOffs, holidays: a.holidays, cl: a.cl, sl: a.sl, el: a.el, paidLeave: a.paidLeave, lop: a.lop, maternity: a.maternity, otHours: a.otHours, remarks: a.remarks ?? "" } : null,
    pay: {
      paidDays: r.paidDays, otHours: r.otHours, contractGross: r.contractGross, basic: r.basic, da: r.da, hra: r.hra, conveyance: r.conveyance, special: r.special,
      otWages: r.otWages, otherEarnings: r.otherEarnings, gross: r.gross, pfWages: r.pfWages, esiWages: r.esiWages, epfEmployee: r.epfEmployee, esiEmployee: r.esiEmployee,
      pt: r.pt, lwfEmployee: r.lwfEmployee, tds: r.tds, advanceDeduction: r.advanceDeduction, fineDeduction: r.fineDeduction, otherDeductions: r.otherDeductions,
      totalDeductions: r.totalDeductions, netPay: r.netPay, epfEmployer: r.epfEmployer, esiEmployer: r.esiEmployer, lwfEmployer: r.lwfEmployer,
      componentBreakup: r.componentBreakup ?? "", paymentDate: r.paymentDate ?? "", paymentRef: r.paymentRef ?? "", bonusWages: r.bonusWages, bonusEligible: r.bonusEligible,
    },
    muster: (r.snapshot as RecordSnapshot | null)?.muster ?? musterFor({ year: per.year, month: per.month, site: s, holidayRows: hol, att: a, placement: p }),
  }));
}

/** Form numbers from DOC_DEFS only (Quick Generate preview, tests). */
export const staticResolver: FormResolver = (key, state) => {
  const d = getDocDef(key);
  return {
    formNo: (state && d?.stateForms?.[state]) || d?.form || key, title: d?.name ?? key, actName: d?.act ?? "", ruleRef: d?.ruleRef ?? "", verified: false,
  };
};

/** Form numbers from the company's form-number master: the state's row, else the Central row, else the built-in list. */
export async function formResolver(db: DB, tenantId: number): Promise<FormResolver> {
  const rows = await db.select().from(formNumbers).where(and(eq(formNumbers.tenantId, tenantId), eq(formNumbers.active, true)));
  const m = new Map(rows.map((r) => [`${r.docKey}|${r.stateName}`, r]));
  return (key, state) => {
    const r = (state && m.get(`${key}|${state}`)) || m.get(`${key}|Central`);
    if (!r) return staticResolver(key, state);
    return { formNo: r.formNo, title: r.title, actName: r.actName ?? "", ruleRef: r.ruleRef ?? "", verified: r.verified };
  };
}

/** Months of a half-year, financial year or calendar year as [from, to] (inclusive, yyyy-mm). */
export function rangeFor(scope: string, value: string, fyHalf = false): { from: string; to: string; label: string } | null {
  if (scope === "half") {
    const m = /^(\d{4})-([12])$/.exec(value);
    if (!m) return null;
    const y = Number(m[1]);
    if (fyHalf) return m[2] === "1" ? { from: `${y}-04`, to: `${y}-09`, label: `Apr-Sep ${y}` } : { from: `${y}-10`, to: `${y + 1}-03`, label: `Oct ${y} - Mar ${y + 1}` };
    return m[2] === "1" ? { from: `${y}-01`, to: `${y}-06`, label: `Jan-Jun ${y}` } : { from: `${y}-07`, to: `${y}-12`, label: `Jul-Dec ${y}` };
  }
  if (!/^\d{4}$/.test(value)) return null;
  const y = Number(value);
  if (scope === "fy") return { from: `${y}-04`, to: `${y + 1}-03`, label: `FY ${y}-${String((y + 1) % 100).padStart(2, "0")}` };
  if (scope === "year") return { from: `${y}-01`, to: `${y}-12`, label: `${y}` };
  return null;
}

/** Periods (site-months) in a month range, optionally for some sites. */
export async function periodIdsInRange(db: DB, tenantId: number, from: string, to: string, siteIds?: number[]) {
  const [fy, fm] = from.split("-").map(Number), [ty, tm] = to.split("-").map(Number);
  const rows = await db.select({ id: periods.id, year: periods.year, month: periods.month, siteId: periods.siteId }).from(periods)
    .where(and(eq(periods.tenantId, tenantId), gte(periods.year, fy), lte(periods.year, ty), siteIds?.length ? inArray(periods.siteId, siteIds) : undefined));
  return rows.filter((p) => p.year * 100 + p.month >= fy * 100 + fm && p.year * 100 + p.month <= ty * 100 + tm).map((p) => p.id);
}

export interface DocRequest {
  doc: string;
  /** comma-separated period ids (period scope) */
  periods?: string;
  /** half=YYYY-1|2, fy=YYYY, year=YYYY */
  half?: string; fy?: string; year?: string;
  /** limit year documents to sites */
  sites?: string;
  employee?: string; exit?: string; joining?: string;
  /** set by the server, never from the URL: the user's sites (null = all) */
  scopeSites?: number[] | null;
}

export type DocResult = { model: DocModel; periodIds: number[]; months: { year: number; month: number }[]; unverified?: boolean } | { error: string; /** switched off for the chosen sites */ off?: boolean };

/** Advances, damages and fines given or recovered in each of these site-months, as they stood at the end of that month. */
async function advanceLines(db: DB, tenantId: number, ids: number[]): Promise<AdvanceLine[]> {
  if (!ids.length) return [];
  const ps = await db.select({ year: periods.year, month: periods.month, siteId: periods.siteId, code: sites.siteCode }).from(periods).innerJoin(sites, eq(sites.id, periods.siteId)).where(and(eq(periods.tenantId, tenantId), inArray(periods.id, ids)));
  if (!ps.length) return [];
  const adv = await db.select({ a: advances, emp: employees.employeeCode, siteId: placements.siteId }).from(advances).innerJoin(placements, eq(placements.id, advances.placementId)).innerJoin(employees, eq(employees.id, placements.employeeId))
    .where(and(eq(advances.tenantId, tenantId), inArray(placements.siteId, [...new Set(ps.map((p) => p.siteId))]))).orderBy(asc(advances.entryDate), asc(advances.id));
  if (!adv.length) return [];
  const rec = await db.select({ id: advanceRecoveries.advanceId, amount: advanceRecoveries.amount, y: periods.year, m: periods.month }).from(advanceRecoveries).innerJoin(periods, eq(periods.id, advanceRecoveries.periodId))
    .where(and(eq(advanceRecoveries.tenantId, tenantId), inArray(advanceRecoveries.advanceId, adv.map((x) => x.a.id)))).orderBy(asc(periods.year), asc(periods.month));
  const out: AdvanceLine[] = [];
  for (const p of ps) for (const { a, emp, siteId } of adv) {
    const ym = p.year * 100 + p.month, entry = Number(a.entryDate.slice(0, 4)) * 100 + Number(a.entryDate.slice(5, 7));
    const mine = rec.filter((r) => r.id === a.id && r.y * 100 + r.m <= ym);
    if (siteId !== p.siteId || (entry !== ym && !mine.some((r) => r.y * 100 + r.m === ym))) continue;
    let sum = 0;
    const last = mine.find((r) => (sum += r.amount) >= a.totalAmount - 0.005);
    out.push({
      empCode: emp, siteCode: p.code, year: p.year, month: p.month, group: a.kind === "Fine" ? "Fine" : a.kind === "Damage" ? "Damage" : "Advance", date: a.entryDate, reason: a.reason ?? "",
      showCause: a.showCauseDate ? dmy(a.showCauseDate) : a.showCauseGiven ? "Given" : "", total: a.totalAmount, installments: a.installment > 0 ? Math.ceil(a.totalAmount / a.installment) : 1, completedOn: last ? monthEnd(last.y, last.m) : "",
    });
  }
  return out;
}

/** Overtime hours marked day by day in these site-months. */
async function otDays(db: DB, tenantId: number, ids: number[]) {
  if (!ids.length) return [];
  const ps = await db.select({ y: periods.year, m: periods.month, siteId: periods.siteId }).from(periods).where(and(eq(periods.tenantId, tenantId), inArray(periods.id, ids)));
  const on = new Set(ps.map((p) => `${p.siteId}|${p.y}-${String(p.m).padStart(2, "0")}`)), starts = ps.map((p) => monthStart(p.y, p.m)).sort(), ends = ps.map((p) => monthEnd(p.y, p.m)).sort();
  if (!ps.length) return [];
  const rows = await db.select({ empCode: employees.employeeCode, siteCode: sites.siteCode, siteId: placements.siteId, day: dailyAttendance.day, hours: dailyAttendance.otHours }).from(dailyAttendance)
    .innerJoin(placements, eq(placements.id, dailyAttendance.placementId)).innerJoin(employees, eq(employees.id, placements.employeeId)).innerJoin(sites, eq(sites.id, placements.siteId))
    .where(and(eq(dailyAttendance.tenantId, tenantId), gt(dailyAttendance.otHours, 0), gte(dailyAttendance.day, starts[0]), lte(dailyAttendance.day, ends[ends.length - 1]), inArray(placements.siteId, [...new Set(ps.map((p) => p.siteId))])))
    .orderBy(asc(dailyAttendance.day));
  return rows.filter((r) => on.has(`${r.siteId}|${r.day.slice(0, 7)}`)).map(({ empCode, siteCode, day, hours }) => ({ empCode, siteCode, day, hours }));
}

async function exitReasons(db: DB, tenantId: number): Promise<Record<string, string>> {
  const rows = await db.select({ emp: employees.employeeCode, site: sites.siteCode, reason: exits.exitReason, status: exits.status }).from(exits)
    .innerJoin(placements, eq(placements.id, exits.placementId)).innerJoin(employees, eq(employees.id, placements.employeeId)).innerJoin(sites, eq(sites.id, placements.siteId)).where(eq(exits.tenantId, tenantId)).orderBy(asc(exits.id));
  return Object.fromEntries(rows.filter((r) => ["Exited", "Paid"].includes(r.status)).map((r) => [`${r.emp}|${r.site}`, r.reason]));
}

async function periodExtras(db: DB, tenantId: number, ids: number[], rows: RegRow[]) {
  const recRows = ids.length ? await db.select({ r: advanceRecoveries, a: advances, e: employees, s: sites, per: periods }).from(advanceRecoveries)
    .innerJoin(advances, eq(advances.id, advanceRecoveries.advanceId)).innerJoin(placements, eq(placements.id, advances.placementId))
    .innerJoin(employees, eq(employees.id, placements.employeeId)).innerJoin(sites, eq(sites.id, placements.siteId))
    .innerJoin(periods, eq(periods.id, advanceRecoveries.periodId))
    .where(and(eq(advanceRecoveries.tenantId, tenantId), inArray(advanceRecoveries.periodId, ids))) : [];
  const recoveries: Recovery[] = recRows.map(({ r, a, e, s, per }) => ({
    empCode: e.employeeCode, empName: e.name, siteCode: s.siteCode, kind: a.kind, date: a.entryDate, reason: a.reason ?? "", showCause: a.showCauseGiven,
    total: a.totalAmount, recovered: r.amount, balance: a.balance, month: monthLabel(per.year, per.month, true),
  }));
  const months = [...new Set(rows.map((r) => r.year * 100 + r.month))].sort();
  const siteCodes = [...new Set(rows.map((r) => r.site.code))];
  let accidents: Accident[] = [];
  let maternity: Maternity[] = [];
  if (months.length) {
    const from = monthStart(Math.floor(months[0] / 100), months[0] % 100);
    const to = monthEnd(Math.floor(months[months.length - 1] / 100), months[months.length - 1] % 100);
    const acc = await db.select({ a: accidentReports, p: placements, e: employees, s: sites }).from(accidentReports)
      .innerJoin(placements, eq(placements.id, accidentReports.placementId)).innerJoin(employees, eq(employees.id, placements.employeeId))
      .innerJoin(sites, eq(sites.id, placements.siteId))
      .where(and(eq(accidentReports.tenantId, tenantId), gte(accidentReports.accidentDate, from), lte(accidentReports.accidentDate, to), inArray(sites.siteCode, siteCodes)))
      .orderBy(asc(accidentReports.accidentDate));
    accidents = acc.map(({ a, p, e, s }) => ({
      date: a.accidentDate, time: a.accidentTime ?? "", empCode: e.employeeCode, empName: e.name, esiNo: e.esiNo ?? "", gender: e.gender ?? "", dob: e.dateOfBirth ?? "",
      designation: p.designation, siteCode: s.siteCode, shiftDepartment: a.shiftDepartment ?? "", place: a.place ?? "", activity: a.activity ?? "", cause: a.cause ?? "",
      injury: a.injury ?? "", witnesses: a.witnesses ?? "", reportedOn: a.reportedToEsicOn ?? "", address: e.permanentAddress ?? e.localAddress ?? "", noticeDate: a.noticeDate ?? "", noticeTime: a.noticeTime ?? "", noticeBy: a.noticeBy ?? "", enteredBy: a.enteredBy ?? "", remarks: a.remarks ?? "",
    }));
    const mat = await db.select({ m: maternityRecords, e: employees, s: sites }).from(maternityRecords)
      .innerJoin(placements, eq(placements.id, maternityRecords.placementId)).innerJoin(employees, eq(employees.id, placements.employeeId))
      .innerJoin(sites, eq(sites.id, placements.siteId))
      .where(and(eq(maternityRecords.tenantId, tenantId), inArray(sites.siteCode, siteCodes)));
    maternity = mat.map(({ m, e, s }) => ({
      empCode: e.employeeCode, siteCode: s.siteCode, noticeDate: m.noticeDate ?? "", proofOfPregnancyDate: m.proofOfPregnancyDate ?? "", leaveFrom: m.leaveFrom ?? "",
      leaveTo: m.leaveTo ?? "", eventType: m.eventType, eventDate: m.eventDate ?? "", proofOfEventDate: m.proofOfEventDate ?? "", advancePaidOn: m.advancePaidOn ?? "",
      advanceAmount: m.advanceAmount, balancePaidOn: m.balancePaidOn ?? "", balanceAmount: m.balanceAmount, medicalBonusPaidOn: m.medicalBonusPaidOn ?? "",
      medicalBonusAmount: m.medicalBonusAmount, illnessProofDate: m.illnessProofDate ?? "", leave9PaidOn: m.leave9PaidOn ?? "", leave9Amount: m.leave9Amount, leave10PaidOn: m.leave10PaidOn ?? "",
      leave10Amount: m.leave10Amount, leave10Period: m.leave10Period ?? "", deathDetails: m.deathDetails ?? "", childPayee: m.childPayee ?? "", nominee: m.nominee ?? "", dischargeDate: m.dischargeDate ?? "", remarks: m.remarks ?? "",
    }));
  }
  return { recoveries, accidents, maternity };
}

/** Adds placements active in the months that have no payroll row (Form XIII lists everyone employed). */
async function employmentRowsWithoutPayroll(db: DB, tenantId: number, ids: number[], rows: RegRow[]): Promise<RegRow[]> {
  if (!ids.length) return [];
  const pers = await db.select({ p: periods, s: sites, c: clients }).from(periods).innerJoin(sites, eq(sites.id, periods.siteId)).innerJoin(clients, eq(clients.id, sites.clientId))
    .where(and(eq(periods.tenantId, tenantId), inArray(periods.id, ids)));
  const siteIds = [...new Set(pers.map((x) => x.s.id))];
  const minStart = pers.reduce((m, x) => (monthStart(x.p.year, x.p.month) < m ? monthStart(x.p.year, x.p.month) : m), "9999");
  const maxEnd = pers.reduce((m, x) => (monthEnd(x.p.year, x.p.month) > m ? monthEnd(x.p.year, x.p.month) : m), "0000");
  const pls = await db.select({ p: placements, e: employees }).from(placements).innerJoin(employees, eq(employees.id, placements.employeeId))
    .where(and(eq(placements.tenantId, tenantId), inArray(placements.siteId, siteIds), lte(placements.dateOfJoining, maxEnd), or(isNull(placements.dateOfExit), gte(placements.dateOfExit, minStart))));
  const have = new Set(rows.map((r) => `${r.emp.code}|${r.periodKey}`));
  const zero = Object.fromEntries(Object.keys(rows[0]?.pay ?? { paidDays: 0 }).map((k) => [k, 0])) as unknown as RegRow["pay"];
  const out: RegRow[] = [];
  for (const { p, e } of pls) for (const per of pers) {
    if (per.s.id !== p.siteId || p.dateOfJoining > monthEnd(per.p.year, per.p.month) || (p.dateOfExit && p.dateOfExit < monthStart(per.p.year, per.p.month))) continue;
    const ps = per.p.snapshot as PeriodSnapshot | null;
    const site = toRegSite(ps?.site ?? per.s);
    if (have.has(`${e.employeeCode}|${per.p.id}`)) continue;
    out.push({
      periodKey: String(per.p.id), year: per.p.year, month: per.p.month, status: per.p.status, site, client: toRegClient(ps?.client ?? per.c),
      emp: toRegEmp(e), pl: toRegPl(p), att: null, pay: { ...zero, componentBreakup: "", paymentDate: "", paymentRef: "", bonusEligible: false }, muster: [],
    });
  }
  return out;
}

async function bonusPct(db: DB, tenantId: number) {
  const [co] = await db.select({ pct: companyProfile.bonusPct }).from(companyProfile).where(eq(companyProfile.tenantId, tenantId));
  if (co?.pct) return co.pct;
  const rows = await db.select({ pct: statutoryConfigs.bonusMinPct }).from(statutoryConfigs).where(eq(statutoryConfigs.tenantId, tenantId));
  return rows.find((r) => r.pct)?.pct ?? 8.33;
}

/** Builds any document from a request (query string of /reports/print/[doc] and /api/docs/[doc]). */
export async function buildDocument(db: DB, tenantId: number, req: DocRequest): Promise<DocResult> {
  const def = getDocDef(req.doc);
  if (!def) {
    // a register the company or the Developer Admin made from a template (Statutory > act > document)
    const tpl = await templateDoc(db, tenantId, req.doc);
    if (!tpl) return { error: "Unknown document." };
    const unverifiedTpl = !(await templateVerified(db, tenantId, req.doc));
    const r = await buildInner(db, tenantId, req, "period", staticResolver, tpl);
    return "error" in r ? r : { ...r, unverified: unverifiedTpl };
  }
  const base = await formResolver(db, tenantId);
  let unverified = false;
  const forms: FormResolver = (k, s) => { const f = base(k, s); if (!f.verified) unverified = true; return f; };
  const r = await buildInner(db, tenantId, req, def.scope, forms);
  return "error" in r ? r : { ...r, unverified };
}

async function buildInner(db: DB, tenantId: number, req: DocRequest, scope: string, forms: FormResolver, tpl?: TemplateDocDef): Promise<DocResult> {
  const def = { scope };
  if (def.scope === "worker" || def.scope === "exit" || def.scope === "joining") return buildPerson(db, tenantId, req, forms);

  let ids: number[] = [];
  let label = "";
  const extra: Partial<BuildCtx> = {};
  if (def.scope === "period") {
    ids = (req.periods ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 500);
    if (!ids.length) return { error: "Choose months on the Registers and files page first." };
  } else {
    const value = def.scope === "half" ? req.half : def.scope === "fy" ? req.fy : req.year;
    const range = rangeFor(def.scope, value ?? "", !!getDocDef(req.doc)?.fyHalf);
    if (!range) return { error: def.scope === "half" ? "Choose a half-year." : def.scope === "fy" ? "Choose a financial year." : "Choose a year." };
    const siteIds = (req.sites ?? "").split(",").map(Number).filter((n) => n > 0);
    ids = await periodIdsInRange(db, tenantId, range.from, range.to, siteIds);
    label = range.label;
    if (def.scope === "half") extra.half = { year: Number(value!.slice(0, 4)), half: Number(value!.slice(5)) as 1 | 2 };
    if (def.scope === "fy") { extra.fy = Number(value); extra.bonusPct = await bonusPct(db, tenantId); }
    if (def.scope === "year") extra.year = Number(value);
  }
  // own company only
  ids = (await db.select({ id: periods.id }).from(periods).where(and(eq(periods.tenantId, tenantId), ids.length ? inArray(periods.id, ids) : eq(periods.id, -1),
    req.scopeSites ? inArray(periods.siteId, req.scopeSites.length ? req.scopeSites : [-1]) : undefined))).map((x) => x.id);
  // only the sites this document is switched on for (Statutory > Setup)
  const chosen = ids.length;
  if (chosen) ids = await (await import("../services/site-docs")).allowedPeriods(db, tenantId, req.doc, ids);
  if (chosen && !ids.length) return { error: "This document is switched off for the chosen sites. Switch it on under Statutory, step 1 Setup.", off: true };
  if (req.doc === "bonus-form-c-month") extra.bonusPct = await bonusPct(db, tenantId);
  if (req.doc === "deductions-register") extra.advanceLines = await advanceLines(db, tenantId, ids);
  if (req.doc === "bank-sheet") {
    const ls = await db.select({ d: bankLayouts.debitAccount, on: bankLayouts.isDefault }).from(bankLayouts).where(eq(bankLayouts.tenantId, tenantId));
    const ts = await db.select({ d: bankTemplates.debitAccount }).from(bankTemplates).where(eq(bankTemplates.tenantId, tenantId)).orderBy(bankTemplates.id);
    extra.debitAccount = (ls.find((l) => l.on) ?? ls[0])?.d || ts.findLast((x) => x.d)?.d || "";
  }
  if (req.doc === "overtime-register" || req.doc === "employment-register") extra.otDays = await otDays(db, tenantId, ids);
  if (req.doc === "employment-register") extra.exitReasons = await exitReasons(db, tenantId);
  if (req.doc === "pt-return") {
    const end = monthEnd(Number(req.half!.slice(0, 4)) + (req.half!.endsWith("2") ? 1 : 0), req.half!.endsWith("2") ? 3 : 9);
    const all = (await db.select().from(ptSlabs).where(and(eq(ptSlabs.tenantId, tenantId), eq(ptSlabs.stateName, "Tamil Nadu"), eq(ptSlabs.active, true)))).filter((s) => s.basis === "Half-yearly" && s.effectiveFrom <= end);
    const newest = all.reduce((m, s) => (s.effectiveFrom > m ? s.effectiveFrom : m), "");
    extra.ptSlabs = all.filter((s) => s.effectiveFrom === newest).map((s) => ({ from: s.fromAmount, to: s.toAmount, tax: s.amount }));
    extra.departments = Object.fromEntries((await db.select({ id: departments.id, name: departments.name }).from(departments).where(eq(departments.tenantId, tenantId))).map((d) => [d.id, d.name]));
  }
  let rows = await loadRegRows(db, tenantId, ids);
  if (req.doc === "employment-register") rows = [...rows, ...(await employmentRowsWithoutPayroll(db, tenantId, ids, rows))];
  const months = [...new Map(rows.map((r) => [r.year * 100 + r.month, { year: r.year, month: r.month }])).values()];
  if (!label) {
    const mm = [...new Set(rows.map((r) => monthLabel(r.year, r.month, true)))];
    const sc = new Set(rows.map((r) => r.site.code)).size;
    label = `${mm.length > 3 ? `${mm[mm.length - 1]} to ${mm[0]}` : mm.join(", ")}${sc ? `, ${sc} site${sc > 1 ? "s" : ""}` : ""}`;
  }
  // the letterhead of a single approved month is the frozen one
  const frozen = new Set(rows.map((r) => r.periodKey)).size === 1 && ids.length === 1
    ? ((await db.select({ s: periods.snapshot }).from(periods).where(eq(periods.id, ids[0])))[0]?.s as PeriodSnapshot | null)?.company : null;
  const lh = await loadLetterhead(db, tenantId, frozen);
  const ex = await periodExtras(db, tenantId, ids, rows);
  if (tpl) return { model: templateRegister(tpl, { rows, lh, forms, label, ...ex, ...extra }), periodIds: ids, months };
  const build = PERIOD_BUILDERS[req.doc];
  if (!build) return { error: "This document has no builder." };
  return { model: build({ rows, lh, forms, label, ...ex, ...extra }), periodIds: ids, months };
}

async function buildPerson(db: DB, tenantId: number, req: DocRequest, forms: FormResolver): Promise<DocResult> {
  const lh = await loadLetterhead(db, tenantId);
  const q = db.select({ p: placements, e: employees, s: sites, c: clients }).from(placements)
    .innerJoin(employees, eq(employees.id, placements.employeeId)).innerJoin(sites, eq(sites.id, placements.siteId)).innerJoin(clients, eq(clients.id, sites.clientId));
  let list: { p: Pl; e: Emp; s: Site; c: Client }[] = [];
  let exit: PersonCtx["exit"];
  let details: Record<string, string> | undefined;
  if (req.doc === "employment-card") {
    list = await q.where(and(eq(placements.tenantId, tenantId), eq(placements.employeeId, Number(req.employee) || -1)));
  } else if (req.doc === "service-certificate") {
    const [x] = await db.select().from(exits).where(and(eq(exits.tenantId, tenantId), eq(exits.id, Number(req.exit) || -1)));
    if (x && !lettersAllowed(x)) return { error: x.exitReason === "Absconding" ? "No service certificate is given for an absconding exit." : "The service certificate is available after the exit is completed." };
    if (x) {
      list = await q.where(and(eq(placements.tenantId, tenantId), eq(placements.id, x.placementId)));
      exit = { date: x.exitDate, reason: x.exitReason };
    }
  } else {
    // appointment letter / EPF Form 11: from a joining, or from an employee's latest placement
    if (req.joining) {
      const [j] = await db.select().from(joinings).where(and(eq(joinings.tenantId, tenantId), eq(joinings.id, Number(req.joining) || -1)));
      if (j?.placementId) list = await q.where(and(eq(placements.tenantId, tenantId), eq(placements.id, j.placementId)));
      details = j?.details;
    } else {
      list = (await q.where(and(eq(placements.tenantId, tenantId), eq(placements.employeeId, Number(req.employee) || -1)))).sort((a, b) => b.p.dateOfJoining.localeCompare(a.p.dateOfJoining)).slice(0, 1);
    }
  }
  // a site HR sees only the placements at their own sites
  if (req.scopeSites) list = list.filter((x) => req.scopeSites!.includes(x.p.siteId));
  if (!list.length) return { error: "Worker not found." };
  const on = await (await import("../services/site-docs")).allowedSites(db, tenantId, req.doc, list.map((x) => ({ id: x.s.id, state: x.s.stateName })));
  list = list.filter((x) => on.has(x.s.id));
  if (!list.length) return { error: "This document is switched off for the worker's site. Switch it on under Statutory, step 1 Setup.", off: true };
  const e = list[0].e;
  const ctx: PersonCtx = {
    lh, forms, exit, details,
    emp: { ...toRegEmp(e), contactNo: e.contactNo ?? "", email: e.email ?? "", aadhaar: e.aadhaar ?? "", identificationMarks: e.identificationMarks ?? "" },
    placements: list.map((x) => ({ pl: toRegPl(x.p), site: toRegSite(x.s), client: toRegClient(x.c) })),
  };
  return { model: PERSON_BUILDERS[req.doc](ctx), periodIds: [], months: [] };
}

/** Documents that are built from the selected months, for the ZIP pack. */
export const PACK_DOCS = DOC_DEFS.filter((d) => d.scope === "period" && !["bank-sheet", "bonus-form-c-month"].includes(d.key)).map((d) => d.key);
