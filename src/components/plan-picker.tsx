"use client";
/** A plan select that shows, as soon as a plan is picked, what the plan gives: limits per licence, add-ons and features. */
import { useState } from "react";
import { ADDON_LABELS, FEATURES, LIMIT_KEYS, LIMIT_LABELS, type PlanDef } from "@/lib/plans";

export function PlanPicker({ plans, name = "planCode", defaultValue }: { plans: PlanDef[]; name?: string; defaultValue?: string }) {
  const [code, setCode] = useState(defaultValue ?? plans[0]?.code ?? "");
  const p = plans.find((x) => x.code === code);
  const addons = p ? LIMIT_KEYS.filter((k) => p.addonPrices?.[k]) : [];
  return (
    <div className="field" style={{ gridColumn: "1 / -1" }}>
      <label>Plan</label>
      <select name={name} value={code} onChange={(e) => setCode(e.target.value)} style={{ maxWidth: 320 }}>
        {plans.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}
      </select>
      {p ? (
        <div className="plan-preview small">
          {p.description ? <p className="muted">{p.description}</p> : null}
          <p><b>Per licence:</b> {LIMIT_KEYS.map((k) => `${LIMIT_LABELS[k]} ${p.limits[k] ?? "no limit"}`).join(" · ")}</p>
          <p><b>Add-ons:</b> {addons.length ? addons.map((k) => ADDON_LABELS[k]).join(", ") : "none (buy another licence or move to a bigger plan)"}</p>
          <p><b>Features ({p.features.length}):</b> {FEATURES.filter((f) => p.features.includes(f.key)).map((f) => f.label + (f.status === "planned" ? " (coming soon)" : "")).join("; ")}</p>
        </div>
      ) : null}
    </div>
  );
}
