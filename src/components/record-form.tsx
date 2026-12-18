"use client";
import { useActionState, useState } from "react";
import { NEW_OPTION, type FieldDef } from "@/lib/resource-types";
import type { RefOption } from "@/lib/services/records";
import type { SaveState } from "@/app/(app)/r/actions";
import { CtcField } from "./ctc-breakup";
import { IdPicker } from "./id-picker";

type Value = string | number | boolean | null | undefined;

export function RecordForm({ fields, values, refs, action, readOnly, submitLabel, returnTo }: {
  fields: FieldDef[];
  values: Record<string, Value>;
  refs: Record<string, RefOption[]>;
  action: (s: SaveState, fd: FormData) => Promise<SaveState>;
  readOnly?: boolean;
  submitLabel?: string;
  /** "/setup" sends the user back to the setup wizard after saving */
  returnTo?: string;
}) {
  const [state, formAction, pending] = useActionState<SaveState, FormData>(action, {});
  const val = (f: FieldDef): Value => (state.values ? state.values[f.name] : values[f.name] ?? f.default);
  // ticks that show or hide other fields, and selects where "Add new…" is open
  const truthy = (v: Value) => v === true || v === "on" || v === "true";
  const [ticks, setTicks] = useState<Record<string, boolean>>(() => Object.fromEntries(fields.filter((f) => fields.some((x) => x.showIf === f.name)).map((f) => [f.name, truthy(val(f))])));
  const [adding, setAdding] = useState<Record<string, boolean>>({});
  return (
    <form action={formAction}>
      {returnTo ? <input type="hidden" name="_return" value={returnTo} /> : null}
      {state.errors?.length ? (
        <div className="alert err">Please fix:<ul className="errors">{state.errors.map((e) => <li key={e}>{e}</li>)}</ul></div>
      ) : null}
      <div className="fields">
        {fields.filter((f) => !f.showIf || ticks[f.showIf]).map((f) => {
          const v = val(f);
          const id = `f_${f.name}`;
          const label = <label htmlFor={id}>{f.label}{f.required ? <span className="req"> *</span> : null}</label>;
          let input;
          if (f.type === "checkbox") {
            return (
              <div key={f.name} className="field">
                {f.section ? <div className="section-title">{f.section}</div> : null}
                <div className="check">
                  <input id={id} type="checkbox" name={f.name} defaultChecked={truthy(v)} disabled={readOnly || f.readOnly}
                    onChange={f.name in ticks ? (e) => { const on = e.currentTarget.checked; setTicks((t) => ({ ...t, [f.name]: on })); } : undefined} />
                  <label htmlFor={id} style={{ margin: 0 }}>{f.label}</label>
                </div>
              </div>
            );
          }
          if (f.type === "select") {
            input = (<>
              <select id={id} name={f.name} defaultValue={(v as string) ?? ""} disabled={readOnly || f.readOnly} required={f.required}
                onChange={f.addable ? (e) => { const on = e.currentTarget.value === NEW_OPTION; setAdding((a) => ({ ...a, [f.name]: on })); } : undefined}>
                {!f.required ? <option value="">(none)</option> : v ? null : <option value="">Choose...</option>}
                {(f.optionsRef && refs[f.optionsRef] ? refs[f.optionsRef]!.map((o) => ({ v: o.code, l: o.label })) : (f.options ?? []).map((o) => ({ v: o, l: o }))).map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
                {f.addable && !readOnly ? <option value={NEW_OPTION}>+ Add new…</option> : null}
              </select>
              {adding[f.name] ? <input type="text" name={`${f.name}__new`} placeholder={`New ${f.label.toLowerCase()}`} maxLength={120} required autoFocus style={{ marginTop: 6 }} /> : null}
            </>);
          } else if (f.type === "ref" && (f.ref === "employees" || f.ref === "placements")) {
            const cur = v == null || v === "" ? null : (refs[f.ref] ?? []).find((o) => String(o.id) === String(v));
            input = <IdPicker id={id} name={f.name} refKind={f.ref} initial={cur ? { id: cur.id, label: cur.label } : null} required={f.required} disabled={readOnly || f.readOnly} />;
          } else if (f.type === "ref") {
            input = (
              <select id={id} name={f.name} defaultValue={v == null ? "" : String(v)} disabled={readOnly || f.readOnly} required={f.required}>
                <option value="">{f.required ? "Choose..." : "(none)"}</option>
                {(refs[f.ref!] ?? []).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            );
          } else if (f.name === "ctcMonthly") {
            input = <CtcField id={id} defaultValue={v == null || Number(v) === 0 ? "" : String(v)} readOnly={readOnly} />;
          } else if (f.type === "textarea") {
            input = <textarea id={id} name={f.name} rows={f.rows} defaultValue={(v as string) ?? ""} readOnly={readOnly || f.readOnly} required={f.required} />;
          } else {
            const type = f.type === "money" || f.type === "number" ? "number" : f.type === "date" ? "date" : f.type === "email" ? "email" : "text";
            input = (
              <>
                <input id={id} name={f.readOnly ? undefined : f.name} type={type} step={type === "number" ? "any" : undefined} list={f.suggestRef ? `${id}-list` : undefined}
                  defaultValue={v == null ? "" : String(v)} readOnly={readOnly || f.readOnly} required={f.required} />
                {f.suggestRef && refs[f.suggestRef] ? <datalist id={`${id}-list`}>{refs[f.suggestRef]!.map((o) => <option key={o.id} value={o.label} />)}</datalist> : null}
              </>
            );
          }
          return (
            <div key={f.name} className="field" style={f.section ? { gridColumn: "1 / -1", display: "contents" } : f.rows ? { gridColumn: "1 / -1" } : undefined}>
              {f.section ? <div className="section-title">{f.section}</div> : null}
              <div className="field" style={f.rows ? { gridColumn: "1 / -1" } : undefined}>
                {label}
                {input}
                {f.help ? <div className="help">{f.help}</div> : null}
              </div>
            </div>
          );
        })}
      </div>
      {!readOnly ? <div className="btnrow"><button className="btn" disabled={pending}>{pending ? "Saving..." : submitLabel ?? "Save"}</button></div> : null}
    </form>
  );
}
