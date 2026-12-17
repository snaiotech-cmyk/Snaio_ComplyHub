"use client";
/**
 * Every feature with an on/off switch, grouped. Two uses:
 *  - mode "plan": the plan's own features (posted as name="feature" for each one on);
 *  - mode "company": one company's features on top of its plan; a switch that differs from the plan is posted as
 *    f_<key>=on|off, and a switch back to the plan's value clears it.
 * Features not in the plan show switched off and can be switched on.
 */
import { FEATURES } from "@/lib/plans";

type Override = "" | "on" | "off";

export function FeatureSwitches(props:
  | { mode: "plan"; on: Set<string>; onChange: (next: Set<string>) => void }
  | { mode: "company"; base: Set<string>; overrides: Record<string, Override>; onChange: (next: Record<string, Override>) => void }) {
  const groups = [...new Set(FEATURES.map((f) => f.group))];
  const isOn = (k: string) => (props.mode === "plan" ? props.on.has(k) : props.overrides[k] === "on" || (props.base.has(k) && props.overrides[k] !== "off"));
  const set = (keys: string[], value: boolean) => {
    if (props.mode === "plan") {
      const next = new Set(props.on);
      for (const k of keys) { if (value) next.add(k); else next.delete(k); }
      props.onChange(next);
    } else {
      const next = { ...props.overrides };
      for (const k of keys) next[k] = value === props.base.has(k) ? "" : value ? "on" : "off";
      props.onChange(next);
    }
  };
  const count = FEATURES.filter((f) => isOn(f.key)).length;
  return (
    <div className="fswitch">
      <div className="fswitch-top">
        <span><b>{count}</b> of {FEATURES.length} features on</span>
        <span className="btnrow" style={{ marginTop: 0 }}>
          <button type="button" className="btn secondary small" onClick={() => set(FEATURES.map((f) => f.key), true)}>All on</button>
          <button type="button" className="btn secondary small" onClick={() => set(FEATURES.map((f) => f.key), false)}>All off</button>
          {props.mode === "company" ? <button type="button" className="btn secondary small" onClick={() => props.onChange({})}>Back to plan</button> : null}
        </span>
      </div>
      <div className="fswitch-groups">
        {groups.map((g) => {
          const list = FEATURES.filter((f) => f.group === g);
          return (
            <div className="fswitch-group" key={g}>
              <div className="fswitch-head"><b>{g}</b>
                <span>
                  <button type="button" className="linklike small" onClick={() => set(list.map((f) => f.key), true)}>all on</button> ·{" "}
                  <button type="button" className="linklike small" onClick={() => set(list.map((f) => f.key), false)}>all off</button>
                </span>
              </div>
              {list.map((f) => {
                const on = isOn(f.key);
                const changed = props.mode === "company" && !!props.overrides[f.key];
                return (
                  <label key={f.key} className={`fswitch-row${changed ? " changed" : ""}`}>
                    <input type="checkbox" role="switch" className="switch" checked={on} onChange={(e) => set([f.key], e.target.checked)} />
                    <span className="fswitch-label">{f.label}</span>
                    {f.status === "planned" ? <span className="badge grey">coming soon</span> : null}
                    {props.mode === "company" ? (changed ? <span className="badge warn">{on ? "added" : "removed"}</span> : props.base.has(f.key) ? <span className="badge ok">in plan</span> : null) : null}
                    {props.mode === "plan" && on ? <input type="hidden" name="feature" value={f.key} /> : null}
                    {props.mode === "company" ? <input type="hidden" name={`f_${f.key}`} value={props.overrides[f.key] ?? ""} /> : null}
                  </label>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
