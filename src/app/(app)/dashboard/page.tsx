import Link from "next/link";
import { sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { Flash, one, type SP } from "@/components/ui";
import { hasFeature, requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { monthLabel } from "@/lib/format";
import { buildAlerts } from "@/lib/insights";
import { isScopedRole, roleLabel } from "@/lib/roles";
import { dashboard } from "@/lib/services/dashboard";
import { dailyTasks, setupState, todayIso } from "@/lib/services/guide";
import { licenceDash, people, statutoryDash, strategy } from "@/lib/services/insights";
import { Overview } from "./overview";
import { AlertsPanel, LicencePanel, PeoplePanel, SiteCompare, SiteHrHome, StatutoryPanel, StrategyPanel } from "./panels";

export const metadata = { title: "Dashboard" };

const TABS = [
  { key: "overview", label: "Overview" }, { key: "strategy", label: "HRMS strategy" }, { key: "people", label: "Employees" },
  { key: "statutory", label: "Statutory" }, { key: "licence", label: "Licence" }, { key: "alerts", label: "Alerts" },
] as const;

export default async function Dashboard({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser();
  // Basic plan: no stored payroll data, so Quick Generate is the home page
  if (!hasFeature(u, "masters")) redirect(hasFeature(u, "quick") ? "/quick" : u.role === "owner" ? "/settings/licence" : "/settings/account");
  const db = getDb();
  const today = todayIso();
  const companyView = !isScopedRole(u.role);
  const tabs = TABS.filter((t) => t.key !== "licence" || u.role === "owner");
  const tab = u.role === "sitehr" ? "site" : (tabs.find((t) => t.key === one(sp.tab))?.key ?? "overview");

  const d = await dashboard(db, u.tenantId, u.siteIds);
  const needPeople = ["people", "alerts", "site"].includes(tab);
  const [tasks, setup, s, p, st, lic] = await Promise.all([
    companyView ? dailyTasks(db, u.tenantId, today) : Promise.resolve([]),
    companyView && tab === "overview" ? setupState(db, u.tenantId) : Promise.resolve(null),
    ["strategy", "overview"].includes(tab) && (tab === "strategy" || u.role === "division") ? strategy(db, u.tenantId, u.siteIds, today) : Promise.resolve(null),
    needPeople ? people(db, u.tenantId, u.siteIds, today) : Promise.resolve(null),
    ["statutory", "alerts"].includes(tab) || tab === "overview" ? statutoryDash(db, u.tenantId, u.siteIds, u.id, today) : Promise.resolve(null),
    (tab === "licence" || ((tab === "alerts" || tab === "overview") && companyView)) ? licenceDash(db, u.tenantId) : Promise.resolve(null),
  ]);
  const lateDay = Number(today.slice(8, 10)) > 7;
  const alertsAll = buildAlerts({
    today,
    overdueTasks: tasks.filter((t) => t.step.state === "overdue").map((t) => ({ title: t.step.title, month: monthLabel(t.year, t.month, true), href: `/guide?ym=${t.year}-${String(t.month).padStart(2, "0")}` })),
    belowMin: d.c.below_min, minUnchecked: d.c.min_unchecked,
    missing: { uan: d.c.no_uan, esi: d.c.no_esi, bank: d.c.no_bank, aadhaar: d.c.no_aadhaar },
    unverifiedRules: companyView ? d.c.unverified_rules : 0, unverifiedActs: companyView ? st?.acts.unverified ?? 0 : 0,
    licence: { label: u.licence.label, daysLeft: u.licence.daysLeft ?? null, canWrite: u.licence.canWrite },
    clraLicenceTill: companyView ? d.licenceTill : null,
    contracts: (p?.contractsEnding ?? d.contracts).filter((c) => Date.parse(c.end) - Date.parse(today) <= 60 * 86400000),
    notApproved: lateDay ? d.sites.filter((x) => x.heads && x.period_id && !["Approved", "Locked"].includes(x.status ?? "")).map((x) => ({ label: `${monthLabel(d.lastMonth.y, d.lastMonth.m, true)} at ${x.name}`, href: x.period_id ? `/monthly/${x.period_id}` : "/monthly" })) : [],
    limits: lic && companyView ? lic.limits.filter((l) => l.max != null).map((l) => ({ label: l.label, used: l.used, max: l.max! })) : [],
    openBugs: companyView ? d.c.open_bugs : 0,
  });
  // licence and payments are the Super Admin's: others are not sent to a page they cannot open
  const alerts = u.role === "owner" ? alertsAll : alertsAll.filter((a) => a.href !== "/settings/licence");

  // site view: documents built this month per site
  const docsBuilt: Record<number, number> = {};
  if (tab === "site" && d.sites.length) {
    const monthStart = `${today.slice(0, 7)}-01`;
    const rows = (await db.execute(sql`select s.id, (select count(*) from generated_docs g where g.tenant_id = ${u.tenantId} and g.created_at >= ${monthStart}::date
      and g.site_ids @> to_jsonb(array[s.id]))::int as n from sites s where s.tenant_id = ${u.tenantId} and s.id in (${sql.join(d.sites.map((x) => sql`${x.id}`), sql`, `)})`)) as unknown as { id: number; n: number }[];
    for (const r of rows) docsBuilt[r.id] = r.n;
  }
  return (
    <>
      <div className="hero">
        <h1>Welcome, {u.name.split(" ")[0]}</h1>
        <div>{u.tenantName} · {roleLabel(u.role)} · {u.licence.label}{u.allowedSiteIds ? ` · ${u.allowedSiteIds.length} site${u.allowedSiteIds.length === 1 ? "" : "s"}` : ""}</div>
      </div>
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {tab !== "site" ? (
        <nav className="tabs no-print">{tabs.map((t) => (
          <Link key={t.key} href={t.key === "overview" ? "/dashboard" : `/dashboard?tab=${t.key}`} className={t.key === tab ? "on" : undefined}>
            {t.label}{t.key === "alerts" && alerts.some((a) => a.level === "bad") ? <span className="navbadge">{alerts.filter((a) => a.level === "bad").length}</span> : null}
          </Link>
        ))}</nav>
      ) : null}
      {tab === "site" ? <SiteHrHome d={d} p={p!} alerts={alerts} docsBuilt={docsBuilt} />
        : tab === "strategy" ? <StrategyPanel s={s!} />
          : tab === "people" ? <PeoplePanel p={p!} />
            : tab === "statutory" ? <StatutoryPanel s={st!} companyView={companyView} />
              : tab === "licence" ? <LicencePanel l={lic!} />
                : tab === "alerts" ? <div className="card"><AlertsPanel alerts={alerts} /></div>
                  : (
                    <>
                      {alerts.length ? <div className="card"><h3>Alerts</h3><AlertsPanel alerts={alerts} limit={5} /></div> : null}
                      {u.role === "division" && s ? <SiteCompare d={d} s={s} /> : null}
                      <Overview d={d} tasks={tasks} setup={setup} />
                    </>
                  )}
    </>
  );
}
