"use client";
import { useActionState, useState } from "react";
import type { SaveState } from "@/app/(app)/r/actions";

export interface WageGridValues { stateName: string; zone: string; schedule: string; effectiveFrom: string; effectiveTo: string; sourceNote: string; active: boolean; cells: Record<string, { basic: number; vda: number }> }

/** One screen for a state's minimum wages: all skill levels together, with the total worked out as you type. */
export function WageGrid({ action, values, skills, states, zones, schedules, readOnly }: {
  action: (s: SaveState, fd: FormData) => Promise<SaveState>; values: WageGridValues | null; skills: readonly string[]; states: readonly string[]; zones: readonly string[]; schedules: string[]; readOnly?: boolean;
}) {
  const [state, formAction, pending] = useActionState<SaveState, FormData>(action, {});
  const sv = state.values;
  const [cells, setCells] = useState(() => skills.map((s) => ({ basic: values?.cells[s] ? String(values.cells[s].basic) : "", vda: values?.cells[s] ? String(values.cells[s].vda) : "" })));
  const [adding, setAdding] = useState(false);
  const set = (i: number, k: "basic" | "vda", v: string) => setCells((c) => c.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const v = (k: "stateName" | "zone" | "schedule" | "effectiveFrom" | "effectiveTo" | "sourceNote", d = "") => sv?.[k] ?? values?.[k] ?? d;
  return (
    <form action={formAction}>
      {state.errors?.length ? <div className="alert err">Please fix:<ul className="errors">{state.errors.map((e) => <li key={e}>{e}</li>)}</ul></div> : null}
      <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="fields">
          <div className="field"><label htmlFor="wg_state">State *</label><select id="wg_state" name="stateName" defaultValue={v("stateName")} required><option value="" disabled>Choose...</option>{states.map((s) => <option key={s}>{s}</option>)}</select></div>
          <div className="field"><label htmlFor="wg_zone">Zone</label><select id="wg_zone" name="zone" defaultValue={v("zone", "All Zones")}>{zones.map((s) => <option key={s}>{s}</option>)}</select></div>
          <div className="field"><label htmlFor="wg_sched">Schedule of employment *</label>
            <select id="wg_sched" name="schedule" defaultValue={v("schedule")} required onChange={(e) => setAdding(e.currentTarget.value === "__new")}><option value="" disabled>Choose...</option>{schedules.map((s) => <option key={s}>{s}</option>)}<option value="__new">+ Add new…</option></select>
            {adding ? <input type="text" name="schedule__new" placeholder="New schedule of employment" maxLength={120} required autoFocus style={{ marginTop: 6 }} /> : null}</div>
          <div className="field"><label htmlFor="wg_from">Applies from *</label><input id="wg_from" type="date" name="effectiveFrom" defaultValue={v("effectiveFrom")} required /></div>
          <div className="field"><label htmlFor="wg_to">Applies to (blank = still valid)</label><input id="wg_to" type="date" name="effectiveTo" defaultValue={v("effectiveTo")} /></div>
          <div className="field"><label htmlFor="wg_src">Notification / source</label><input id="wg_src" type="text" name="sourceNote" defaultValue={v("sourceNote")} /></div>
        </div>
        <div className="table-wrap" style={{ marginTop: 14 }}><table className="data">
          <thead><tr><th>Skill level</th><th>Basic per month (Rs)</th><th>VDA / DA per month (Rs)</th><th className="num">Minimum wage per month</th></tr></thead>
          <tbody>{skills.map((s, i) => (
            <tr key={s}><td><b>{s}</b></td>
              <td><input type="number" min={0} step="any" name={`basic_${i}`} aria-label={`${s} basic`} value={cells[i].basic} onChange={(e) => set(i, "basic", e.target.value)} /></td>
              <td><input type="number" min={0} step="any" name={`vda_${i}`} aria-label={`${s} VDA`} value={cells[i].vda} onChange={(e) => set(i, "vda", e.target.value)} /></td>
              <td className="num"><b>{(Number(cells[i].basic || 0) + Number(cells[i].vda || 0)).toLocaleString("en-IN")}</b></td></tr>
          ))}</tbody>
        </table></div>
        <p className="checks"><label className="check"><input type="checkbox" name="active" defaultChecked={sv ? sv.active === "on" : values?.active ?? true} /> In use</label></p>
        {readOnly ? null : <div className="btnrow"><button className="btn" disabled={pending}>{pending ? "Saving..." : "Save all skill levels"}</button><span className="small muted">Leave a skill level empty if it has no rate.</span></div>}
      </fieldset>
    </form>
  );
}
