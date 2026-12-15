/** Forms and tables shared by the company's Statutory pages and the Developer Admin's acts library. */
import Link from "next/link";
import { DOC_DEFS } from "@/lib/docs";
import { STATES } from "@/lib/seeds";
import { DOC_KINDS, FIELD_GROUPS, FIELDS, FILE_KEYS, FREQUENCIES, KIND_LABELS, type DocTemplate } from "@/lib/statutory";
import { Badge } from "./ui";

type Act = { id?: number; code: string; name: string; shortName: string; stateName: string; level: string; covers: string; appliesTo: string; verified: boolean; active: boolean };
type Doc = {
  id: number; code: string; formNo: string; title: string; ruleRef: string; frequency: string; due: string; kind: string; builderKey: string | null; fileKey: string | null;
  template: DocTemplate | null; howTo: string; verified: boolean; active: boolean; centralId?: number | null; overridden?: boolean;
};
type Action = (fd: FormData) => Promise<void>;

export const kindTone = (k: string) => (k === "builtin" || k === "template" ? "ok" : k === "file" ? "grey" : "warn") as "ok" | "grey" | "warn";
export const KIND_SHORT: Record<string, string> = { builtin: "Generated", template: "Template", file: "Upload file", reference: "Kept outside" };

export function VerifiedBadge({ ok }: { ok: boolean }) {
  return ok ? <Badge tone="ok">verified</Badge> : <Badge tone="warn">not verified</Badge>;
}

export function ActForm({ act, action, submit, lockCode }: { act?: Partial<Act>; action: Action; submit: string; lockCode?: boolean }) {
  const a = act ?? {};
  return (
    <form action={action}>
      <div className="fields">
        <div className="field"><label>Code *</label><input name="code" required defaultValue={a.code} readOnly={lockCode} placeholder="tn-factories" /></div>
        <div className="field"><label>Short name *</label><input name="shortName" required defaultValue={a.shortName} placeholder="Factories" /></div>
        <div className="field" style={{ gridColumn: "1 / -1" }}><label>Full name of the act and rules *</label><input name="name" required defaultValue={a.name} placeholder="Factories Act, 1948 and Tamil Nadu Factories Rules, 1950" /></div>
        <div className="field"><label>State</label><select name="stateName" defaultValue={a.stateName ?? "Tamil Nadu"}>{["Central", ...STATES].map((s) => <option key={s}>{s}</option>)}</select></div>
        <div className="field"><label>Level</label><input name="level" defaultValue={a.level} placeholder="Central Act, Tamil Nadu Rules" /></div>
        <div className="field" style={{ gridColumn: "1 / -1" }}><label>What it covers</label><textarea name="covers" defaultValue={a.covers} rows={2} /></div>
        <div className="field" style={{ gridColumn: "1 / -1" }}><label>Who it applies to</label><textarea name="appliesTo" defaultValue={a.appliesTo} rows={2} /></div>
      </div>
      <input type="hidden" name="has_active" value="1" />
      <p className="checks">
        <label className="check"><input type="checkbox" name="verified" defaultChecked={!!a.verified} /> Checked by the compliance expert</label>
        <label className="check"><input type="checkbox" name="active" defaultChecked={a.active ?? true} /> In use</label>
      </p>
      <div className="btnrow"><button className="btn">{submit}</button></div>
    </form>
  );
}

export function DocForm({ doc, action, submit }: { doc?: Doc; action: Action; submit: string }) {
  const d = doc;
  const t = d?.template ?? { columns: ["name", "father", "designation", "worked", "gross", "totalDeductions", "netPay", "signature"], perSite: true, orientation: "landscape", totals: true };
  const pos = (k: string) => { const i = t.columns.indexOf(k); return i >= 0 ? String(i + 1) : ""; };
  return (
    <form action={action}>
      <div className="fields">
        <div className="field"><label>Code *</label><input name="code" required defaultValue={d?.code} placeholder="tn-factories-form-12" /></div>
        <div className="field"><label>Form number</label><input name="formNo" defaultValue={d?.formNo} placeholder="Form 12" /></div>
        <div className="field" style={{ gridColumn: "1 / -1" }}><label>Name of the document *</label><input name="title" required defaultValue={d?.title} placeholder="Register of adult workers" /></div>
        <div className="field"><label>Rule / section</label><input name="ruleRef" defaultValue={d?.ruleRef} placeholder="Rule 103" /></div>
        <div className="field"><label>How often</label><select name="frequency" defaultValue={d?.frequency ?? "Monthly"}>{FREQUENCIES.map((f) => <option key={f}>{f}</option>)}</select></div>
        <div className="field" style={{ gridColumn: "1 / -1" }}><label>When it is due</label><input name="due" defaultValue={d?.due} placeholder="By the 15th of the next month" /></div>
        <div className="field"><label>Kind *</label><select name="kind" defaultValue={d?.kind ?? "template"}>{DOC_KINDS.map((k) => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}</select></div>
        <div className="field"><label>Built-in format (kind: generated, built-in)</label>
          <select name="builderKey" defaultValue={d?.builderKey ?? ""}><option value="">-</option>{DOC_DEFS.map((x) => <option key={x.key} value={x.key}>{x.name} ({x.form})</option>)}</select></div>
        <div className="field"><label>File (kind: upload file)</label>
          <select name="fileKey" defaultValue={d?.fileKey ?? ""}><option value="">-</option>{Object.entries(FILE_KEYS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="field" style={{ gridColumn: "1 / -1" }}><label>How it is kept or filed (kind: kept outside)</label><textarea name="howTo" defaultValue={d?.howTo} rows={2} /></div>
      </div>
      <details open={!d || d.kind === "template"}>
        <summary><b>Template columns</b> (kind: generated from template). Tick the columns; type a number to set their order.</summary>
        <div className="grid g3" style={{ marginTop: 8 }}>
          {FIELD_GROUPS.map((grp) => (
            <div key={grp}>
              <div className="small"><b>{grp}</b></div>
              {Object.entries(FIELDS).filter(([, f]) => f.group === grp).map(([k, f]) => (
                <label key={k} className="check" style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <input type="checkbox" name={`col_${k}`} defaultChecked={t.columns.includes(k)} />
                  <input name={`pos_${k}`} defaultValue={pos(k)} style={{ width: 42 }} inputMode="numeric" aria-label={`Order of ${f.label}`} /> {f.label}
                </label>
              ))}
            </div>
          ))}
        </div>
        <div className="fields">
          <div className="field"><label>Only rows where (optional)</label>
            <select name="onlyWhere" defaultValue={t.onlyWhere ?? ""}><option value="">Every worker</option>{Object.entries(FIELDS).filter(([, f]) => f.num).map(([k, f]) => <option key={k} value={k}>{f.label} is not zero</option>)}</select></div>
          <div className="field"><label>Page</label><select name="orientation" defaultValue={t.orientation}><option value="landscape">Landscape</option><option value="portrait">Portrait</option></select></div>
          <div className="field" style={{ gridColumn: "1 / -1" }}><label>Note under the table</label><input name="note" defaultValue={t.note} /></div>
        </div>
        <p className="checks">
          <label className="check"><input type="checkbox" name="perSite" defaultChecked={t.perSite} /> One page per site and month (with contractor and principal employer)</label>
          <label className="check"><input type="checkbox" name="totals" defaultChecked={t.totals} /> Totals row</label>
        </p>
      </details>
      <input type="hidden" name="has_active" value="1" />
      <p className="checks">
        <label className="check"><input type="checkbox" name="verified" defaultChecked={!!d?.verified} /> Checked by the compliance expert</label>
        <label className="check"><input type="checkbox" name="active" defaultChecked={d?.active ?? true} /> In use</label>
      </p>
      <div className="btnrow"><button className="btn">{submit}</button></div>
    </form>
  );
}

/** Documents of an act. `href` gives each row's link (company: open the document; admin: edit it). */
export function DocsTable({ docs, href, formNo }: { docs: Doc[]; href: (d: Doc) => string; formNo?: (d: Doc) => string }) {
  if (!docs.length) return <p className="small muted">No documents under this act yet.</p>;
  return (
    <div className="table-wrap"><table className="data">
      <thead><tr><th>Form</th><th>Document</th><th>How often</th><th>Due</th><th>Kind</th><th></th></tr></thead>
      <tbody>{docs.map((d) => (
        <tr key={d.id} className={d.active ? undefined : "muted"}>
          <td className="nowrap">{formNo ? formNo(d) : d.formNo}</td>
          <td><Link href={href(d)}>{d.title}</Link>{d.ruleRef ? <div className="small muted">{d.ruleRef}</div> : null}</td>
          <td className="nowrap">{d.frequency}</td>
          <td className="small">{d.due}</td>
          <td><Badge tone={kindTone(d.kind)}>{KIND_SHORT[d.kind] ?? d.kind}</Badge></td>
          <td className="nowrap"><VerifiedBadge ok={d.verified} />{d.active ? null : <> <Badge tone="grey">off</Badge></>}{d.overridden ? <> <Badge tone="grey">changed here</Badge></> : null}</td>
        </tr>
      ))}</tbody>
    </table></div>
  );
}
