import Link from "next/link";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { getDb } from "@/lib/db";
import { tenants, users } from "@/lib/db/schema";
import { inr } from "@/lib/format";
import { LIMIT_KEYS, LIMIT_WORDS } from "@/lib/plans";
import { TenantPlanForm } from "@/components/tenant-plan-form";
import { listPayments } from "@/lib/services/platform";
import { roleLabel } from "@/lib/roles";
import { accessFor, ensurePackages, ensurePlans, getPlan, listPackages, listPlans, toPlanDef, usage } from "@/lib/services/plans";
import { updateTenantAction } from "../../actions";
import { recordPaymentAction, tenantPlanAction } from "../../plans/actions";

export default async function TenantPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const db = getDb();
  const [t] = await db.select().from(tenants).where(eq(tenants.id, Number(id)));
  if (!t) notFound();
  const us = await db.select().from(users).where(eq(users.tenantId, t.id));
  await ensurePlans(db);
  await ensurePackages(db);
  const [allPlans, plan, used, pkgs] = await Promise.all([listPlans(db), getPlan(db, t.planCode), usage(db, t.id), listPackages(db)]);
  const a = accessFor(plan, t, pkgs);
  const pays = await listPayments(db, t.id);
  return (
    <>
      <PageHead title={t.name} sub={`Company #${t.id} · created ${t.createdAt.toISOString().slice(0, 10)}`} actions={<Link className="btn secondary" href="/admin/companies">All companies</Link>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="card">
        <h3>Licence</h3>
        <form action={updateTenantAction.bind(null, t.id)}><div className="fields">
          <div className="field"><label>Status</label><select name="status" defaultValue={t.status}><option value="trial">Free demo</option><option value="active">Active (paid)</option><option value="suspended">Suspended</option></select></div>
          <div className="field"><label>Demo ends</label><input type="date" name="trialEndsAt" defaultValue={t.trialEndsAt ?? ""} /></div>
          <div className="field"><label>Licence valid till</label><input type="date" name="validTill" defaultValue={t.validTill ?? ""} /></div>
          <div className="field"><label>Contact email</label><input type="email" name="contactEmail" defaultValue={t.contactEmail ?? ""} /></div>
          <div className="field"><label>Contact phone</label><input type="text" name="contactPhone" defaultValue={t.contactPhone ?? ""} /></div>
          <div className="field" style={{ gridColumn: "1 / -1" }}><label>Notes (invoice no, payment ref)</label><textarea name="notes" defaultValue={t.notes ?? ""} /></div>
        </div><div className="btnrow"><button className="btn">Save</button></div></form>
      </div>
      <div className="card">
        <h3>Plan</h3>
        <p className="small muted">
          Now: <b>{plan?.name ?? t.planCode}</b>, {a.settings.billingCycle}, {plan?.priceUnit === "licence" ? `${a.settings.quantity} licence${a.settings.quantity > 1 ? "s" : ""}` : `${a.settings.quantity} ${plan?.priceUnit ?? ""}`}.
          List price {a.price.listAmount != null ? `Rs ${inr(a.price.listAmount, 0)}` : "not set"} per {a.settings.billingCycle === "monthly" ? "month" : "year"}
          {a.price.agreed ? `; agreed price Rs ${inr(a.price.amount ?? 0, 0)}` : ""}. Using {LIMIT_KEYS.map((k) => `${used[k]} ${LIMIT_WORDS[k]}`).join(", ")}.
        </p>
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
        <form action={recordPaymentAction.bind(null, t.id)} style={{ marginTop: 12 }}>
          <div className="fields">
            <div className="field"><label>Amount received (Rs)</label><input type="number" min={0} name="amount" defaultValue={a.price.amount ?? ""} required /></div>
            <div className="field" style={{ gridColumn: "span 2" }}><label>Payment for one {a.settings.billingCycle === "monthly" ? "month" : "year"}: reference (UPI / bank ref)</label><input name="note" placeholder="UPI ref 1234" /></div>
          </div>
          <div className="btnrow"><button className="btn secondary">Payment received: extend the licence</button></div>
        </form>
      </div>
      <div className="grid g2">
        <div className="card"><h3>Users</h3>
          <table className="data"><tbody>{us.map((x) => <tr key={x.id}><td>{x.name}</td><td>{x.email}</td><td>{roleLabel(x.role)}</td><td>{x.active ? "Active" : "Inactive"}</td><td className="small">{x.emailVerifiedAt ? "email confirmed" : "email not confirmed yet"}</td></tr>)}</tbody></table>
        </div>
        <div className="card"><h3>Payments</h3>
          {pays.length ? <table className="data"><thead><tr><th>Date</th><th className="num">Amount</th><th>Plan</th><th>Valid till</th><th>Reference</th></tr></thead><tbody>
            {pays.map(({ p }) => <tr key={p.id}><td>{p.createdAt.toISOString().slice(0, 10)}</td><td className="num">Rs {inr(p.amount, 0)}</td><td>{p.planCode} {p.cycle}</td><td>{p.validTill}</td><td className="small">{p.reference}</td></tr>)}
          </tbody></table> : <p className="small muted">No payments recorded yet.</p>}
          <p><Link className="btn secondary small" href={`/admin/chat/${t.id}`}>Chat with this company</Link></p>
        </div>
      </div>
    </>
  );
}
