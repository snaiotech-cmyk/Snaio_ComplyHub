"use client";
/**
 * New custom plan. Picking the plan to start from fills in its features (with on/off switches), limits, add-ons and
 * prices at once, so the new plan can be adjusted before it is created.
 */
import { useState } from "react";
import { FeatureSwitches } from "@/components/feature-switches";
import { ADDON_LABELS, LIMIT_KEYS, LIMIT_LABELS, type PlanDef } from "@/lib/plans";

export function NewPlanForm({ plans, action }: { plans: PlanDef[]; action: (fd: FormData) => void | Promise<void> }) {
  const [base, setBase] = useState(plans.find((p) => p.code === "standard")?.code ?? plans[0]?.code ?? "");
  const p = plans.find((x) => x.code === base);
  const [features, setFeatures] = useState(new Set(p?.features ?? []));
  const [limits, setLimits] = useState<Record<string, string>>(() => Object.fromEntries(LIMIT_KEYS.map((k) => [k, p?.limits[k] == null ? "" : String(p.limits[k])])));
  const [addons, setAddons] = useState<Record<string, boolean>>(() => Object.fromEntries(LIMIT_KEYS.map((k) => [k, !!p?.addonPrices?.[k]])));
  const [name, setName] = useState("");
  const [desc, setDesc] = useState(p?.description ?? "");

  function pick(code: string) {
    setBase(code);
    const x = plans.find((y) => y.code === code);
    if (!x) return;
    setFeatures(new Set(x.features));
    setLimits(Object.fromEntries(LIMIT_KEYS.map((k) => [k, x.limits[k] == null ? "" : String(x.limits[k])])));
    setAddons(Object.fromEntries(LIMIT_KEYS.map((k) => [k, !!x.addonPrices?.[k]])));
    setDesc(x.description);
  }

  return (
    <form action={action}>
      <div className="fields">
        <div className="field"><label>Start from</label>
          <select value={base} onChange={(e) => pick(e.target.value)}>{plans.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}</select>
          <div className="help">Its features, limits, add-ons and prices fill in below.</div></div>
        <div className="field"><label>Name</label><input type="text" name="name" required value={name} onChange={(e) => setName(e.target.value)} placeholder={`${p?.name ?? ""} Plus (Acme)`} /></div>
        <div className="field"><label>Code</label><input type="text" name="code" required placeholder="pro-plus-acme" pattern="[a-z0-9][a-z0-9\-]{1,30}"
          defaultValue="" /><div className="help">Small letters, numbers and dashes.</div></div>
        <div className="field" style={{ gridColumn: "1 / -1" }}><label>Description (shown to customers)</label><textarea name="description" value={desc} onChange={(e) => setDesc(e.target.value)} /></div>
        <div className="field"><label className="check" style={{ paddingTop: 0 }}><input type="checkbox" name="public" /> Offer at sign-up</label></div>
      </div>
      <input type="hidden" name="active" value="on" />
      <input type="hidden" name="sortOrder" value="200" />
      <input type="hidden" name="priceUnit" value={p?.priceUnit ?? "licence"} />
      {(p?.priceBands ?? []).map((b, i) => (
        <span key={i}>
          <input type="hidden" name={`band_from_${i}`} value={b.from} /><input type="hidden" name={`band_to_${i}`} value={b.to ?? ""} />
          <input type="hidden" name={`band_monthly_${i}`} value={b.monthly} /><input type="hidden" name={`band_yearly_${i}`} value={b.yearly} />
        </span>
      ))}

      <h4>Limits per licence</h4>
      <div className="fields">
        {LIMIT_KEYS.map((k) => (
          <div className="field" key={k}><label>{LIMIT_LABELS[k]}</label>
            <input type="number" min={0} name={`limit_${k}`} value={limits[k] ?? ""} placeholder="no limit" onChange={(e) => setLimits({ ...limits, [k]: e.target.value })} /></div>
        ))}
      </div>

      <h4>Add-ons a company on this plan can buy</h4>
      <div className="fswitch-groups" style={{ marginBottom: 12 }}>
        <div className="fswitch-group">{LIMIT_KEYS.map((k) => (
          <label key={k} className="fswitch-row">
            <input type="checkbox" role="switch" className="switch" name={`addon_sold_${k}`} checked={!!addons[k]} onChange={(e) => setAddons({ ...addons, [k]: e.target.checked })} />
            <span className="fswitch-label">{ADDON_LABELS[k]}</span>
            <input type="hidden" name={`addon_monthly_${k}`} value={p?.addonPrices?.[k]?.monthly ?? 0} /><input type="hidden" name={`addon_yearly_${k}`} value={p?.addonPrices?.[k]?.yearly ?? 0} />
          </label>
        ))}</div>
      </div>

      <h4>Features</h4>
      <FeatureSwitches mode="plan" on={features} onChange={setFeatures} />
      <div className="btnrow"><button className="btn">Create plan</button><span className="small muted">Prices come from {p?.name}; change them on the new plan&apos;s page.</span></div>
    </form>
  );
}
