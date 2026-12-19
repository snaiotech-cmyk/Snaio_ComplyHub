/**
 * Every register, return and letter the app produces. One builder per key in src/lib/registers;
 * each can be viewed, printed, downloaded as PDF and downloaded as Excel.
 *
 * scope: what the document covers
 *   period - the selected site-months        half - one half-year (Form XXIV)
 *   fy     - one financial year (bonus)      year - one calendar year (LWF)
 *   worker / exit / joining - one person
 */
export type DocScope = "period" | "half" | "fy" | "year" | "worker" | "exit" | "joining";

export interface DocDef {
  key: string;
  name: string;
  act: string;
  scope: DocScope;
  who: string;
  /** central form number, used when the state has no row of its own */
  form: string;
  /** state-specific form numbers (the state's own rules) */
  stateForms?: Record<string, string>;
  ruleRef?: string;
  /** registers that are printed per site */
  perSite?: boolean;
  /** the half-years run April-September and October-March (profession tax) */
  fyHalf?: boolean;
}

const CLRA = "Contract Labour (Regulation and Abolition) Act, 1970";
const TN = "Tamil Nadu";

export const DOC_DEFS: DocDef[] = [
  { key: "wage-register", name: "Register of wages", act: CLRA, scope: "period", who: "Inspector, client audit", form: "Form XVII", stateForms: { [TN]: "Form XXVII" }, ruleRef: "Rule 78(1)(a)(i)", perSite: true },
  { key: "wage-slips", name: "Wage slips", act: CLRA, scope: "period", who: "Every worker", form: "Form XIX", stateForms: { [TN]: "Form XXVIII" }, ruleRef: "Rule 78(1)(b)", perSite: true },
  { key: "muster-roll", name: "Muster roll (day-wise)", act: CLRA, scope: "period", who: "Inspector, client audit", form: "Form XVI", ruleRef: "Rule 78(1)(a)(i)", perSite: true },
  { key: "employment-register", name: "Register of workmen employed by contractor", act: CLRA, scope: "period", who: "Inspector", form: "Form XIII", stateForms: { [TN]: "Form XXVI" }, ruleRef: "Rule 75", perSite: true },
  { key: "deductions-register", name: "Register of deductions, fines and advances", act: CLRA, scope: "period", who: "Inspector", form: "Forms XX, XXI, XXII", stateForms: { [TN]: "Form XXIX" }, ruleRef: "Rule 78(1)(a)(ii)-(iv)", perSite: true },
  { key: "overtime-register", name: "Register of overtime", act: CLRA, scope: "period", who: "Inspector", form: "Form XXIII", ruleRef: "Rule 78(1)(a)(iii)", perSite: true },
  { key: "er-form-d", name: "Register of equal remuneration", act: "Equal Remuneration Act, 1976", scope: "period", who: "Inspector", form: "Form D", ruleRef: "Rule 6" },
  { key: "esi-form-11", name: "Accident book", act: "Employees' State Insurance Act, 1948", scope: "period", who: "ESIC, inspector", form: "Form 11", ruleRef: "Regulation 66" },
  { key: "maternity-form-a", name: "Muster roll of women workers (maternity benefit)", act: "Maternity Benefit Act, 1961", scope: "period", who: "Inspector", form: "Form A", ruleRef: "Section 20, Rule 3" },
  { key: "statutory-dues", name: "Statutory dues summary (PF, ESI, PT, LWF, TDS)", act: "EPF, ESI, PT, LWF, Income Tax", scope: "period", who: "Accounts", form: "Challan working" },
  { key: "bonus-form-c-month", name: "Bonus paid with the month's salary", act: "Payment of Bonus Act, 1965", scope: "period", who: "Inspector", form: "Form C", ruleRef: "Rule 4(c)" },
  { key: "bank-sheet", name: "Bank salary sheet (letter to the bank)", act: "Payment of Wages", scope: "period", who: "Your bank", form: "On letterhead" },
  { key: "clm-pack", name: "Client audit pack (summary per site)", act: CLRA, scope: "period", who: "Principal employer", form: "CLM summary" },
  { key: "form-xxiv", name: "Half-yearly return by contractor", act: CLRA, scope: "half", who: "Licensing officer", form: "Form XXIV", ruleRef: "Rule 82(1)", perSite: true },
  { key: "pt-return", name: "Half-yearly profession tax return (Tamil Nadu)", act: "Tamil Nadu Urban Local Bodies Rules, 2023", scope: "half", fyHalf: true, who: "Corporation or municipality (by 30 September and 31 March)", form: "Forms 14 and 15", ruleRef: "Rules 277 and 278" },
  { key: "bonus-form-c", name: "Bonus paid register", act: "Payment of Bonus Act, 1965", scope: "fy", who: "Inspector", form: "Form C", ruleRef: "Rule 4(c)" },
  { key: "bonus-form-d", name: "Annual return of bonus", act: "Payment of Bonus Act, 1965", scope: "fy", who: "Inspector (within 30 days of payment)", form: "Form D", ruleRef: "Rule 5" },
  {
    key: "lwf-form-d", name: "Statement of labour welfare fund contributions", act: "State Labour Welfare Fund Act", scope: "year", who: "Welfare board", form: "Form D",
    stateForms: { [TN]: "Form A", Maharashtra: "Form A-1", "Andhra Pradesh": "Form F", Telangana: "Form F" }, ruleRef: "State LWF Rules",
  },
  { key: "employment-card", name: "Employment card", act: CLRA, scope: "worker", who: "Worker", form: "Form XIV", ruleRef: "Rule 76" },
  { key: "service-certificate", name: "Service certificate", act: CLRA, scope: "exit", who: "Worker on exit", form: "Form XV", ruleRef: "Rule 77" },
  { key: "appointment-letter", name: "Appointment letter", act: "Standing orders / Shops and Establishments Act", scope: "joining", who: "New joiner", form: "Letter" },
  { key: "employment-form", name: "Employment form", act: "Company record", scope: "joining", who: "New joiner signs, employer keeps", form: "Employment form" },
  { key: "epf-form-11", name: "EPF declaration of a new member", act: "EPF and MP Act, 1952", scope: "joining", who: "EPFO (kept by employer)", form: "Form 11", ruleRef: "Para 36(2)" },
];

export const DOC_KEYS = DOC_DEFS.map((d) => d.key);
/** The half-years a document can be made for, newest first: value for the link and label for the list. */
export const halfOptions = (key: string, years: number[]) => years.flatMap((y) => (DOC_DEFS.find((d) => d.key === key)?.fyHalf
  ? [{ v: `${y}-2`, l: `Oct ${y} - Mar ${y + 1}` }, { v: `${y}-1`, l: `Apr-Sep ${y}` }] : [{ v: `${y}-2`, l: `Jul-Dec ${y}` }, { v: `${y}-1`, l: `Jan-Jun ${y}` }]));
export const getDocDef = (key: string) => DOC_DEFS.find((d) => d.key === key);

/** The month-wise documents on the Registers and files page (back-compatible name). */
export const DOCS = DOC_DEFS.filter((d) => d.scope === "period").map((d) => ({ key: d.key, name: d.name, form: d.form, who: d.who }));
export const YEAR_DOCS = DOC_DEFS.filter((d) => d.scope === "half" || d.scope === "fy" || d.scope === "year");

export const FILES = [
  { key: "bank", name: "Bank salary file", note: "Uses your default bank layout (Settings > Bank file layouts)." },
  { key: "ecr", name: "PF ECR text file", note: "Upload on the EPFO unified portal. Workers without UAN are listed separately." },
  { key: "esi", name: "ESI monthly contribution file", note: "Excel file with the ESIC portal columns, reason codes and last working days (CSV also available). If the portal asks for .xls, open it in Excel and save as Excel 97-2003." },
  { key: "payroll", name: "Payroll export (all columns)", note: "Excel with your letterhead and logo (CSV also available)." },
  { key: "pt", name: "Professional tax summary", note: "Per state and slab. Excel with your letterhead and logo (CSV also available)." },
  { key: "clm", name: "CLM auditor export", note: "One Excel workbook for the client's CLM audit app (see docs/CLM_EXPORT.md)." },
];
