import Link from "next/link";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { getDb } from "@/lib/db";
import { tenants, users } from "@/lib/db/schema";
import { inr } from "@/lib/format";
import { FEATURES, LIMIT_LABELS, PRICE_UNITS, type LimitKey } from "@/lib/plans";
import { accessFor, ensurePlans, getPlan, listPlans, usage } from "@/lib/services/plans";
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
  const [allPlans, plan, used] = await Promise.all([listPlans(db), getPlan(db, t.planCode), usage(db, t.id)]);
  const a = accessFor(plan, t);
  const inPlan = new Set(plan?.features ?? []);
  const switchOf = (k: string) => ((t.featuresOn ?? []).includes(k) ? "on" : (t.featuresOff ?? []).includes(k) ? "off" : "");
  const groups = [...new Set(FEATURES.map((f) => f.group))];
  return (
    <>
      <PageHead title={t.name} sub={`Company #${t.id} · created ${t.createdAt.toISOString().slice(0, 10)}`} actions={<Link className="btn secondary" href="/admin">All companies</Link>} />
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
          Now: <b>{plan?.name ?? t.planCode}</b>, {a.settings.billingCycle}, {PRICE_UNITS.find((u) => u.value === plan?.priceUnit)?.label.toLowerCase() ?? ""}
          {plan?.priceUnit !== "licence" ? ` × ${a.settings.quantity}` : ""}. List price {a.price.listAmount != null ? `Rs ${inr(a.price.listAmount, 0)}` : "not set"} per {a.settings.billingCycle === "monthly" ? "month" : "year"}
          {a.price.agreed ? `; agreed price Rs ${inr(a.price.amount ?? 0, 0)}` : ""}. Using {used.users} users, {used.sites} sites, {used.employees} active employees.
        </p>
        <form action={tenantPlanAction.bind(null, t.id)}>
          <div className="fields">
            <div className="field"><label>Plan</label><select name="planCode" defaultValue={t.planCode}>{allPlans.filter((p) => p.active || p.code === t.planCode).map((p) => <option key={p.code} value={p.code}>{p.name} ({p.code})</option>)}</select></div>
            <div className="field"><label>Billing</label><select name="billingCycle" defaultValue={t.billingCycle}><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></div>
            <div className="field"><label>Quantity bought (sites or employees, for banded plans)</label><input type="number" min={1} name="quantity" defaultValue={t.quantity} /></div>
            <div className="field"><label>Agreed price per cycle (Rs; empty = list price)</label><input type="number" min={0} name="agreedPrice" defaultValue={t.agreedPrice ?? ""} /></div>
          </div>
          <h4>Limits for this company</h4>
          <p className="small muted">Empty = the plan&apos;s limit ({(Object.keys(LIMIT_LABELS) as LimitKey[]).map((k) => `${LIMIT_LABELS[k].toLowerCase()} ${a.limits[k] ?? "no limit"}`).join(", ")} now). Type <code>-</code> for no limit.</p>
          <div className="fields">
            {(Object.keys(LIMIT_LABELS) as LimitKey[]).map((k) => {
              const v = t.limitsOverride?.[k];
              return <div className="field" key={k}><label>{LIMIT_LABELS[k]}</label><input name={`limit_${k}`} defaultValue={v === undefined ? "" : v === null ? "-" : String(v)} /></div>;
            })}
          </div>
          <h4>Features for this company</h4>
          <p className="small muted">&quot;As plan&quot; follows the plan when it changes. Switch on or off to give this company something different.</p>
          <div className="table-wrap"><table className="data"><tbody>
            {groups.flatMap((g) => [
              <tr key={g}><td colSpan={3}><b>{g}</b></td></tr>,
              ...FEATURES.filter((f) => f.group === g).map((f) => (
                <tr key={f.key}>
                  <td>{f.label}{f.status === "planned" ? <> <Badge tone="grey">coming soon</Badge></> : null}</td>
                  <td className="small">{a.features.includes(f.key) ? <Badge tone="ok">can use</Badge> : <Badge tone="grey">no</Badge>}</td>
                  <td>
                    <select name={`f_${f.key}`} defaultValue={switchOf(f.key)}>
                      <option value="">As plan ({inPlan.has(f.key) ? "included" : "not included"})</option>
                      <option value="on">Switch on</option>
                      <option value="off">Switch off</option>
                    </select>
                  </td>
                </tr>
              )),
            ])}
          </tbody></table></div>
          <div className="btnrow"><button className="btn">Save plan</button></div>
        </form>
        <form action={recordPaymentAction.bind(null, t.id)} style={{ marginTop: 12 }}>
          <div className="fields">
            <div className="field" style={{ gridColumn: "span 2" }}><label>Record a payment for one {a.settings.billingCycle === "monthly" ? "month" : "year"} (invoice no, payment ref)</label><input name="note" placeholder="INV-2027-014, UPI ref 1234" /></div>
          </div>
          <div className="btnrow"><button className="btn secondary">Payment received: extend the licence</button></div>
        </form>
      </div>
      <div className="card"><h3>Users</h3>
        <table className="data"><tbody>{us.map((x) => <tr key={x.id}><td>{x.name}</td><td>{x.email}</td><td>{x.role}</td><td>{x.active ? "Active" : "Inactive"}</td></tr>)}</tbody></table>
      </div>
    </>
  );
}
