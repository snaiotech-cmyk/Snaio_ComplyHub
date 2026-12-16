/**
 * Roles inside a client company (pure: no database).
 *
 *   owner    Super Admin of the company (Director / MD): every site, masters, users, approvals.
 *   hr       Head office HR: every site, day-to-day work, no user management.
 *   viewer   Read-only, every site.
 *   division Division Manager (Enterprise): the sites of their division only.
 *   sitehr   Site HR / site supervisor (Professional and Enterprise): their own sites only, simple screens.
 *   employee A worker's own portal login (Enterprise): profile, payslips, leave, check-in. Never sees the company app.
 *
 * The platform's own Super Admin (role "superadmin", no company) is the Developer Admin.
 */

export type CompanyRole = "owner" | "hr" | "viewer" | "division" | "sitehr" | "employee";

export const ROLE_LABELS: Record<CompanyRole | "superadmin", string> = {
  owner: "Super Admin",
  hr: "Head office HR",
  viewer: "Viewer",
  division: "Division Manager",
  sitehr: "Site HR",
  employee: "Employee (portal)",
  superadmin: "Developer Admin",
};
export const roleLabel = (r: string) => ROLE_LABELS[r as CompanyRole] ?? r;

/** Where a user lands after signing in. */
export const homeFor = (role: string | undefined) => (role === "superadmin" ? "/admin" : role === "employee" ? "/me" : "/dashboard");

/** Roles that see only some sites. */
export const isScopedRole = (r: string) => r === "division" || r === "sitehr";

/**
 * Screens a scoped role may open. Everything else (masters, statutory rules, company settings, users of other
 * sites, licence) belongs to the company's Super Admin. Each listed screen limits its data to the user's sites.
 */
const SCOPED_PATHS: Record<"division" | "sitehr", RegExp[]> = {
  sitehr: [
    /^\/dashboard$/, /^\/sites$/, /^\/monthly(\/|$)/, /^\/joining(\/|$)/, /^\/exits(\/|$)/, /^\/reports(\/|$)/, /^\/statutory(\/|$)/,
    /^\/(attendance|run-month|documents|transfers)(\/|$)/,
    /^\/r\/(employees|placements|monthly-inputs|advances|leave-balances|accidents|maternity)(\/|$)/,
    /^\/settings\/account$/,
  ],
  division: [
    /^\/dashboard$/, /^\/sites$/, /^\/monthly(\/|$)/, /^\/joining(\/|$)/, /^\/exits(\/|$)/, /^\/revisions(\/|$)/, /^\/reports(\/|$)/, /^\/statutory(\/|$)/, /^\/data-health$/,
    /^\/(attendance|run-month|documents|transfers)(\/|$)/,
    /^\/r\/(employees|placements|monthly-inputs|advances|leave-balances|accidents|maternity)(\/|$)/,
    /^\/settings\/(users|account)$/,
  ],
};

/** Whether the role may open a screen. Unscoped roles open everything their plan has. */
export function roleAllowsPath(role: string, path: string): boolean {
  if (!isScopedRole(role)) return true;
  const p = path.split("?")[0].replace(/\/+$/, "") || "/";
  return SCOPED_PATHS[role as "division" | "sitehr"].some((re) => re.test(p));
}

/** Resources (/r/<key>) a scoped role may read and change; they are limited to the user's sites. */
export const SCOPED_RESOURCES = ["employees", "placements", "monthly-inputs", "advances", "leave-balances", "accidents", "maternity"];
export const roleAllowsResource = (role: string, key: string) => !isScopedRole(role) || SCOPED_RESOURCES.includes(key);

/** Who may change masters, statutory rules, company profile and plan-level settings. */
export const canManageMasters = (role: string) => role === "owner" || role === "hr";
/** Who may approve and lock a month (reopening stays with the Super Admin). */
export const canApprove = (role: string) => role === "owner" || role === "hr" || role === "division";
/** Who may approve a transfer between sites (a Division Manager only inside their own sites). */
export const canApproveTransfer = (role: string) => role === "owner" || role === "hr" || role === "division";
/** Who may set site colours. */
export const canColourSites = (role: string) => role === "owner" || role === "division";

/** Roles a user may create, given the company's plan features. */
export function creatableRoles(byRole: string, features: string[]): CompanyRole[] {
  const f = new Set(features);
  if (byRole === "owner") {
    const out: CompanyRole[] = ["owner", "hr", "viewer"];
    if (f.has("site-access")) out.push("sitehr");
    if (f.has("divisions")) out.push("division");
    if (f.has("employee-portal")) out.push("employee");
    return out;
  }
  if (byRole === "division" && f.has("site-access")) return ["sitehr"];
  return [];
}

/**
 * Whether `actor` may disable or edit `target`: someone above can manage anyone below.
 * A division manager manages site HRs whose sites are all inside the division.
 */
export function canManageUser(actor: { id: number; role: string; siteIds: number[] | null }, target: { id: number; role: string; siteIds: number[] }): boolean {
  if (actor.id === target.id) return false;
  if (actor.role === "owner") return true;
  if (actor.role === "division" && target.role === "sitehr") {
    const mine = new Set(actor.siteIds ?? []);
    return target.siteIds.length > 0 && target.siteIds.every((s) => mine.has(s));
  }
  return false;
}

/** Why a Site HR or Division Manager cannot work now: the plan lost site logins, or no site is assigned. */
export function scopedBlock(u: { role: string; features: string[]; allowedSiteIds: number[] | null }): "plan" | "nosite" | null {
  if (!isScopedRole(u.role)) return null;
  if (!u.features.includes("site-access") || (u.role === "division" && !u.features.includes("divisions"))) return "plan";
  if (!u.allowedSiteIds?.length) return "nosite";
  return null;
}

/**
 * The sites a request works on: the site the user opened (if allowed), otherwise every site they may see.
 * null = no limit (all sites of the company).
 */
export function effectiveSites(allowed: number[] | null, current: number | null): number[] | null {
  if (current != null && (allowed == null || allowed.includes(current))) return [current];
  return allowed;
}
