import { Badge, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { dmy, inr, PRODUCT } from "@/lib/format";
import { FEATURES, featureLabel, LIMIT_LABELS, PRICE_UNITS, type LimitKey } from "@/lib/plans";
import { tenantAccess, usage } from "@/lib/services/plans";

export const metadata = { title: "Licence" };

export default async function LicencePage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser();
  const db = getDb();
  const [a, used] = await Promise.all([tenantAccess(db, u.tenantId), usage(db, u.tenantId)]);
  const t = a.tenant;
  const need = one(sp.need);
  const cycle = a.settings.billingCycle === "monthly" ? "month" : "year";
  const unit = a.plan?.priceUnit ?? "licence";
  const groups = [...new Set(FEATURES.map((f) => f.group))];
  return (
    <>
      <PageHead title="Licence and plan" />
      {need ? <div className="alert warn">{featureLabel(need)} is not included in your {a.plan?.name ?? ""} plan. Contact us to add it or to move to a bigger plan.</div> : null}
      <div className="grid g2">
        <div className="card">
          <h3>{a.plan?.name ?? t.planCode} plan</h3>
          {a.plan?.description ? <p className="small muted">{a.plan.description}</p> : null}
          <table className="data"><tbody>
            <tr><td>Company</td><td>{t.name}</td></tr>
            <tr><td>Status</td><td>{u.licence.label}</td></tr>
            <tr><td>Free month ends</td><td>{dmy(t.trialEndsAt)}</td></tr>
            <tr><td>Licence valid till</td><td>{dmy(t.validTill) || "Not activated yet"}</td></tr>
            <tr><td>Billing</td><td>{a.settings.billingCycle === "monthly" ? "Monthly" : "Yearly"}</td></tr>
            {unit !== "licence" ? <tr><td>{PRICE_UNITS.find((x) => x.value === unit)?.label}</td><td>{a.settings.quantity}</td></tr> : null}
            <tr><td>Price</td><td>{a.price.amount ? `Rs ${inr(a.price.amount, 0)} per ${cycle} + GST` : "As quoted"}</td></tr>
          </tbody></table>
          <p className="small">Every plan starts with one free month. When the free month or the licence ends, your data stays safe and readable; changes need an active licence. To activate, renew or change plan, contact {process.env.SELLER_GST_ENTITY || `the ${PRODUCT} team`}.</p>
        </div>
        <div className="card">
          <h3>Limits</h3>
          <table className="data"><thead><tr><th>What</th><th className="num">Using</th><th className="num">Allowed</th></tr></thead><tbody>
            {(Object.keys(LIMIT_LABELS) as LimitKey[]).map((k) => {
              const max = a.limits[k];
              return <tr key={k}><td>{LIMIT_LABELS[k]}</td><td className="num">{used[k]}</td><td className="num">{max == null ? "No limit" : max}{max != null && used[k] >= max ? <> <Badge tone="warn">full</Badge></> : null}</td></tr>;
            })}
          </tbody></table>
        </div>
      </div>
      <div className="card">
        <h3>What your plan includes</h3>
        {groups.map((g) => (
          <div key={g}>
            <div className="small muted" style={{ marginTop: 8 }}><b>{g}</b></div>
            <ul style={{ margin: "4px 0" }}>
              {FEATURES.filter((f) => f.group === g).map((f) => {
                const on = a.features.includes(f.key);
                return (
                  <li key={f.key} className={on ? "" : "muted"}>
                    {on ? "✓ " : "– "}{f.label}
                    {f.status === "planned" ? <> <Badge tone="grey">coming soon</Badge></> : null}
                    {!on ? <span className="small"> (not in your plan)</span> : null}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </>
  );
}
