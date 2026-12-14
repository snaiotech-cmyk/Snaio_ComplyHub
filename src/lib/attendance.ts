/**
 * Monthly attendance file: one row per worker per site with month totals.
 * Columns are matched by header name, so both the new 15-column file (with CL/SL/EL)
 * and the old 12-column file (Paid_Leave_Days only) are accepted.
 */
import Papa from "papaparse";
import { MONTHS } from "./seeds";

export const ATTENDANCE_HEADERS = [
  "Site_Code", "Wage_Month", "Wage_Year", "Employee_ID", "Days_Worked", "Weekly_Offs", "Paid_Holidays",
  "CL_Days", "SL_Days", "EL_Days", "Paid_Leave_Days", "LOP_Days", "Overtime_Hours", "Daily_Muster_Codes", "Remarks",
] as const;

export interface AttendanceRow {
  line: number;
  siteCode: string;
  month: number;
  year: number;
  employeeCode: string;
  worked: number;
  weeklyOffs: number;
  holidays: number;
  cl: number;
  sl: number;
  el: number;
  paidLeave: number;
  lop: number;
  otHours: number;
  musterCodes: string;
  remarks: string;
}

export interface AttendanceError {
  line: number;
  employeeCode: string;
  siteCode: string;
  message: string;
}

export interface AttendanceContext {
  /** site code -> true when the site exists for this company */
  siteExists: (siteCode: string) => boolean;
  employeeExists: (employeeCode: string) => boolean;
  /** true when the worker has an active placement at this site in the month */
  placedAtSite: (employeeCode: string, siteCode: string) => boolean;
  /** returns a reason when the month is closed for this site, else null */
  periodClosed?: (siteCode: string, month: number, year: number) => string | null;
}

const norm = (h: string) => h.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

function monthNumber(v: string): number {
  const s = v.trim();
  if (!s) return 0;
  if (/^\d+$/.test(s)) {
    const n = Number(s);
    return n >= 1 && n <= 12 ? n : 0;
  }
  const i = MONTHS.findIndex((m) => m.toLowerCase().startsWith(s.toLowerCase().slice(0, 3)));
  return i >= 0 ? i + 1 : 0;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function parseAttendanceCsv(text: string, ctx: AttendanceContext) {
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: norm,
  });
  const rows: AttendanceRow[] = [];
  const errors: AttendanceError[] = [];
  const fields = new Set(parsed.meta.fields ?? []);
  for (const need of ["site_code", "wage_month", "wage_year", "employee_id", "days_worked"]) {
    if (!fields.has(need)) {
      errors.push({ line: 1, employeeCode: "", siteCode: "", message: `Missing column ${need.replace(/(^|_)([a-z])/g, (_m, a, b) => a + b.toUpperCase())}` });
    }
  }
  if (errors.length) return { rows, errors, format: "unknown" as const };
  const format = fields.has("cl_days") ? ("15-column" as const) : ("12-column" as const);
  const seen = new Set<string>();

  parsed.data.forEach((raw, idx) => {
    const line = idx + 2;
    const g = (k: string) => (raw[k] ?? "").toString().trim();
    const num = (k: string) => {
      const v = g(k);
      return v === "" ? 0 : Number(v);
    };
    const siteCode = g("site_code");
    const employeeCode = g("employee_id");
    const fail = (message: string) => errors.push({ line, employeeCode, siteCode, message });

    const month = monthNumber(g("wage_month"));
    const year = Number(g("wage_year"));
    const r: AttendanceRow = {
      line, siteCode, month, year, employeeCode,
      worked: num("days_worked"), weeklyOffs: num("weekly_offs"), holidays: num("paid_holidays"),
      cl: num("cl_days"), sl: num("sl_days"), el: num("el_days"), paidLeave: num("paid_leave_days"),
      lop: num("lop_days"), otHours: num("overtime_hours"), musterCodes: g("daily_muster_codes"), remarks: g("remarks"),
    };
    if (!employeeCode) return fail("Employee_ID is empty");
    if (!month) return fail("Wage_Month is missing or not a month name");
    if (!year || year < 2000 || year > 2100) return fail("Wage_Year is missing or wrong");
    if (!siteCode || !ctx.siteExists(siteCode)) return fail(`Unknown site ${siteCode || "(blank)"}`);
    if (!ctx.employeeExists(employeeCode)) return fail(`Unknown employee ${employeeCode}`);
    if (!ctx.placedAtSite(employeeCode, siteCode)) return fail(`Worker ${employeeCode} is not placed at site ${siteCode}`);
    const nums = [r.worked, r.weeklyOffs, r.holidays, r.cl, r.sl, r.el, r.paidLeave, r.lop, r.otHours];
    if (nums.some((n) => Number.isNaN(n))) return fail("A day or hour column is not a number");
    if (nums.some((n) => n < 0)) return fail("Days or hours cannot be negative");
    const cal = daysInMonth(year, month);
    const leave = r.cl + r.sl + r.el > 0 ? r.cl + r.sl + r.el : r.paidLeave;
    const total = r.worked + r.weeklyOffs + r.holidays + leave + r.lop;
    if (total > cal) return fail(`${total} days in a ${cal}-day month`);
    if (r.otHours > 200) return fail("Overtime hours look too high (over 200)");
    const key = `${siteCode}|${employeeCode}|${month}|${year}`;
    if (seen.has(key)) return fail("Duplicate row for this worker and site");
    const closed = ctx.periodClosed?.(siteCode, month, year);
    if (closed) return fail(closed);
    seen.add(key);
    rows.push(r);
  });
  return { rows, errors, format };
}

export function attendanceTemplateCsv(lines: { siteCode: string; month: string; year: number; employeeCode: string }[]): string {
  const out = [ATTENDANCE_HEADERS.join(",")];
  for (const l of lines) out.push([l.siteCode, l.month, l.year, l.employeeCode, "", "", "", "", "", "", "", "", "", "", ""].join(","));
  return out.join("\n") + "\n";
}

/**
 * Day-wise muster codes for Form XVI, built from month totals:
 * weekly off on the site's off day, paid holidays from the holiday calendar, then worked days,
 * leave and loss of pay in order. Explicit Daily_Muster_Codes (comma or space separated) win.
 */
export function buildMuster(opts: {
  year: number; month: number; weeklyOffDay: number; holidays: number[];
  worked: number; weeklyOffs: number; paidHolidays: number; cl: number; sl: number; el: number; paidLeave: number; lop: number;
  explicit?: string; joinDay?: number; exitDay?: number;
}): string[] {
  const days = daysInMonth(opts.year, opts.month);
  if (opts.explicit && opts.explicit.trim()) {
    const codes = opts.explicit.split(/[\s,;|]+/).filter(Boolean).map((c) => c.toUpperCase());
    if (codes.length === days) return codes;
  }
  const out: string[] = Array(days).fill("");
  const first = opts.joinDay ?? 1;
  const last = opts.exitDay ?? days;
  for (let d = 1; d <= days; d++) if (d < first || d > last) out[d - 1] = "-";
  let wo = opts.weeklyOffs, ph = opts.paidHolidays;
  for (let d = first; d <= last; d++) {
    const dow = new Date(Date.UTC(opts.year, opts.month - 1, d)).getUTCDay();
    if (ph > 0 && opts.holidays.includes(d)) { out[d - 1] = "PH"; ph--; continue; }
    if (wo > 0 && dow === opts.weeklyOffDay) { out[d - 1] = "WO"; wo--; }
  }
  const queue: string[] = [];
  const push = (code: string, n: number) => { for (let i = 0; i < Math.round(n); i++) queue.push(code); };
  const leaveSplit = opts.cl + opts.sl + opts.el > 0;
  push("P", opts.worked);
  push("WO", wo);
  push("PH", ph);
  if (leaveSplit) { push("CL", opts.cl); push("SL", opts.sl); push("EL", opts.el); } else push("L", opts.paidLeave);
  push("A", opts.lop);
  for (let d = first; d <= last; d++) {
    if (out[d - 1]) continue;
    out[d - 1] = queue.shift() ?? "A";
  }
  return out;
}
