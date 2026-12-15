/**
 * Quick Generate: one 24-column sheet (one row per worker per site-month) becomes all the registers,
 * without setting up masters or running the monthly payroll. Pure functions: parse, check and calculate.
 */
import { buildMuster, daysInMonth } from "./attendance";
import type { ComponentDef, PayrollResult, PtSlab, StatutoryRule, TaxRule } from "./payroll/engine";
import { calculatePayroll } from "./payroll/engine";
import { r2 } from "./payroll/round";
import type { RegRow } from "./registers/types";
import { MONTHS, STATES } from "./seeds";

export const QUICK_HEADERS = [
  "Client_Name", "Site_Name", "State", "Wage_Month", "Wage_Year", "Employee_ID", "Employee_Name", "Father_Spouse_Name", "Gender",
  "Date_of_Birth", "Date_of_Joining", "Date_of_Exit", "Designation", "UAN", "ESI_No", "Days_Worked", "Weekly_Offs", "Paid_Holidays",
  "Paid_Leave", "LOP_Days", "OT_Hours", "Basic_DA_Rate", "Other_Allowance_Rate", "Other_Deductions",
] as const;
export type QuickHeader = (typeof QUICK_HEADERS)[number];

export const QUICK_HELP: Record<QuickHeader, string> = {
  Client_Name: "Principal employer", Site_Name: "Site or location", State: STATES.join(" / "), Wage_Month: "1-12 or Jan, February...", Wage_Year: "e.g. 2026",
  Employee_ID: "Your ID for the worker", Employee_Name: "Full name", Father_Spouse_Name: "Optional", Gender: "Male / Female / Other",
  Date_of_Birth: "31-12-1990 or 1990-12-31", Date_of_Joining: "Date of joining", Date_of_Exit: "Blank if still working", Designation: "e.g. Security Guard",
  UAN: "PF UAN, blank if not covered", ESI_No: "ESI IP number, blank if not covered", Days_Worked: "Days present", Weekly_Offs: "Paid weekly offs",
  Paid_Holidays: "National and festival holidays", Paid_Leave: "Paid leave days", LOP_Days: "Absent without pay", OT_Hours: "Overtime hours",
  Basic_DA_Rate: "Monthly Basic + DA (full month)", Other_Allowance_Rate: "Monthly HRA and other allowances (full month)", Other_Deductions: "Canteen, uniform... for the month",
};

export interface QuickInput {
  line: number;
  client: string; site: string; state: string; month: number; year: number;
  code: string; name: string; father: string; gender: string; dob: string; doj: string; doe: string; designation: string; uan: string; esiNo: string;
  worked: number; weeklyOffs: number; holidays: number; paidLeave: number; lop: number; otHours: number;
  basicDa: number; otherAllowance: number; otherDeductions: number;
}

export interface QuickError { line: number; message: string }

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const MON: Record<string, number> = Object.fromEntries(MONTHS.flatMap((m, i) => [[m.toLowerCase(), i + 1], [m.slice(0, 3).toLowerCase(), i + 1]]));
const MON3: Record<string, number> = Object.fromEntries(MONTHS.map((m, i) => [m.slice(0, 3).toLowerCase(), i + 1]));

/** dd-mm-yyyy, dd/mm/yyyy, yyyy-mm-dd, dd-Mon-yyyy, or an Excel date serial; "" when blank, "invalid" when not a date. */
export function quickDate(raw: string): string {
  const v = raw.trim();
  if (!v) return "";
  let y: number, m: number, d: number;
  let x: RegExpExecArray | null;
  if ((x = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(v))) [y, m, d] = [Number(x[1]), Number(x[2]), Number(x[3])];
  else if ((x = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(v))) [d, m, y] = [Number(x[1]), Number(x[2]), Number(x[3])];
  else if ((x = /^(\d{1,2})[-/ ]([A-Za-z]{3})[A-Za-z]*[-/ ](\d{4})$/.exec(v)) && MON3[x[2].toLowerCase()]) [d, m, y] = [Number(x[1]), MON3[x[2].toLowerCase()], Number(x[3])];
  else if (/^\d{5}(\.\d+)?$/.test(v)) {
    const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(v)) * 86400000);
    return dt.toISOString().slice(0, 10);
  } else return "invalid";
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return "invalid";
  return dt.toISOString().slice(0, 10);
}

/** Reads sheet rows (header -> value) into checked inputs. Header names are matched loosely (case, spaces, underscores). */
export function parseQuick(records: Record<string, string>[]): { rows: QuickInput[]; errors: QuickError[] } {
  const rows: QuickInput[] = [];
  const errors: QuickError[] = [];
  if (!records.length) return { rows, errors: [{ line: 0, message: "The sheet is empty." }] };
  const keys = Object.keys(records[0]);
  const map = new Map<QuickHeader, string>();
  for (const h of QUICK_HEADERS) {
    const k = keys.find((x) => norm(x) === norm(h));
    if (k) map.set(h, k);
  }
  const missing = QUICK_HEADERS.filter((h) => !map.has(h));
  if (missing.length) return { rows, errors: [{ line: 1, message: `Missing columns: ${missing.join(", ")}. Download the template to see all 24 columns.` }] };
  const seen = new Set<string>();
  records.forEach((rec, i) => {
    const line = i + 2;
    const get = (h: QuickHeader) => String(rec[map.get(h)!] ?? "").trim();
    if (QUICK_HEADERS.every((h) => !get(h))) return; // blank line
    const errs: string[] = [];
    const num = (h: QuickHeader, required = false) => {
      const s = get(h).replace(/,/g, "");
      if (!s) { if (required) errs.push(`${h} is required`); return 0; }
      const n = Number(s);
      if (!Number.isFinite(n) || n < 0) { errs.push(`${h}: "${get(h)}" is not a number`); return 0; }
      return n;
    };
    const text = (h: QuickHeader, required = false) => {
      const s = get(h).slice(0, 200);
      if (required && !s) errs.push(`${h} is required`);
      return s;
    };
    const date = (h: QuickHeader, required = false) => {
      const d = quickDate(get(h));
      if (d === "invalid") { errs.push(`${h}: "${get(h)}" is not a date`); return ""; }
      if (required && !d) errs.push(`${h} is required`);
      return d;
    };
    const mRaw = get("Wage_Month").toLowerCase();
    const month = /^\d{1,2}$/.test(mRaw) ? Number(mRaw) : MON[mRaw] ?? 0;
    if (month < 1 || month > 12) errs.push(`Wage_Month: "${get("Wage_Month")}" is not a month`);
    const year = Number(get("Wage_Year"));
    if (!Number.isInteger(year) || year < 2000 || year > 2100) errs.push(`Wage_Year: "${get("Wage_Year")}" is not a year`);
    const stateRaw = get("State");
    const state = STATES.find((s) => norm(s) === norm(stateRaw)) ?? "";
    if (!state) errs.push(`State: "${stateRaw}" is not one of ${STATES.join(", ")}`);
    const g = get("Gender").toLowerCase();
    const gender = !g ? "" : g.startsWith("f") ? "Female" : g.startsWith("m") ? "Male" : g.startsWith("o") || g.startsWith("t") ? "Other" : "invalid";
    if (gender === "invalid") errs.push(`Gender: "${get("Gender")}" should be Male, Female or Other`);
    const r: QuickInput = {
      line, client: text("Client_Name", true), site: text("Site_Name", true), state, month, year,
      code: text("Employee_ID", true), name: text("Employee_Name", true), father: text("Father_Spouse_Name"), gender: gender === "invalid" ? "" : gender,
      dob: date("Date_of_Birth"), doj: date("Date_of_Joining", true), doe: date("Date_of_Exit"), designation: text("Designation") || "Worker",
      uan: text("UAN").replace(/\.0+$/, ""), esiNo: text("ESI_No").replace(/\.0+$/, ""),
      worked: num("Days_Worked", true), weeklyOffs: num("Weekly_Offs"), holidays: num("Paid_Holidays"), paidLeave: num("Paid_Leave"), lop: num("LOP_Days"),
      otHours: num("OT_Hours"), basicDa: num("Basic_DA_Rate", true), otherAllowance: num("Other_Allowance_Rate"), otherDeductions: num("Other_Deductions"),
    };
    if (month >= 1 && month <= 12 && Number.isInteger(year)) {
      const dim = daysInMonth(year, month);
      const total = r2(r.worked + r.weeklyOffs + r.holidays + r.paidLeave + r.lop);
      if (total > dim) errs.push(`Days add up to ${total}, more than the ${dim} days in ${MONTHS[month - 1]}`);
      const ms = `${year}-${String(month).padStart(2, "0")}-01`, me = `${year}-${String(month).padStart(2, "0")}-${dim}`;
      if (r.doj && r.doj > me) errs.push(`Date_of_Joining ${r.doj} is after the wage month`);
      if (r.doe && r.doe < ms) errs.push(`Date_of_Exit ${r.doe} is before the wage month`);
      if (r.doe && r.doj && r.doe < r.doj) errs.push("Date_of_Exit is before Date_of_Joining");
      if (r.otHours > dim * 6) errs.push(`OT_Hours ${r.otHours} looks too high`);
    }
    if (r.basicDa === 0 && !errs.some((e) => e.startsWith("Basic_DA_Rate"))) errs.push("Basic_DA_Rate must be more than 0");
    const key = `${norm(r.site)}|${r.year}|${r.month}|${r.code.toLowerCase()}`;
    if (r.code && seen.has(key)) errs.push(`Employee_ID ${r.code} appears twice for ${r.site} in this month`);
    seen.add(key);
    if (errs.length) errors.push(...errs.map((message) => ({ line, message })));
    else rows.push(r);
  });
  if (!rows.length && !errors.length) errors.push({ line: 0, message: "No rows found below the header." });
  return { rows, errors };
}

export interface QuickRules {
  statutory: StatutoryRule; pt: PtSlab[]; tax: TaxRule;
  bonusFloor: number; bonusEligibility: number;
  /** the state's lowest unskilled minimum wage (Basic + VDA) in force, 0 if none */
  minimumWage: number;
}

const OTHER_DED: ComponentDef = { code: "OTH", name: "Other deductions", type: "Deduction", calculation: "Monthly input", defaultValue: 0, prorate: false, inPf: false, inEsi: false, inBonus: false, taxable: false };

/** Calculates one worker-month with the company's rules (PF, ESI, PT, LWF, OT, bonus wages). */
export function calcQuick(r: QuickInput, rules: QuickRules): PayrollResult {
  return calculatePayroll({
    month: r.month, year: r.year, calendarDays: daysInMonth(r.year, r.month), wageBasis: "Calendar days of period",
    pay: { wageType: "Monthly", dailyRate: 0, basic: r.basicDa, da: 0, hra: 0, conveyance: 0, special: r.otherAllowance },
    attendance: { worked: r.worked, weeklyOffs: r.weeklyOffs, holidays: r.holidays, cl: 0, sl: 0, el: 0, paidLeave: r.paidLeave, lop: r.lop, otHours: r.otHours },
    templateLines: [], monthlyInputs: r.otherDeductions ? [{ component: OTHER_DED, amount: r.otherDeductions }] : [], advances: [],
    isDisabled: false, taxRegime: "New", declared80C: 0, otherDeclarations: 0,
    statutory: rules.statutory, ptSlabs: rules.pt, tax: rules.tax,
    bonus: { calcFloor: rules.bonusFloor, minimumWage: rules.minimumWage, eligibilityLimit: rules.bonusEligibility },
  });
}

/** Site codes for the sheet's sites, in order of first appearance: Q01, Q02... */
export function quickSiteCodes(rows: { client: string; site: string; state: string }[]) {
  const m = new Map<string, string>();
  for (const r of rows) {
    const k = `${norm(r.client)}|${norm(r.site)}|${r.state}`;
    if (!m.has(k)) m.set(k, `Q${String(m.size + 1).padStart(2, "0")}`);
  }
  return (r: { client: string; site: string; state: string }) => m.get(`${norm(r.client)}|${norm(r.site)}|${r.state}`)!;
}

/** A stored Quick row (input + result) as a register row. */
export function quickRegRow(r: QuickInput, p: PayrollResult, siteCode: string): RegRow {
  const dim = daysInMonth(r.year, r.month);
  const ms = `${r.year}-${String(r.month).padStart(2, "0")}-01`, me = `${r.year}-${String(r.month).padStart(2, "0")}-${dim}`;
  return {
    periodKey: `${siteCode}|${r.year}|${r.month}`, year: r.year, month: r.month, status: "Quick Generate",
    site: { code: siteCode, name: r.site, address: "", location: r.site, state: r.state, natureOfWork: "", licenceNo: "", weeklyOffDay: "Sunday", ptLocalBody: "" },
    client: { code: "", name: r.client, address: "", peRegNo: "", contractNo: "", contractStart: "", contractEnd: "", natureOfWork: "" },
    emp: { code: r.code, name: r.name, father: r.father, gender: r.gender, dob: r.dob, permanentAddress: "", localAddress: "", uan: r.uan, esiNo: r.esiNo, bankName: "", account: "", ifsc: "", pan: "" },
    pl: { designation: r.designation, skill: "", doj: r.doj, doe: r.doe, wageType: "Monthly", dailyRate: 0, basic: r.basicDa, da: 0, hra: 0, conveyance: 0, special: r.otherAllowance },
    att: { worked: r.worked, weeklyOffs: r.weeklyOffs, holidays: r.holidays, cl: 0, sl: 0, el: 0, paidLeave: r.paidLeave, lop: r.lop, otHours: r.otHours, remarks: "" },
    pay: {
      paidDays: p.paidDays, otHours: r.otHours, contractGross: p.contractGross, basic: p.basic, da: p.da, hra: p.hra, conveyance: p.conveyance, special: p.special,
      otWages: p.otWages, otherEarnings: p.otherEarnings, gross: p.gross, pfWages: p.pfWages, esiWages: p.esiWages,
      // PF and ESI only for workers with a UAN / IP number in the sheet
      epfEmployee: r.uan ? p.epfEmployee : 0, esiEmployee: r.esiNo ? p.esiEmployee : 0, pt: p.pt, lwfEmployee: p.lwfEmployee, tds: p.tds,
      advanceDeduction: 0, fineDeduction: 0, otherDeductions: p.otherDeductions,
      totalDeductions: r2(p.totalDeductions - (r.uan ? 0 : p.epfEmployee) - (r.esiNo ? 0 : p.esiEmployee)),
      netPay: r2(p.netPay + (r.uan ? 0 : p.epfEmployee) + (r.esiNo ? 0 : p.esiEmployee)),
      epfEmployer: r.uan ? p.epfEmployer : 0, esiEmployer: r.esiNo ? p.esiEmployer : 0, lwfEmployer: p.lwfEmployer,
      componentBreakup: p.componentBreakup, paymentDate: "", paymentRef: "", bonusWages: p.bonusWages, bonusEligible: p.bonusEligible,
    },
    muster: buildMuster({
      year: r.year, month: r.month, weeklyOffDay: 0, holidays: [], worked: r.worked, weeklyOffs: r.weeklyOffs, paidHolidays: r.holidays,
      cl: 0, sl: 0, el: 0, paidLeave: r.paidLeave, lop: r.lop,
      joinDay: r.doj > ms ? Number(r.doj.slice(8, 10)) : undefined, exitDay: r.doe && r.doe < me ? Number(r.doe.slice(8, 10)) : undefined,
    }),
  };
}

/** A filled-in example for the template. */
export const QUICK_SAMPLE: string[][] = [
  ["Alpha Auto Components Ltd", "Alpha Chennai Plant", "Tamil Nadu", "11", "2026", "E001", "Arun Kumar", "Ramesh", "Male", "02-03-1990", "01-04-2025", "", "Security Guard", "101200000001", "3301000001", "25", "4", "1", "0", "0", "8", "15500", "2050", "0"],
  ["Alpha Auto Components Ltd", "Alpha Chennai Plant", "Tamil Nadu", "11", "2026", "E002", "Bhavani R", "Raman", "Female", "15-07-1994", "10-11-2026", "", "Housekeeper", "", "", "16", "3", "0", "0", "2", "0", "14500", "1500", "200"],
];
