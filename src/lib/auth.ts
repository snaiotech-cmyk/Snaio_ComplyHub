import "server-only";
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, gt, sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "./db";
import { auditLog, divisions, divisionSites, employees, plans, sessions, sites, tenants, users, userSites } from "./db/schema";
import { licenceState } from "./licence";
import { effectiveFeatures, effectiveLimits, NO_LIMITS, SYSTEM_PLANS, type Limits } from "./plans";
import { canManageMasters, effectiveSites, isCompanyAdmin, isScopedRole, roleAllowsPath, scopedBlock, type CompanyRole } from "./roles";
import { SITE_COOKIE } from "./site-context";
import { listPackages, notInPlan, tenantPlanOf, toPlanDef } from "./services/plans";

const COOKIE = "ch_session";
/** "View as" choice of a Super Admin / Division Manager: div:<id>, site:<id> or emp:<id>. */
export const VIEW_COOKIE = "ch_view";
const SESSION_DAYS = 7;
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

export type Role = CompanyRole | "superadmin";

export interface CurrentUser {
  id: number;
  tenantId: number | null;
  email: string;
  name: string;
  role: Role;
  tenantName: string | null;
  licence: ReturnType<typeof licenceState>;
  /** The company's plan name and the features and limits it can use (all features for the Developer Admin). */
  planName: string | null;
  features: string[];
  limits: Required<Limits>;
  /** Employee portal login: the worker it belongs to. */
  employeeId: number | null;
  /** Sites this user may see (null = every site): a Site HR's own sites, a Division Manager's division. */
  allowedSiteIds: number[] | null;
  divisionId: number | null;
  /** The site opened from the Sites page (only if allowed); a Site HR with one site is always inside it. */
  currentSiteId: number | null;
  /** Sites every list, download and change on this request is limited to (null = all sites). */
  siteIds: number[] | null;
  /** The role the person really has; `role` differs only while viewing as another level. */
  realRole: Role;
  /** "View as": the Super Admin looking at a division, a site or an employee; a Division Manager at one of their sites. */
  viewAs: { kind: "division" | "site" | "employee"; id: number; label: string } | null;
}

export const hasFeature = (u: Pick<CurrentUser, "features">, feature: string) => u.features.includes(feature);

/** For API routes: a 403 response when the plan lacks one of the features, otherwise null. */
export function planDenied(u: Pick<CurrentUser, "features" | "planName">, ...features: string[]): Response | null {
  const missing = features.find((f) => !hasFeature(u, f));
  return missing ? new Response(notInPlan(missing, u.planName), { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } }) : null;
}

let dummyHash: string | undefined;
const sha256 = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

export async function hashPassword(pw: string) {
  return bcrypt.hash(pw, 12);
}

export function passwordProblem(pw: string): string | null {
  if (pw.length < 10) return "Password must be at least 10 characters.";
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return "Password must contain letters and numbers.";
  return null;
}

export async function createSession(userId: number) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400000);
  await getDb().insert(sessions).values({ id: sha256(token), userId, expiresAt });
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: (process.env.APP_URL ?? "").startsWith("https://"),
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await getDb().delete(sessions).where(eq(sessions.id, sha256(token)));
  jar.delete(COOKIE);
}

/** Checks email + password. Locks the account for 15 minutes after 5 wrong tries. */
export async function verifyLogin(email: string, password: string): Promise<{ userId: number; verified: boolean } | { error: string }> {
  const db = getDb();
  const [u] = await db.select().from(users).where(sql`lower(${users.email}) = ${email.trim().toLowerCase()}`).limit(1);
  const generic = { error: "Email or password is wrong." };
  if (!u || !u.active) {
    dummyHash ??= await bcrypt.hash("not-a-real-password", 12);
    await bcrypt.compare(password, dummyHash); // keep timing the same for unknown emails
    return generic;
  }
  if (u.lockedUntil && u.lockedUntil > new Date()) return { error: `Too many wrong tries. Try again after ${LOCK_MINUTES} minutes.` };
  const ok = await bcrypt.compare(password, u.passwordHash);
  if (ok && u.tenantId != null) {
    const [t] = await db.select({ archivedAt: tenants.archivedAt }).from(tenants).where(eq(tenants.id, u.tenantId));
    if (t?.archivedAt) return { error: "This company's account is closed. Contact the ComplyHub team to reopen it." };
  }
  if (!ok) {
    const failed = u.failedLogins + 1;
    await db.update(users).set({
      failedLogins: failed >= MAX_FAILED ? 0 : failed,
      lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MINUTES * 60000) : null,
    }).where(eq(users.id, u.id));
    return generic;
  }
  await db.update(users).set({ failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() }).where(eq(users.id, u.id));
  await db.insert(auditLog).values({ tenantId: u.tenantId, userId: u.id, action: "login" });
  return { userId: u.id, verified: u.emailVerifiedAt != null };
}

/** Cookie naming the email code being entered (first sign-in check or password reset). */
export const OTP_COOKIE = "ch_otp";
export async function setOtpTicket(ticket: string) {
  (await cookies()).set(OTP_COOKIE, ticket, { httpOnly: true, sameSite: "lax", secure: (process.env.APP_URL ?? "").startsWith("https://"), path: "/", maxAge: 30 * 60 });
}
export async function otpTicket() {
  return (await cookies()).get(OTP_COOKIE)?.value ?? "";
}
export async function clearOtpTicket() {
  (await cookies()).delete(OTP_COOKIE);
}

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  const db = getDb();
  const rows = await db
    .select({ u: users, t: tenants, p: plans })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(tenants, eq(tenants.id, users.tenantId))
    .leftJoin(plans, eq(plans.code, tenants.planCode))
    .where(and(eq(sessions.id, sha256(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  const row = rows[0];
  if (!row || !row.u.active || row.t?.archivedAt) return null;
  const plan = row.p ? toPlanDef(row.p) : row.t ? SYSTEM_PLANS.find((p) => p.code === row.t!.planCode) ?? null : null;
  const tp = row.t ? tenantPlanOf(row.t) : null;
  const realRole = row.u.role as Role;
  let role = realRole;
  let allowed: number[] | null = null;
  if (row.u.tenantId != null && role === "sitehr") {
    allowed = (await db.select({ s: userSites.siteId }).from(userSites).where(and(eq(userSites.tenantId, row.u.tenantId), eq(userSites.userId, row.u.id)))).map((r) => r.s);
  } else if (row.u.tenantId != null && role === "division") {
    allowed = row.u.divisionId == null ? [] : (await db.select({ s: divisionSites.siteId }).from(divisionSites)
      .where(and(eq(divisionSites.tenantId, row.u.tenantId), eq(divisionSites.divisionId, row.u.divisionId)))).map((r) => r.s);
  }
  // "view as": narrows what a Super Admin (or a Division Manager) sees, without signing in as anyone else
  let viewAs: CurrentUser["viewAs"] = null;
  let divisionId = row.u.divisionId ?? null;
  let employeeId = row.u.employeeId ?? null;
  const view = jar.get(VIEW_COOKIE)?.value ?? "";
  const vm = /^(div|site|emp):(\d+)$/.exec(view);
  if (vm && row.u.tenantId != null && (realRole === "owner" || realRole === "division")) {
    const id = Number(vm[2]);
    const tid = row.u.tenantId;
    if (vm[1] === "div" && realRole === "owner") {
      const [d] = await db.select({ id: divisions.id, name: divisions.name }).from(divisions).where(and(eq(divisions.tenantId, tid), eq(divisions.id, id)));
      if (d) {
        role = "division"; divisionId = d.id;
        allowed = (await db.select({ s: divisionSites.siteId }).from(divisionSites).where(and(eq(divisionSites.tenantId, tid), eq(divisionSites.divisionId, d.id)))).map((r) => r.s);
        viewAs = { kind: "division", id: d.id, label: d.name };
      }
    } else if (vm[1] === "site" && (allowed == null || allowed.includes(id))) {
      const [s] = await db.select({ id: sites.id, name: sites.siteName, code: sites.siteCode }).from(sites).where(and(eq(sites.tenantId, tid), eq(sites.id, id)));
      if (s) { role = "sitehr"; allowed = [s.id]; viewAs = { kind: "site", id: s.id, label: `${s.name} (${s.code})` }; }
    } else if (vm[1] === "emp" && realRole === "owner") {
      const [e] = await db.select({ id: employees.id, name: employees.name, code: employees.employeeCode }).from(employees).where(and(eq(employees.tenantId, tid), eq(employees.id, id)));
      if (e) { role = "employee"; employeeId = e.id; viewAs = { kind: "employee", id: e.id, label: `${e.code} ${e.name}` }; }
    }
  }
  const rawSite = Number(jar.get(SITE_COOKIE)?.value);
  let current = Number.isInteger(rawSite) && rawSite > 0 ? rawSite : null;
  if (current != null && allowed && !allowed.includes(current)) current = null;
  if (current == null && allowed?.length === 1) current = allowed[0];
  if (current != null && allowed == null && row.u.tenantId != null) {
    // a cookie from another company is ignored
    const [s] = await db.select({ id: sites.id }).from(sites).where(and(eq(sites.tenantId, row.u.tenantId), eq(sites.id, current)));
    if (!s) current = null;
  }
  return {
    allowedSiteIds: allowed,
    divisionId,
    employeeId,
    realRole,
    viewAs,
    currentSiteId: current,
    siteIds: effectiveSites(allowed, current),
    planName: plan?.name ?? null,
    features: tp ? effectiveFeatures(plan, tp) : [],
    limits: tp ? effectiveLimits(plan, tp, tp.packages?.length ? await listPackages(db, tp.packages.map((p) => p.code)) : []) : NO_LIMITS,
    id: row.u.id,
    tenantId: row.u.tenantId,
    email: row.u.email,
    name: row.u.name,
    role,
    tenantName: row.t?.name ?? null,
    licence: licenceState(row.t),
  };
});

/**
 * For pages inside a company. Redirects to login when signed out, and to the licence page
 * (which explains the plan) when the company's plan does not include `feature`.
 */
export async function requireUser(feature?: string): Promise<CurrentUser & { tenantId: number }> {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  if (u.role === "superadmin" || u.tenantId == null) redirect("/admin");
  if (u.role === "employee") redirect("/me");
  const blocked = scopedBlock(u);
  if (blocked) redirect(`/no-access?why=${blocked}`);
  if (isScopedRole(u.role)) {
    const path = (await headers()).get("x-ch-path") ?? "";
    if (path && !roleAllowsPath(u.role, path)) redirect("/dashboard");
  }
  if (feature && !hasFeature(u, feature)) redirect(isScopedRole(u.role) ? "/dashboard" : `/settings/licence?need=${encodeURIComponent(feature)}`);
  return u as CurrentUser & { tenantId: number };
}

export { scopedBlock };

/** For the employee portal (/me): the signed-in worker's own login, with the plan's portal switched on. */
export async function requireEmployee(): Promise<CurrentUser & { tenantId: number; employeeId: number }> {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  if (u.role === "superadmin" || u.tenantId == null) redirect("/admin");
  if (u.role !== "employee") redirect("/dashboard");
  if (!u.employeeId || !u.features.includes("employee-portal")) redirect("/no-access?why=portal");
  return u as CurrentUser & { tenantId: number; employeeId: number };
}

export { homeFor } from "./roles";

/** For API routes: 403 when a Site HR or Division Manager asks for something outside their screens. */
export function roleDenied(u: Pick<CurrentUser, "role" | "features" | "allowedSiteIds">, allowed: boolean): Response | null {
  if (scopedBlock(u) || !allowed) return new Response("Your role cannot open this.", { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return null;
}

/** Throws when a site is outside the user's sites (for changes that name a site). */
export function assertSiteAllowed(u: Pick<CurrentUser, "siteIds" | "allowedSiteIds">, siteId: number | null | undefined) {
  if (u.allowedSiteIds == null) return;
  if (siteId == null || !u.allowedSiteIds.includes(siteId)) throw new Error("This site is not one of your sites.");
}

/** For changes. An expired licence is read-only, and the plan must include `feature`. */
export async function requireWriter(feature?: string): Promise<CurrentUser & { tenantId: number }> {
  const u = await requireUser();
  if (feature && !hasFeature(u, feature)) throw new Error(notInPlan(feature, u.planName));
  if (!u.licence.canWrite) throw new Error(u.licence.message);
  return u;
}

/** The company's Super Admin. */
export async function requireCompanyAdmin(feature?: string) {
  const u = await requireWriter(feature);
  if (!isCompanyAdmin(u.role)) throw new Error("Only the company's Super Admin can do this.");
  return u;
}

/** The company's Super Admin (licence and payments). */
export async function requireOwner(feature?: string) {
  const u = await requireWriter(feature);
  if (u.role !== "owner") throw new Error("Only the company's Super Admin can do this.");
  return u;
}

/** For changes to masters, rules and company settings: the Super Admin only. */
export async function requireMasterWriter(feature?: string) {
  const u = await requireWriter(feature);
  if (!canManageMasters(u.role)) throw new Error("Only the company's Super Admin can change this.");
  return u;
}

export async function requireSuperAdmin(): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) redirect("/login");
  if (u.role !== "superadmin") redirect("/dashboard");
  return u;
}

export async function audit(u: { id: number; tenantId: number | null }, action: string, entity?: string, entityId?: number, detail?: string) {
  await getDb().insert(auditLog).values({ tenantId: u.tenantId, userId: u.id, action, entity, entityId, detail: detail?.slice(0, 2000) });
}
