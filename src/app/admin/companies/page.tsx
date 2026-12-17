import Link from "next/link";
import { sql } from "drizzle-orm";
import { Badge, Flash, Kpi, one, PageHead, type SP } from "@/components/ui";
import { Icon } from "@/components/icons";
import { initials } from "@/components/user-foot";
import { swatch } from "@/components/brand";
import { getDb } from "@/lib/db";
import { dmy, int } from "@/lib/format";
import { licenceState } from "@/lib/licence";
import { ensurePackages, ensurePlans, listPackages, listPlans, toPlanDef } from "@/lib/services/plans";
import { TenantPlanForm } from "@/components/tenant-plan-form";
import { createTenantAction, restoreTenantAction } from "../actions";

export const metadata = { title: "Companies" };

const VIEWS = [
  { key: "all", label: "All" }, { key: "active", label: "Paid" }, { key: "trial", label: "Free demo" },
  { key: "suspended", label: "Suspended" }, { key: "archived", label: "Archived" },
] as const;
const STATUS_WORD: Record<string, string> = { active: "Paid", trial: "Free demo", suspended: "Suspended" };

interface Row {
  id: number; name: string; status: string; plan_code: string; billing_cycle: string; trial_ends_at: string | null; valid_till: string | null; archived_at: Date | null;
  employees: number; users: number; last_login: Date | null; contact_email: string | null;
}

export default async function Companies({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const view = VIEWS.some((v) => v.key === one(sp.view)) ? one(sp.view) : "all";
  const q = one(sp.q).trim().toLowerCase();
  const db = getDb();
  await ensurePlans(db);
  await ensurePackages(db);
  const plans = await listPlans(db, { activeOnly: true });
  const pkgs = await listPackages(db);
  const planName = new Map(plans.map((p) => [p.code, p.name]));
  const all = (await db.execute(sql`
    select t.*, (select count(*) from employees e where e.tenant_id = t.id and e.status = 'Active')::int as employees,
      (select count(*) from users u where u.tenant_id = t.id)::int as users,
      (select max(u.last_login_at) from users u where u.tenant_id = t.id) as last_login
    from tenants t where t.status <> 'platform' order by t.id desc`)) as unknown as Row[];
  const count = (k: string) => all.filter((t) => (k === "archived" ? t.archived_at : !t.archived_at && (k === "all" || t.status === k))).length;
  const rows = all.filter((t) => (view === "archived" ? t.archived_at : !t.archived_at && (view === "all" || t.status === view)))
    .filter((t) => !q || `${t.name} ${t.contact_email ?? ""} ${t.id}`.toLowerCase().includes(q));
  const live = all.filter((t) => !t.archived_at);
  const lic = (t: Row) => licenceState({ status: t.status, trialEndsAt: t.trial_ends_at ? String(t.trial_ends_at).slice(0, 10) : null, validTill: t.valid_till ? String(t.valid_till).slice(0, 10) : null });
  return (
    <>
      <PageHead title="Companies" sub="Create, edit, suspend, archive or delete customer companies. Open one to change its plan and features."
        actions={<a className="btn" href="#new"><Icon name="plus" size={16} />New company</a>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="stats">
        <Kpi label="Companies" value={int(live.length)} sub={`${count("archived")} archived`} />
        <Kpi label="Paid" value={int(count("active"))} tone={3} />
        <Kpi label="Free demo" value={int(count("trial"))} tone={4} />
        <Kpi label="Employees managed" value={int(live.reduce((n, t) => n + t.employees, 0))} tone={2} />
      </div>
      <div className="toolbar">
        <div className="chips">{VIEWS.map((v) => (
          <Link key={v.key} className={`chip${view === v.key ? " on" : ""}`} href={`/admin/companies?view=${v.key}${q ? `&q=${encodeURIComponent(q)}` : ""}`}>{v.label}<span className="n">{count(v.key)}</span></Link>
        ))}</div>
        <form><input type="hidden" name="view" value={view} /><input type="search" name="q" defaultValue={q} placeholder="Search name, email or #" /><button className="btn secondary">Search</button></form>
      </div>
      {rows.length ? (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>Company</th><th>Plan</th><th>Status</th><th>Licence till</th><th className="num">Employees</th><th className="num">Users</th><th>Last sign-in</th><th></th></tr></thead>
          <tbody>{rows.map((t) => (
            <tr key={t.id}>
              <td><Link href={`/admin/tenants/${t.id}`} className="co-name"><span className="avatar" style={{ background: swatch(t.name) }}>{initials(t.name)}</span><span><b>{t.name}</b><span>#{t.id}{t.contact_email ? ` · ${t.contact_email}` : ""}</span></span></Link></td>
              <td>{planName.get(t.plan_code) ?? t.plan_code} <span className="small muted">{t.billing_cycle}</span></td>
              <td>{t.archived_at ? <Badge tone="grey">Archived</Badge> : <Badge tone={t.status === "active" ? "ok" : t.status === "trial" ? "warn" : "bad"}>{STATUS_WORD[t.status] ?? t.status}</Badge>}
                <div className="small muted">{t.archived_at ? `since ${new Date(t.archived_at).toISOString().slice(0, 10)}` : lic(t).label}</div></td>
              <td>{dmy(t.valid_till ? String(t.valid_till) : t.trial_ends_at ? String(t.trial_ends_at) : null)}</td>
              <td className="num">{int(t.employees)}</td><td className="num">{t.users}</td>
              <td>{t.last_login ? new Date(t.last_login).toISOString().slice(0, 10) : <span className="muted">never</span>}</td>
              <td className="right">{t.archived_at ? (
                <div className="btnrow" style={{ marginTop: 0, justifyContent: "flex-end" }}>
                  <form action={restoreTenantAction.bind(null, t.id)}><button className="btn secondary small">Restore</button></form>
                  <Link className="btn danger small" href={`/admin/tenants/${t.id}?tab=danger`}>Delete…</Link>
                </div>
              ) : <Link className="btn secondary small" href={`/admin/tenants/${t.id}`}>Open</Link>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <div className="card empty"><div className="ico"><Icon name="building" size={24} /></div>{q ? `No company matches “${q}”.` : view === "archived" ? "No archived companies." : "No companies here yet."}</div>}

      <div className="card" id="new" style={{ marginTop: 20 }}>
        <h3>New company</h3>
        <p className="small muted">Pick a plan below: its features, limits and price fill in at once, and you can switch features on or off and add logins, sites or employees. The company's Super Admin signs in with this email and password.</p>
        <form action={createTenantAction}><div className="fields">
          <div className="field"><label>Company name</label><input type="text" name="companyName" required /></div>
          <div className="field"><label>Super Admin name</label><input type="text" name="ownerName" required /></div>
          <div className="field"><label>Super Admin email</label><input type="email" name="ownerEmail" required /></div>
          <div className="field"><label>Starting password</label><input type="password" name="password" required autoComplete="new-password" /></div>
          <div className="field"><label>Free demo days</label><input type="number" name="trialDays" defaultValue={Number(process.env.TRIAL_DAYS ?? 30)} /></div>
        </div>
        <h3 style={{ marginTop: 18 }}>Plan, features and add-ons</h3>
        <TenantPlanForm embedded plans={plans.map((p) => ({ ...toPlanDef(p), active: p.active }))} packages={pkgs}
          used={{ users: 0, siteHrs: 0, divisionManagers: 0, sites: 0, employees: 0 }}
          current={{ planCode: "standard", billingCycle: "yearly", quantity: 1, agreedPrice: null, featuresOn: [], featuresOff: [], limitsOverride: {}, addons: {}, packages: [] }} />
        <div className="btnrow"><button className="btn"><Icon name="plus" size={16} />Create company</button></div></form>
      </div>
    </>
  );
}
