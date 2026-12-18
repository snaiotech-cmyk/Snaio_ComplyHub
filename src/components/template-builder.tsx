"use client";
import { useActionState, useState } from "react";
import type { SaveState } from "@/app/(app)/r/actions";
import { CTC_CALCS, CTC_PARTS, ctcBreakup, type CtcCalc, type CtcPart, type CtcStructure } from "@/lib/payroll/ctc";
import type { StatutoryRule } from "@/lib/payroll/engine";
import { BreakupTable } from "./ctc-breakup";

export interface BuilderComponent { id: number; code: string; name: string; calculation: string; defaultValue: number; excludePf: boolean; inEsi: boolean }
const UNIT: Record<string, string> = { "Fixed per month": "Rs a month", "Percent of Basic": "% of Basic", "Percent of Basic + DA": "% of Basic + DA" };

/** Salary template from the CTC: switch components on or off, say how each is worked out, and see a sample CTC split as you type. */
export function TemplateBuilder({ action, name, designation, structure, lines, active, components, rules, readOnly }: {
  action: (s: SaveState, fd: FormData) => Promise<SaveState>; name: string; designation: string; structure: CtcStructure; lines: { componentId: number; value: number }[]; active: boolean;
  components: BuilderComponent[]; rules: StatutoryRule; readOnly?: boolean;
}) {
  const [state, formAction, pending] = useActionState<SaveState, FormData>(action, {});
  const [s, setS] = useState(structure);
  const [on, setOn] = useState<Record<number, { on: boolean; value: string }>>(() => Object.fromEntries(components.map((c) => { const l = lines.find((x) => x.componentId === c.id); return [c.id, { on: !!l, value: String(l ? l.value || c.defaultValue : c.defaultValue) }]; })));
  const [ctc, setCtc] = useState("30000");
  const set = (k: CtcPart, v: Partial<CtcStructure[CtcPart]>) => setS((x) => ({ ...x, [k]: { ...x[k], ...v } }));
  const used = components.filter((c) => on[c.id]?.on);
  const b = Number(ctc) > 0 ? ctcBreakup(Number(ctc), s, used.map((c) => ({ name: c.name, calculation: c.calculation, value: Number(on[c.id].value) || 0, excludePf: c.excludePf, inEsi: c.inEsi })), rules) : null;
  return (
    <form action={formAction}>
      <input type="hidden" name="structure" value={JSON.stringify(s)} />
      <input type="hidden" name="lines" value={JSON.stringify(used.map((c) => ({ componentId: c.id, value: Number(on[c.id].value) || 0 })))} />
      {state.errors?.length ? <div className="alert err">{state.errors.map((e) => <div key={e}>{e}</div>)}</div> : null}
      <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="builder">
          <div className="card">
            <h3>Template</h3>
            <div className="fields">
              <div className="field"><label htmlFor="tb_name">Template name *</label><input id="tb_name" type="text" name="name" defaultValue={state.values?.name ?? name} required maxLength={120} /></div>
              <div className="field"><label htmlFor="tb_des">Designation</label><input id="tb_des" type="text" name="designation" defaultValue={state.values?.designation ?? designation} maxLength={120} /></div>
            </div>
            <h3>Components</h3>
            <p className="small muted">Switch on what this salary has. What is left of the CTC after these and the employer&apos;s PF and ESI goes to the special allowance.</p>
            <table className="data"><tbody>
              {CTC_PARTS.map(({ key, label }) => (
                <tr key={key} className={s[key].on ? undefined : "muted"}>
                  <td style={{ width: 50 }}><input type="checkbox" className="switch" checked={s[key].on} disabled={key === "basic"} aria-label={`Use ${label}`} onChange={(e) => set(key, { on: e.target.checked })} /></td>
                  <td>{label}</td>
                  <td><select value={s[key].calc} disabled={!s[key].on} aria-label={`${label}: worked out as`} onChange={(e) => set(key, { calc: e.target.value as CtcCalc })}>
                    {CTC_CALCS.filter((c) => key !== "basic" || c === "% of CTC" || c === "Fixed per month").filter((c) => key !== "da" || c !== "% of Basic + DA").map((c) => <option key={c}>{c}</option>)}</select></td>
                  <td style={{ width: 120 }}><input type="number" min={0} step="any" value={s[key].value} disabled={!s[key].on} aria-label={`${label}: value`} onChange={(e) => set(key, { value: Number(e.target.value) })} /></td>
                </tr>
              ))}
              {components.map((c) => (
                <tr key={c.id} className={on[c.id].on ? undefined : "muted"}>
                  <td><input type="checkbox" className="switch" checked={on[c.id].on} aria-label={`Use ${c.name}`} onChange={(e) => { const v = e.target.checked; setOn((x) => ({ ...x, [c.id]: { ...x[c.id], on: v } })); }} /></td>
                  <td>{c.name}</td><td className="small">{UNIT[c.calculation] ?? c.calculation}</td>
                  <td><input type="number" min={0} step="any" value={on[c.id].value} disabled={!on[c.id].on} aria-label={`${c.name}: value`} onChange={(e) => { const v = e.target.value; setOn((x) => ({ ...x, [c.id]: { ...x[c.id], value: v } })); }} /></td>
                </tr>
              ))}
              <tr><td /><td>Special allowance</td><td className="small" colSpan={2}>The balance</td></tr>
            </tbody></table>
            <p className="checks"><label className="check"><input type="checkbox" name="active" defaultChecked={active} /> In use</label></p>
            {readOnly ? null : <div className="btnrow"><button className="btn" disabled={pending}>{pending ? "Saving..." : "Save template"}</button></div>}
          </div>
          <div className="card">
            <h3>Try a CTC</h3>
            <div className="field"><label htmlFor="tb_ctc">CTC per month (Rs)</label><input id="tb_ctc" type="number" min={0} value={ctc} onChange={(e) => setCtc(e.target.value)} /></div>
            {b?.error ? <div className="alert err" style={{ marginTop: 10 }}>{b.error}</div> : null}
            {b ? <BreakupTable b={b} /> : null}
          </div>
        </div>
      </fieldset>
    </form>
  );
}
