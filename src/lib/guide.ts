/**
 * The guide map: every step of one wage month, in order, with its due date and state.
 * Pure functions (no database) so the order, due dates and "missed step" rules are unit tested.
 *
 * States: done | next (the step to do now) | due (not yet late) | overdue | waiting (an earlier step is not done) | na
 */
import { filingsComplete } from "./filings";
import { isCompanyAdmin } from "./roles";
export type StepState = "done" | "next" | "due" | "overdue" | "waiting" | "na";

export interface StepDef {
  key: string;
  title: string;
  help: string;
  /** link to the screen where the step is done ({periods} and {ym} are filled in) */
  href: string;
  /** day of the month after the wage month by which it is due (0 = end of that month) */
  dueDay: number;
  /** done automatically from the month status, or marked by a download, or by hand */
  how: "auto" | "download" | "manual";
  /** only the owner can mark it */
  ownerOnly?: boolean;
  /** steps that must be done first */
  after: string[];
  /** skipped when the month has no such amount */
  needs?: "tds" | "pt" | "lwf" | "pf" | "esi";
  /** first wage month (yyyymm) that has this step: older months are not turned late by a new step */
  since?: number;
}

export const MONTH_STEPS: StepDef[] = [
  { key: "open", title: "Open the month for every site", help: "Monthly run: open the month. One line per active site.", href: "/monthly", dueDay: 1, how: "auto", after: [] },
  { key: "attendance", title: "Upload attendance", help: "One file for all sites with day totals per worker.", href: "/monthly", dueDay: 3, how: "auto", after: ["open"] },
  { key: "payroll", title: "Run payroll", help: "Check warnings (minimum wage, missing UAN or bank) before approving.", href: "/monthly", dueDay: 5, how: "auto", after: ["attendance"] },
  { key: "approve", title: "Approve the month", help: "Approving freezes the worker, site and company details printed on the registers.", href: "/monthly", dueDay: 6, how: "auto", after: ["payroll"] },
  { key: "bank-file", title: "Download the bank salary file and pay wages", help: "Wages are due by the 7th (10th for 1,000+ workers).", href: "/reports?periods={periods}", dueDay: 7, how: "download", after: ["approve"] },
  { key: "tds-paid", title: "Deposit TDS", help: "Income tax deducted from salaries is due by the 7th.", href: "/reports?periods={periods}", dueDay: 7, how: "manual", after: ["approve"], needs: "tds" },
  { key: "registers", title: "Generate registers and wage slips", help: "Wage register, muster roll, wage slips and the other forms (PDF or Excel).", href: "/reports?periods={periods}", dueDay: 10, how: "download", after: ["approve"] },
  { key: "pf-ecr", title: "Upload PF ECR and pay PF", help: "Download the ECR file, upload on the EPFO portal and pay the challan by the 15th.", href: "/reports?periods={periods}", dueDay: 15, how: "download", after: ["approve"], needs: "pf" },
  { key: "esi-file", title: "Upload ESI contributions and pay ESI", help: "Download the ESI Excel file, upload on the ESIC portal and pay by the 15th.", href: "/reports?periods={periods}", dueDay: 15, how: "download", after: ["approve"], needs: "esi" },
  { key: "pf-proof", title: "Keep the PF papers", help: "Upload the PF challan, the ECR copy and the payment confirmation from the EPFO portal.", href: "/filings?ym={ym}", dueDay: 18, how: "auto", after: ["approve"], needs: "pf", since: 202611 },
  { key: "esi-proof", title: "Keep the ESI papers", help: "Upload the ESI challan and the monthly contribution from the ESIC portal (the MC template too, if you keep it).", href: "/filings?ym={ym}", dueDay: 18, how: "auto", after: ["approve"], needs: "esi", since: 202611 },
  { key: "lwf-paid", title: "Pay labour welfare fund", help: "Only in the state's LWF months. Check the due date in your state's LWF rules.", href: "/compliance", dueDay: 15, how: "manual", after: ["approve"], needs: "lwf" },
  { key: "pt-paid", title: "Pay professional tax", help: "Monthly or half-yearly as per the state.", href: "/compliance", dueDay: 0, how: "manual", after: ["approve"], needs: "pt" },
  { key: "lock", title: "Lock the month", help: "No more changes once locked. Reopening needs a reason and is logged.", href: "/monthly", dueDay: 20, how: "auto", after: ["approve"] },
  { key: "owner-signoff", title: "Super Admin sign-off", help: "The Super Admin checks the month's totals and signs off.", href: "/guide?ym={ym}", dueDay: 20, how: "manual", ownerOnly: true, after: ["lock", "registers", "bank-file"] },
  { key: "auditor", title: "Submit to the auditor / client", help: "Send the register pack (ZIP) and the CLM export to the auditor or principal employer.", href: "/reports?periods={periods}", dueDay: 25, how: "manual", after: ["owner-signoff"] },
];

export interface MonthFacts {
  year: number; month: number;
  /** today, yyyy-mm-dd */
  today: string;
  activeSites: number;
  periods: { status: string; hasAttendance: boolean }[];
  /** task key -> done at (ISO) and by whom */
  tasks: Record<string, { at: string; by?: string | null; note?: string | null }>;
  totals: { tds: number; pt: number; lwf: number; pf: number; esi: number };
  /** kinds of PF and ESI papers uploaded for the month */
  filings?: string[];
}

export interface StepView extends StepDef {
  state: StepState;
  due: string;
  doneAt?: string;
  doneBy?: string | null;
  note?: string | null;
  /** a later step was done while this one was not */
  missed?: boolean;
}

const ORDER = ["Open", "Attendance Validated", "Payroll Processed", "Approved", "Locked"];
const atLeast = (status: string, min: string) => ORDER.indexOf(status) >= ORDER.indexOf(min);

/** Due date of a step for a wage month: dueDay of the next month (0 = last day of the next month). */
export function dueDate(year: number, month: number, dueDay: number) {
  const ny = month === 12 ? year + 1 : year, nm = month === 12 ? 1 : month + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  const d = dueDay === 0 ? last : Math.min(dueDay, last);
  return `${ny}-${String(nm).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function autoDone(key: string, f: MonthFacts): boolean | undefined {
  const ps = f.periods;
  if (!ps.length) return false;
  switch (key) {
    case "open": return ps.length >= f.activeSites;
    case "attendance": return ps.every((p) => p.hasAttendance || atLeast(p.status, "Attendance Validated"));
    case "payroll": return ps.every((p) => atLeast(p.status, "Payroll Processed"));
    case "approve": return ps.every((p) => atLeast(p.status, "Approved"));
    case "pf-proof": return filingsComplete("PF", f.filings ?? []);
    case "esi-proof": return filingsComplete("ESI", f.filings ?? []);
    case "lock": return ps.every((p) => p.status === "Locked");
  }
  return undefined;
}

export function monthGuide(f: MonthFacts): StepView[] {
  const done = new Map<string, boolean>();
  const views: StepView[] = MONTH_STEPS.map((s) => {
    const due = dueDate(f.year, f.month, s.dueDay);
    if (s.since && f.year * 100 + f.month < s.since) {
      done.set(s.key, true);
      return { ...s, due, state: "na" as StepState };
    }
    if (s.needs && f.periods.length && atLeast(minStatus(f), "Payroll Processed") && !(f.totals[s.needs] > 0)) {
      done.set(s.key, true);
      return { ...s, due, state: "na" as StepState };
    }
    const t = f.tasks[s.key];
    const isDone = s.how === "auto" ? !!autoDone(s.key, f) : !!t;
    done.set(s.key, isDone);
    return { ...s, due, state: (isDone ? "done" : "due") as StepState, doneAt: t?.at, doneBy: t?.by, note: t?.note };
  });
  let nextGiven = false;
  for (const v of views) {
    if (v.state === "done" || v.state === "na") continue;
    const blocked = v.after.some((k) => !done.get(k));
    if (blocked) v.state = "waiting";
    else if (f.today > v.due) v.state = "overdue";
    if (!blocked && !nextGiven) { nextGiven = true; if (v.state !== "overdue") v.state = "next"; }
  }
  // missed: not done while a later step that depends on it (directly or not) is done
  const doneLater = (i: number) => views.slice(i + 1).some((x) => x.state === "done" && x.how !== "auto" && dependsOn(x.key, views[i].key));
  views.forEach((v, i) => { if (v.state !== "done" && v.state !== "na" && doneLater(i)) v.missed = true; });
  return views;
}

function minStatus(f: MonthFacts) {
  return f.periods.reduce((m, p) => (ORDER.indexOf(p.status) < ORDER.indexOf(m) ? p.status : m), "Locked");
}

function dependsOn(key: string, on: string, seen = new Set<string>()): boolean {
  const s = MONTH_STEPS.find((x) => x.key === key);
  if (!s || seen.has(key)) return false;
  seen.add(key);
  return s.after.includes(on) || s.after.some((a) => dependsOn(a, on, seen));
}

/** The first step to do, the overdue steps and the missed steps of a month. */
export function summary(views: StepView[]) {
  const applicable = views.filter((v) => v.state !== "na");
  return {
    next: views.find((v) => v.state === "next" || v.state === "overdue") ?? null,
    overdue: views.filter((v) => v.state === "overdue"),
    missed: views.filter((v) => v.missed),
    done: applicable.filter((v) => v.state === "done").length,
    total: applicable.length,
  };
}

/** Can this user mark this step by hand? */
export function canMark(step: StepDef, role: string) {
  if (step.how === "auto") return false;
  if (step.ownerOnly) return isCompanyAdmin(role);
  return isCompanyAdmin(role) || role === "division";
}

// ---------------------------------------------------------------- setup wizard
export interface SetupFacts {
  company: { name: boolean; address: boolean; pf: boolean; esi: boolean; signatory: boolean; logo: boolean; pan: boolean; gstin: boolean };
  clients: number; sites: number; siteStatesWithoutRules: string[]; siteStatesWithoutMinWage: string[];
  employees: number; placements: number; bankLayouts: number; periods: number;
  skipped: string[];
  /** documents switched off for single sites */
  siteChoices?: number;
  salaryTemplates?: number;
}

export interface SetupStep { key: string; title: string; help: string; href: string; done: boolean; optional?: boolean; skipped?: boolean; detail?: string }

export function setupSteps(f: SetupFacts): SetupStep[] {
  const steps: SetupStep[] = [
    { key: "company", title: "Company details", help: "Name, address, authorised signatory, PF and ESI codes. Printed on every register.", href: "/settings/company?_return=/setup",
      done: f.company.name && f.company.address && f.company.signatory && (f.company.pf || f.company.esi) },
    { key: "letterhead", title: "Letterhead: logo, PAN and GSTIN", help: "Upload your logo and add PAN, GSTIN, PT and LWF numbers.", href: "/settings/company?_return=/setup",
      done: f.company.logo && f.company.pan && f.company.gstin, optional: true },
    { key: "clients", title: "Add your first client", help: "The principal employer you supply workers to.", href: "/r/clients/new?_return=/setup", done: f.clients > 0 },
    { key: "sites", title: "Add the client's sites", help: "Each site with its state, zone, schedule of employment and weekly off day.", href: "/r/sites/new?_return=/setup", done: f.sites > 0 },
    { key: "rules", title: "Check rules and minimum wages for your states", help: "PF, ESI, PT, LWF and minimum wages come from the central masters. Add any minimum wage rows that are missing.", href: "/r/minimum-wages",
      done: f.sites > 0 && !f.siteStatesWithoutRules.length && !f.siteStatesWithoutMinWage.length,
      detail: [f.siteStatesWithoutRules.length ? `No PF/ESI rule for: ${f.siteStatesWithoutRules.join(", ")}` : "", f.siteStatesWithoutMinWage.length ? `No minimum wage for: ${f.siteStatesWithoutMinWage.join(", ")}` : ""].filter(Boolean).join(". ") },
    { key: "acts", title: "Choose acts and documents per site", help: "Every site starts with all the acts of its state. Open a site to switch off what does not apply there. Skip this if everything applies.", href: "/statutory?step=setup", done: (f.siteChoices ?? 0) > 0, optional: true },
    { key: "salary-templates", title: "Salary template from the CTC", help: "Switch on the components your salaries have. Then typing a CTC on a worker fills in the whole breakup.", href: "/r/salary-templates/new", done: (f.salaryTemplates ?? 0) > 0, optional: true },
    { key: "employees", title: "Add employees", help: "Type them in, import a CSV, or use the joining form.", href: "/joining", done: f.employees > 0 },
    { key: "placements", title: "Place workers at sites", help: "Designation, skill and salary per site. The minimum wage is checked automatically.", href: "/r/placements/new?_return=/setup", done: f.placements > 0 },
    { key: "bank", title: "Bank salary file", help: "Upload your bank's own Excel template, or set the column order of its CSV file.", href: "/settings/bank-templates", done: f.bankLayouts > 0, optional: true },
    { key: "first-month", title: "Open your first month", help: "Then follow the guide map for the monthly run.", href: "/monthly", done: f.periods > 0 },
  ];
  return steps.map((s) => ({ ...s, skipped: !s.done && f.skipped.includes(s.key) }));
}

export function setupProgress(steps: SetupStep[]) {
  const required = steps.filter((s) => !s.optional);
  const left = steps.filter((s) => !s.done && !s.skipped);
  return { done: steps.filter((s) => s.done).length, total: steps.length, requiredLeft: required.filter((s) => !s.done && !s.skipped).length, next: left[0] ?? null };
}
