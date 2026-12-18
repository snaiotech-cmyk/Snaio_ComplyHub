/**
 * Plans and features (pure: no database).
 *
 * One application, many plans. The Developer Admin keeps the plan catalogue (Basic, Standard, Professional,
 * Enterprise and any custom plan with its own code and name) and can switch single features on or off,
 * or change limits, for one company. What a company can use = its plan's features + features switched on
 * for it - features switched off for it.
 *
 * "planned" features are on the roadmap: they can already be put in a plan or switched on, so plans match
 * what is sold, but they do nothing until they are built.
 */

export type FeatureStatus = "live" | "planned";
export interface Feature { key: string; label: string; group: string; status: FeatureStatus; help?: string }

export const FEATURES: Feature[] = [
  // Documents
  { key: "quick", label: "Quick Generate (one sheet to documents)", group: "Documents", status: "live" },
  { key: "pdf", label: "PDF documents", group: "Documents", status: "live" },
  { key: "excel", label: "Excel downloads and ZIP packs of Excel files", group: "Documents", status: "live" },
  { key: "registers", label: "Registers and wage slips from payroll", group: "Documents", status: "live" },
  { key: "returns", label: "Half-yearly and yearly returns (XXIV, Bonus C/D, ER Form D, LWF Form D)", group: "Documents", status: "live" },
  { key: "clm", label: "CLM export file", group: "Documents", status: "live" },
  // Payroll
  { key: "masters", label: "Employee database and masters (clients, sites, wages, rules)", group: "Payroll", status: "live" },
  { key: "payroll", label: "Monthly run: attendance upload, payroll, approve, lock, guide map", group: "Payroll", status: "live" },
  { key: "payroll-import", label: "Monthly payroll figures upload (payroll run outside ComplyHub; documents made from the figures)", group: "Payroll", status: "live" },
  { key: "statutory-files", label: "Bank file, PF ECR and ESI file", group: "Payroll", status: "live" },
  { key: "joining", label: "Joining workflow with document checklist", group: "Payroll", status: "live" },
  { key: "hr-modules", label: "HR Management: placements, departments, designations, letter templates, leave, recruitment to employee", group: "Payroll", status: "live" },
  { key: "exits", label: "Exits, full and final, salary revision", group: "Payroll", status: "live" },
  { key: "audit-log", label: "Activity log", group: "Payroll", status: "live" },
  // Multi-site
  { key: "site-access", label: "Site HR logins limited to their own sites", group: "Multi-site", status: "live" },
  { key: "divisions", label: "Divisions with division managers over a group of sites", group: "Multi-site", status: "live" },
  { key: "daily-attendance", label: "Daily attendance entry by site HRs, added up into the month", group: "Multi-site", status: "live" },
  { key: "shifts", label: "Shift masters and rosters", group: "Multi-site", status: "planned" },
  { key: "approvals", label: "Maker-checker approvals (site HR enters, manager approves)", group: "Multi-site", status: "live" },
  { key: "biometric", label: "Biometric device connection", group: "Multi-site", status: "planned" },
  { key: "report-builder", label: "Custom report builder", group: "Multi-site", status: "live" },
  { key: "whatsapp", label: "Payslips and alerts on WhatsApp", group: "Multi-site", status: "planned" },
  // Help
  { key: "assistant", label: "Assistant chat: next steps, how-tos and bug reports (answers follow the plan)", group: "Help", status: "live" },
  // Enterprise (roadmap)
  { key: "employee-portal", label: "Employee portal: profile, payslips, leave, tax declarations", group: "Employee self-service", status: "live" },
  { key: "mobile-checkin", label: "Check-in and check-out on the phone (with location)", group: "Employee self-service", status: "live" },
  { key: "auditor-portal", label: "Read-only portal for auditors and principal employers", group: "Employee self-service", status: "planned" },
  { key: "sso", label: "Sign in with Google or Microsoft", group: "Employee self-service", status: "planned" },
  { key: "api", label: "API for other software", group: "Employee self-service", status: "planned" },
];

export const FEATURE_KEYS = new Set(FEATURES.map((f) => f.key));
export const featureLabel = (key: string) => FEATURES.find((f) => f.key === key)?.label ?? key;

export type PriceUnit = "licence" | "sites" | "employees";
export const PRICE_UNITS: { value: PriceUnit; label: string }[] = [
  { value: "licence", label: "One licence per company" },
  { value: "sites", label: "Number of sites (site portals)" },
  { value: "employees", label: "Number of employees" },
];
export interface PriceBand { from: number; to: number | null; monthly: number; yearly: number }

/**
 * What a licence allows. Logins are counted by kind: Super Admin logins,
 * Site HR logins and Division Manager logins.
 */
export interface Limits { users?: number | null; siteHrs?: number | null; divisionManagers?: number | null; sites?: number | null; employees?: number | null }
export type LimitKey = keyof Limits;
export const LIMIT_KEYS: LimitKey[] = ["users", "siteHrs", "divisionManagers", "sites", "employees"];
export const LIMIT_LABELS: Record<LimitKey, string> = {
  users: "Super Admin logins", siteHrs: "Site HR logins", divisionManagers: "Division Manager logins", sites: "Sites", employees: "Active employees",
};
/** The same, for sentences ("allows 3 Site HR logins"). */
export const LIMIT_WORDS: Record<LimitKey, string> = { users: "Super Admin logins", siteHrs: "Site HR logins", divisionManagers: "Division Manager logins", sites: "sites", employees: "active employees" };
export const NO_LIMITS: Required<Limits> = { users: null, siteHrs: null, divisionManagers: null, sites: null, employees: null };
/** The limit a new login of this role counts against. */
export const limitForRole = (role: string): LimitKey => (role === "sitehr" ? "siteHrs" : role === "division" ? "divisionManagers" : "users");
/** Portal logins of employees count against active employees (each belongs to one), not against Super Admin logins. */
export const countsAsLogin = (role: string) => role !== "employee";

/** Employees are sold in bands of 10 (1–10, 11–20 …); everything else one at a time. */
export const EMPLOYEE_BAND = 10;
export const unitSize = (k: LimitKey) => (k === "employees" ? EMPLOYEE_BAND : 1);
export const ADDON_LABELS: Record<LimitKey, string> = {
  users: "Extra Super Admin login", siteHrs: "Extra Site HR login", divisionManagers: "Extra Division Manager login", sites: "Extra site", employees: `Extra ${EMPLOYEE_BAND} employees (one band)`,
};
export interface UnitPrice { monthly: number; yearly: number }
/** Add-ons sold with a plan and the price of one (employees: one band of 10). A missing key = not sold with this plan. */
export type AddonPrices = Partial<Record<LimitKey, UnitPrice>>;
/** Extra units: logins, sites, employees (employees as a number of employees, a whole number of bands). */
export type Units = Partial<Record<LimitKey, number>>;

/** A ready-made bundle of add-ons (for example 5 sites + 50 employees) sold at a discount. */
export interface AddonPackage { code: string; name: string; description: string; items: Units; discountPct: number; plans: string[]; active: boolean }
export interface PackageRef { code: string; count: number }

export interface PlanDef {
  code: string;
  name: string;
  description: string;
  features: string[];
  limits: Limits;
  priceUnit: PriceUnit;
  priceBands: PriceBand[];
  addonPrices?: AddonPrices;
}

/** Basic: upload one sheet (Quick Generate), download every document (PDF and Excel). Nothing else is kept. */
const BASIC = ["quick", "pdf", "excel"];
/** Every plan that keeps data makes its documents from it (no Quick Generate). */
const KEPT = ["pdf", "excel", "registers", "returns", "clm", "masters", "payroll", "statutory-files", "audit-log", "assistant"];
/** Standard: one site, the employee master (with salary), and payroll either run here or its figures uploaded. */
const STANDARD = [...KEPT, "payroll-import"];
/** Professional: every HR, payroll and statutory module as a process, run by the Site HRs. */
const PROFESSIONAL = [...KEPT, "hr-modules", "joining", "exits", "site-access", "daily-attendance", "shifts", "approvals", "biometric", "report-builder", "whatsapp"];
const ENTERPRISE = [...PROFESSIONAL, "divisions", "employee-portal", "mobile-checkin", "auditor-portal", "sso", "api"];
const one = [{ from: 1, to: null, monthly: 0, yearly: 0 }];
const zero = { monthly: 0, yearly: 0 };

/**
 * Built-in plans, per licence. A company can buy more than one licence (limits multiply) and add-ons.
 * Prices are 0 until the Developer Admin sets them on the Plans screen.
 */
export const SYSTEM_PLANS: PlanDef[] = [
  { code: "basic", name: "Basic", description: "Upload one sheet and download every compliance document as PDF or Excel. Nothing else is kept.", features: BASIC,
    limits: { users: 1, siteHrs: 0, divisionManagers: 0 }, priceUnit: "licence", priceBands: one, addonPrices: {} },
  { code: "standard", name: "Standard", description: "One Super Admin login and one site: the employee master with salaries, payroll run here (attendance and LOP in, payroll out) or the figures uploaded from your own payroll, and every compliance document.", features: STANDARD,
    limits: { users: 1, siteHrs: 0, divisionManagers: 0, sites: 1 }, priceUnit: "licence", priceBands: one, addonPrices: {} },
  { code: "professional", name: "Professional", description: "Every HR, payroll and statutory module for up to 3 sites, each run by its own Site HR: bulk imports, attendance uploads by day, week or month, payroll and documents.", features: PROFESSIONAL,
    limits: { users: 1, siteHrs: 3, divisionManagers: 0, sites: 3 }, priceUnit: "licence", priceBands: one, addonPrices: { users: zero, siteHrs: zero, sites: zero } },
  { code: "enterprise", name: "Enterprise", description: "1 Super Admin, 3 Division Managers, 10 Site HRs and 10 sites, with up to 50 employees on their own portal and check-in.", features: ENTERPRISE,
    limits: { users: 1, siteHrs: 10, divisionManagers: 3, sites: 10, employees: 50 }, priceUnit: "licence", priceBands: one,
    addonPrices: { users: zero, siteHrs: zero, divisionManagers: zero, sites: zero, employees: zero } },
];

/** Built-in package: editable by the Developer Admin. */
export const SYSTEM_PACKAGES: AddonPackage[] = [
  { code: "growth-5-50", name: "Growth pack: 5 sites + 50 employees", description: "5 extra sites and 50 extra employees at 10% off the add-on prices.", items: { sites: 5, employees: 50 }, discountPct: 10, plans: ["enterprise"], active: true },
];

/** A company's plan settings, as stored on the tenant. */
export interface TenantPlan {
  planCode: string;
  billingCycle: "monthly" | "yearly";
  /** Licences bought (licence plans), or sites / employees bought (banded plans). */
  quantity: number;
  featuresOn: string[];
  featuresOff: string[];
  limitsOverride: Limits;
  addons?: Units;
  packages?: PackageRef[];
}

/** Extra units from single add-ons and packages. */
export function extraUnits(t: Pick<TenantPlan, "addons" | "packages">, pkgs: AddonPackage[]): Record<LimitKey, number> {
  const out = { users: 0, siteHrs: 0, divisionManagers: 0, sites: 0, employees: 0 };
  for (const k of LIMIT_KEYS) out[k] += Math.max(0, t.addons?.[k] ?? 0);
  for (const r of t.packages ?? []) {
    const p = pkgs.find((x) => x.code === r.code);
    if (p) for (const k of LIMIT_KEYS) out[k] += (p.items[k] ?? 0) * Math.max(0, r.count);
  }
  return out;
}

/** List price of one package: its add-ons at the plan's prices (null when the plan does not sell one of them). */
export function packageListPrice(p: Pick<AddonPackage, "items">, plan: Pick<PlanDef, "addonPrices">, cycle: "monthly" | "yearly"): number | null {
  let sum = 0;
  for (const k of LIMIT_KEYS) {
    const n = p.items[k] ?? 0;
    if (!n) continue;
    const price = plan.addonPrices?.[k];
    if (!price) return null;
    sum += (n / unitSize(k)) * price[cycle];
  }
  return sum;
}
export const packageNetPrice = (list: number, discountPct: number) => Math.round(list * (1 - discountPct / 100));

/** Why a package cannot be sold with a plan, or null. */
export function packageProblem(p: AddonPackage, plan: Pick<PlanDef, "code" | "addonPrices">): string | null {
  if (!p.active) return `${p.name} is no longer sold.`;
  if (p.plans.length && !p.plans.includes(plan.code)) return `${p.name} is not sold with this plan.`;
  for (const k of LIMIT_KEYS) if ((p.items[k] ?? 0) > 0 && !plan.addonPrices?.[k]) return `${p.name} has ${ADDON_LABELS[k].toLowerCase()}, which this plan does not sell.`;
  return null;
}

export interface QuoteLine { label: string; qty: number; unit: number | null; amount: number | null }

/** The price of one billing cycle, line by line: licences, single add-ons, packages (after their discount). */
export function quote(plan: PlanDef, t: Pick<TenantPlan, "billingCycle" | "quantity" | "addons" | "packages">, pkgs: AddonPackage[]): { lines: QuoteLine[]; total: number | null } {
  const cycle = t.billingCycle;
  const lines: QuoteLine[] = [];
  const base = priceFor(plan, cycle, t.quantity);
  if (plan.priceUnit === "licence") {
    const q = Math.max(1, t.quantity || 1);
    lines.push({ label: `${plan.name} licence`, qty: q, unit: base.amount, amount: base.amount == null ? null : base.amount * q });
  } else {
    lines.push({ label: `${plan.name} (${base.quantity} ${plan.priceUnit})`, qty: 1, unit: base.amount, amount: base.amount });
  }
  for (const k of LIMIT_KEYS) {
    const units = t.addons?.[k] ?? 0;
    if (units <= 0) continue;
    const n = units / unitSize(k);
    const price = plan.addonPrices?.[k];
    lines.push({ label: ADDON_LABELS[k], qty: n, unit: price ? price[cycle] : null, amount: price ? price[cycle] * n : null });
  }
  for (const r of t.packages ?? []) {
    if (r.count <= 0) continue;
    const p = pkgs.find((x) => x.code === r.code);
    const list = p ? packageListPrice(p, plan, cycle) : null;
    const net = p && list != null ? packageNetPrice(list, p.discountPct) : null;
    lines.push({ label: p ? `${p.name} (${p.discountPct}% off)` : r.code, qty: r.count, unit: net, amount: net == null ? null : net * r.count });
  }
  const total = lines.some((l) => l.amount == null) ? null : lines.reduce((s, l) => s + (l.amount ?? 0), 0);
  return { lines, total };
}

/** Checks a company's add-ons: whole numbers, employees in whole bands, only what the plan sells. */
export function addonProblems(plan: Pick<PlanDef, "name" | "addonPrices">, addons: Units): string[] {
  const errs: string[] = [];
  for (const k of LIMIT_KEYS) {
    const v = addons[k];
    if (v == null || v === 0) continue;
    if (!(Number.isInteger(v) && v > 0)) errs.push(`${ADDON_LABELS[k]}: a whole number.`);
    else if (v % unitSize(k)) errs.push(`Employees are added in bands of ${EMPLOYEE_BAND} (10, 20, 30 …).`);
    else if (!plan.addonPrices?.[k]) errs.push(`The ${plan.name} plan does not sell ${ADDON_LABELS[k].toLowerCase()}. Move to a bigger plan or buy another licence.`);
  }
  return errs;
}

/** Checks a package before it is saved. */
export function validatePackage(p: AddonPackage): string[] {
  const errs: string[] = [];
  if (!/^[a-z0-9][a-z0-9-]{1,30}$/.test(p.code)) errs.push("Code: 2-31 small letters, digits or dashes.");
  if (!p.name.trim()) errs.push("Name is required.");
  if (!(p.discountPct >= 0 && p.discountPct <= 100)) errs.push("Discount must be between 0 and 100%.");
  let any = false;
  for (const k of LIMIT_KEYS) {
    const v = p.items[k] ?? 0;
    if (!(Number.isInteger(v) && v >= 0)) errs.push(`${LIMIT_LABELS[k]}: a whole number.`);
    else if (v % unitSize(k)) errs.push(`Employees are added in bands of ${EMPLOYEE_BAND}.`);
    if (v > 0) any = true;
  }
  if (!any) errs.push("Put at least one add-on in the package.");
  return errs;
}

/** Features the company can use. */
export function effectiveFeatures(plan: Pick<PlanDef, "features"> | null, t: Pick<TenantPlan, "featuresOn" | "featuresOff">): string[] {
  const set = new Set(plan?.features ?? []);
  for (const f of t.featuresOn ?? []) set.add(f);
  for (const f of t.featuresOff ?? []) set.delete(f);
  return FEATURES.map((f) => f.key).filter((k) => set.has(k));
}

/**
 * Limits that apply. null = no limit.
 * 1. the plan's limits, times the licences bought (licence plans), or the priced unit = the quantity bought (banded plans);
 * 2. plus single add-ons and packages (only where there is a limit);
 * 3. then the Developer Admin's overrides for this company.
 */
export function effectiveLimits(
  plan: Pick<PlanDef, "limits" | "priceUnit"> | null, t: Pick<TenantPlan, "quantity" | "limitsOverride" | "addons" | "packages">, pkgs: AddonPackage[] = [],
): Required<Limits> {
  const out: Required<Limits> = { ...NO_LIMITS };
  for (const k of LIMIT_KEYS) { const v = plan?.limits?.[k]; if (v !== undefined) out[k] = v; }
  const q = Math.max(1, t.quantity || 1);
  if (plan && plan.priceUnit === "licence") { for (const k of LIMIT_KEYS) if (out[k] != null) out[k] = out[k]! * q; }
  else if (plan) out[plan.priceUnit as "sites" | "employees"] = q;
  const extra = extraUnits(t, pkgs);
  for (const k of LIMIT_KEYS) if (out[k] != null) out[k] = out[k]! + extra[k];
  for (const [k, v] of Object.entries(t.limitsOverride ?? {})) if (k in out && v !== undefined) out[k as LimitKey] = v;
  return out;
}

/** The band a quantity falls in, and its price for the billing cycle. */
export function priceFor(plan: Pick<PlanDef, "priceUnit" | "priceBands">, cycle: "monthly" | "yearly", quantity: number) {
  const q = plan.priceUnit === "licence" ? 1 : Math.max(1, quantity || 1);
  const band = [...plan.priceBands].sort((a, b) => a.from - b.from).find((b) => q >= b.from && (b.to == null || q <= b.to)) ?? null;
  return { band, amount: band ? (cycle === "monthly" ? band.monthly : band.yearly) : null, quantity: q };
}

/** Next licence end date when one billing cycle is paid: from the later of today and the current end. */
export function extendByCycle(validTill: string | null, cycle: "monthly" | "yearly", today = new Date().toISOString().slice(0, 10)) {
  const start = validTill && validTill > today ? validTill : today;
  const d = new Date(start + "T00:00:00Z");
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + (cycle === "monthly" ? 1 : 12));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString().slice(0, 10);
}

/** Checks a plan before it is saved. Returns the problems, empty when it is fine. */
export function validatePlan(p: PlanDef): string[] {
  const errs: string[] = [];
  if (!/^[a-z0-9][a-z0-9-]{1,30}$/.test(p.code)) errs.push("Code: 2-31 small letters, digits or dashes (for example gold-2027).");
  if (!p.name.trim()) errs.push("Name is required.");
  for (const f of p.features) if (!FEATURE_KEYS.has(f)) errs.push(`Unknown feature ${f}.`);
  if (!PRICE_UNITS.some((u) => u.value === p.priceUnit)) errs.push("Choose what the price is based on.");
  const bands = [...p.priceBands].sort((a, b) => a.from - b.from);
  if (!bands.length) errs.push("Add at least one price band.");
  bands.forEach((b, i) => {
    if (!(b.from >= 1)) errs.push(`Band ${i + 1}: 'from' must be 1 or more.`);
    if (b.to != null && b.to < b.from) errs.push(`Band ${i + 1}: 'to' is below 'from'.`);
    if (b.monthly < 0 || b.yearly < 0) errs.push(`Band ${i + 1}: prices cannot be negative.`);
    const next = bands[i + 1];
    if (next && (b.to == null || next.from !== b.to + 1)) errs.push(`Bands must follow on without gaps or overlaps (band ${i + 1} ends at ${b.to ?? "no limit"}, band ${i + 2} starts at ${next.from}).`);
  });
  if (bands.length && bands[0].from !== 1) errs.push("The first band must start at 1.");
  for (const [k, v] of Object.entries(p.limits)) if (v != null && !(Number.isInteger(v) && v >= 0)) errs.push(`Limit ${k} must be a whole number.`);
  for (const [k, v] of Object.entries(p.addonPrices ?? {})) if (!v || !(v.monthly >= 0 && v.yearly >= 0)) errs.push(`Add-on price for ${k} cannot be negative.`);
  return errs;
}

/** Which feature a screen needs. null = always available (dashboard, settings, licence, bugs). */
export function featureForPath(path: string): string | null {
  const p = path.split("?")[0];
  // generic masters: the payroll-only ones need the payroll feature
  const res = /^\/r\/([a-z-]+)/.exec(p);
  if (res) return featureForResource(res[1]);
  // Standard uploads the month's payroll figures
  if (/^\/payroll-upload(\/|$)/.test(p)) return "payroll-import";
  const rules: [RegExp, string][] = [
    [/^\/quick(\/|$)/, "quick"],
    [/^\/(monthly|guide|compliance)(\/|$)/, "payroll"],
    [/^\/(joining|hr)(\/|$)/, "joining"],
    [/^\/leave(\/|$)/, "hr-modules"],
    [/^\/reports\/builder(\/|$)/, "report-builder"],
    // approvals: Professional and up (Standard has one login)
    [/^\/approvals(\/|$)/, "approvals"],
    [/^\/employees(\/|$)/, "masters"],
    [/^\/(filings|settings\/bank-templates)(\/|$)/, "statutory-files"],
    [/^\/(exits|revisions)(\/|$)/, "exits"],
    [/^\/reports(\/|$)/, "registers"],
    [/^\/settings\/audit(\/|$)/, "audit-log"],
    [/^\/settings\/divisions(\/|$)/, "divisions"],
    // /settings/licence, /settings/account, /settings/users: always open
    // the setup wizard and data health check the payroll masters (not on Standard)
    [/^\/(setup|data-health)(\/|$)/, "payroll"],
    [/^\/(r|sites)(\/|$)/, "masters"],
    [/^\/(attendance|run-month|documents)(\/|$)/, "payroll"],
    [/^\/transfers(\/|$)/, "exits"],
  ];
  return rules.find(([re]) => re.test(p))?.[1] ?? null;
}

/** Feature a generic resource screen (/r/<key>) needs. */
/** Masters of the payroll run (Standard and up). */
const PAYROLL_RESOURCES = new Set(["monthly-inputs", "advances", "minimum-wages", "pay-components", "salary-templates", "template-components",
  "leave-policies", "pt-slabs", "statutory", "tds-settings", "tds-slabs"]);
/** HR Management masters (Professional and up; Standard keeps only the employee master). */
const HR_RESOURCES = new Set(["placements", "departments", "designations", "hr-templates", "leave-types", "leave-balances"]);
export const featureForResource = (key: string) => (HR_RESOURCES.has(key) ? "hr-modules" : PAYROLL_RESOURCES.has(key) ? "payroll" : "masters");

/** Features a document from stored data needs: by its scope, plus "excel" for Excel. */
export function featuresForDoc(scope: string, format: string): string[] {
  const byScope: Record<string, string> = { period: "registers", half: "returns", fy: "returns", year: "returns", joining: "joining", exit: "exits", worker: "masters" };
  const need = [byScope[scope] ?? "registers"];
  if (format === "xlsx") need.push("excel");
  return need;
}
