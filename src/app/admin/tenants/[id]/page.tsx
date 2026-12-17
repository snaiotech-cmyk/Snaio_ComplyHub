import Link from "next/link";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Badge, Flash, Kpi, one, PageHead, type SP } from "@/components/ui";
import { Icon } from "@/components/icons";
import { getDb } from "@/lib/db";
import { tenants, users } from "@/lib/db/schema";
import { dmy, inr, int } from "@/lib/format";
import { licenceState } from "@/lib/licence";
import { FEATURES, LIMIT_KEYS, LIMIT_WORDS } from "@/lib/plans";
import { TenantPlanForm } from "@/components/tenant-plan-form";
import { listPayments } from "@/lib/services/platform";
import { roleLabel } from "@/lib/roles";
import { accessFor, ensurePackages, ensurePlans, getPlan, listPackages, listPlans, toPlanDef, usage } from "@/lib/services/plans";
import { archiveTenantAction, deleteTenantAction, restoreTenantAction, updateTenantAction } from "../../actions";
import { recordPaymentAction, tenantPlanAction } from "../../plans/actions";

const TABS = [
  { key: "overview", label: "Overview", icon: "grid" }, { key: "plan", label: "Plan and features", icon: "tag" }, { key: "billing", label: "Billing", icon: "wallet" },
  { key: "users", label: "Users", icon: "users" }, { key: "danger", label: "Archive or delete", icon: "archive" },
];
export const metadata = { title: "Company" };
const STATUS_WORD: Record<string, string> = { active: "Paid", trial: "Free demo", suspended: "Suspended" };

export default async function TenantPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const db = getDb();
  const [t] = await db.select().from(tenants).where(eq(tenants.id, Number(id)));
  if (!t || t.status === "platform") notFound();
  const tab = TABS.some((x) => x.key === one(sp.tab)) ? one(sp.tab) : "overview";
  const us = await db.select().from(users).where(eq(users.tenantId, t.id)).orderBy(users.name);
  await ensurePlans(db);
  await ensurePackages(db);
  const [allPlans, plan, used, pkgs] = await Promise.all([listPlans(db), getPlan(db, t.planCode), usage(db, t.id), listPackages(db)]);
  const a = accessFor(plan, t, pkgs);
  const pays = await listPayments(db, t.id);
  const lic = licenceState(t);
  const owner = us.find((x) => x.role === "owner");
  const liveFeatures = a.features.filter((k) => FEATURES.find((f) => f.key === k)?.status === "live").length;
  const base = `/admin/tenants/${t.id}`;
  return (
    <>
      <PageHead title={t.name} sub={`Company #${t.id} · created ${t.createdAt.toISOString().slice(0, 10)}${owner ? ` · Super Admin ${owner.name} (${owner.email})` : ""}`}
        actions={<>
          {t.archivedAt ? <Badge tone="grey">Archived</Badge> : <Badge tone={t.status === "active" ? "ok" : t.status === "trial" ? "warn" : "bad"}>{STATUS_WORD[t.status] ?? t.status}</Badge>}
          <Link className="btn secondary small" href={`/admin/chat/${t.id}`}><Icon name="chat" size={15} />Chat</Link>
          <Link className="btn secondary small" href="/admin/companies">All companies</Link>
        </>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {t.archivedAt ? <div className="alert warn">Archived on {t.archivedAt.toISOString().slice(0, 10)}: nobody in this company can sign in. <Link href={`${base}?tab=danger`}>Restore or delete</Link></div> : null}
      <nav className="seg">{TABS.map((x) => (
        <Link key={x.key} href={`${base}?tab=${x.key}`} className={`${tab === x.key ? "on" : ""}${x.key === "danger" ? " danger" : ""}`}><Icon name={x.icon} size={16} />{x.label}</Link>
      ))}</nav>

      {tab === "overview" ? (
        <>
          <div className="stats">
            <Kpi label="Plan" value={plan?.name ?? t.planCode} sub={`${a.settings.billingCycle} · ${liveFeatures} features`} />
            <Kpi label="Licence" value={lic.daysLeft != null ? `${lic.daysLeft} days` : lic.canWrite ? "Open" : "Closed"} sub={lic.label} tone={lic.canWrite ? 3 : 5} />
            <Kpi label="Employees" value={int(used.employees)} sub={`of ${a.limits.employees ?? "no limit"}`} tone={2} />
            <Kpi label="Price" value={a.price.amount != null ? `Rs ${inr(a.price.amount, 0)}` : "Not set"} sub={a.price.agreed ? "agreed price" : `list, per ${a.settings.billingCycle === "monthly" ? "month" : "year"}`} tone={6} />
          </div>
          <div className="card">
            <h3>Company details</h3>
            <form action={updateTenantAction.bind(null, t.id)}><div className="fields">
              <div className="field"><label>Company name</label><input type="text" name="name" defaultValue={t.name} required /></div>
              <div className="field"><label>Status</label><select name="status" defaultValue={t.status}><option value="trial">Free demo</option><option value="active">Paid</option><option value="suspended">Suspended (read only)</option></select></div>
              <div className="field"><label>Demo ends</label><input type="date" name="trialEndsAt" defaultValue={t.trialEndsAt ?? ""} /></div>
              <div className="field"><label>Licence valid till</label><input type="date" name="validTill" defaultValue={t.validTill ?? ""} /></div>
              <div className="field"><label>Contact email</label><input type="email" name="contactEmail" defaultValue={t.contactEmail ?? ""} /></div>
              <div className="field"><label>Contact phone</label><input type="text" name="contactPhone" defaultValue={t.contactPhone ?? ""} /></div>
              <div className="field" style={{ gridColumn: "1 / -1" }}><label>Notes (invoice no, payment ref)</label><textarea name="notes" defaultValue={t.notes ?? ""} /></div>
            </div><div className="btnrow"><button className="btn"><Icon name="check" size={16} />Save details</button></div></form>
          </div>
        </>
      ) : null}

      {tab === "plan" ? (
        <div className="card">
          <h3>Plan and features</h3>
          <p className="small muted">Pick a plan and its features, limits and price fill in at once. Switch single features or limits for this company only below it.
            Using now: {LIMIT_KEYS.map((k) => `${used[k]} ${LIMIT_WORDS[k]}`).join(", ")}.</p>
          <TenantPlanForm
            plans={allPlans.map((p) => ({ ...toPlanDef(p), active: p.active }))}
            packages={pkgs}
            used={used}
            action={tenantPlanAction.bind(null, t.id)}
            current={{
              planCode: t.planCode, billingCycle: a.settings.billingCycle, quantity: t.quantity, agreedPrice: t.agreedPrice ?? null,
              featuresOn: a.settings.featuresOn, featuresOff: a.settings.featuresOff, limitsOverride: a.settings.limitsOverride,
              addons: a.settings.addons ?? {}, packages: a.settings.packages ?? [],
            }}
          />
        </div>
      ) : null}

      {tab === "billing" ? (
        <div className="grid g2">
          <div className="card">
            <h3>Payment received</h3>
            <p className="small muted">Records the payment and extends the licence by one {a.settings.billingCycle === "monthly" ? "month" : "year"}. The status becomes Paid.</p>
            <form action={recordPaymentAction.bind(null, t.id)}>
              <div className="fields">
                <div className="field"><label>Amount (Rs)</label><input type="number" min={0} name="amount" defaultValue={a.price.amount ?? ""} required /></div>
                <div className="field"><label>Reference (UPI / bank)</label><input type="text" name="note" placeholder="UPI ref 1234" /></div>
              </div>
              <div className="btnrow"><button className="btn"><Icon name="wallet" size={16} />Record and extend</button></div>
            </form>
          </div>
          <div className="card"><h3>Payments</h3>
            {pays.length ? <table className="data"><thead><tr><th>Date</th><th className="num">Amount</th><th>Plan</th><th>Valid till</th><th>Reference</th></tr></thead><tbody>
              {pays.map(({ p }) => <tr key={p.id}><td>{p.createdAt.toISOString().slice(0, 10)}</td><td className="num">Rs {inr(p.amount, 0)}</td><td>{p.planCode} {p.cycle}</td><td>{dmy(p.validTill)}</td><td className="small">{p.reference}</td></tr>)}
            </tbody></table> : <div className="empty"><div className="ico"><Icon name="wallet" size={22} /></div>No payments yet.</div>}
          </div>
        </div>
      ) : null}

      {tab === "users" ? (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Email confirmed</th><th>Last sign-in</th></tr></thead>
          <tbody>{us.map((x) => <tr key={x.id}><td><b>{x.name}</b></td><td>{x.email}</td><td>{roleLabel(x.role)}</td><td><Badge>{x.active ? "Active" : "Inactive"}</Badge></td>
            <td>{x.emailVerifiedAt ? "Yes" : <span className="muted">Not yet</span>}</td><td>{x.lastLoginAt ? x.lastLoginAt.toISOString().slice(0, 10) : <span className="muted">never</span>}</td></tr>)}</tbody>
        </table></div>
      ) : null}

      {tab === "danger" ? (
        t.archivedAt ? (
          <div className="grid g2">
            <div className="card">
              <h3>Restore</h3>
              <p className="small muted">The company comes back to the list and its users can sign in again. Nothing was lost.</p>
              <form action={restoreTenantAction.bind(null, t.id)}><button className="btn"><Icon name="check" size={16} />Restore company</button></form>
            </div>
            <div className="card danger-zone">
              <h3>Delete for ever</h3>
              <p className="small">Erases the company and <b>every</b> record of it: employees, payroll, registers, files, users. This cannot be undone.</p>
              <form action={deleteTenantAction.bind(null, t.id)}>
                <div className="field"><label>Type <b>{t.name}</b> to confirm</label><input type="text" name="confirmName" required autoComplete="off" /></div>
                <div className="btnrow"><button className="btn danger solid"><Icon name="trash" size={16} />Delete for ever</button></div>
              </form>
            </div>
          </div>
        ) : (
          <div className="card danger-zone">
            <h3>Archive this company</h3>
            <p className="small">Everyone in {t.name} is signed out and cannot sign in. The company leaves the list but its data stays: you can restore it, or delete it for ever from the Archived list.</p>
            <p className="small muted">To stop work but keep sign-in for reading, set the status to Suspended on the Overview tab instead.</p>
            <form action={archiveTenantAction.bind(null, t.id)}><button className="btn danger"><Icon name="archive" size={16} />Archive company</button></form>
          </div>
        )
      ) : null}
    </>
  );
}
