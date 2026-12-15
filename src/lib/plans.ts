/**
 * Plans and features (pure: no database).
 *
 * One application, many plans. The Super Admin keeps the plan catalogue (Basic, Standard, Professional,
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
  { key: "statutory-files", label: "Bank file, PF ECR and ESI file", group: "Payroll", status: "live" },
  { key: "joining", label: "Joining workflow with document checklist", group: "Payroll", status: "live" },
  { key: "exits", label: "Exits, full and final, salary revision", group: "Payroll", status: "live" },
  { key: "audit-log", label: "Activity log", group: "Payroll", status: "live" },
  // Multi-site
  { key: "site-access", label: "Site HR logins limited to their own sites", group: "Multi-site", status: "live" },
  { key: "divisions", label: "Divisions with division managers over a group of sites", group: "Multi-site", status: "live" },
  { key: "daily-attendance", label: "Daily attendance entry by site HRs", group: "Multi-site", status: "planned" },
  { key: "shifts", label: "Shift masters and rosters", group: "Multi-site", status: "planned" },
  { key: "approvals", label: "Maker-checker approvals (site HR enters, manager approves)", group: "Multi-site", status: "planned" },
  { key: "biometric", label: "Biometric device connection", group: "Multi-site", status: "planned" },
  { key: "report-builder", label: "Custom report builder", group: "Multi-site", status: "planned" },
  { key: "whatsapp", label: "Payslips and alerts on WhatsApp", group: "Multi-site", status: "planned" },
  // Enterprise (roadmap)
  { key: "employee-portal", label: "Employee portal: profile, payslips, leave, tax declarations", group: "Employee self-service", status: "planned" },
  { key: "mobile-checkin", label: "Check-in and check-out on the phone (location and selfie)", group: "Employee self-service", status: "planned" },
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
export interface Limits { users?: number | null; sites?: number | null; employees?: number | null }
export type LimitKey = keyof Limits;
export const LIMIT_LABELS: Record<LimitKey, string> = { users: "Users", sites: "Sites", employees: "Active employees" };

export interface PlanDef {
  code: string;
  name: string;
  description: string;
  features: string[];
  limits: Limits;
  priceUnit: PriceUnit;
  priceBands: PriceBand[];
}

const BASIC = ["quick", "pdf"];
const STANDARD = [...BASIC, "excel", "registers", "returns", "clm", "masters", "payroll", "statutory-files", "joining", "exits", "audit-log"];
const PROFESSIONAL = [...STANDARD, "site-access", "daily-attendance", "shifts", "approvals", "biometric", "report-builder", "whatsapp"];
const ENTERPRISE = [...PROFESSIONAL, "divisions", "employee-portal", "mobile-checkin", "auditor-portal", "sso", "api"];

/** Built-in plans. Prices are 0 until the Super Admin sets them on the Plans screen. */
export const SYSTEM_PLANS: PlanDef[] = [
  { code: "basic", name: "Basic", description: "Compliance documents as PDF from one uploaded sheet. Nothing is stored.", features: BASIC,
    limits: { users: 1 }, priceUnit: "licence", priceBands: [{ from: 1, to: null, monthly: 0, yearly: 0 }] },
  { code: "standard", name: "Standard", description: "Employee data stored in the system, payroll, statutory files and every compliance document.", features: STANDARD,
    limits: { users: 3 }, priceUnit: "licence", priceBands: [{ from: 1, to: null, monthly: 0, yearly: 0 }] },
  { code: "professional", name: "Professional", description: "Standard plus site HRs who enter daily data for their sites, with one manager over all sites.", features: PROFESSIONAL,
    limits: {}, priceUnit: "sites", priceBands: [{ from: 1, to: 5, monthly: 0, yearly: 0 }, { from: 6, to: 10, monthly: 0, yearly: 0 }, { from: 11, to: null, monthly: 0, yearly: 0 }] },
  { code: "enterprise", name: "Enterprise", description: "Professional plus a portal for every employee: check-in, payslips, leave and self-service.", features: ENTERPRISE,
    limits: {}, priceUnit: "employees", priceBands: [{ from: 1, to: 10, monthly: 0, yearly: 0 }, { from: 11, to: 20, monthly: 0, yearly: 0 }, { from: 21, to: 30, monthly: 0, yearly: 0 }, { from: 31, to: null, monthly: 0, yearly: 0 }] },
];

/** A company's plan settings, as stored on the tenant. */
export interface TenantPlan {
  planCode: string;
  billingCycle: "monthly" | "yearly";
  quantity: number;
  featuresOn: string[];
  featuresOff: string[];
  limitsOverride: Limits;
}

/** Features the company can use. */
export function effectiveFeatures(plan: Pick<PlanDef, "features"> | null, t: Pick<TenantPlan, "featuresOn" | "featuresOff">): string[] {
  const set = new Set(plan?.features ?? []);
  for (const f of t.featuresOn ?? []) set.add(f);
  for (const f of t.featuresOff ?? []) set.delete(f);
  return FEATURES.map((f) => f.key).filter((k) => set.has(k));
}

/** Limits that apply: plan limits, then the plan's priced unit capped at the quantity bought, then company overrides. null = no limit. */
export function effectiveLimits(plan: Pick<PlanDef, "limits" | "priceUnit"> | null, t: Pick<TenantPlan, "quantity" | "limitsOverride">): Required<Limits> {
  const out: Required<Limits> = { users: null, sites: null, employees: null, ...(plan?.limits ?? {}) } as Required<Limits>;
  if (plan && plan.priceUnit !== "licence" && t.quantity > 0) out[plan.priceUnit] = t.quantity;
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
  return errs;
}

/** Which feature a screen needs. null = always available (dashboard, settings, licence, bugs). */
export function featureForPath(path: string): string | null {
  const p = path.split("?")[0];
  const rules: [RegExp, string][] = [
    [/^\/quick(\/|$)/, "quick"],
    [/^\/(monthly|guide|compliance)(\/|$)/, "payroll"],
    [/^\/r\/(monthly-inputs|advances)(\/|$)/, "payroll"],
    [/^\/(joining)(\/|$)/, "joining"],
    [/^\/(exits|revisions)(\/|$)/, "exits"],
    [/^\/reports(\/|$)/, "registers"],
    [/^\/settings\/audit(\/|$)/, "audit-log"],
    [/^\/settings\/divisions(\/|$)/, "divisions"],
    [/^\/(setup|data-health|r|sites)(\/|$)/, "masters"],
  ];
  return rules.find(([re]) => re.test(p))?.[1] ?? null;
}

/** Feature a generic resource screen (/r/<key>) needs. */
export const featureForResource = (key: string) => (key === "monthly-inputs" || key === "advances" ? "payroll" : "masters");

/** Features a document from stored data needs: by its scope, plus "excel" for Excel. */
export function featuresForDoc(scope: string, format: string): string[] {
  const byScope: Record<string, string> = { period: "registers", half: "returns", fy: "returns", year: "returns", joining: "joining", exit: "exits", worker: "masters" };
  const need = [byScope[scope] ?? "registers"];
  if (format === "xlsx") need.push("excel");
  return need;
}
