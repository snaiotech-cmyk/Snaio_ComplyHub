"use client";
/**
 * Developer Admin: a company's plan. Picking a plan fills in its features, limits, add-ons and price at once
 * (before saving), so what the company will get is visible while choosing.
 */
import { useMemo, useState } from "react";
import { FeatureSwitches } from "./feature-switches";
import {
  ADDON_LABELS, effectiveFeatures, effectiveLimits, EMPLOYEE_BAND, FEATURES, LIMIT_KEYS, LIMIT_LABELS, packageProblem, quote, unitSize,
  type AddonPackage, type LimitKey, type Limits, type PackageRef, type PlanDef, type Units,
} from "@/lib/plans";

export interface PlanOption extends PlanDef { active: boolean }
export interface TenantPlanValues {
  planCode: string; billingCycle: "monthly" | "yearly"; quantity: number; agreedPrice: number | null;
  featuresOn: string[]; featuresOff: string[]; limitsOverride: Limits; addons: Units; packages: PackageRef[];
}

const rs = (n: number | null) => (n == null ? "not set" : `Rs ${Math.round(n).toLocaleString("en-IN")}`);
const limitText = (v: number | null | undefined) => (v == null ? "no limit" : String(v));

export function TenantPlanForm({ plans, packages, current, used, action, embedded = false }: {
  plans: PlanOption[]; packages: AddonPackage[]; current: TenantPlanValues; used: Record<LimitKey, number>; action?: (fd: FormData) => void | Promise<void>; embedded?: boolean;
}) {
  const [planCode, setPlanCode] = useState(current.planCode);
  const [cycle, setCycle] = useState(current.billingCycle);
  const [quantity, setQuantity] = useState(current.quantity);
  const [switches, setSwitches] = useState<Record<string, string>>(() => {
    const s: Record<string, string> = {};
    for (const f of current.featuresOn) s[f] = "on";
    for (const f of current.featuresOff) s[f] = "off";
    return s;
  });
  const [overrides, setOverrides] = useState<Record<string, string>>(() => {
    const o: Record<string, string> = {};
    for (const k of LIMIT_KEYS) { const v = current.limitsOverride[k]; o[k] = v === undefined ? "" : v === null ? "-" : String(v); }
    return o;
  });
  const [addons, setAddons] = useState<Units>(current.addons);
  const [packs, setPacks] = useState<Record<string, number>>(() => Object.fromEntries(current.packages.map((p) => [p.code, p.count])));
  const plan = plans.find((p) => p.code === planCode) ?? null;
  const changed = planCode !== current.planCode;

  /** Choosing another plan fills in that plan: its features and limits, and only the add-ons and packages it sells. */
  function choosePlan(code: string) {
    setPlanCode(code);
    const p = plans.find((x) => x.code === code);
    setSwitches({});
    setOverrides(Object.fromEntries(LIMIT_KEYS.map((k) => [k, ""])));
    setAddons((a) => Object.fromEntries(Object.entries(a).filter(([k]) => p?.addonPrices?.[k as LimitKey])));
    setPacks((s) => Object.fromEntries(Object.entries(s).filter(([c]) => { const pk = packages.find((x) => x.code === c); return pk && p && !packageProblem({ ...pk, active: true }, p); })));
    if (p && p.priceUnit === "licence" && quantity < 1) setQuantity(1);
  }

  const tp = useMemo(() => {
    const limitsOverride: Limits = {};
    for (const k of LIMIT_KEYS) { const v = overrides[k]?.trim(); if (v === "-") limitsOverride[k] = null; else if (v) limitsOverride[k] = Number(v); }
    return {
      planCode, billingCycle: cycle, quantity, limitsOverride, addons,
      featuresOn: Object.keys(switches).filter((k) => switches[k] === "on"), featuresOff: Object.keys(switches).filter((k) => switches[k] === "off"),
      packages: Object.entries(packs).filter(([, n]) => n > 0).map(([code, count]) => ({ code, count })),
    };
  }, [planCode, cycle, quantity, overrides, addons, switches, packs]);
  const features = effectiveFeatures(plan, tp);
  const limits = effectiveLimits(plan, tp, packages);
  const price = plan ? quote(plan, tp, packages) : { lines: [], total: null };
  const inPlan = new Set(plan?.features ?? []);
  const sellable = plan ? packages.filter((p) => !packageProblem({ ...p, active: p.active || (packs[p.code] ?? 0) > 0 }, plan)) : [];

  const body = (
    <>
      <div className="fields">
        <div className="field"><label>Plan</label>
          <select name="planCode" value={planCode} onChange={(e) => choosePlan(e.target.value)}>
            {plans.filter((p) => p.active || p.code === current.planCode).map((p) => <option key={p.code} value={p.code}>{p.name} ({p.code})</option>)}
          </select></div>
        <div className="field"><label>Billing</label><select name="billingCycle" value={cycle} onChange={(e) => setCycle(e.target.value === "monthly" ? "monthly" : "yearly")}>
          <option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></div>
        <div className="field"><label>{plan?.priceUnit === "licence" || !plan ? "Licences bought (limits multiply)" : `Number of ${plan.priceUnit} bought`}</label>
          <input type="number" min={1} name="quantity" value={quantity} onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))} /></div>
        <div className="field"><label>Agreed price per cycle (Rs; empty = list price)</label><input type="number" min={0} name="agreedPrice" defaultValue={current.agreedPrice ?? ""} /></div>
      </div>
      {changed ? <div className="alert info">Filled in from the {plan?.name} plan: its features, limits and add-ons. This company&apos;s own switches were cleared. Nothing changes until you save.</div> : null}
      {plan?.description ? <p className="small muted">{plan.description}</p> : null}

      <div className="grid g2">
        <div>
          <h4>Limits</h4>
          <table className="data"><thead><tr><th>What</th><th className="num">Using</th><th className="num">Plan × licences + add-ons</th><th>This company only</th></tr></thead><tbody>
            {LIMIT_KEYS.map((k) => (
              <tr key={k}><td>{LIMIT_LABELS[k]}</td><td className="num">{used[k]}</td>
                <td className="num">{limitText(limits[k])}{limits[k] != null && used[k] > limits[k]! ? <span className="small" style={{ color: "#b45309" }}> over</span> : null}</td>
                <td><input type="text" inputMode="numeric" name={`limit_${k}`} value={overrides[k] ?? ""} onChange={(e) => setOverrides({ ...overrides, [k]: e.target.value })} placeholder="as plan" style={{ width: 90 }} /></td></tr>
            ))}
          </tbody></table>
          <p className="small muted">&quot;This company only&quot;: a number replaces the limit; <code>-</code> means no limit; empty follows the plan.</p>
        </div>
        <div>
          <h4>Price per {cycle === "monthly" ? "month" : "year"}</h4>
          <table className="data"><thead><tr><th>Line</th><th className="num">Qty</th><th className="num">Each</th><th className="num">Amount</th></tr></thead><tbody>
            {price.lines.map((l, i) => <tr key={i}><td>{l.label}</td><td className="num">{l.qty}</td><td className="num">{rs(l.unit)}</td><td className="num">{rs(l.amount)}</td></tr>)}
            <tr><td colSpan={3}><b>List total</b></td><td className="num"><b>{rs(price.total)}</b></td></tr>
          </tbody></table>
        </div>
      </div>

      <h4>Add-ons</h4>
      <p className="small muted">Bought one at a time on top of the licences. Employees come in bands of {EMPLOYEE_BAND} (10, 20, 30 …).</p>
      <div className="fields">
        {LIMIT_KEYS.map((k) => {
          const sold = !!plan?.addonPrices?.[k];
          return (
            <div className="field" key={k}><label>{ADDON_LABELS[k].replace(` (one band)`, "")}{k === "employees" ? " (number of employees)" : ""}</label>
              <input type="number" min={0} step={unitSize(k)} name={`addon_${k}`} disabled={!sold} value={sold ? addons[k] ?? 0 : 0}
                onChange={(e) => setAddons({ ...addons, [k]: Math.max(0, Number(e.target.value) || 0) })} />
              {!sold ? <span className="small muted">Not sold with {plan?.name ?? "this plan"}</span> : null}
            </div>
          );
        })}
      </div>

      <h4>Packages</h4>
      {sellable.length ? (
        <div className="fields">{sellable.map((p) => (
          <div className="field" key={p.code}><label>{p.name} · {p.discountPct}% off</label>
            <input type="number" min={0} name={`pkg_${p.code}`} value={packs[p.code] ?? 0} onChange={(e) => setPacks({ ...packs, [p.code]: Math.max(0, Number(e.target.value) || 0) })} />
            {p.description ? <span className="small muted">{p.description}</span> : null}
          </div>
        ))}</div>
      ) : <p className="small muted">No package is sold with this plan.</p>}

      <h4>Features</h4>
      <p className="small muted">Switched on as the plan gives them. Switch any feature on or off for this company only; &quot;Back to plan&quot; clears the changes.</p>
      <FeatureSwitches mode="company" base={inPlan} overrides={switches as Record<string, "" | "on" | "off">} onChange={setSwitches} />
      {embedded ? null : <div className="btnrow"><button className="btn">Save plan</button></div>}
    </>
  );
  // inside the "new company" form the fields join that form; on the company page they are a form of their own
  return embedded ? <div>{body}</div> : <form action={action}>{body}</form>;
}
