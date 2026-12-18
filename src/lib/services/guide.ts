/** Loads the facts for the guide map, the setup wizard and the dashboard's tasks and badges. */
import { and, desc, eq, sql } from "drizzle-orm";
import type { DB } from "../db";
import { companyProfile, filingFiles, monthTasks, periods, tenants } from "../db/schema";
import { MASTERS } from "../masters-guide";
import { featureForPath } from "../plans";
import { monthGuide, setupProgress, setupSteps, summary, type MonthFacts, type SetupFacts, type StepView } from "../guide";

const q = async <T>(db: DB, s: ReturnType<typeof sql>) => (await db.execute(s)) as unknown as T[];
export const todayIso = () => new Date().toISOString().slice(0, 10);

export async function monthFacts(db: DB, tenantId: number, year: number, month: number, today = todayIso()): Promise<MonthFacts & { periodIds: number[] }> {
  const [sites] = await q<{ n: number }>(db, sql`select count(*)::int as n from sites where tenant_id = ${tenantId} and status = 'Active'`);
  const pers = await q<{ id: number; status: string; att: number }>(db, sql`
    select p.id, p.status, (select count(*) from attendance a where a.period_id = p.id)::int as att
    from periods p where p.tenant_id = ${tenantId} and p.year = ${year} and p.month = ${month}`);
  const [t] = await q<{ tds: number; pt: number; lwf: number; pf: number; esi: number }>(db, sql`
    select coalesce(sum(r.tds),0)::float as tds, coalesce(sum(r.pt),0)::float as pt, coalesce(sum(r.lwf_employee + r.lwf_employer),0)::float as lwf,
      coalesce(sum(r.epf_employee + r.epf_employer),0)::float as pf, coalesce(sum(r.esi_employee + r.esi_employer),0)::float as esi
    from payroll_records r join periods p on p.id = r.period_id where r.tenant_id = ${tenantId} and p.year = ${year} and p.month = ${month}`);
  const tasks = await db.select().from(monthTasks).where(and(eq(monthTasks.tenantId, tenantId), eq(monthTasks.year, year), eq(monthTasks.month, month)));
  const kinds = await db.selectDistinct({ k: filingFiles.kind }).from(filingFiles).where(and(eq(filingFiles.tenantId, tenantId), eq(filingFiles.year, year), eq(filingFiles.month, month)));
  return {
    filings: kinds.map((x) => x.k), year, month, today, activeSites: sites?.n ?? 0, periodIds: pers.map((p) => p.id),
    periods: pers.map((p) => ({ status: p.status, hasAttendance: p.att > 0 })),
    tasks: Object.fromEntries(tasks.map((x) => [x.taskKey, { at: x.doneAt.toISOString(), by: x.doneBy, note: x.note }])),
    totals: t ?? { tds: 0, pt: 0, lwf: 0, pf: 0, esi: 0 },
  };
}

/** Wage months to show: the ones with periods (newest first), plus last month when it was not opened yet. */
export async function guideMonths(db: DB, tenantId: number, today = todayIso(), limit = 6) {
  const rows = await db.selectDistinct({ year: periods.year, month: periods.month }).from(periods).where(eq(periods.tenantId, tenantId))
    .orderBy(desc(periods.year), desc(periods.month)).limit(limit);
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  const last = m === 1 ? { year: y - 1, month: 12 } : { year: y, month: m - 1 };
  if (!rows.some((r) => r.year === last.year && r.month === last.month)) rows.unshift(last);
  return rows.sort((a, b) => b.year * 100 + b.month - (a.year * 100 + a.month)).slice(0, limit);
}

export async function monthGuideFor(db: DB, tenantId: number, year: number, month: number, today = todayIso()) {
  const facts = await monthFacts(db, tenantId, year, month, today);
  const steps = monthGuide(facts);
  return { facts, steps, summary: summary(steps) };
}

export interface DailyTask { year: number; month: number; step: StepView }

/** Steps overdue or due in the next 7 days, across the recent wage months. */
export async function dailyTasks(db: DB, tenantId: number, today = todayIso()): Promise<DailyTask[]> {
  // a company still setting up (no site yet) has no monthly work: no "overdue" on the first day
  const [hasSite] = await q<{ n: number }>(db, sql`select count(*)::int as n from sites where tenant_id = ${tenantId}`);
  if (!hasSite?.n) return [];
  const soon = new Date(Date.parse(today) + 7 * 86400000).toISOString().slice(0, 10);
  const out: DailyTask[] = [];
  for (const mm of await guideMonths(db, tenantId, today, 3)) {
    const { steps } = await monthGuideFor(db, tenantId, mm.year, mm.month, today);
    for (const s of steps) {
      if (s.state === "overdue" || ((s.state === "next" || s.state === "due") && s.due <= soon)) out.push({ ...mm, step: s });
    }
  }
  return out.sort((a, b) => (a.step.state === "overdue" ? 0 : 1) - (b.step.state === "overdue" ? 0 : 1) || a.step.due.localeCompare(b.step.due));
}

export async function setupFacts(db: DB, tenantId: number): Promise<SetupFacts> {
  const [c] = await db.select().from(companyProfile).where(eq(companyProfile.tenantId, tenantId));
  const [t] = await db.select({ p: tenants.setupProgress }).from(tenants).where(eq(tenants.id, tenantId));
  const [n] = await q<Record<string, number>>(db, sql`select
    (select count(*) from clients where tenant_id = ${tenantId})::int as clients,
    (select count(*) from sites where tenant_id = ${tenantId})::int as sites,
    (select count(*) from employees where tenant_id = ${tenantId})::int as employees,
    (select count(*) from placements where tenant_id = ${tenantId})::int as placements,
    ((select count(*) from bank_layouts where tenant_id = ${tenantId}) + (select count(*) from bank_templates where tenant_id = ${tenantId}))::int as bank,
    (select count(*) from site_doc_offs where tenant_id = ${tenantId})::int as offs,
    (select count(*) from salary_templates where tenant_id = ${tenantId})::int as tpls,
    (select count(*) from periods where tenant_id = ${tenantId})::int as periods`);
  const noRules = await q<{ s: string }>(db, sql`select distinct s.state_name as s from sites s where s.tenant_id = ${tenantId}
    and not exists (select 1 from statutory_configs c where c.tenant_id = ${tenantId} and c.active and c.state_name in (s.state_name, 'All States'))`);
  const noMw = await q<{ s: string }>(db, sql`select distinct s.state_name as s from sites s where s.tenant_id = ${tenantId}
    and not exists (select 1 from minimum_wages m where m.tenant_id = ${tenantId} and m.active and m.state_name = s.state_name)`);
  const progress = (t?.p ?? {}) as { skipped?: string[] };
  return {
    company: {
      name: !!c?.companyName, address: !!c?.companyAddress, pf: !!c?.pfCode, esi: !!c?.esiCode, signatory: !!c?.authorisedSignatory,
      logo: !!c?.logoId, pan: !!c?.panNo, gstin: !!c?.gstin,
    },
    clients: n.clients, sites: n.sites, employees: n.employees, placements: n.placements, bankLayouts: n.bank, periods: n.periods,
    siteStatesWithoutRules: noRules.map((r) => r.s), siteStatesWithoutMinWage: noMw.map((r) => r.s), skipped: progress.skipped ?? [], siteChoices: n.offs, salaryTemplates: n.tpls,
  };
}

export async function setupState(db: DB, tenantId: number) {
  const steps = setupSteps(await setupFacts(db, tenantId));
  const [t] = await db.select({ done: tenants.setupCompletedAt }).from(tenants).where(eq(tenants.id, tenantId));
  return { steps, progress: setupProgress(steps), completedAt: t?.done ?? null };
}

/** Red badges for the side menu: overdue guide steps and months waiting for action. */
export async function navBadges(db: DB, tenantId: number, today = todayIso(), siteIds?: number[] | null) {
  const ids = siteIds ? (siteIds.length ? sql.join(siteIds.map((i) => sql`${i}`), sql`, `) : sql`null`) : null;
  // company-wide filing steps are the Super Admin's; a site HR or division only gets their own sites' counts
  const tasks = ids ? [] : await dailyTasks(db, tenantId, today);
  const [p] = await q<{ n: number }>(db, sql`select count(*)::int as n from periods where tenant_id = ${tenantId} and status in ('Open', 'Attendance Validated', 'Payroll Processed') ${ids ? sql`and site_id in (${ids})` : sql``}`);
  const [j] = await q<{ n: number }>(db, sql`select count(*)::int as n from joinings j where j.tenant_id = ${tenantId} and j.status <> 'Completed'
    ${ids ? sql`and j.placement_id in (select id from placements where site_id in (${ids}))` : sql``}`);
  return { guide: tasks.filter((t) => t.step.state === "overdue").length, monthly: p?.n ?? 0, joining: j?.n ?? 0 };
}

/** The masters this plan has, with how many entries each has. */
export async function mastersFor(db: DB, tenantId: number, features: string[]) {
  const list = MASTERS.filter((m) => { const f = featureForPath(m.href); return !f || features.includes(f); });
  const tables = list.filter((m) => m.table);
  const [n] = tables.length ? await q<Record<string, number>>(db, sql`select ${sql.join(tables.map((m) => sql`(select count(*) from ${sql.identifier(m.table!)} where tenant_id = ${tenantId})::int as ${sql.identifier(m.key)}`), sql`, `)}`) : [{}];
  return list.map((m) => ({ ...m, count: m.table ? Number((n as Record<string, number>)[m.key] ?? 0) : null }));
}
