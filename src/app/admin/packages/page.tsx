import { Flash, one, PageHead, type SP } from "@/components/ui";
import { getDb } from "@/lib/db";
import { inr } from "@/lib/format";
import { EMPLOYEE_BAND, LIMIT_KEYS, LIMIT_LABELS, packageListPrice, packageNetPrice, unitSize, type AddonPackage } from "@/lib/plans";
import { ensurePackages, ensurePlans, listPackages, listPlans, toPlanDef } from "@/lib/services/plans";
import { deletePackageAction, savePackageAction } from "../plans/actions";

export const metadata = { title: "Packages" };

export default async function Packages({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const db = getDb();
  await ensurePlans(db);
  await ensurePackages(db);
  const [pkgs, planRows] = await Promise.all([listPackages(db), listPlans(db, { activeOnly: true })]);
  const plans = planRows.map(toPlanDef);
  const prices = (p: AddonPackage) => plans
    .filter((pl) => !p.plans.length || p.plans.includes(pl.code))
    .map((pl) => {
      const m = packageListPrice(p, pl, "monthly");
      const y = packageListPrice(p, pl, "yearly");
      return m == null || y == null ? `${pl.name}: not sold (the plan lacks one of these add-ons)`
        : `${pl.name}: Rs ${inr(packageNetPrice(m, p.discountPct), 0)} a month or Rs ${inr(packageNetPrice(y, p.discountPct), 0)} a year (list Rs ${inr(m, 0)} / Rs ${inr(y, 0)})`;
    });
  const form = (p: AddonPackage | null) => (
    <form action={savePackageAction.bind(null, p?.code ?? null)}>
      <div className="fields">
        {p ? null : <div className="field"><label>Code (small letters, digits, dashes)</label><input name="code" required placeholder="sites-10" /></div>}
        <div className="field"><label>Name</label><input name="name" defaultValue={p?.name ?? ""} required placeholder="Site pack: 10 sites" /></div>
        <div className="field"><label>Discount %</label><input type="number" min={0} max={100} step="0.5" name="discountPct" defaultValue={p?.discountPct ?? 10} /></div>
        <div className="field" style={{ gridColumn: "1 / -1" }}><label>Description (shown to the company)</label><input name="description" defaultValue={p?.description ?? ""} /></div>
        {LIMIT_KEYS.map((k) => (
          <div className="field" key={k}><label>{LIMIT_LABELS[k]}{k === "employees" ? ` (bands of ${EMPLOYEE_BAND})` : ""}</label>
            <input type="number" min={0} step={unitSize(k)} name={`item_${k}`} defaultValue={p?.items[k] ?? 0} /></div>
        ))}
      </div>
      <p className="small">Sold with: {plans.map((pl) => (
        <label key={pl.code} style={{ marginRight: 12 }}><input type="checkbox" name="plan" value={pl.code} defaultChecked={p?.plans.includes(pl.code) ?? pl.code === "enterprise"} /> {pl.name}</label>
      ))} <span className="muted">(none ticked = any plan that sells every add-on in it)</span></p>
      <p className="small"><label><input type="checkbox" name="active" defaultChecked={p?.active ?? true} /> On sale</label></p>
      <div className="btnrow"><button className="btn small">{p ? "Save package" : "Add package"}</button></div>
    </form>
  );
  return (
    <>
      <PageHead title="Add-on packages" sub="Bundles of add-ons sold at a discount, for example 5 sites + 50 employees at 10% off. The price is the add-on prices of the company's plan less the discount." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {pkgs.map((p) => (
        <div className="card" key={p.code}>
          <h3>{p.name} <span className="small muted">({p.code}){p.active ? "" : " · not on sale"}</span></h3>
          <ul className="small">{prices(p).map((x, i) => <li key={i}>{x}</li>)}</ul>
          {form(p)}
          <form action={deletePackageAction.bind(null, p.code)} style={{ marginTop: 8 }}><button className="btn secondary small">Delete package</button></form>
        </div>
      ))}
      <div className="card"><h3>New package</h3>{form(null)}</div>
    </>
  );
}
