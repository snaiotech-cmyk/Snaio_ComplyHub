/** Data for registers, wage slips and statutory files (PF ECR, ESI, bank). */
import { and, asc, eq, inArray } from "drizzle-orm";
import type { DB } from "../db";
import { attendance, bankLayouts, clients, companyProfile, employees, payrollRecords, periods, placements, sites } from "../db/schema";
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

/** ESIC monthly contribution upload (same columns as the portal's Excel template; Excel by default, CSV on request). */
export async function esiFile(db: DB, tenantId: number, periodIds: number[]) {
  const rows = await payrollRows(db, tenantId, periodIds);
  const out = [ESI_HEADERS.join(",")];
  const table: (string | number)[][] = [];
  const missing: { code: string; name: string; reason: string }[] = [];
  for (const { r, e, p } of rows) {
    if (r.esiWages <= 0) continue;
    if (!e.esiNo) {
      missing.push({ code: e.employeeCode, name: e.name, reason: "No ESI IP number" });
      continue;
    }
    const reason = r.paidDays === 0 ? (p.dateOfExit ? "2" : "1") : "";
    const lwd = p.dateOfExit ? p.dateOfExit.split("-").reverse().join("/") : "";
    out.push([e.esiNo, cell(e.name, ","), r0(r.paidDays), r0(r.esiWages), reason, lwd].join(","));
    table.push([e.esiNo, e.name, r0(r.paidDays), r0(r.esiWages), reason, lwd]);
  }
  return { text: out.join("\n") + "\n", rows: table, missing, count: out.length - 1 };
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
