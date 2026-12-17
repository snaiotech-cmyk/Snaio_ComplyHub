/**
 * The statutory section: acts, the documents under each act, and registers made from a template.
 * Pure (no database), so it is unit tested directly.
 *
 * A document is one of four kinds:
 *   builtin   - a register or return with its own code (src/lib/registers), e.g. Form XXIV, Bonus Form C
 *   template  - a simple register built from chosen columns of the month's employee, attendance and wage data;
 *               the Developer Admin or a company adds these without new code
 *   file      - an upload file (PF ECR, ESI contribution file)
 *   reference - kept or filed outside the app (a nomination form, a portal return); listed so nothing is missed
 *
 * Every form number and act detail here is a starting point and starts "not verified" until the expert checks it.
 */
import { DOC_KEYS, getDocDef } from "./docs";
import { r2 } from "./payroll/round";
import { bySiteMonth, contractorMeta, periodLabel, type BuildCtx } from "./registers/builders";
import { safeFile, type Cell, type DocColumn, type DocModel, type DocSection } from "./registers/model";
import type { RegRow } from "./registers/types";

export const DOC_KINDS = ["builtin", "template", "file", "reference"] as const;
export type DocKind = (typeof DOC_KINDS)[number];
export const KIND_LABELS: Record<DocKind, string> = {
  builtin: "Generated (built-in format)", template: "Generated (from template)", file: "Upload file", reference: "Kept or filed outside the app",
};
export const FREQUENCIES = ["Monthly", "Half-yearly", "Yearly", "Per worker", "On joining", "On exit", "On event", "Once"] as const;
/** Files a "file" document can point to (see /api/files). */
export const FILE_KEYS: Record<string, string> = { ecr: "PF ECR file", esi: "ESI contribution file", bank: "Bank transfer file", pt: "Professional tax statement" };

export interface DocTemplate {
  /** field keys from FIELDS, in order */
  columns: string[];
  /** one page per site and month (with contractor and principal employer details) */
  perSite: boolean;
  orientation: "landscape" | "portrait";
  /** add a totals row for money and day columns */
  totals: boolean;
  /** only rows where this number field is not zero (e.g. a register of fines) */
  onlyWhere?: string;
  /** printed under the table */
  note?: string;
}

interface Field { label: string; group: string; num?: boolean; dp?: number; get: (r: RegRow) => Cell }

const leave = (r: RegRow) => (r.att ? r2(r.att.cl + r.att.sl + r.att.el + r.att.paidLeave) : 0);

/** The columns a template can use. Keys are stored in templates: do not rename them. */
export const FIELDS: Record<string, Field> = {
  empCode: { label: "Employee code", group: "Employee", get: (r) => r.emp.code },
  name: { label: "Name of employee", group: "Employee", get: (r) => r.emp.name },
  father: { label: "Father's / husband's name", group: "Employee", get: (r) => r.emp.father },
  gender: { label: "Sex", group: "Employee", get: (r) => r.emp.gender },
  dob: { label: "Date of birth", group: "Employee", get: (r) => r.emp.dob },
  address: { label: "Permanent address", group: "Employee", get: (r) => r.emp.permanentAddress },
  uan: { label: "UAN", group: "Employee", get: (r) => r.emp.uan },
  esiNo: { label: "ESI number", group: "Employee", get: (r) => r.emp.esiNo },
  account: { label: "Bank account", group: "Employee", get: (r) => r.emp.account },
  designation: { label: "Designation / nature of work", group: "Job", get: (r) => r.pl.designation },
  skill: { label: "Skill category", group: "Job", get: (r) => r.pl.skill },
  doj: { label: "Date of joining", group: "Job", get: (r) => r.pl.doj },
  doe: { label: "Date of leaving", group: "Job", get: (r) => r.pl.doe },
  site: { label: "Site", group: "Job", get: (r) => r.site.name },
  rate: { label: "Rate of wages (Basic + DA)", group: "Job", num: true, get: (r) => r2(r.pl.basic + r.pl.da) },
  worked: { label: "Days worked", group: "Attendance", num: true, dp: 1, get: (r) => r.att?.worked ?? r.pay.paidDays },
  weeklyOffs: { label: "Weekly offs", group: "Attendance", num: true, dp: 1, get: (r) => r.att?.weeklyOffs ?? 0 },
  holidays: { label: "Holidays", group: "Attendance", num: true, dp: 1, get: (r) => r.att?.holidays ?? 0 },
  leave: { label: "Leave with wages", group: "Attendance", num: true, dp: 1, get: leave },
  lop: { label: "Leave without wages", group: "Attendance", num: true, dp: 1, get: (r) => r.att?.lop ?? 0 },
  paidDays: { label: "Paid days", group: "Attendance", num: true, dp: 1, get: (r) => r.pay.paidDays },
  otHours: { label: "Overtime hours", group: "Attendance", num: true, dp: 1, get: (r) => r.pay.otHours },
  basic: { label: "Basic", group: "Earnings", num: true, get: (r) => r.pay.basic },
  da: { label: "DA", group: "Earnings", num: true, get: (r) => r.pay.da },
  hra: { label: "HRA", group: "Earnings", num: true, get: (r) => r.pay.hra },
  otherAllowances: { label: "Other allowances", group: "Earnings", num: true, get: (r) => r2(r.pay.conveyance + r.pay.special + r.pay.otherEarnings) },
  otWages: { label: "Overtime wages", group: "Earnings", num: true, get: (r) => r.pay.otWages },
  gross: { label: "Gross wages", group: "Earnings", num: true, get: (r) => r.pay.gross },
  epf: { label: "PF (employee)", group: "Deductions", num: true, get: (r) => r.pay.epfEmployee },
  esi: { label: "ESI (employee)", group: "Deductions", num: true, get: (r) => r.pay.esiEmployee },
  pt: { label: "Professional tax", group: "Deductions", num: true, get: (r) => r.pay.pt },
  lwf: { label: "LWF (employee)", group: "Deductions", num: true, get: (r) => r.pay.lwfEmployee },
  tds: { label: "Income tax (TDS)", group: "Deductions", num: true, get: (r) => r.pay.tds },
  advance: { label: "Advance recovered", group: "Deductions", num: true, get: (r) => r.pay.advanceDeduction },
  fine: { label: "Fines", group: "Deductions", num: true, get: (r) => r.pay.fineDeduction },
  damage: { label: "Deductions for damage or loss / other", group: "Deductions", num: true, get: (r) => r.pay.otherDeductions },
  totalDeductions: { label: "Total deductions", group: "Deductions", num: true, get: (r) => r.pay.totalDeductions },
  netPay: { label: "Net wages paid", group: "Payment", num: true, get: (r) => r.pay.netPay },
  paymentDate: { label: "Date of payment", group: "Payment", get: (r) => r.pay.paymentDate },
  paymentRef: { label: "Payment reference", group: "Payment", get: (r) => r.pay.paymentRef },
  epfEr: { label: "PF (employer)", group: "Employer", num: true, get: (r) => r.pay.epfEmployer },
  esiEr: { label: "ESI (employer)", group: "Employer", num: true, get: (r) => r.pay.esiEmployer },
  lwfEr: { label: "LWF (employer)", group: "Employer", num: true, get: (r) => r.pay.lwfEmployer },
  signature: { label: "Signature / thumb impression", group: "Blank", get: () => "" },
  remarks: { label: "Remarks", group: "Blank", get: (r) => r.att?.remarks ?? "" },
};
export const FIELD_GROUPS = [...new Set(Object.values(FIELDS).map((f) => f.group))];

/** A template doc code must not clash with a built-in document key or the "pack" download. */
export function docCodeProblem(code: string): string | null {
  if (!/^[a-z0-9][a-z0-9-]{1,59}$/.test(code)) return "Use 2-60 small letters, digits and dashes for the code (for example tn-mw-form-x).";
  if (DOC_KEYS.includes(code) || code === "pack") return "That code is used by a built-in document. Choose another.";
  return null;
}

export function templateProblem(t: DocTemplate): string | null {
  if (!t.columns.length) return "Pick at least one column.";
  const bad = t.columns.filter((c) => !FIELDS[c]);
  if (bad.length) return `Unknown columns: ${bad.join(", ")}.`;
  if (t.onlyWhere && !FIELDS[t.onlyWhere]?.num) return "\"Only rows where\" must be a number column.";
  return null;
}

export interface TemplateDocDef { code: string; title: string; formNo: string; actName: string; ruleRef: string; template: DocTemplate }

/** A register from a template: Sl no + the chosen columns, per site-month or one table, with totals and a signature line. */
export function templateRegister(d: TemplateDocDef, ctx: BuildCtx): DocModel {
  const t = d.template;
  const fields = t.columns.map((k) => FIELDS[k]).filter(Boolean);
  const cols: DocColumn[] = [{ label: "Sl no" }, ...fields.map((f) => ({ label: f.label, num: f.num, dp: f.dp }))];
  const pickRows = (rows: RegRow[]) => (t.onlyWhere ? rows.filter((r) => Number(FIELDS[t.onlyWhere!].get(r)) !== 0) : rows);
  const table = (rows: RegRow[]) => ({
    columns: cols,
    rows: rows.map((r, i) => [i + 1, ...fields.map((f) => f.get(r))]),
    footer: t.totals && rows.length ? ["Total", ...fields.map((f) => (f.num && f !== FIELDS.rate ? r2(rows.reduce((s, r) => s + (Number(f.get(r)) || 0), 0)) : ""))] : undefined,
    empty: t.onlyWhere ? `No entries this period (nil ${FIELDS[t.onlyWhere].label.toLowerCase()}).` : "No workers in this period.",
  });
  const headLine = { formNo: d.formNo || undefined, title: d.title, subtitle: [d.actName, d.ruleRef].filter(Boolean).join(", ") };
  const sections: DocSection[] = t.perSite
    ? bySiteMonth(ctx.rows).map((block) => ({ newPage: true, ...headLine, meta: contractorMeta(ctx.lh, block[0], periodLabel(block[0])), table: table(pickRows(block)), signature: true }))
    : [{ ...headLine, meta: [["Name and address of the establishment", `${ctx.lh.name}${ctx.lh.address ? `, ${ctx.lh.address}` : ""}`], ["Period", ctx.label]], table: table(pickRows(ctx.rows)), signature: true }];
  if (!sections.length) sections.push({ ...headLine, meta: [["Period", ctx.label]], table: table([]), signature: true });
  return {
    key: d.code, title: d.title, orientation: t.orientation, letterhead: ctx.lh, sections,
    notes: t.note ? [t.note] : undefined, fileName: safeFile(`${d.code}-${ctx.label}`),
  };
}

// ------------------------------------------------------------------ starting library (Tamil Nadu)

export interface SeedDoc {
  code: string; formNo: string; title: string; ruleRef?: string; frequency: (typeof FREQUENCIES)[number]; due?: string;
  kind: DocKind; builderKey?: string; fileKey?: string; template?: DocTemplate; howTo?: string;
}
export interface SeedAct { code: string; name: string; shortName: string; stateName: string; level: string; covers: string; appliesTo: string; docs: SeedDoc[] }

const TN = "Tamil Nadu";
const tpl = (columns: string[], extra: Partial<DocTemplate> = {}): DocTemplate => ({ columns, perSite: true, orientation: "landscape", totals: true, ...extra });
const builtin = (key: string, frequency: SeedDoc["frequency"], due: string, formNo?: string): SeedDoc => {
  const d = getDocDef(key)!;
  return { code: key, formNo: formNo ?? d.stateForms?.[TN] ?? d.form, title: d.name, ruleRef: d.ruleRef, frequency, due, kind: "builtin", builderKey: key };
};

/**
 * Twelve acts and 32 documents for a manpower contractor in Tamil Nadu. A starting point only: the
 * company's expert must confirm each act, form number and due date (all start "not verified").
 */
export const TN_LIBRARY: SeedAct[] = [
  {
    code: "tn-clra", name: "Contract Labour (Regulation and Abolition) Act, 1970 and Tamil Nadu Contract Labour Rules, 1975", shortName: "CLRA", stateName: TN,
    level: "Central Act, Tamil Nadu Rules",
    covers: "Licence of the contractor, registers of workmen, wages, deductions and overtime, employment cards, service certificates and the half-yearly return.",
    appliesTo: "Contractors employing 20 or more contract workers on any day of the preceding 12 months, and the principal employers they work for.",
    docs: [
      builtin("employment-register", "Monthly", "Keep up to date at the work site"),
      builtin("employment-card", "Per worker", "Within 3 days of employing the worker"),
      builtin("service-certificate", "On exit", "On termination of employment"),
      builtin("muster-roll", "Monthly", "Daily at the work site"),
      builtin("wage-register", "Monthly", "Each wage period"),
      builtin("wage-slips", "Monthly", "At least a day before wages are paid"),
      builtin("deductions-register", "Monthly", "Each wage period"),
      builtin("overtime-register", "Monthly", "Each wage period"),
      builtin("form-xxiv", "Half-yearly", "Within 30 days of the half-year end (30 July and 30 January)"),
    ],
  },
  {
    code: "tn-mw", name: "Minimum Wages Act, 1948 and Tamil Nadu Minimum Wages Rules, 1953", shortName: "Minimum Wages", stateName: TN, level: "Central Act, Tamil Nadu Rules",
    covers: "Payment of at least the notified minimum rates of wages, overtime, weekly rest day, and the registers of wages, overtime and attendance.",
    appliesTo: "Every employer in a scheduled employment notified by Tamil Nadu (security, housekeeping, shops and establishments, engineering and others).",
    docs: [
      { code: "tn-mw-wages", formNo: "Form X", title: "Register of wages", ruleRef: "Rule 26(1)", frequency: "Monthly", due: "Each wage period", kind: "template",
        template: tpl(["name", "father", "designation", "rate", "worked", "otHours", "basic", "da", "otherAllowances", "otWages", "gross", "epf", "esi", "pt", "advance", "fine", "damage", "totalDeductions", "netPay", "paymentDate", "signature"]) },
      { code: "tn-mw-overtime", formNo: "Form IV", title: "Register of overtime", ruleRef: "Rule 25(1)", frequency: "Monthly", due: "Each wage period", kind: "template",
        template: tpl(["name", "father", "gender", "designation", "otHours", "rate", "otWages", "paymentDate", "remarks"], { onlyWhere: "otHours" }) },
      { code: "tn-mw-muster", formNo: "Form V", title: "Muster roll (summary)", ruleRef: "Rule 26(5)", frequency: "Monthly", due: "Daily at the work site", kind: "template",
        template: tpl(["empCode", "name", "father", "gender", "designation", "worked", "weeklyOffs", "holidays", "leave", "lop", "paidDays", "remarks"], { totals: false, note: "Day-wise attendance is in the CLRA muster roll (Form XVI)." }) },
    ],
  },
  {
    code: "tn-pw", name: "Payment of Wages Act, 1936 and Tamil Nadu Payment of Wages Rules", shortName: "Payment of Wages", stateName: TN, level: "Central Act, Tamil Nadu Rules",
    covers: "Wage periods, time of payment (before the 7th or 10th), permitted deductions, and registers of fines, deductions for damage or loss, and advances.",
    appliesTo: "Employees drawing wages up to the notified ceiling (Rs 24,000 a month at present) in factories and notified establishments, including contractors' workers.",
    docs: [
      { code: "tn-pw-fines", formNo: "Form I", title: "Register of fines", ruleRef: "Rule 21(4)", frequency: "Monthly", due: "Each wage period (write NIL if none)", kind: "template",
        template: tpl(["name", "father", "designation", "fine", "paymentDate", "remarks"], { onlyWhere: "fine" }) },
      { code: "tn-pw-damage", formNo: "Form II", title: "Register of deductions for damage or loss", ruleRef: "Rule 21(4)", frequency: "Monthly", due: "Each wage period (write NIL if none)", kind: "template",
        template: tpl(["name", "father", "designation", "damage", "paymentDate", "remarks"], { onlyWhere: "damage" }) },
      { code: "tn-pw-advances", formNo: "Form IV", title: "Register of advances", ruleRef: "Rule 17(3)", frequency: "Monthly", due: "Each wage period (write NIL if none)", kind: "template",
        template: tpl(["name", "father", "designation", "advance", "paymentDate", "remarks"], { onlyWhere: "advance" }) },
    ],
  },
  {
    code: "tn-epf", name: "Employees' Provident Funds and Miscellaneous Provisions Act, 1952", shortName: "EPF", stateName: TN, level: "Central Act",
    covers: "Provident fund, pension and insurance: monthly contributions (12% + 12%), the electronic challan-cum-return, member declarations and nominations.",
    appliesTo: "Establishments with 20 or more employees; employees with PF wages up to Rs 15,000 must join (above that, by choice).",
    docs: [
      builtin("epf-form-11", "On joining", "When the employee joins"),
      { code: "tn-epf-ecr", formNo: "ECR", title: "Electronic challan-cum-return (monthly contributions)", frequency: "Monthly", due: "By the 15th of the next month", kind: "file", fileKey: "ecr" },
      { code: "tn-epf-form-2", formNo: "Form 2", title: "Nomination and declaration", ruleRef: "Para 33 and 61", frequency: "On joining", due: "Within 30 days of joining (e-nomination on the member portal)", kind: "reference",
        howTo: "Filed by the employee as e-nomination on the EPFO member portal. Keep the acknowledgement in the employee file." },
    ],
  },
  {
    code: "tn-esi", name: "Employees' State Insurance Act, 1948", shortName: "ESI", stateName: TN, level: "Central Act",
    covers: "Medical, sickness, maternity and injury benefits: monthly contributions (0.75% + 3.25%), registration of employees and the accident book.",
    appliesTo: "Establishments with 10 or more employees in implemented areas; employees earning up to Rs 21,000 a month (Rs 25,000 for persons with disability).",
    docs: [
      builtin("esi-form-11", "Monthly", "Enter each accident at once"),
      { code: "tn-esi-contribution", formNo: "Monthly contribution", title: "ESI monthly contribution file", frequency: "Monthly", due: "By the 15th of the next month", kind: "file", fileKey: "esi" },
      { code: "tn-esi-form-1", formNo: "Form 1", title: "Declaration form (registration of employee)", ruleRef: "Regulation 11", frequency: "On joining", due: "Within 10 days of joining", kind: "reference",
        howTo: "Registered online on the ESIC portal; print the e-Pehchan card for the employee." },
    ],
  },
  {
    code: "tn-bonus", name: "Payment of Bonus Act, 1965 and Tamil Nadu Payment of Bonus Rules", shortName: "Bonus", stateName: TN, level: "Central Act",
    covers: "Annual bonus of 8.33% to 20% of salary or wage (ceiling Rs 7,000 or the minimum wage, whichever is higher), registers and the annual return.",
    appliesTo: "Establishments with 20 or more employees; employees earning up to Rs 21,000 a month who worked at least 30 days in the year.",
    docs: [
      { code: "tn-bonus-form-a", formNo: "Form A", title: "Computation of allocable surplus", ruleRef: "Rule 4(a)", frequency: "Yearly", due: "Within 8 months of the accounting year end", kind: "reference",
        howTo: "Prepared from the audited accounts by the accountant." },
      { code: "tn-bonus-form-b", formNo: "Form B", title: "Set-on and set-off of allocable surplus", ruleRef: "Rule 4(b)", frequency: "Yearly", due: "Within 8 months of the accounting year end", kind: "reference",
        howTo: "Prepared from the audited accounts by the accountant." },
      builtin("bonus-form-c", "Yearly", "Within 8 months of the accounting year end"),
      builtin("bonus-form-d", "Yearly", "Within 30 days of paying the bonus"),
    ],
  },
  {
    code: "tn-gratuity", name: "Payment of Gratuity Act, 1972 and Tamil Nadu Payment of Gratuity Rules", shortName: "Gratuity", stateName: TN, level: "Central Act, Tamil Nadu Rules",
    covers: "Gratuity of 15 days' wages per completed year after 5 years of service (on death or disablement, without the 5 years), up to Rs 20 lakh.",
    appliesTo: "Establishments with 10 or more employees.",
    docs: [
      { code: "tn-gratuity-form-f", formNo: "Form F", title: "Nomination", ruleRef: "Rule 6(1)", frequency: "On joining", due: "Within 30 days of completing one year of service", kind: "reference",
        howTo: "Filled and signed by the employee; keep it in the employee file. Gratuity on exit is calculated on the Exits page." },
    ],
  },
  {
    code: "tn-maternity", name: "Maternity Benefit Act, 1961 and Tamil Nadu Maternity Benefit Rules, 1967", shortName: "Maternity Benefit", stateName: TN, level: "Central Act, Tamil Nadu Rules",
    covers: "26 weeks' paid maternity leave, medical bonus, nursing breaks and the muster roll of women workers.",
    appliesTo: "Establishments with 10 or more employees not covered by ESI benefits (for ESI-covered women, ESI pays the benefit).",
    docs: [builtin("maternity-form-a", "Monthly", "Keep up to date")],
  },
  {
    code: "tn-er", name: "Equal Remuneration Act, 1976 (now part of the Code on Wages, 2019)", shortName: "Equal Remuneration", stateName: TN, level: "Central Act",
    covers: "Equal pay for the same work or work of a similar nature, without discrimination by sex.",
    appliesTo: "Every employer.",
    docs: [builtin("er-form-d", "Yearly", "Keep up to date")],
  },
  {
    code: "tn-se", name: "Tamil Nadu Shops and Establishments Act, 1947 and Rules, 1948", shortName: "Shops and Establishments", stateName: TN, level: "Tamil Nadu Act",
    covers: "Registration of the establishment, hours of work, weekly holiday, leave, appointment orders and the register of employment.",
    appliesTo: "Shops and commercial establishments in Tamil Nadu, including offices of manpower contractors.",
    docs: [
      { code: "tn-se-employment", formNo: "To be confirmed", title: "Register of employment", frequency: "Monthly", due: "Keep up to date", kind: "template",
        template: tpl(["empCode", "name", "designation", "doj", "worked", "weeklyOffs", "holidays", "leave", "otHours", "remarks"], { totals: false }) },
      builtin("appointment-letter", "On joining", "When the employee joins", "Appointment order"),
    ],
  },
  {
    code: "tn-nfh", name: "Tamil Nadu Industrial Establishments (National and Festival Holidays) Act, 1958", shortName: "National and Festival Holidays", stateName: TN, level: "Tamil Nadu Act",
    covers: "Nine paid holidays a year: Republic Day, May Day, Independence Day, Gandhi Jayanti and five festival holidays chosen with the workers.",
    appliesTo: "Industrial establishments in Tamil Nadu, including contract workers employed in them.",
    docs: [
      { code: "tn-nfh-list", formNo: "To be confirmed", title: "List of national and festival holidays (display and intimation to the Inspector)", frequency: "Yearly", due: "Before the start of the calendar year", kind: "reference",
        howTo: "Holidays are kept under Masters > Holidays and printed on the muster roll. Display the list at the site and send it to the Inspector." },
    ],
  },
  {
    code: "tn-lwf", name: "Tamil Nadu Labour Welfare Fund Act, 1972", shortName: "Labour Welfare Fund", stateName: TN, level: "Tamil Nadu Act",
    covers: "Yearly contribution to the Tamil Nadu Labour Welfare Board (employee and employer shares) and unpaid accumulations.",
    appliesTo: "Factories, plantations, motor transport and establishments with 5 or more employees in Tamil Nadu.",
    docs: [builtin("lwf-form-d", "Yearly", "By 31 January for the year ending 31 December")],
  },
];
