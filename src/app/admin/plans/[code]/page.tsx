import Link from "next/link";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { getDb } from "@/lib/db";
import { plans } from "@/lib/db/schema";
import { ADDON_LABELS, EMPLOYEE_BAND, FEATURES, LIMIT_KEYS, LIMIT_LABELS, PRICE_UNITS } from "@/lib/plans";
import { ensurePlans } from "@/lib/services/plans";
import { deletePlanAction, savePlanAction } from "../actions";

export default async function PlanEdit({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: SP }) {
  const { code } = await params;
  const sp = await searchParams;
  const db = getDb();
  await ensurePlans(db);
  const [p] = await db.select().from(plans).where(eq(plans.code, code));
  if (!p) notFound();
  const groups = [...new Set(FEATURES.map((f) => f.group))];
  const bands = [...p.priceBands, ...Array.from({ length: Math.max(2, 8 - p.priceBands.length) }, () => null)];
  return (
    <>
      <PageHead title={`${p.name} plan`} sub={<>Code <code>{p.code}</code>{p.isSystem ? " · built-in plan" : " · custom plan"}</>} actions={<Link className="btn secondary" href="/admin/plans">All plans</Link>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <form action={savePlanAction.bind(null, p.code)}>
        <div className="card">
          <h3>Plan</h3>
          <div className="fields">
            <div className="field"><label>Name</label><input name="name" defaultValue={p.name} required /></div>
            <div className="field"><label>Order on lists</label><input type="number" name="sortOrder" defaultValue={p.sortOrder} /></div>
            <div className="field" style={{ gridColumn: "1 / -1" }}><label>Description (shown to customers)</label><textarea name="description" defaultValue={p.description} /></div>
            <div className="field"><label><input type="checkbox" name="public" defaultChecked={p.public} /> Offer at sign-up</label></div>
            <div className="field"><label><input type="checkbox" name="active" defaultChecked={p.active} disabled={p.isSystem} /> In use{p.isSystem ? " (built-in plans stay in use)" : ""}</label>{p.isSystem ? <input type="hidden" name="active" value="on" /> : null}</div>
          </div>
        </div>
        <div className="card">
          <h3>Price</h3>
          <div className="fields">
            <div className="field"><label>Price is based on</label><select name="priceUnit" defaultValue={p.priceUnit}>{PRICE_UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}</select></div>
          </div>
          <p className="small muted">Bands follow on without gaps: 1–10, 11–20, 21–30… Leave &quot;to&quot; empty on the last band for &quot;and more&quot;. For a licence plan use a single band from 1: the price is per licence. For sites or employees, the number a company buys is also its limit.</p>
          <table className="data"><thead><tr><th>From</th><th>To</th><th>Monthly price (Rs)</th><th>Yearly price (Rs)</th></tr></thead><tbody>
            {bands.map((b, i) => (
              <tr key={i}>
                <td><input type="number" min={1} name={`band_from_${i}`} defaultValue={b?.from ?? ""} style={{ width: 90 }} /></td>
                <td><input type="number" min={1} name={`band_to_${i}`} defaultValue={b?.to ?? ""} style={{ width: 90 }} /></td>
                <td><input type="number" min={0} step="1" name={`band_monthly_${i}`} defaultValue={b?.monthly ?? ""} /></td>
                <td><input type="number" min={0} step="1" name={`band_yearly_${i}`} defaultValue={b?.yearly ?? ""} /></td>
              </tr>
            ))}
          </tbody></table>
        </div>
        <div className="card">
          <h3>Limits per licence</h3>
          <p className="small muted">Empty = no limit. A company that buys more than one licence gets these limits times the licences, plus its add-ons.</p>
          <div className="fields">
            {LIMIT_KEYS.map((k) => (
              <div className="field" key={k}><label>{LIMIT_LABELS[k]}</label><input type="number" min={0} name={`limit_${k}`} defaultValue={p.limits?.[k] ?? ""} /></div>
            ))}
          </div>
        </div>
        <div className="card">
          <h3>Add-ons sold with this plan</h3>
          <p className="small muted">Tick what a company on this plan can buy on top of its licences, and the price of one. Employees are sold in bands of {EMPLOYEE_BAND}: the price is per band. <Link href="/admin/packages">Packages</Link> use these prices less their discount.</p>
          <table className="data"><thead><tr><th>Sold</th><th>Add-on</th><th>Monthly price (Rs)</th><th>Yearly price (Rs)</th></tr></thead><tbody>
            {LIMIT_KEYS.map((k) => {
              const ap = p.addonPrices?.[k];
              return (
                <tr key={k}>
                  <td><input type="checkbox" name={`addon_sold_${k}`} defaultChecked={!!ap} /></td>
                  <td>{ADDON_LABELS[k]}</td>
                  <td><input type="number" min={0} step="1" name={`addon_monthly_${k}`} defaultValue={ap?.monthly ?? 0} /></td>
                  <td><input type="number" min={0} step="1" name={`addon_yearly_${k}`} defaultValue={ap?.yearly ?? 0} /></td>
                </tr>
              );
            })}
          </tbody></table>
        </div>
        <div className="card">
          <h3>Features</h3>
          <p className="small muted">&quot;Coming soon&quot; features can be put in a plan now; they start working when they are built.</p>
          {groups.map((g) => (
            <div key={g} style={{ marginBottom: 8 }}>
              <div className="small"><b>{g}</b></div>
              {FEATURES.filter((f) => f.group === g).map((f) => (
                <label key={f.key} style={{ display: "block", margin: "3px 0" }}>
                  <input type="checkbox" name="feature" value={f.key} defaultChecked={p.features.includes(f.key)} /> {f.label}
                  {f.status === "planned" ? <> <Badge tone="grey">coming soon</Badge></> : null}
                </label>
              ))}
            </div>
          ))}
        </div>
        <div className="btnrow"><button className="btn">Save plan</button></div>
      </form>
      {!p.isSystem ? (
        <form action={deletePlanAction.bind(null, p.code)} style={{ marginTop: 12 }}>
          <button className="btn danger small">Delete this custom plan</button>
        </form>
      ) : null}
    </>
  );
}
