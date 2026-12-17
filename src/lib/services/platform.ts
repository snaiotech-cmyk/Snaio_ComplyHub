/**
 * The Developer Admin's view of the whole platform: licences by plan, active / unused companies, usage, trials,
 * renewals and revenue; payments; renewal reminders to companies.
 */
import { and, desc, eq, gte, sql } from "drizzle-orm";
import type { DB } from "../db";
import { auditLog, payments, tenants, users } from "../db/schema";
import { daysUntil, licenceState, today } from "../licence";
import { extendByCycle } from "../plans";
import { UserError } from "./monthly";
import { notifyCompany, notifyDevelopers } from "./notify";
import { accessFor, getPlan, listPackages, listPlans, toPlanDef } from "./plans";

export const UNUSED_DAYS = 30;
const yearly = (amount: number | null, cycle: string) => (amount == null ? 0 : cycle === "monthly" ? amount * 12 : amount);

/** Everything on the Developer Admin dashboard. */
export async function platformStats(db: DB, now = today()) {
  const rows = (await db.execute(sql`
    select t.*,
      (select count(*) from employees e where e.tenant_id = t.id and e.status = 'Active')::int as employees,
      (select count(*) from users u where u.tenant_id = t.id and u.active)::int as users,
      (select count(*) from sites s where s.tenant_id = t.id and s.status <> 'Inactive')::int as sites,
      (select max(u.last_login_at) from users u where u.tenant_id = t.id) as last_login
    from tenants t where t.status <> 'platform' and t.archived_at is null order by t.id`)) as unknown as Record<string, unknown>[];
  const plans = (await listPlans(db)).map(toPlanDef);
  const pkgs = await listPackages(db);
  const planName = new Map(plans.map((p) => [p.code, p.name]));
  const cutoff = Date.parse(now) - UNUSED_DAYS * 86400000;
  const companies = rows.map((r) => {
    const t = {
      id: r.id as number, name: r.name as string, status: r.status as string, planCode: r.plan_code as string, billingCycle: r.billing_cycle as string,
      trialEndsAt: r.trial_ends_at ? String(r.trial_ends_at).slice(0, 10) : null, validTill: r.valid_till ? String(r.valid_till).slice(0, 10) : null,
      employees: Number(r.employees), users: Number(r.users), sites: Number(r.sites), lastLogin: r.last_login ? new Date(r.last_login as string) : null,
    };
    const lic = licenceState(t);
    const plan = plans.find((p) => p.code === t.planCode) ?? null;
    const a = accessFor(plan, {
      ...(r as Record<string, unknown>), planCode: t.planCode, billingCycle: t.billingCycle, quantity: Number(r.quantity), featuresOn: r.features_on, featuresOff: r.features_off,
      limitsOverride: r.limits_override, addons: r.addons, packages: r.packages, agreedPrice: r.agreed_price == null ? null : Number(r.agreed_price),
    } as never, pkgs);
    const end = t.status === "trial" ? t.trialEndsAt : t.validTill;
    return {
      ...t, licence: lic.label, expired: lic.daysLeft != null && lic.daysLeft < 0, daysLeft: end ? daysUntil(end, now) : null,
      unused: !t.lastLogin || t.lastLogin.getTime() < cutoff, price: a.price.amount, yearlyValue: t.status === "active" ? yearly(a.price.amount, t.billingCycle) : 0,
    };
  });
  const byPlan = plans.map((p) => {
    const on = companies.filter((c) => c.planCode === p.code);
    return { code: p.code, name: p.name, total: on.length, active: on.filter((c) => c.status === "active" && !c.expired).length, trial: on.filter((c) => c.status === "trial" && !c.expired).length };
  }).filter((p) => p.total > 0 || plans.length <= 6);
  const yearStart = `${now.slice(0, 4)}-01-01`;
  const monthStart = `${now.slice(0, 7)}-01`;
  const [paid] = await db.select({
    year: sql<number>`coalesce(sum(${payments.amount}) filter (where ${payments.createdAt} >= ${yearStart}::date), 0)::float`,
    month: sql<number>`coalesce(sum(${payments.amount}) filter (where ${payments.createdAt} >= ${monthStart}::date), 0)::float`,
    all: sql<number>`coalesce(sum(${payments.amount}), 0)::float`,
  }).from(payments);
  const byMonth = (await db.select({ ym: sql<string>`to_char(${payments.createdAt}, 'YYYY-MM')`, amount: sql<number>`sum(${payments.amount})::float` }).from(payments)
    .where(gte(payments.createdAt, new Date(Date.parse(monthStart) - 330 * 86400000))).groupBy(sql`1`).orderBy(sql`1`));
  return {
    companies, byPlan, planName,
    counts: {
      total: companies.length,
      active: companies.filter((c) => c.status === "active" && !c.expired).length,
      trial: companies.filter((c) => c.status === "trial" && !c.expired).length,
      expired: companies.filter((c) => c.expired).length,
      suspended: companies.filter((c) => c.status === "suspended").length,
      unused: companies.filter((c) => c.unused).length,
    },
    usage: { employees: companies.reduce((s, c) => s + c.employees, 0), users: companies.reduce((s, c) => s + c.users, 0), sites: companies.reduce((s, c) => s + c.sites, 0) },
    trialsEnding: companies.filter((c) => c.status === "trial" && c.daysLeft != null && c.daysLeft >= 0 && c.daysLeft <= 7),
    renewalsDue: companies.filter((c) => c.status === "active" && c.daysLeft != null && c.daysLeft >= 0 && c.daysLeft <= 30),
    revenue: { ...paid, recurring: companies.reduce((s, c) => s + c.yearlyValue, 0), byMonth },
  };
}

/** Records a payment: the licence becomes active and runs one more month or year; kept in payments. */
export async function recordPayment(db: DB, tenantId: number, p: { amount: number; reference: string; by?: number }) {
  const [t] = await db.select().from(tenants).where(eq(tenants.id, tenantId));
  if (!t) throw new UserError("Company not found.");
  if (!(p.amount >= 0)) throw new UserError("Enter the amount received.");
  const cycle = t.billingCycle === "monthly" ? "monthly" : "yearly";
  const validTill = extendByCycle(t.validTill, cycle);
  const line = `${today()}: paid Rs ${p.amount} for one ${cycle === "monthly" ? "month" : "year"} of ${t.planCode}, valid till ${validTill}${p.reference ? ` (${p.reference})` : ""}`;
  await db.insert(payments).values({ tenantId, amount: p.amount, cycle, planCode: t.planCode, reference: p.reference.trim().slice(0, 200) || null, validTill, createdBy: p.by ?? null });
  await db.update(tenants).set({ status: "active", validTill, notes: t.notes ? `${t.notes}\n${line}` : line }).where(eq(tenants.id, tenantId));
  await notifyCompany(db, tenantId, { kind: "renewal", title: `Payment received: licence active till ${validTill}`, body: `Thank you. Your ${(await getPlan(db, t.planCode))?.name ?? t.planCode} licence now runs till ${validTill}.`, link: "/settings/licence" });
  return validTill;
}

export async function listPayments(db: DB, tenantId?: number) {
  return db.select({ p: payments, company: tenants.name }).from(payments).innerJoin(tenants, eq(tenants.id, payments.tenantId))
    .where(tenantId ? eq(payments.tenantId, tenantId) : undefined).orderBy(desc(payments.id)).limit(500);
}

/**
 * Renewal reminders: a company whose free month or licence ends within 7 days (or 1 day) hears it once for each
 * of those days; the Developer Admin team gets one note a day listing them. Safe to run many times.
 */
export async function renewalReminders(db: DB, now = today()) {
  const list = await db.select().from(tenants).where(sql`${tenants.status} in ('trial', 'active') and ${tenants.archivedAt} is null`);
  const due: string[] = [];
  for (const t of list) {
    const end = t.status === "trial" ? t.trialEndsAt : t.validTill;
    if (!end) continue;
    const left = daysUntil(end, now);
    if (left < 0 || left > 7) continue;
    const mark = left <= 1 ? 1 : 7;
    const what = t.status === "trial" ? "free month" : "licence";
    await notifyCompany(db, t.id, {
      kind: "renewal", title: `Your ${what} ends ${left === 0 ? "today" : left === 1 ? "tomorrow" : `in ${left} days`} (${end})`,
      body: `After that your data stays safe and readable, but changes need an active licence. Reply in Chat with us to renew.`, link: "/settings/licence",
      dedupeKey: `renew-${t.id}-${end}-${mark}`,
    });
    due.push(`${t.name}: ${what} ends ${end}`);
  }
  if (due.length) await notifyDevelopers(db, { kind: "renewal", title: `${due.length} ${due.length === 1 ? "company" : "companies"} to renew this week`, body: due.join("\n"), link: "/admin", dedupeKey: `renew-dev-${now}` });
  return due.length;
}

/** The platform's activity log (Developer Admin actions and sign-ins). */
export async function platformActivity(db: DB, limit = 300) {
  return db.select({ a: auditLog, email: users.email, company: tenants.name }).from(auditLog).leftJoin(users, eq(users.id, auditLog.userId)).leftJoin(tenants, eq(tenants.id, auditLog.tenantId))
    .orderBy(desc(auditLog.id)).limit(limit);
}

/** The Developer Admin team. */
export async function listTeam(db: DB) {
  return db.select().from(users).where(and(eq(users.role, "superadmin"))).orderBy(users.name);
}
