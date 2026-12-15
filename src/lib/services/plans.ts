/**
 * Plans in the database: the catalogue the Super Admin keeps, each company's plan settings,
 * and the checks that stop a company using a feature or going over a limit its plan does not include.
 */
import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import type { DB } from "../db";
import { addonPackages, employees, plans, sites, tenants, users } from "../db/schema";
import {
  addonProblems, effectiveFeatures, effectiveLimits, extendByCycle, featureLabel, LIMIT_KEYS, LIMIT_WORDS, packageProblem, quote, SYSTEM_PACKAGES, SYSTEM_PLANS,
  validatePackage, validatePlan, type AddonPackage, type LimitKey, type Limits, type PackageRef, type PlanDef, type PriceUnit, type TenantPlan, type Units,
} from "../plans";
import { UserError } from "./monthly";

type PlanRow = typeof plans.$inferSelect;
type TenantRow = typeof tenants.$inferSelect;

export const toPlanDef = (r: PlanRow): PlanDef => ({
  code: r.code, name: r.name, description: r.description, features: r.features ?? [], limits: r.limits ?? {},
  priceUnit: r.priceUnit as PriceUnit, priceBands: r.priceBands ?? [], addonPrices: r.addonPrices ?? {},
});
type PackageRow = typeof addonPackages.$inferSelect;
export const toPackage = (r: PackageRow): AddonPackage => ({
  code: r.code, name: r.name, description: r.description, items: r.items ?? {}, discountPct: Number(r.discountPct), plans: r.plans ?? [], active: r.active,
});

/** Adds the built-in plans that are missing. Never changes a plan the Super Admin has edited. */
export async function ensurePlans(db: DB) {
  await db.insert(plans).values(SYSTEM_PLANS.map((p, i) => ({ ...p, addonPrices: p.addonPrices ?? {}, isSystem: true, sortOrder: (i + 1) * 10 }))).onConflictDoNothing();
}

/** Every package, or only those a company has (by code). */
export async function listPackages(db: DB, codes?: string[]): Promise<AddonPackage[]> {
  if (codes && !codes.length) return [];
  const rows = await db.select().from(addonPackages).where(codes ? inArray(addonPackages.code, codes) : undefined).orderBy(asc(addonPackages.name));
  return rows.map(toPackage);
}

export async function savePackage(db: DB, p: AddonPackage, isNew: boolean) {
  const errs = validatePackage(p);
  if (errs.length) throw new UserError(errs.join("\n"));
  const [ex] = await db.select({ id: addonPackages.id }).from(addonPackages).where(eq(addonPackages.code, p.code));
  if (isNew && ex) throw new UserError(`A package with code ${p.code} already exists.`);
  if (!isNew && !ex) throw new UserError("Package not found.");
  const values = { name: p.name.trim(), description: p.description.trim(), items: p.items, discountPct: p.discountPct, plans: p.plans, active: p.active };
  if (isNew) await db.insert(addonPackages).values({ code: p.code, ...values });
  else await db.update(addonPackages).set(values).where(eq(addonPackages.id, ex.id));
}

/** Deletes a package no company has bought; otherwise switch it off instead. */
export async function deletePackage(db: DB, code: string) {
  const [n] = await db.select({ n: sql<number>`count(*)::int` }).from(tenants).where(sql`${tenants.packages} @> ${JSON.stringify([{ code }])}::jsonb`);
  if (n.n) throw new UserError(`${n.n} companies have this package. Switch it off instead, so nobody new can buy it.`);
  await db.delete(addonPackages).where(eq(addonPackages.code, code));
}

/** Seeds the built-in package when the table is empty (new installs). */
export async function ensurePackages(db: DB) {
  const [n] = await db.select({ n: sql<number>`count(*)::int` }).from(addonPackages);
  if (!n.n) await db.insert(addonPackages).values(SYSTEM_PACKAGES).onConflictDoNothing();
}

export async function listPlans(db: DB, opts: { activeOnly?: boolean; publicOnly?: boolean } = {}) {
  const conds = [];
  if (opts.activeOnly) conds.push(eq(plans.active, true));
  if (opts.publicOnly) conds.push(eq(plans.public, true));
  return db.select().from(plans).where(conds.length ? and(...conds) : undefined).orderBy(asc(plans.sortOrder), asc(plans.id));
}

export async function getPlan(db: DB, code: string): Promise<PlanDef | null> {
  const [r] = await db.select().from(plans).where(eq(plans.code, code));
  if (r) return toPlanDef(r);
  return SYSTEM_PLANS.find((p) => p.code === code) ?? null; // built-in plan not seeded yet
}

export const tenantPlanOf = (t: TenantRow): TenantPlan => ({
  planCode: t.planCode, billingCycle: t.billingCycle === "monthly" ? "monthly" : "yearly", quantity: t.quantity,
  featuresOn: t.featuresOn ?? [], featuresOff: t.featuresOff ?? [], limitsOverride: t.limitsOverride ?? {},
  addons: t.addons ?? {}, packages: t.packages ?? [],
});

/** Everything about a company's plan: the plan, what it can use, its limits and its price. */
export function accessFor(plan: PlanDef | null, t: TenantRow, pkgs: AddonPackage[] = []) {
  const tp = tenantPlanOf(t);
  const q = plan ? quote(plan, tp, pkgs) : { lines: [], total: null };
  return {
    plan, settings: tp, packages: pkgs,
    features: effectiveFeatures(plan, tp),
    limits: effectiveLimits(plan, tp, pkgs),
    price: { lines: q.lines, amount: t.agreedPrice ?? q.total, listAmount: q.total, agreed: t.agreedPrice != null },
  };
}

export async function tenantAccess(db: DB, tenantId: number) {
  const [t] = await db.select().from(tenants).where(eq(tenants.id, tenantId));
  if (!t) throw new UserError("Company not found.");
  return { tenant: t, ...accessFor(await getPlan(db, t.planCode), t, await listPackages(db, (t.packages ?? []).map((p) => p.code))) };
}

/** Stops the call when the company's plan does not include the feature. */
export async function assertFeature(db: DB, tenantId: number, feature: string) {
  const a = await tenantAccess(db, tenantId);
  if (!a.features.includes(feature)) throw new UserError(notInPlan(feature, a.plan?.name));
}

export const notInPlan = (feature: string, planName?: string | null) =>
  `${featureLabel(feature)} is not included in your ${planName ?? ""} plan. Contact us to add it.`.replace("  ", " ");

/** What the company uses now, to compare with its limits. */
export async function usage(db: DB, tenantId: number): Promise<Record<LimitKey, number>> {
  const [u] = await db.select({
    admins: sql<number>`count(*) filter (where ${users.role} not in ('sitehr', 'division'))::int`,
    siteHrs: sql<number>`count(*) filter (where ${users.role} = 'sitehr')::int`,
    divs: sql<number>`count(*) filter (where ${users.role} = 'division')::int`,
  }).from(users).where(and(eq(users.tenantId, tenantId), eq(users.active, true)));
  const [s] = await db.select({ n: sql<number>`count(*)::int` }).from(sites).where(and(eq(sites.tenantId, tenantId), ne(sites.status, "Inactive")));
  const [e] = await db.select({ n: sql<number>`count(*)::int` }).from(employees).where(and(eq(employees.tenantId, tenantId), eq(employees.status, "Active")));
  return { users: u.admins, siteHrs: u.siteHrs, divisionManagers: u.divs, sites: s.n, employees: e.n };
}

/** Stops the call when adding `adding` more would go over the plan's limit. */
export async function assertLimit(db: DB, tenantId: number, key: LimitKey, adding = 1) {
  const a = await tenantAccess(db, tenantId);
  const max = a.limits[key];
  if (max == null || adding <= 0) return;
  const now = (await usage(db, tenantId))[key];
  if (now + adding > max) {
    throw new UserError(`Your ${a.plan?.name ?? ""} plan allows ${max} ${LIMIT_WORDS[key]}; you have ${now}${adding > 1 ? ` and are adding ${adding}` : ""}. Contact us to raise the limit.`.replace("  ", " "));
  }
}

/** Screens whose records count towards a plan limit. */
export const LIMITED_RESOURCES: Record<string, LimitKey> = { employees: "employees", sites: "sites" };

/**
 * Runs `work` in a transaction and undoes all of it when the company ends up over one of the limits
 * (so an import that would go over adds nothing). Companies already over a limit before the change
 * can still edit their records; they only cannot grow further.
 */
export async function withinLimits<T>(db: DB, tenantId: number, keys: LimitKey[], work: (tx: DB) => Promise<T>): Promise<T> {
  if (!keys.length) return work(db);
  const a = await tenantAccess(db, tenantId);
  const checked = keys.filter((k) => a.limits[k] != null);
  if (!checked.length) return work(db);
  const before = await usage(db, tenantId);
  return db.transaction(async (tx) => {
    const t = tx as unknown as DB;
    const r = await work(t);
    const after = await usage(t, tenantId);
    for (const k of checked) {
      const max = a.limits[k]!;
      if (after[k] > max && after[k] > before[k]) {
        throw new UserError(`Your ${a.plan?.name ?? ""} plan allows ${max} ${LIMIT_WORDS[k]}; this would make ${after[k]}. Nothing was saved. Contact us to raise the limit.`.replace("  ", " "));
      }
    }
    return r;
  });
}

// ------------------------------------------------------------------ Super Admin

export async function savePlan(db: DB, p: PlanDef & { public?: boolean; active?: boolean; sortOrder?: number }, isNew: boolean) {
  const errs = validatePlan(p);
  if (errs.length) throw new UserError(errs.join("\n"));
  const [existing] = await db.select().from(plans).where(eq(plans.code, p.code));
  if (isNew && existing) throw new UserError(`A plan with code ${p.code} already exists.`);
  if (!isNew && !existing) throw new UserError("Plan not found.");
  const values = {
    code: p.code, name: p.name.trim(), description: p.description.trim(), features: p.features, limits: p.limits, priceUnit: p.priceUnit, addonPrices: p.addonPrices ?? {},
    priceBands: [...p.priceBands].sort((a, b) => a.from - b.from), public: p.public ?? true, active: p.active ?? true, sortOrder: p.sortOrder ?? 100,
  };
  if (isNew) return (await db.insert(plans).values({ ...values, isSystem: false }).returning())[0];
  if (existing.isSystem && p.active === false) throw new UserError("Built-in plans cannot be switched off. Hide them from sign-up instead.");
  return (await db.update(plans).set(values).where(eq(plans.id, existing.id)).returning())[0];
}

export async function deletePlan(db: DB, code: string) {
  const [p] = await db.select().from(plans).where(eq(plans.code, code));
  if (!p) throw new UserError("Plan not found.");
  if (p.isSystem) throw new UserError("Built-in plans cannot be deleted.");
  const [n] = await db.select({ n: sql<number>`count(*)::int` }).from(tenants).where(eq(tenants.planCode, code));
  if (n.n) throw new UserError(`${n.n} companies use this plan. Move them to another plan first.`);
  await db.delete(plans).where(eq(plans.id, p.id));
}

export async function setTenantPlan(db: DB, tenantId: number, s: Partial<TenantPlan> & { agreedPrice?: number | null }) {
  const plan = s.planCode ? await getPlan(db, s.planCode) : null;
  if (s.planCode && !plan) throw new UserError("Unknown plan.");
  let addons: Units | undefined;
  let packs: PackageRef[] | undefined;
  if (s.addons || s.packages) {
    const [t] = await db.select().from(tenants).where(eq(tenants.id, tenantId));
    if (!t) throw new UserError("Company not found.");
    const p = plan ?? (await getPlan(db, t.planCode));
    if (!p) throw new UserError("Unknown plan.");
    if (s.addons) {
      addons = {};
      for (const k of LIMIT_KEYS) { const v = s.addons[k]; if (v) addons[k] = v; }
      const errs = addonProblems(p, addons);
      if (errs.length) throw new UserError(errs.join("\n"));
    }
    if (s.packages) {
      packs = s.packages.filter((r) => r.count > 0);
      if (packs.some((r) => !Number.isInteger(r.count))) throw new UserError("Packages: whole numbers only.");
      const known = await listPackages(db, packs.map((r) => r.code));
      const had = new Set((t.packages ?? []).map((r) => r.code));
      for (const r of packs) {
        const pk = known.find((k) => k.code === r.code);
        if (!pk) throw new UserError(`Unknown package ${r.code}.`);
        const why = packageProblem({ ...pk, active: pk.active || had.has(pk.code) }, p);
        if (why) throw new UserError(why);
      }
    }
  }
  if (s.quantity != null && !(Number.isInteger(s.quantity) && s.quantity >= 1)) throw new UserError("Quantity must be a whole number, 1 or more.");
  if (s.billingCycle && !["monthly", "yearly"].includes(s.billingCycle)) throw new UserError("Billing cycle must be monthly or yearly.");
  const on = s.featuresOn ? [...new Set(s.featuresOn)] : undefined;
  const off = s.featuresOff ? [...new Set(s.featuresOff)].filter((f) => !(on ?? []).includes(f)) : undefined;
  const limits: Limits | undefined = s.limitsOverride;
  if (limits) for (const v of Object.values(limits)) if (v != null && !(Number.isInteger(v) && v >= 0)) throw new UserError("Limits must be whole numbers.");
  await db.update(tenants).set({
    ...(s.planCode ? { planCode: s.planCode } : {}), ...(s.billingCycle ? { billingCycle: s.billingCycle } : {}), ...(s.quantity != null ? { quantity: s.quantity } : {}),
    ...(on ? { featuresOn: on } : {}), ...(off ? { featuresOff: off } : {}), ...(limits ? { limitsOverride: limits } : {}),
    ...(s.agreedPrice !== undefined ? { agreedPrice: s.agreedPrice } : {}),
    ...(addons ? { addons } : {}), ...(packs ? { packages: packs } : {}),
  }).where(eq(tenants.id, tenantId));
}

/** Records one paid billing cycle: the licence becomes active and runs one more month or year. */
export async function recordPayment(db: DB, tenantId: number, note: string) {
  const [t] = await db.select().from(tenants).where(eq(tenants.id, tenantId));
  if (!t) throw new UserError("Company not found.");
  const cycle = t.billingCycle === "monthly" ? "monthly" : "yearly";
  const validTill = extendByCycle(t.validTill, cycle);
  const line = `${new Date().toISOString().slice(0, 10)}: paid one ${cycle === "monthly" ? "month" : "year"} of ${t.planCode}, valid till ${validTill}${note ? ` (${note})` : ""}`;
  await db.update(tenants).set({ status: "active", validTill, notes: t.notes ? `${t.notes}\n${line}` : line }).where(eq(tenants.id, tenantId));
  return validTill;
}
