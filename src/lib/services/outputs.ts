/** Data for registers, wage slips and statutory files (PF ECR, ESI, bank). */
import { and, asc, eq, gt, gte, inArray, lt, sql } from "drizzle-orm";
import type { DB } from "../db";
import { attendance, bankLayouts, clients, companyProfile, employees, exits, payrollRecords, periods, placements, sites } from "../db/schema";
import { r0, r2 } from "../payroll/round";
import { MONTHS } from "../seeds";
import type { PeriodSnapshot, RecordSnapshot } from "./snapshot";

export const EPS_WAGE_CEILING = 15000;

/**
 * Payroll rows with worker, placement, site and client. For an approved or locked month the details frozen
 * at approval replace the live masters, so a later edit (name, address, rate) does not change old registers.
 */
export async function payrollRows(db: DB, tenantId: number, periodIds: number[]) {
  const rows = await livePayrollRows(db, tenantId, periodIds);
  return rows.map((x) => {
    const ps = x.per.snapshot as PeriodSnapshot | null;
    const rs = x.r.snapshot as RecordSnapshot | null;
    if (!ps && !rs) return x;
    return {
      ...x,
      e: rs?.employee ? { ...x.e, ...rs.employee, id: x.e.id } : x.e,
      p: rs?.placement ? { ...x.p, ...rs.placement, id: x.p.id } : x.p,
      s: ps?.site ? { ...x.s, ...ps.site, id: x.s.id } : x.s,
      c: ps?.client ? { ...x.c, ...ps.client, id: x.c.id } : x.c,
    };
  });
}

async function livePayrollRows(db: DB, tenantId: number, periodIds: number[]) {
  if (!periodIds.length) return [];
  return db
    .select({ r: payrollRecords, e: employees, p: placements, s: sites, per: periods, a: attendance, c: clients })
    .from(payrollRecords)
    .innerJoin(employees, eq(employees.id, payrollRecords.employeeId))
    .innerJoin(placements, eq(placements.id, payrollRecords.placementId))
    .innerJoin(periods, eq(periods.id, payrollRecords.periodId))
    .innerJoin(sites, eq(sites.id, periods.siteId))
    .innerJoin(clients, eq(clients.id, sites.clientId))
    .leftJoin(attendance, and(eq(attendance.periodId, payrollRecords.periodId), eq(attendance.placementId, payrollRecords.placementId)))
    .where(and(eq(payrollRecords.tenantId, tenantId), inArray(payrollRecords.periodId, periodIds)))
    .orderBy(asc(sites.siteCode), asc(employees.employeeCode));
}

export async function company(db: DB, tenantId: number) {
  const [c] = await db.select().from(companyProfile).where(eq(companyProfile.tenantId, tenantId));
  return c;
}

export const periodLabel = (y: number, m: number) => `${MONTHS[m - 1]} ${y}`;

const DELIM: Record<string, string> = { Comma: ",", Pipe: "|", Semicolon: ";" };

function cell(v: string | number, delim: string) {
  const s = String(v ?? "");
  return s.includes(delim) || s.includes('"') || s.includes("\n") ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function bankFile(db: DB, tenantId: number, periodIds: number[], layoutId: number | null, payDate?: string) {
  const layouts = await db.select().from(bankLayouts).where(eq(bankLayouts.tenantId, tenantId));
  const layout = layouts.find((l) => l.id === layoutId) ?? layouts.find((l) => l.isDefault) ?? layouts[0];
  if (!layout) throw new Error("Add a bank file layout under Settings first.");
  const delim = DELIM[layout.delimiter] ?? ",";
  const tokens = layout.columnOrder.split(",").map((t) => t.trim().toUpperCase()).filter(Boolean);
  const rows = await payrollRows(db, tenantId, periodIds);
  const lines: string[] = [];
  if (layout.headerRow) lines.push(layout.headerRow.split(",").map((h) => cell(h.trim(), delim)).join(delim));
  const missing: { code: string; name: string; reason: string }[] = [];
  let total = 0;
  for (const { r, e, per } of rows) {
    if (r.netPay <= 0) continue;
    if (!e.accountNumber || !e.ifsc) {
      missing.push({ code: e.employeeCode, name: e.name, reason: "No bank account or IFSC" });
      continue;
    }
    total += r.netPay;
    const v: Record<string, string | number> = {
      EMPID: e.employeeCode, NAME: e.name, ACCOUNT: e.accountNumber, IFSC: e.ifsc, AMOUNT: r.netPay.toFixed(2),
      NARRATION: `Salary ${MONTHS[per.month - 1].slice(0, 3)} ${per.year}`, DEBIT_ACCOUNT: layout.debitAccount ?? "",
      PAYDATE: payDate ?? new Date().toISOString().slice(0, 10), MODE: layout.paymentMode ?? "NEFT",
    };
    lines.push(tokens.map((t) => cell(v[t] ?? "", delim)).join(delim));
  }
  return { text: lines.join("\n") + "\n", missing, total: r2(total), count: lines.length - (layout.headerRow ? 1 : 0), layout };
}

/** EPFO ECR 2.0 text file: one line per member, fields joined with #~#, no header. */
export async function ecrFile(db: DB, tenantId: number, periodIds: number[]) {
  const rows = await payrollRows(db, tenantId, periodIds);
  const lines: string[] = [];
  const missing: { code: string; name: string; reason: string }[] = [];
  for (const { r, e, a } of rows) {
    if (r.epfEmployee <= 0) continue;
    if (!e.uan) {
      missing.push({ code: e.employeeCode, name: e.name, reason: "No UAN" });
      continue;
    }
    const epfWages = r0(r.pfWages);
    const epsWages = Math.min(epfWages, EPS_WAGE_CEILING);
    const eps = r0(epsWages * 0.0833);
    const diff = Math.max(r0(r.epfEmployer) - eps, 0);
    const ncp = r0(a?.lop ?? 0);
    lines.push([e.uan, e.name.toUpperCase(), r0(r.gross), epfWages, epsWages, epsWages, r0(r.epfEmployee), eps, diff, ncp, 0].join("#~#"));
  }
  return { text: lines.join("\n") + (lines.length ? "\n" : ""), missing, count: lines.length };
}

export const ESI_HEADERS = ["IP Number", "IP Name", "No of Days for which wages paid/payable during the month", "Total Monthly Wages", "Reason Code for Zero workings days", "Last Working Day"];

/** The ESIC template's reason codes for a month with 0 days. */
export const ESI_REASONS: [number, string][] = [[0, "Without Reason"], [1, "On Leave"], [2, "Left Service"], [3, "Retired"], [4, "Out of Coverage"], [5, "Expired"], [6, "Non Implemented area"], [7, "Compliance by Immediate Employer"],
  [8, "Suspension of work"], [9, "Strike/Lockout"], [10, "Retrenchment"], [11, "No Work"], [12, "Doesn't Belong To This Employer"], [13, "Duplicate IP"]];
const exitCode = (reason?: string) => (reason === "Retired" ? 3 : reason === "Death" ? 5 : 2);
const ddmmyyyy = (d: string) => d.split("-").reverse().join("/");

/**
 * ESIC monthly contribution upload (the columns and rules of the portal's MC template; Excel by default, CSV on request).
 * One line per IP and month: days as whole numbers (a part day counts as one), reason 0 when paid. A covered worker with 0 days
 * gets a reason code; one who left last month appears once more with 0 days, the reason and the last working day.
 */
export async function esiFile(db: DB, tenantId: number, periodIds: number[]) {
  const rows = await payrollRows(db, tenantId, periodIds);
  const missing: { code: string; name: string; reason: string }[] = [];
  const lines = new Map<string, { no: string; name: string; days: number; wages: number; reason: number; lwd: string }>();
  const months = new Map<string, { y: number; m: number; sites: Set<number> }>();
  for (const { per } of rows) {
    const k = `${per.year}-${String(per.month).padStart(2, "0")}`;
    if (!months.has(k)) months.set(k, { y: per.year, m: per.month, sites: new Set() });
    months.get(k)!.sites.add(per.siteId);
  }
  const reasons = new Map((await db.select({ id: exits.placementId, reason: exits.exitReason }).from(exits).where(eq(exits.tenantId, tenantId))).map((x) => [x.id, x.reason]));
  for (const [k, { y, m, sites: at }] of months) {
    const ym = y * 12 + m - 1, inMonth = sql<number>`(${periods.year} * 12 + ${periods.month} - 1)`;
    // who ESI covered in the six months before, and where they worked last month
    const before = await db.select({ emp: payrollRecords.employeeId, siteId: periods.siteId, ym: inMonth }).from(payrollRecords).innerJoin(periods, eq(periods.id, payrollRecords.periodId))
      .where(and(eq(payrollRecords.tenantId, tenantId), gt(payrollRecords.esiWages, 0), gte(inMonth, ym - 6), lt(inMonth, ym)));
    const covered = new Set(before.map((x) => x.emp));
    for (const { r, e, p } of rows.filter((x) => x.per.year === y && x.per.month === m)) {
      const none = r.paidDays === 0 && r.esiWages <= 0;
      if (none ? !covered.has(e.id) || !e.esiNo : r.esiWages <= 0) continue;
      if (!e.esiNo) { missing.push({ code: e.employeeCode, name: e.name, reason: "No ESI IP number" }); continue; }
      const left = none && p.dateOfExit && reasons.get(p.id) !== "Transferred" ? p.dateOfExit : "";
      const l = lines.get(`${k}|${e.esiNo}`), next = { no: e.esiNo, name: e.name, days: Math.ceil(r.paidDays), wages: r.esiWages, reason: none ? (left ? exitCode(reasons.get(p.id)) : 1) : 0, lwd: left ? ddmmyyyy(left) : "" };
      // a worker at two sites in the month is one line
      if (!l) lines.set(`${k}|${e.esiNo}`, next);
      else if (!none) lines.set(`${k}|${e.esiNo}`, { ...next, days: Math.min(l.days + next.days, 31), wages: l.wages + next.wages });
    }
    const gone = [...new Set(before.filter((x) => x.ym === ym - 1 && at.has(x.siteId)).map((x) => x.emp))];
    if (!gone.length) continue;
    const start = `${k}-01`;
    const pls = await db.select({ id: placements.id, emp: placements.employeeId, exit: placements.dateOfExit, no: employees.esiNo, name: employees.name }).from(placements).innerJoin(employees, eq(employees.id, placements.employeeId))
      .where(and(eq(placements.tenantId, tenantId), inArray(placements.employeeId, gone))).orderBy(asc(placements.dateOfExit));
    for (const emp of gone) {
      const mine = pls.filter((x) => x.emp === emp), lastPl = mine[mine.length - 1];
      if (!lastPl?.no || mine.some((x) => !x.exit || x.exit >= start) || lines.has(`${k}|${lastPl.no}`)) continue;
      lines.set(`${k}|${lastPl.no}`, { no: lastPl.no, name: lastPl.name, days: 0, wages: 0, reason: exitCode(reasons.get(lastPl.id)), lwd: ddmmyyyy(lastPl.exit!) });
    }
  }
  const table = [...lines.values()].map((l): (string | number)[] => [l.no, l.name, l.days, r0(l.wages), l.reason, l.lwd]);
  const out = [ESI_HEADERS.join(","), ...table.map((l) => l.map((v) => cell(v, ",")).join(","))];
  return { text: out.join("\n") + "\n", rows: table, missing, count: table.length };
}

/** Statutory dues for the selected months: what to pay and by when. */
export function duesSummary(rows: Awaited<ReturnType<typeof payrollRows>>) {
  const t = { pf: 0, esi: 0, pt: 0, lwf: 0, tds: 0, gross: 0, net: 0 };
  for (const { r } of rows) {
    t.pf += r.epfEmployee + r.epfEmployer;
    t.esi += r.esiEmployee + r.esiEmployer;
    t.pt += r.pt;
    t.lwf += r.lwfEmployee + r.lwfEmployer;
    t.tds += r.tds;
    t.gross += r.gross;
    t.net += r.netPay;
  }
  return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, r2(v)])) as typeof t;
}
