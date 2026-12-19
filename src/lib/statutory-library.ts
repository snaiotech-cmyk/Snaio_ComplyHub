/**
 * The statutory master: every act and document ComplyHub knows, state by state. A company's Super Admin switches
 * on the acts (and the documents under them) that apply; the app then tracks, generates and archives them.
 *
 *   Full state sets   Tamil Nadu, Karnataka, Kerala, Andhra Pradesh, Telangana, Puducherry
 *   "Central"          the central acts and central rules, for sites in any other state
 *   Labour Codes       the four Codes (in force 21 Nov 2025) with the Code on Wages (Central) Rules, 2026 forms;
 *                      loaded switched off: switch them on when your state notifies its rules under the Codes
 *
 * Form numbers follow each state's rules under the old Acts, which states still enforce while their Code rules are
 * pending. Built-in registers take their printed form number from Statutory rules › Form numbers (per state).
 */
import { getDocDef } from "./docs";
import { TN_LIBRARY, type DocTemplate, type SeedAct, type SeedDoc } from "./statutory";

export const FULL_STATES = ["Tamil Nadu", "Karnataka", "Kerala", "Andhra Pradesh", "Telangana", "Puducherry"] as const;
export const CENTRAL = "Central";
/** An act for every company, whatever its states (the central set above is only for sites outside the full states). */
export const ALL_INDIA = "All India";
/** Acts at this level are loaded switched off until the state notifies its rules under the Codes. */
export const LABOUR_CODE_LEVEL = "Labour Code";
export const isLabourCode = (level: string) => level.startsWith(LABOUR_CODE_LEVEL);
/** The set of acts a site in this state follows. */
export const libraryStateFor = (state: string) => (state === ALL_INDIA || (FULL_STATES as readonly string[]).includes(state) ? state : CENTRAL);
/** Whether a site in `siteState` comes under the act. */
export const actCovers = (act: { stateName: string; level: string }, siteState: string) =>
  act.stateName === ALL_INDIA || isLabourCode(act.level) || (act.stateName === CENTRAL ? libraryStateFor(siteState) === CENTRAL : siteState === act.stateName);
/** The state whose form numbers an act's documents print (none for central and all-India acts). */
export const formState = (stateName: string) => (stateName === CENTRAL || stateName === ALL_INDIA ? undefined : stateName);
/** How a state group is named on screen. */
export const stateLabel = (s: string) => (s === CENTRAL ? "Other states (central acts)" : s === ALL_INDIA ? "All India (every company)" : s);

const tpl = (columns: string[], extra: Partial<DocTemplate> = {}): DocTemplate => ({ columns, perSite: true, orientation: "landscape", totals: true, ...extra });

/** A built-in register under a state's act: the doc code is prefixed with the state so each state keeps its own copy. */
function builtin(prefix: string, state: string, key: string, frequency: SeedDoc["frequency"], due: string, formNo?: string): SeedDoc {
  const d = getDocDef(key)!;
  return { code: prefix ? `${prefix}-${key}` : key, formNo: formNo ?? d.stateForms?.[state] ?? d.form, title: d.name, ruleRef: d.ruleRef, frequency, due, kind: "builtin", builderKey: key };
}

const WAGES_COLS = ["name", "father", "designation", "rate", "worked", "otHours", "basic", "da", "otherAllowances", "otWages", "gross", "epf", "esi", "pt", "advance", "fine", "damage", "totalDeductions", "netPay", "paymentDate", "signature"];
const MUSTER_COLS = ["empCode", "name", "father", "gender", "designation", "worked", "weeklyOffs", "holidays", "leave", "lop", "paidDays", "remarks"];
const EMPLOYMENT_COLS = ["empCode", "name", "designation", "doj", "worked", "weeklyOffs", "holidays", "leave", "otHours", "remarks"];

// ------------------------------------------------------------------ acts every state has (central acts, state rules)

function clra(p: string, st: string, rules: string): SeedAct {
  return {
    code: `${p}-clra`, name: `Contract Labour (Regulation and Abolition) Act, 1970 and ${rules}`, shortName: "CLRA", stateName: st,
    level: st === CENTRAL ? "Central Act, Central Rules" : `Central Act, ${st} Rules`,
    covers: "Licence of the contractor, registers of workmen, wages, deductions and overtime, employment cards, service certificates and the half-yearly return.",
    appliesTo: "Contractors employing 20 or more contract workers on any day of the preceding 12 months, and the principal employers they work for.",
    source: rules,
    docs: [
      builtin(p, st, "employment-register", "Monthly", "Keep up to date at the work site"),
      builtin(p, st, "employment-card", "Per worker", "Within 3 days of employing the worker"),
      builtin(p, st, "service-certificate", "On exit", "On termination of employment"),
      builtin(p, st, "muster-roll", "Monthly", "Daily at the work site"),
      builtin(p, st, "wage-register", "Monthly", "Each wage period"),
      builtin(p, st, "wage-slips", "Monthly", "At least a day before wages are paid"),
      builtin(p, st, "deductions-register", "Monthly", "Each wage period"),
      builtin(p, st, "overtime-register", "Monthly", "Each wage period"),
      builtin(p, st, "form-xxiv", "Half-yearly", "Within 30 days of the half-year end (30 July and 30 January)"),
    ],
  };
}

function minimumWages(p: string, st: string, rules: string, opts: { combined?: SeedDoc } = {}): SeedAct {
  return {
    code: `${p}-mw`, name: `Minimum Wages Act, 1948 and ${rules}`, shortName: "Minimum Wages", stateName: st,
    level: st === CENTRAL ? "Central Act, Central Rules" : `Central Act, ${st} Rules`,
    covers: "Payment of at least the notified minimum rates of wages, overtime, weekly rest day, and the registers of wages, overtime and attendance.",
    appliesTo: `Every employer in a scheduled employment notified ${st === CENTRAL ? "by the state" : `by ${st}`} (security, housekeeping, shops and establishments, engineering and others).`,
    source: rules,
    docs: opts.combined ? [
      opts.combined,
      { code: `${p}-mw-overtime`, formNo: "Form IV", title: "Register of overtime", ruleRef: "Overtime register rule", frequency: "Monthly", due: "Each wage period", kind: "template",
        template: tpl(["name", "father", "gender", "designation", "otHours", "rate", "otWages", "paymentDate", "remarks"], { onlyWhere: "otHours" }) },
    ] : [
      { code: `${p}-mw-wages`, formNo: "Form X", title: "Register of wages", ruleRef: "Register of wages rule", frequency: "Monthly", due: "Each wage period", kind: "template", template: tpl(WAGES_COLS) },
      { code: `${p}-mw-overtime`, formNo: "Form IV", title: "Register of overtime", ruleRef: "Overtime register rule", frequency: "Monthly", due: "Each wage period", kind: "template",
        template: tpl(["name", "father", "gender", "designation", "otHours", "rate", "otWages", "paymentDate", "remarks"], { onlyWhere: "otHours" }) },
      { code: `${p}-mw-muster`, formNo: "Form V", title: "Muster roll (summary)", ruleRef: "Muster roll rule", frequency: "Monthly", due: "Daily at the work site", kind: "template",
        template: tpl(MUSTER_COLS, { totals: false, note: "Day-wise attendance is in the CLRA muster roll (Form XVI)." }) },
    ],
  };
}

function paymentOfWages(p: string, st: string, rules: string): SeedAct {
  return {
    code: `${p}-pw`, name: `Payment of Wages Act, 1936 and ${rules}`, shortName: "Payment of Wages", stateName: st,
    level: st === CENTRAL ? "Central Act, Central Rules" : `Central Act, ${st} Rules`,
    covers: "Wage periods, time of payment (before the 7th or 10th), permitted deductions, and registers of fines, deductions for damage or loss, and advances.",
    appliesTo: "Employees drawing wages up to the notified ceiling (Rs 24,000 a month) in factories and notified establishments, including contractors' workers.",
    source: rules,
    docs: [
      { code: `${p}-pw-fines`, formNo: "Form I", title: "Register of fines", ruleRef: "Register of fines rule", frequency: "Monthly", due: "Each wage period (write NIL if none)", kind: "template",
        template: tpl(["name", "father", "designation", "fine", "paymentDate", "remarks"], { onlyWhere: "fine" }) },
      { code: `${p}-pw-damage`, formNo: "Form II", title: "Register of deductions for damage or loss", ruleRef: "Register of deductions rule", frequency: "Monthly", due: "Each wage period (write NIL if none)", kind: "template",
        template: tpl(["name", "father", "designation", "damage", "paymentDate", "remarks"], { onlyWhere: "damage" }) },
      { code: `${p}-pw-advances`, formNo: "Form IV", title: "Register of advances", ruleRef: "Register of advances rule", frequency: "Monthly", due: "Each wage period (write NIL if none)", kind: "template",
        template: tpl(["name", "father", "designation", "advance", "paymentDate", "remarks"], { onlyWhere: "advance" }) },
    ],
  };
}

function epf(p: string, st: string): SeedAct {
  return {
    code: `${p}-epf`, name: "Employees' Provident Funds and Miscellaneous Provisions Act, 1952", shortName: "EPF", stateName: st, level: "Central Act",
    covers: "Provident fund, pension and insurance: monthly contributions (12% + 12%), the electronic challan-cum-return, member declarations and nominations.",
    appliesTo: "Establishments with 20 or more employees; employees with PF wages up to the wage ceiling must join (above that, by choice).",
    source: "EPF Scheme, 1952 (paras 36, 38, 61)",
    docs: [
      builtin(p, st, "epf-form-11", "On joining", "When the employee joins"),
      { code: `${p}-epf-ecr`, formNo: "ECR", title: "Electronic challan-cum-return (monthly contributions)", frequency: "Monthly", due: "By the 15th of the next month", kind: "file", fileKey: "ecr" },
      { code: `${p}-epf-form-2`, formNo: "Form 2", title: "Nomination and declaration", ruleRef: "Para 33 and 61", frequency: "On joining", due: "Within 30 days of joining (e-nomination on the member portal)", kind: "reference",
        howTo: "Filed by the employee as e-nomination on the EPFO member portal. Keep the acknowledgement in the employee file." },
    ],
  };
}

function esi(p: string, st: string): SeedAct {
  return {
    code: `${p}-esi`, name: "Employees' State Insurance Act, 1948", shortName: "ESI", stateName: st, level: "Central Act",
    covers: "Medical, sickness, maternity and injury benefits: monthly contributions (0.75% + 3.25%), registration of employees and the accident book.",
    appliesTo: "Establishments with 10 or more employees in implemented areas; employees earning up to Rs 21,000 a month (Rs 25,000 for persons with disability).",
    source: "ESI (General) Regulations, 1950 (regulations 11, 26, 66)",
    docs: [
      builtin(p, st, "esi-form-11", "Monthly", "Enter each accident at once"),
      { code: `${p}-esi-contribution`, formNo: "Monthly contribution", title: "ESI monthly contribution file", frequency: "Monthly", due: "By the 15th of the next month", kind: "file", fileKey: "esi" },
      { code: `${p}-esi-form-1`, formNo: "Form 1", title: "Declaration form (registration of employee)", ruleRef: "Regulation 11", frequency: "On joining", due: "Within 10 days of joining", kind: "reference",
        howTo: "Registered online on the ESIC portal; print the e-Pehchan card for the employee." },
    ],
  };
}

function bonus(p: string, st: string): SeedAct {
  return {
    code: `${p}-bonus`, name: "Payment of Bonus Act, 1965 and Payment of Bonus Rules, 1975", shortName: "Bonus", stateName: st, level: "Central Act",
    covers: "Annual bonus of 8.33% to 20% of salary or wage (ceiling Rs 7,000 or the minimum wage, whichever is higher), registers and the annual return.",
    appliesTo: "Establishments with 20 or more employees; employees earning up to Rs 21,000 a month who worked at least 30 days in the year.",
    source: "Payment of Bonus Rules, 1975 (rules 4 and 5)",
    docs: [
      { code: `${p}-bonus-form-a`, formNo: "Form A", title: "Computation of allocable surplus", ruleRef: "Rule 4(a)", frequency: "Yearly", due: "Within 8 months of the accounting year end", kind: "reference",
        howTo: "Prepared from the audited accounts by the accountant." },
      { code: `${p}-bonus-form-b`, formNo: "Form B", title: "Set-on and set-off of allocable surplus", ruleRef: "Rule 4(b)", frequency: "Yearly", due: "Within 8 months of the accounting year end", kind: "reference",
        howTo: "Prepared from the audited accounts by the accountant." },
      builtin(p, st, "bonus-form-c", "Yearly", "Within 8 months of the accounting year end"),
      builtin(p, st, "bonus-form-d", "Yearly", "Within 30 days of paying the bonus"),
    ],
  };
}

function gratuity(p: string, st: string, rules: string): SeedAct {
  return {
    code: `${p}-gratuity`, name: `Payment of Gratuity Act, 1972 and ${rules}`, shortName: "Gratuity", stateName: st, level: st === CENTRAL ? "Central Act" : `Central Act, ${st} Rules`,
    covers: "Gratuity of 15 days' wages per completed year after 5 years of service (on death or disablement, without the 5 years), up to Rs 20 lakh.",
    appliesTo: "Establishments with 10 or more employees.",
    source: rules,
    docs: [
      { code: `${p}-gratuity-form-f`, formNo: "Form F", title: "Nomination", ruleRef: "Rule 6(1)", frequency: "On joining", due: "Within 30 days of completing one year of service", kind: "reference",
        howTo: "Filled and signed by the employee; keep it in the employee file. Gratuity on exit is calculated on the Exits page." },
    ],
  };
}

function maternity(p: string, st: string, rules: string): SeedAct {
  return {
    code: `${p}-maternity`, name: `Maternity Benefit Act, 1961 and ${rules}`, shortName: "Maternity Benefit", stateName: st, level: st === CENTRAL ? "Central Act" : `Central Act, ${st} Rules`,
    covers: "26 weeks' paid maternity leave, medical bonus, nursing breaks and the muster roll of women workers.",
    appliesTo: "Establishments with 10 or more employees not covered by ESI benefits (for ESI-covered women, ESI pays the benefit).",
    source: rules,
    docs: [builtin(p, st, "maternity-form-a", "Monthly", "Keep up to date")],
  };
}

function equalRemuneration(p: string, st: string): SeedAct {
  return {
    code: `${p}-er`, name: "Equal Remuneration Act, 1976 and Equal Remuneration Rules, 1976", shortName: "Equal Remuneration", stateName: st, level: "Central Act",
    covers: "Equal pay for the same work or work of a similar nature, without discrimination by sex.",
    appliesTo: "Every employer.",
    source: "Equal Remuneration Rules, 1976 (rule 6)",
    docs: [builtin(p, st, "er-form-d", "Yearly", "Keep up to date")],
  };
}

const shops = (p: string, st: string, name: string, covers: string, docs: SeedDoc[], source: string): SeedAct => ({
  code: `${p}-se`, name, shortName: "Shops and Establishments", stateName: st, level: `${st} Act`,
  covers, appliesTo: `Shops and commercial establishments in ${st}, including offices of manpower contractors.`, source, docs,
});

const holidaysAct = (p: string, st: string, name: string, covers: string, source: string): SeedAct => ({
  code: `${p}-nfh`, name, shortName: "National and Festival Holidays", stateName: st, level: `${st} Act`, covers,
  appliesTo: `Industrial establishments in ${st}, including contract workers employed in them.`, source,
  docs: [{ code: `${p}-nfh-list`, formNo: "Holiday list", title: "List of national and festival holidays (display and intimation to the Inspector)", frequency: "Yearly", due: "Before the start of the calendar year", kind: "reference",
    howTo: "Holidays are kept under Masters › Holidays and printed on the muster roll. Display the list at the site and send it to the Inspector." }],
});

const welfareFund = (p: string, st: string, name: string, covers: string, appliesTo: string, doc: SeedDoc, source: string): SeedAct => ({
  code: `${p}-lwf`, name, shortName: "Labour Welfare Fund", stateName: st, level: `${st} Act`, covers, appliesTo, source, docs: [doc],
});

const professionTax = (p: string, st: string, name: string, covers: string, formNo: string, frequency: SeedDoc["frequency"], due: string, source: string): SeedAct => ({
  code: `${p}-pt`, name, shortName: "Professional Tax", stateName: st, level: `${st} Act`, covers,
  appliesTo: "Every employer paying salaries in the state: tax is deducted from employees' salaries by slab and paid to the authority.", source,
  docs: [{ code: `${p}-pt-return`, formNo, title: "Professional tax deducted (statement and return)", frequency, due, kind: "file", fileKey: "pt" }],
});

// ------------------------------------------------------------------ the states

const TN = "Tamil Nadu";
const TN_PT: SeedAct = {
  ...professionTax("tn", TN, "Tamil Nadu Urban Local Bodies Act, 1998 and Tamil Nadu Urban Local Bodies Rules, 2023 (profession tax)",
    "Half-yearly profession tax on salaries, deducted by the employer and paid to the corporation or municipality where the establishment is.",
    "Forms 14 and 15", "Half-yearly", "By 30 September and 31 March", "Tamil Nadu Urban Local Bodies Rules, 2023 (rules 277 and 278)"),
  docs: [builtin("tn", TN, "pt-return", "Half-yearly", "By 30 September and 31 March")],
};

const KA = "Karnataka";
const KARNATAKA: SeedAct[] = [
  clra("ka", KA, "Contract Labour (Regulation and Abolition) (Karnataka) Rules, 1974"),
  minimumWages("ka", KA, "Karnataka Minimum Wages Rules, 1958", {
    combined: { code: "ka-form-t", formNo: "Form T", title: "Combined muster roll-cum-register of wages", ruleRef: "Rule 24(9-B), Karnataka Shops and Commercial Establishments Rules, 1963", frequency: "Monthly",
      due: "Each wage period (replaces the separate muster roll and wage register)", kind: "template",
      template: tpl(["empCode", "name", "father", "gender", "designation", "doj", "rate", "worked", "weeklyOffs", "holidays", "leave", "lop", "otHours", "basic", "da", "hra", "otherAllowances", "otWages", "gross", "epf", "esi", "pt", "lwf", "advance", "fine", "damage", "totalDeductions", "netPay", "paymentDate", "signature"]) },
  }),
  paymentOfWages("ka", KA, "Karnataka Payment of Wages Rules, 1963"),
  epf("ka", KA), esi("ka", KA), bonus("ka", KA),
  gratuity("ka", KA, "Karnataka Payment of Gratuity Rules, 1973"),
  maternity("ka", KA, "Karnataka Maternity Benefit Rules, 1966"),
  equalRemuneration("ka", KA),
  shops("ka", KA, "Karnataka Shops and Commercial Establishments Act, 1961 and Rules, 1963",
    "Registration of the establishment, hours of work, weekly holiday, leave with wages, and the combined register of wages (Form T).",
    [builtin("ka", KA, "appointment-letter", "On joining", "When the employee joins", "Appointment order")], "Karnataka Shops and Commercial Establishments Rules, 1963"),
  holidaysAct("ka", KA, "Karnataka Industrial Establishments (National and Festival Holidays) Act, 1963",
    "Ten paid holidays a year: Republic Day, May Day, Independence Day, Gandhi Jayanti, Karnataka Rajyotsava and five festival holidays.", "Karnataka Industrial Establishments (National and Festival Holidays) Rules, 1964"),
  welfareFund("ka", KA, "Karnataka Labour Welfare Fund Act, 1965", "Yearly contribution (employee Rs 50, employer Rs 100) for December, paid to the Karnataka Labour Welfare Board.",
    "Establishments with 50 or more employees in Karnataka.", builtin("ka", KA, "lwf-form-d", "Yearly", "By 15 January for the year ending 31 December", "Form D"), "Karnataka Labour Welfare Fund Rules, 1968"),
  professionTax("ka", KA, "Karnataka Tax on Professions, Trades, Callings and Employments Act, 1976", "Monthly professional tax deducted from salaries of Rs 25,000 and above (Rs 200; Rs 300 in February).",
    "Form 5", "Monthly", "By the 20th of the next month", "Karnataka Tax on Professions, Trades, Callings and Employments Rules, 1976"),
];

const KL = "Kerala";
const KERALA: SeedAct[] = [
  clra("kl", KL, "Kerala Contract Labour (Regulation and Abolition) Rules, 1974"),
  minimumWages("kl", KL, "Kerala Minimum Wages Rules, 1958"),
  paymentOfWages("kl", KL, "Kerala Payment of Wages Rules"),
  epf("kl", KL), esi("kl", KL), bonus("kl", KL),
  gratuity("kl", KL, "Kerala Payment of Gratuity Rules, 1973"),
  maternity("kl", KL, "Kerala Maternity Benefit Rules, 1967"),
  equalRemuneration("kl", KL),
  shops("kl", KL, "Kerala Shops and Commercial Establishments Act, 1960 and Rules, 1961",
    "Registration of the establishment, hours of work, weekly holiday, leave, and the register of employment and wages.",
    [
      { code: "kl-se-register", formNo: "Form F", title: "Register of employment and wages", ruleRef: "Kerala Shops and Commercial Establishments Rules, 1961", frequency: "Monthly", due: "Keep up to date", kind: "template",
        template: tpl(["empCode", "name", "designation", "doj", "worked", "weeklyOffs", "holidays", "leave", "otHours", "gross", "totalDeductions", "netPay", "paymentDate", "signature"]) },
      builtin("kl", KL, "appointment-letter", "On joining", "When the employee joins", "Appointment order"),
    ], "Kerala Shops and Commercial Establishments Rules, 1961"),
  holidaysAct("kl", KL, "Kerala Industrial Establishments (National and Festival Holidays) Act, 1958",
    "Paid national holidays (Republic Day, May Day, Independence Day, Gandhi Jayanti) and festival holidays fixed with the workers.", "Kerala Industrial Establishments (National and Festival Holidays) Rules, 1959"),
  welfareFund("kl", KL, "Kerala Shops and Commercial Establishments Workers' Welfare Fund Act, 2006", "Monthly contribution of the employee and the employer to the Kerala Shops and Commercial Establishments Workers' Welfare Fund Board.",
    "Shops and commercial establishments in Kerala.",
    { code: "kl-lwf-remittance", formNo: "Monthly remittance", title: "Welfare fund contribution remittance", frequency: "Monthly", due: "By the 5th of the next month", kind: "reference",
      howTo: "Pay the employee and employer contributions on the Welfare Fund Board's portal; the deductions are in the payroll (LWF column)." }, "Kerala Shops and Commercial Establishments Workers' Welfare Fund Scheme, 2007"),
  professionTax("kl", KL, "Kerala Municipality / Panchayat Raj (Profession Tax) Rules", "Half-yearly profession tax on salaries, paid to the municipality or panchayat.",
    "Half-yearly return", "Half-yearly", "By 31 August and 28 February", "Kerala Municipality (Profession Tax) Rules, 1996"),
];

const AP = "Andhra Pradesh";
const ANDHRA: SeedAct[] = [
  clra("ap", AP, "Andhra Pradesh Contract Labour (Regulation and Abolition) Rules, 1971"),
  minimumWages("ap", AP, "Andhra Pradesh Minimum Wages Rules, 1960"),
  paymentOfWages("ap", AP, "Andhra Pradesh Payment of Wages Rules"),
  epf("ap", AP), esi("ap", AP), bonus("ap", AP),
  gratuity("ap", AP, "Andhra Pradesh Payment of Gratuity Rules, 1972"),
  maternity("ap", AP, "Andhra Pradesh Maternity Benefit Rules, 1966"),
  equalRemuneration("ap", AP),
  shops("ap", AP, "Andhra Pradesh Shops and Establishments Act, 1988 and Rules, 1990",
    "Registration of the establishment, hours of work, weekly holiday, leave, and the register of employment.",
    [
      { code: "ap-se-employment", formNo: "Register of employment", title: "Register of employment", ruleRef: "Andhra Pradesh Shops and Establishments Rules, 1990", frequency: "Monthly", due: "Keep up to date", kind: "template",
        template: tpl(EMPLOYMENT_COLS, { totals: false }) },
      builtin("ap", AP, "appointment-letter", "On joining", "When the employee joins", "Appointment order"),
    ], "Andhra Pradesh Shops and Establishments Rules, 1990"),
  holidaysAct("ap", AP, "Andhra Pradesh Factories and Establishments (National, Festival and Other Holidays) Act, 1974",
    "Paid national holidays (Republic Day, May Day, Independence Day, Gandhi Jayanti) and festival holidays.", "Andhra Pradesh Factories and Establishments (National, Festival and Other Holidays) Rules, 1974"),
  welfareFund("ap", AP, "Andhra Pradesh Labour Welfare Fund Act, 1987", "Yearly contribution (employee Rs 30, employer Rs 70) for December, paid to the Andhra Pradesh Labour Welfare Board.",
    "Factories, shops and establishments employing workers in Andhra Pradesh.", builtin("ap", AP, "lwf-form-d", "Yearly", "By 31 January for the year ending 31 December", "Form F"), "Andhra Pradesh Labour Welfare Fund Rules, 1988"),
  professionTax("ap", AP, "Andhra Pradesh Tax on Professions, Trades, Callings and Employments Act, 1987", "Monthly professional tax deducted from salaries above Rs 15,000.",
    "Form V", "Monthly", "By the 10th of the next month", "Andhra Pradesh Tax on Professions, Trades, Callings and Employments Rules, 1987"),
];

const TS = "Telangana";
const TELANGANA: SeedAct[] = [
  clra("ts", TS, "Telangana Contract Labour (Regulation and Abolition) Rules, 1971"),
  minimumWages("ts", TS, "Telangana Minimum Wages Rules, 1960"),
  paymentOfWages("ts", TS, "Telangana Payment of Wages Rules"),
  epf("ts", TS), esi("ts", TS), bonus("ts", TS),
  gratuity("ts", TS, "Telangana Payment of Gratuity Rules, 1972"),
  maternity("ts", TS, "Telangana Maternity Benefit Rules, 1966"),
  equalRemuneration("ts", TS),
  shops("ts", TS, "Telangana Shops and Establishments Act, 1988 and Rules, 1990",
    "Registration of the establishment, hours of work, weekly holiday, leave, and the register of employment.",
    [
      { code: "ts-se-employment", formNo: "Register of employment", title: "Register of employment", ruleRef: "Telangana Shops and Establishments Rules, 1990", frequency: "Monthly", due: "Keep up to date", kind: "template",
        template: tpl(EMPLOYMENT_COLS, { totals: false }) },
      builtin("ts", TS, "appointment-letter", "On joining", "When the employee joins", "Appointment order"),
    ], "Telangana Shops and Establishments Rules, 1990"),
  holidaysAct("ts", TS, "Telangana Factories and Establishments (National, Festival and Other Holidays) Act, 1974",
    "Paid national holidays (Republic Day, May Day, Independence Day, Gandhi Jayanti) and festival holidays.", "Telangana Factories and Establishments (National, Festival and Other Holidays) Rules, 1974"),
  welfareFund("ts", TS, "Telangana Labour Welfare Fund Act, 1987", "Yearly contribution for December, paid to the Telangana Labour Welfare Board.",
    "Factories, shops and establishments employing workers in Telangana.", builtin("ts", TS, "lwf-form-d", "Yearly", "By 31 January for the year ending 31 December", "Form F"), "Telangana Labour Welfare Fund Rules, 1988"),
  professionTax("ts", TS, "Telangana Tax on Professions, Trades, Callings and Employments Act, 1987", "Monthly professional tax deducted from salaries above Rs 15,000.",
    "Form V", "Monthly", "By the 10th of the next month", "Telangana Tax on Professions, Trades, Callings and Employments Rules, 1987"),
];

const PY = "Puducherry";
const PUDUCHERRY: SeedAct[] = [
  clra("py", PY, "Contract Labour (Regulation and Abolition) (Puducherry) Rules"),
  minimumWages("py", PY, "Puducherry Minimum Wages Rules"),
  paymentOfWages("py", PY, "Puducherry Payment of Wages Rules"),
  epf("py", PY), esi("py", PY), bonus("py", PY),
  gratuity("py", PY, "Puducherry Payment of Gratuity Rules"),
  maternity("py", PY, "Puducherry Maternity Benefit Rules"),
  equalRemuneration("py", PY),
  shops("py", PY, "Puducherry Shops and Establishments Act, 1964 and Rules, 1964",
    "Registration of the establishment, hours of work, weekly holiday, leave, and the integrated register of employment.",
    [
      { code: "py-se-employment", formNo: "Register of employment", title: "Register of employment", ruleRef: "Puducherry Shops and Establishments Rules, 1964", frequency: "Monthly", due: "Keep up to date", kind: "template",
        template: tpl(EMPLOYMENT_COLS, { totals: false }) },
      builtin("py", PY, "appointment-letter", "On joining", "When the employee joins", "Appointment order"),
    ], "Puducherry Shops and Establishments Rules, 1964"),
  holidaysAct("py", PY, "Puducherry Industrial Establishments (National and Festival Holidays) Act, 1964",
    "Paid national holidays (Republic Day, May Day, Independence Day, Gandhi Jayanti) and festival holidays.", "Puducherry Industrial Establishments (National and Festival Holidays) Rules"),
  professionTax("py", PY, "Puducherry Municipalities Act, 1973 (profession tax)", "Half-yearly profession tax on salaries, paid to the municipality or commune panchayat.",
    "Half-yearly return", "Half-yearly", "Within 30 days of the start of each half-year", "Puducherry Municipalities Act, 1973"),
];

/** Sites in any other state: the central acts with the central rules. */
const CENTRAL_SET: SeedAct[] = [
  clra("c", CENTRAL, "Contract Labour (Regulation and Abolition) Central Rules, 1971"),
  minimumWages("c", CENTRAL, "Minimum Wages (Central) Rules, 1950"),
  paymentOfWages("c", CENTRAL, "Payment of Wages (Procedure) Rules"),
  epf("c", CENTRAL), esi("c", CENTRAL), bonus("c", CENTRAL),
  gratuity("c", CENTRAL, "Payment of Gratuity (Central) Rules, 1972"),
  maternity("c", CENTRAL, "Maternity Benefit (Mines and Circus) Rules / state rules"),
  equalRemuneration("c", CENTRAL),
];

/** The four Labour Codes: loaded switched off. */
const LABOUR_CODES: SeedAct[] = [
  {
    code: "lc-wages", name: "Code on Wages, 2019 and Code on Wages (Central) Rules, 2026", shortName: "Code on Wages", stateName: CENTRAL, level: `${LABOUR_CODE_LEVEL} (in force 21 Nov 2025)`,
    covers: "Replaces the Minimum Wages, Payment of Wages, Payment of Bonus and Equal Remuneration Acts: one employee register, one register of wages, overtime, advances, fines and deductions, one attendance register and wage slips.",
    appliesTo: "Every establishment. Switch it on when your state notifies its own rules under the Code; until then the old Acts' registers apply.",
    source: "Code on Wages (Central) Rules, 2026, G.S.R. 343(E) of 8 May 2026, rule 51",
    docs: [
      { code: "lc-wages-form-i", formNo: "Form I", title: "Employee register", ruleRef: "Rule 51(1)", frequency: "Monthly", due: "Keep up to date", kind: "template",
        template: tpl(["empCode", "name", "father", "gender", "dob", "address", "designation", "doj", "uan", "esiNo", "account", "doe"], { totals: false }) },
      { code: "lc-wages-form-iv", formNo: "Form IV", title: "Register of wages, overtime, advances, fines and deductions", ruleRef: "Rule 51(1)", frequency: "Monthly", due: "Each wage period", kind: "template",
        template: tpl(["empCode", "name", "designation", "rate", "worked", "otHours", "basic", "da", "hra", "otherAllowances", "otWages", "gross", "epf", "esi", "pt", "advance", "fine", "damage", "totalDeductions", "netPay", "paymentDate", "signature"]) },
      { code: "lc-wages-form-ix", formNo: "Form IX", title: "Attendance register-cum-muster roll", ruleRef: "Rule 51(1)", frequency: "Monthly", due: "Daily at the work site", kind: "template",
        template: tpl(MUSTER_COLS, { totals: false }) },
      builtin("lc", CENTRAL, "wage-slips", "Monthly", "At least a day before wages are paid", "Form V"),
    ],
  },
  {
    code: "lc-ss", name: "Code on Social Security, 2020", shortName: "Social Security Code", stateName: CENTRAL, level: `${LABOUR_CODE_LEVEL} (in force 21 Nov 2025)`,
    covers: "Replaces the EPF, ESI, Maternity Benefit, Gratuity and other social security Acts; contributions continue through the EPFO and ESIC portals.",
    appliesTo: "Establishments covered for provident fund, ESI, gratuity and maternity benefit.",
    source: "Code on Social Security (Central) Rules",
    docs: [
      { code: "lc-ss-contributions", formNo: "ECR / ESI return", title: "Monthly PF and ESI contributions", frequency: "Monthly", due: "By the 15th of the next month", kind: "reference",
        howTo: "Filed on the EPFO and ESIC portals with the PF ECR and ESI files under Registers and files." },
    ],
  },
  {
    code: "lc-osh", name: "Occupational Safety, Health and Working Conditions Code, 2020", shortName: "OSH Code", stateName: CENTRAL, level: `${LABOUR_CODE_LEVEL} (in force 21 Nov 2025)`,
    covers: "Replaces the Contract Labour, Factories and Shops-type working-condition laws: one registration, one licence for contractors and one annual return.",
    appliesTo: "Establishments with 10 or more workers; contractors with 50 or more contract workers need a licence.",
    source: "Occupational Safety, Health and Working Conditions (Central) Rules",
    docs: [
      { code: "lc-osh-registration", formNo: "Single registration", title: "Registration of the establishment", frequency: "Once", due: "Before employing workers", kind: "reference", howTo: "Apply on the Shram Suvidha / state portal; keep the certificate." },
      { code: "lc-osh-return", formNo: "Annual return", title: "Single annual return", frequency: "Yearly", due: "By 1 February for the previous year", kind: "reference", howTo: "Filed online on the Shram Suvidha / state portal." },
    ],
  },
  {
    code: "lc-ir", name: "Industrial Relations Code, 2020", shortName: "Industrial Relations Code", stateName: CENTRAL, level: `${LABOUR_CODE_LEVEL} (in force 21 Nov 2025)`,
    covers: "Replaces the Industrial Disputes, Trade Unions and Standing Orders Acts: standing orders, grievance redressal committees, lay-off and retrenchment.",
    appliesTo: "Standing orders: 300 or more workers. Grievance redressal committee: 20 or more workers.",
    source: "Industrial Relations (Central) Rules",
    docs: [
      { code: "lc-ir-standing-orders", formNo: "Standing orders", title: "Certified standing orders (or the model standing orders)", frequency: "Once", due: "Keep displayed", kind: "reference", howTo: "Keep the certified or model standing orders and display them at the workplace." },
      { code: "lc-ir-grievance", formNo: "Grievance committee", title: "Grievance redressal committee record", frequency: "On event", due: "Within 30 days of a grievance", kind: "reference", howTo: "Record the committee members and each grievance with its outcome." },
    ],
  },
];

/** Everything in the master, in the order it is shown. */
export const LIBRARY: SeedAct[] = [...TN_LIBRARY, TN_PT, ...KARNATAKA, ...KERALA, ...ANDHRA, ...TELANGANA, ...PUDUCHERRY, ...CENTRAL_SET, ...LABOUR_CODES];
