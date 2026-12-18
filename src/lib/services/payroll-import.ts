/**
 * Standard plan: the company runs its payroll elsewhere and uploads the month's final figures, one row per employee.
 * ComplyHub calculates nothing: it keeps the figures (as the month's payroll) and makes every register, return and
 * file from them. An employee without a placement at the site is placed there (Standard has one site).
 */
import ExcelJS from "exceljs";
import { and, eq, inArray } from "drizzle-orm";
import type { DB } from "../db";
import { attendance, employees, payrollRecords, periods, placements, sites } from "../db/schema";
import { r2 } from "../payroll/round";
import { quickDate } from "../quick";
import { readSheet } from "./quick";
import { UserError } from "./monthly";

/** The template's columns, in order. Money columns left blank count as 0; Gross, Total deductions and Net pay are added up when blank. */
export const FIGURE_COLUMNS = [
  { key: "code", label: "Employee ID", help: "As in the employee master" },
  { key: "name", label: "Employee name", help: "For your reference" },
  { key: "designation", label: "Designation", help: "Used when the employee is new at the site" },
  { key: "doj", label: "Date of joining", help: "DD-MM-YYYY; used when the employee is new at the site" },
  { key: "paidDays", label: "Paid days", num: true },
  { key: "weeklyOffs", label: "Weekly offs", num: true },
  { key: "holidays", label: "Holidays", num: true },
  { key: "leave", label: "Leave with wages", num: true },
  { key: "lop", label: "Leave without pay", num: true },
  { key: "otHours", label: "OT hours", num: true },
  { key: "basic", label: "Basic", num: true },
  { key: "da", label: "DA", num: true },
  { key: "hra", label: "HRA", num: true },
  { key: "conveyance", label: "Conveyance", num: true },
  { key: "special", label: "Special allowance", num: true },
  { key: "otherEarnings", label: "Other earnings", num: true },
  { key: "otWages", label: "OT wages", num: true },
  { key: "gross", label: "Gross", num: true },
  { key: "epfEmployee", label: "PF (employee)", num: true },
  { key: "esiEmployee", label: "ESI (employee)", num: true },
  { key: "pt", label: "Professional tax", num: true },
  { key: "lwfEmployee", label: "LWF (employee)", num: true },
  { key: "tds", label: "TDS", num: true },
  { key: "advanceDeduction", label: "Advance recovered", num: true },
  { key: "fineDeduction", label: "Fines", num: true },
  { key: "otherDeductions", label: "Other deductions", num: true },
  { key: "totalDeductions", label: "Total deductions", num: true },
  { key: "netPay", label: "Net pay", num: true },
  { key: "epfEmployer", label: "PF (employer)", num: true },
  { key: "esiEmployer", label: "ESI (employer)", num: true },
  { key: "lwfEmployer", label: "LWF (employer)", num: true },
  { key: "paymentDate", label: "Payment date", help: "DD-MM-YYYY" },
] as const;
type Key = (typeof FIGURE_COLUMNS)[number]["key"];
const MONEY: Key[] = ["basic", "da", "hra", "conveyance", "special", "otherEarnings", "otWages", "gross", "epfEmployee", "esiEmployee", "pt", "lwfEmployee", "tds",
  "advanceDeduction", "fineDeduction", "otherDeductions", "totalDeductions", "netPay", "epfEmployer", "esiEmployer", "lwfEmployer"];

export interface FigureRow { line: number; code: string; designation: string; doj: string; paymentDate: string; v: Record<string, number> }
export interface FigureError { line: number; message: string }

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Reads the sheet's rows into figures; every problem is reported with its line, nothing is guessed. */
export function parseFigures(records: Record<string, string>[], daysInMonth: number): { rows: FigureRow[]; errors: FigureError[] } {
  const rows: FigureRow[] = [];
  const errors: FigureError[] = [];
  const seen = new Set<string>();
  records.forEach((rec, i) => {
    const line = i + 2;
    const byKey: Record<string, string> = {};
    for (const [h, val] of Object.entries(rec)) {
      const col = FIGURE_COLUMNS.find((c) => norm(c.label) === norm(h) || norm(c.key) === norm(h));
      if (col) byKey[col.key] = String(val ?? "").trim();
    }
    const code = byKey.code ?? "";
    if (!code && Object.values(byKey).every((x) => !x)) return; // empty line
    if (!code) { errors.push({ line, message: "Employee ID is empty." }); return; }
    if (seen.has(code.toUpperCase())) { errors.push({ line, message: `${code} appears twice.` }); return; }
    seen.add(code.toUpperCase());
    const v: Record<string, number> = {};
    for (const c of FIGURE_COLUMNS) {
      if (!("num" in c)) continue;
      const raw = (byKey[c.key] ?? "").replace(/,/g, "");
      const n = raw === "" ? 0 : Number(raw);
      if (!Number.isFinite(n) || n < 0) { errors.push({ line, message: `${c.label} "${byKey[c.key]}" is not a number.` }); return; }
      v[c.key] = r2(n);
    }
    if (v.paidDays > daysInMonth) { errors.push({ line, message: `Paid days ${v.paidDays} is more than the ${daysInMonth} days of the month.` }); return; }
    if (!v.gross) v.gross = r2(v.basic + v.da + v.hra + v.conveyance + v.special + v.otherEarnings + v.otWages);
    const dedSum = r2(v.epfEmployee + v.esiEmployee + v.pt + v.lwfEmployee + v.tds + v.advanceDeduction + v.fineDeduction + v.otherDeductions);
    if (!v.totalDeductions) v.totalDeductions = dedSum;
    if (!v.netPay) v.netPay = r2(v.gross - v.totalDeductions);
    if (Math.abs(v.gross - v.totalDeductions - v.netPay) > 1) {
      errors.push({ line, message: `Net pay ${v.netPay} is not Gross ${v.gross} minus Total deductions ${v.totalDeductions}.` }); return;
    }
    const doj = byKey.doj ? quickDate(byKey.doj) : "";
    const paymentDate = byKey.paymentDate ? quickDate(byKey.paymentDate) : "";
    if (doj === "invalid") { errors.push({ line, message: `Date of joining "${byKey.doj}" is not a date (use DD-MM-YYYY).` }); return; }
    if (paymentDate === "invalid") { errors.push({ line, message: `Payment date "${byKey.paymentDate}" is not a date (use DD-MM-YYYY).` }); return; }
    rows.push({ line, code, designation: byKey.designation ?? "", doj, paymentDate, v });
  });
  return { rows, errors };
}

/** The template for a site and month, with the site's employees filled in (or every active employee when none is placed yet). */
export async function figuresTemplateXlsx(db: DB, tenantId: number, siteId: number): Promise<Buffer> {
  const placed = await db.select({ code: employees.employeeCode, name: employees.name, designation: placements.designation, doj: placements.dateOfJoining })
    .from(placements).innerJoin(employees, eq(employees.id, placements.employeeId))
    .where(and(eq(placements.tenantId, tenantId), eq(placements.siteId, siteId), eq(placements.status, "Active")));
  const list = placed.length ? placed
    : (await db.select({ code: employees.employeeCode, name: employees.name }).from(employees).where(and(eq(employees.tenantId, tenantId), eq(employees.status, "Active"))))
      .map((e) => ({ ...e, designation: "", doj: "" }));
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Payroll figures");
  ws.addRow(FIGURE_COLUMNS.map((c) => c.label));
  ws.getRow(1).font = { bold: true };
  for (const e of list.sort((a, b) => a.code.localeCompare(b.code))) {
    const [y, m, d] = (e.doj || "").split("-");
    ws.addRow([e.code, e.name, e.designation, e.doj ? `${d}-${m}-${y}` : ""]);
  }
  ws.columns.forEach((c, i) => { c.width = i < 2 ? 22 : 14; });
  const help = wb.addWorksheet("How to fill");
  help.addRow(["Column", "What to enter"]);
  help.getRow(1).font = { bold: true };
  for (const c of FIGURE_COLUMNS) help.addRow([c.label, "help" in c ? c.help : "Number (rupees or days). Blank = 0."]);
  help.addRow(["Gross / Total deductions / Net pay", "Leave blank to have them added up from the columns before them."]);
  help.columns.forEach((c, i) => { c.width = i ? 70 : 28; });
  return Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

/**
 * Stores the month's figures for one site: the month is opened if needed, the old figures of the month are replaced,
 * and the month is marked "Payroll Processed" so every document can be made. Nothing is saved when a line is wrong.
 */
export async function importFigures(db: DB, tenantId: number, opts: { siteId: number; year: number; month: number; fileName: string; bytes: Uint8Array }) {
  const [site] = await db.select().from(sites).where(and(eq(sites.tenantId, tenantId), eq(sites.id, opts.siteId)));
  if (!site) throw new UserError("Pick the site.");
  const days = new Date(Date.UTC(opts.year, opts.month, 0)).getUTCDate();
  const { rows, errors } = parseFigures(await readSheet(opts.fileName, opts.bytes), days);
  if (!rows.length && !errors.length) errors.push({ line: 0, message: "The sheet has no rows." });
  const emps = await db.select().from(employees).where(eq(employees.tenantId, tenantId));
  const byCode = new Map(emps.map((e) => [e.employeeCode.toUpperCase(), e]));
  for (const r of rows) if (!byCode.has(r.code.toUpperCase())) errors.push({ line: r.line, message: `${r.code} is not in the employee master. Add the employee first.` });
  if (errors.length) return { saved: 0, errors: errors.sort((a, b) => a.line - b.line), periodId: 0, gross: 0, net: 0 };

  const monthStart = `${opts.year}-${String(opts.month).padStart(2, "0")}-01`;
  const monthEndDay = `${opts.year}-${String(opts.month).padStart(2, "0")}-${String(days).padStart(2, "0")}`;
  return db.transaction(async (tx) => {
    const t = tx as unknown as DB;
    await t.insert(periods).values({ tenantId, siteId: site.id, year: opts.year, month: opts.month }).onConflictDoNothing();
    const [per] = await t.select().from(periods).where(and(eq(periods.tenantId, tenantId), eq(periods.siteId, site.id), eq(periods.year, opts.year), eq(periods.month, opts.month))).for("update");
    if (["Approved", "Locked"].includes(per.status)) throw new UserError(`${site.siteName} is ${per.status} for this month; reopen it before uploading again.`);
    const pls = await t.select().from(placements).where(and(eq(placements.tenantId, tenantId), eq(placements.siteId, site.id)));
    const recs: (typeof payrollRecords.$inferInsert)[] = [];
    const atts: (typeof attendance.$inferInsert)[] = [];
    for (const r of rows) {
      const e = byCode.get(r.code.toUpperCase())!;
      let pl = pls.find((p) => p.employeeId === e.id && p.dateOfJoining <= monthEndDay && (!p.dateOfExit || p.dateOfExit >= monthStart));
      if (!pl) {
        [pl] = await t.insert(placements).values({
          tenantId, employeeId: e.id, siteId: site.id, designation: r.designation || "Worker", skill: "Unskilled",
          dateOfJoining: r.doj || monthStart, wageType: "Monthly", basic: r.v.basic, da: r.v.da, hra: r.v.hra, conveyance: r.v.conveyance, special: r.v.special,
        }).returning();
        pls.push(pl);
      }
      const v = r.v;
      atts.push({
        tenantId, periodId: per.id, placementId: pl.id, worked: r2(Math.max(v.paidDays - v.weeklyOffs - v.holidays - v.leave, 0)), weeklyOffs: v.weeklyOffs, holidays: v.holidays,
        paidLeave: v.leave, lop: v.lop, paidDays: v.paidDays, otHours: v.otHours,
      });
      recs.push({
        tenantId, periodId: per.id, placementId: pl.id, employeeId: e.id, paidDays: v.paidDays, otHours: v.otHours, contractGross: r2(v.basic + v.da + v.hra + v.conveyance + v.special),
        basic: v.basic, da: v.da, hra: v.hra, conveyance: v.conveyance, special: v.special, otWages: v.otWages, otherEarnings: v.otherEarnings, gross: v.gross,
        pfWages: r2(v.basic + v.da), esiWages: v.gross, epfEmployee: v.epfEmployee, esiEmployee: v.esiEmployee, pt: v.pt, lwfEmployee: v.lwfEmployee, tds: v.tds,
        advanceDeduction: v.advanceDeduction, fineDeduction: v.fineDeduction, otherDeductions: v.otherDeductions, totalDeductions: v.totalDeductions, netPay: v.netPay,
        epfEmployer: v.epfEmployer, esiEmployer: v.esiEmployer, lwfEmployer: v.lwfEmployer, ctc: r2(v.gross + v.epfEmployer + v.esiEmployer + v.lwfEmployer),
        taxRegime: e.taxRegime, paymentDate: r.paymentDate || null, warnings: "Figures uploaded from the company's own payroll.",
      });
    }
    await t.delete(payrollRecords).where(and(eq(payrollRecords.tenantId, tenantId), eq(payrollRecords.periodId, per.id)));
    await t.delete(attendance).where(and(eq(attendance.tenantId, tenantId), eq(attendance.periodId, per.id)));
    for (let i = 0; i < atts.length; i += 500) await t.insert(attendance).values(atts.slice(i, i + 500));
    for (let i = 0; i < recs.length; i += 500) await t.insert(payrollRecords).values(recs.slice(i, i + 500));
    await t.update(periods).set({ status: "Payroll Processed", attendanceApprovedAt: new Date(), attendanceApprovedBy: "Payroll figures upload" }).where(eq(periods.id, per.id));
    return { saved: recs.length, errors: [] as FigureError[], periodId: per.id, gross: r2(recs.reduce((s, x) => s + (x.gross ?? 0), 0)), net: r2(recs.reduce((s, x) => s + (x.netPay ?? 0), 0)) };
  });
}

/** Months uploaded so far, newest first, with head count and totals. */
export async function uploadedMonths(db: DB, tenantId: number, siteIds?: number[]) {
  const ps = await db.select({ p: periods, site: sites.siteName, code: sites.siteCode }).from(periods).innerJoin(sites, eq(sites.id, periods.siteId))
    .where(and(eq(periods.tenantId, tenantId), siteIds ? inArray(periods.siteId, siteIds.length ? siteIds : [-1]) : undefined));
  const recs = ps.length ? await db.select({ periodId: payrollRecords.periodId, gross: payrollRecords.gross, net: payrollRecords.netPay }).from(payrollRecords)
    .where(and(eq(payrollRecords.tenantId, tenantId), inArray(payrollRecords.periodId, ps.map((x) => x.p.id)))) : [];
  return ps.map((x) => {
    const mine = recs.filter((r) => r.periodId === x.p.id);
    return { ...x, workers: mine.length, gross: r2(mine.reduce((s, r) => s + Number(r.gross), 0)), net: r2(mine.reduce((s, r) => s + Number(r.net), 0)) };
  }).sort((a, b) => b.p.year * 100 + b.p.month - (a.p.year * 100 + a.p.month));
}

// ------------------------------------------------------------------ Standard: salaries in the employee master

export const SALARY_COLUMNS = ["Employee ID", "Employee name", "Designation", "Date of joining", "Skill", "Basic", "DA", "HRA", "Conveyance", "Special allowance"] as const;
const SKILLS = ["Unskilled", "Semi-Skilled", "Skilled", "Highly Skilled"];

export interface SalaryInput { /** a CTC template and the CTC; the extra components of the template are paid too */ salaryTemplateId?: number | null; ctcMonthly?: number; designation: string; doj: string; skill: string; basic: number; da: number; hra: number; conveyance: number; special: number }

/**
 * Standard: an employee's salary at the company's one site. The placement behind it is kept by ComplyHub
 * (Standard has no Placements screen): the active one is updated, or one is made.
 */
export async function saveSalary(db: DB, tenantId: number, employeeId: number, siteId: number, v: SalaryInput) {
  const [site] = await db.select().from(sites).where(and(eq(sites.tenantId, tenantId), eq(sites.id, siteId)));
  if (!site) throw new UserError("Add your site first.");
  if (!v.designation.trim()) throw new UserError("Enter the designation.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.doj)) throw new UserError("Enter the date of joining.");
  const skill = SKILLS.find((s) => s.toLowerCase() === v.skill.trim().toLowerCase()) ?? "Unskilled";
  for (const k of ["basic", "da", "hra", "conveyance", "special"] as const) if (!Number.isFinite(v[k]) || v[k] < 0) throw new UserError(`${k.toUpperCase()} must be a number.`);
  let link = {};
  if (v.salaryTemplateId !== undefined) {
    if (v.salaryTemplateId) {
      const { breakupFor, getTemplate } = await import("./salary");
      if (!(await getTemplate(db, tenantId, v.salaryTemplateId))) throw new UserError("Salary template not found.");
      const b = !v.basic && v.ctcMonthly ? await breakupFor(db, tenantId, v.salaryTemplateId, v.ctcMonthly, site.id) : null;
      if (b?.error) throw new UserError(b.error);
      if (b) v = { ...v, basic: b.basic, da: b.da, hra: b.hra, conveyance: b.conveyance, special: b.special };
    }
    link = { salaryTemplateId: v.salaryTemplateId || null, ctcMonthly: v.salaryTemplateId ? v.ctcMonthly || 0 : 0 };
  }
  const values = { ...link, designation: v.designation.trim(), dateOfJoining: v.doj, skill, basic: r2(v.basic), da: r2(v.da), hra: r2(v.hra), conveyance: r2(v.conveyance), special: r2(v.special) };
  const [pl] = await db.select().from(placements).where(and(eq(placements.tenantId, tenantId), eq(placements.employeeId, employeeId), eq(placements.siteId, site.id), eq(placements.status, "Active")));
  if (pl) { await db.update(placements).set(values).where(eq(placements.id, pl.id)); return pl.id; }
  const [row] = await db.insert(placements).values({ tenantId, employeeId, siteId: site.id, wageType: "Monthly", ...values }).returning({ id: placements.id });
  return row.id;
}

/** The salary sheet with every active employee and their current salary. */
export async function salaryTemplateXlsx(db: DB, tenantId: number, siteId: number): Promise<Buffer> {
  const emps = await db.select().from(employees).where(and(eq(employees.tenantId, tenantId), eq(employees.status, "Active")));
  const pls = await db.select().from(placements).where(and(eq(placements.tenantId, tenantId), eq(placements.siteId, siteId), eq(placements.status, "Active")));
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Salaries");
  ws.addRow([...SALARY_COLUMNS]);
  ws.getRow(1).font = { bold: true };
  for (const e of emps.sort((a, b) => a.employeeCode.localeCompare(b.employeeCode))) {
    const p = pls.find((x) => x.employeeId === e.id);
    const doj = p?.dateOfJoining ? `${p.dateOfJoining.slice(8, 10)}-${p.dateOfJoining.slice(5, 7)}-${p.dateOfJoining.slice(0, 4)}` : "";
    ws.addRow([e.employeeCode, e.name, p?.designation ?? "", doj, p?.skill ?? "Unskilled", p?.basic ?? "", p?.da ?? "", p?.hra ?? "", p?.conveyance ?? "", p?.special ?? ""]);
  }
  ws.columns.forEach((c, i) => { c.width = i < 3 ? 22 : 14; });
  return Buffer.from((await wb.xlsx.writeBuffer()) as ArrayBuffer);
}

/** Reads the salary sheet: every line is checked first; nothing is saved when one is wrong. */
export async function importSalaries(db: DB, tenantId: number, siteId: number, fileName: string, bytes: Uint8Array) {
  const rows = await readSheet(fileName, bytes);
  const emps = await db.select().from(employees).where(eq(employees.tenantId, tenantId));
  const byCode = new Map(emps.map((e) => [e.employeeCode.toUpperCase(), e]));
  const errors: FigureError[] = [];
  const good: { employeeId: number; v: SalaryInput }[] = [];
  rows.forEach((r, i) => {
    const line = i + 2;
    const code = String(r["Employee ID"] ?? "").trim();
    if (!code) return;
    const e = byCode.get(code.toUpperCase());
    if (!e) { errors.push({ line, message: `${code} is not in the employee master.` }); return; }
    const num = (k: string) => Number(String(r[k] ?? "").replace(/,/g, "") || 0);
    const doj = quickDate(String(r["Date of joining"] ?? ""));
    if (!doj || doj === "invalid") { errors.push({ line, message: `${code}: date of joining "${r["Date of joining"] ?? ""}" is not a date (DD-MM-YYYY).` }); return; }
    const v = { designation: String(r.Designation ?? "").trim(), doj, skill: String(r.Skill ?? ""), basic: num("Basic"), da: num("DA"), hra: num("HRA"), conveyance: num("Conveyance"), special: num("Special allowance") };
    if (!v.designation) { errors.push({ line, message: `${code}: enter the designation.` }); return; }
    if ([v.basic, v.da, v.hra, v.conveyance, v.special].some((n) => !Number.isFinite(n) || n < 0)) { errors.push({ line, message: `${code}: the pay columns must be numbers.` }); return; }
    good.push({ employeeId: e.id, v });
  });
  if (errors.length) return { saved: 0, errors };
  for (const g of good) await saveSalary(db, tenantId, g.employeeId, siteId, g.v);
  return { saved: good.length, errors };
}
