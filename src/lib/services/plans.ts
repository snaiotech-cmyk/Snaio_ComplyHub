/**
 * Plans in the database: the catalogue the Super Admin keeps, each company's plan settings,
 * and the checks that stop a company using a feature or going over a limit its plan does not include.
 */
import { and, asc, eq, ne, sql } from "drizzle-orm";
import type { DB } from "../db";
import { employees, plans, sites, tenants, users } from "../db/schema";
import {
  effectiveFeatures, effectiveLimits, extendByCycle, featureLabel, LIMIT_LABELS, priceFor, SYSTEM_PLANS, validatePlan,
  type LimitKey, type Limits, type PlanDef, type PriceUnit, type TenantPlan,
} from "../plans";
import { UserError } from "./monthly";

type PlanRow = typeof plans.$inferSelect;
type TenantRow = typeof tenants.$inferSelect;

export const toPlanDef = (r: PlanRow): PlanDef => ({
  code: r.code, name: r.name, description: r.description, features: r.features ?? [], limits: r.limits ?? {},
  priceUnit: r.priceUnit as PriceUnit, priceBands: r.priceBands ?? [],
});

/** Adds the built-in plans that are missing. Never changes a plan the Super Admin has edited. */
export async function ensurePlans(db: DB) {
  await db.insert(plans).values(SYSTEM_PLANS.map((p, i) => ({ ...p, isSystem: true, sortOrder: (i + 1) * 10 }))).onConflictDoNothing();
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
});

/** Everything about a company's plan: the plan, what it can use, its limits and its price. */
export function accessFor(plan: PlanDef | null, t: TenantRow) {
  const tp = tenantPlanOf(t);
  const price = plan ? priceFor(plan, tp.billingCycle, tp.quantity) : { band: null, amount: null, quantity: tp.quantity };
  return {
    plan, settings: tp,
    features: effectiveFeatures(plan, tp),
    limits: effectiveLimits(plan, tp),
    price: { ...price, amount: t.agreedPrice ?? price.amount, listAmount: price.amount, agreed: t.agreedPrice != null },
  };
}

export async function tenantAccess(db: DB, tenantId: number) {
  const [t] = await db.select().from(tenants).where(eq(tenants.id, tenantId));
  if (!t) throw new UserError("Company not found.");
  return { tenant: t, ...accessFor(await getPlan(db, t.planCode), t) };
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
  const [u] = await db.select({ n: sql<number>`count(*)::int` }).from(users).where(and(eq(users.tenantId, tenantId), eq(users.active, true)));
  const [s] = await db.select({ n: sql<number>`count(*)::int` }).from(sites).where(and(eq(sites.tenantId, tenantId), ne(sites.status, "Inactive")));
  const [e] = await db.select({ n: sql<number>`count(*)::int` }).from(employees).where(and(eq(employees.tenantId, tenantId), eq(employees.status, "Active")));
  return { users: u.n, sites: s.n, employees: e.n };
}

/** Stops the call when adding `adding` more would go over the plan's limit. */
export async function assertLimit(db: DB, tenantId: number, key: LimitKey, adding = 1) {
  const a = await tenantAccess(db, tenantId);
  const max = a.limits[key];
  if (max == null || adding <= 0) return;
  const now = (await usage(db, tenantId))[key];
  if (now + adding > max) {
    throw new UserError(`Your ${a.plan?.name ?? ""} plan allows ${max} ${LIMIT_LABELS[key].toLowerCase()}; you have ${now}${adding > 1 ? ` and are adding ${adding}` : ""}. Contact us to raise the limit.`.replace("  ", " "));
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
        throw new UserError(`Your ${a.plan?.name ?? ""} plan allows ${max} ${LIMIT_LABELS[k].toLowerCase()}; this would make ${after[k]}. Nothing was saved. Contact us to raise the limit.`.replace("  ", " "));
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
    code: p.code, name: p.name.trim(), description: p.description.trim(), features: p.features, limits: p.limits, priceUnit: p.priceUnit,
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
  if (s.planCode && !(await getPlan(db, s.planCode))) throw new UserError("Unknown plan.");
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
