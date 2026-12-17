import Link from "next/link";
import { notFound } from "next/navigation";
import { DocForm, kindTone, KIND_SHORT } from "@/components/statutory";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { hasFeature, requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getDocDef } from "@/lib/docs";
import { monthLabel } from "@/lib/format";
import { featuresForDoc } from "@/lib/plans";
import { formResolver } from "@/lib/registers/load";
import { canManageActs } from "@/lib/roles";
import { latestPeriods } from "@/lib/services/monthly";
import { getActDoc, listGenerated } from "@/lib/services/statutory";
import { FILE_KEYS } from "@/lib/statutory";
import { isLabourCode, libraryStateFor } from "@/lib/statutory-library";
import { saveDocAction } from "../../actions";
import { HistoryTable } from "../../history/table";

export const metadata = { title: "Document" };

const PERSON_HELP: Record<string, [string, string]> = {
  worker: ["/r/employees", "Open Employees, choose the worker and use \"Employment card\"."],
  exit: ["/exits", "Open Exits and F&F, choose the exit and use \"Service certificate\"."],
  joining: ["/joining", "Open New joining (or the employee) and use the joining documents."],
};

export default async function DocPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  const u = await requireUser();
  if (!/^\d+$/.test(id)) notFound();
  const db = getDb();
  const r = await getActDoc(db, u.tenantId, Number(id));
  if (!r) notFound();
  const { d, a } = r;
  const manage = canManageActs(u.role);
  const def = d.kind === "builtin" && d.builderKey ? getDocDef(d.builderKey) : undefined;
  const scope = d.kind === "template" || d.kind === "file" ? "period" : def?.scope;
  const key = d.kind === "builtin" ? d.builderKey! : d.kind === "template" ? d.code : d.kind === "file" ? `file-${d.fileKey}` : d.code;
  const forms = await formResolver(db, u.tenantId);
  // Labour Code documents print the Code's own form number
  const formNo = def && !isLabourCode(a.level) ? forms(def.key, a.stateName === "Central" ? undefined : a.stateName).formNo : d.formNo;
  const can = (format: string) => (d.kind === "file" ? hasFeature(u, "statutory-files") : !!scope && featuresForDoc(scope, format).every((f) => hasFeature(u, f)));

  const pid = sp.pid ? (Array.isArray(sp.pid) ? sp.pid : [sp.pid]).filter((x) => /^\d+$/.test(x)) : [];
  const periodsQs = pid.join(",");
  // only the sites the act applies to: its state (central acts: sites in other states; Labour Codes: every site)
  const all = scope === "period" ? (await latestPeriods(db, u.tenantId, 200, u.siteIds))
    .filter((x) => isLabourCode(a.level) || (a.stateName === "Central" ? libraryStateFor(x.state) === "Central" : x.state === a.stateName)).slice(0, 120) : [];
  const years = [...new Set(all.map((x) => x.p.year))];
  if (!years.length) years.push(new Date().getFullYear());
  const history = await listGenerated(db, u.tenantId, { scopeSites: u.siteIds, userId: u.id, docKey: key, limit: 50 });

  return (
    <>
      <PageHead title={d.title} sub={<><Link href={`/statutory/acts/${a.id}`}>{a.shortName || a.name}</Link> · {a.stateName}</>} actions={<Link className="btn secondary" href={`/statutory/acts/${a.id}`}>Back to the act</Link>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="card">
        <table className="data"><tbody>
          <tr><th style={{ width: 180 }}>Form number</th><td>{formNo || "-"}</td></tr>
          <tr><th>Act</th><td>{a.name}</td></tr>
          {d.ruleRef ? <tr><th>Rule / section</th><td>{d.ruleRef}</td></tr> : null}
          <tr><th>How often</th><td>{d.frequency}</td></tr>
          {d.due ? <tr><th>Due</th><td>{d.due}</td></tr> : null}
          <tr><th>Kind</th><td><Badge tone={kindTone(d.kind)}>{KIND_SHORT[d.kind]}</Badge>{d.kind === "file" && d.fileKey ? <span className="small"> {FILE_KEYS[d.fileKey]}</span> : null}</td></tr>
        </tbody></table>
        {def ? <p className="small muted">The form number of built-in formats comes from Statutory rules &gt; Form numbers, per state.</p> : null}
      </div>

      <div className="card">
        <h3>Generate</h3>
        {!hasFeature(u, "registers") && d.kind !== "reference" ? (
          <p>Your plan makes this document from one uploaded sheet. {hasFeature(u, "quick") ? <Link href="/quick">Open Quick Generate</Link> : null}</p>
        ) : d.kind === "reference" ? <p>{d.howTo || "This document is kept or filed outside the app."}</p>
          : scope === "period" ? (
            <>
              <form method="get">
                <p className="small muted">Tick the site-months, then press Use these months.</p>
                <div style={{ maxHeight: 200, overflowY: "auto", columns: 2 }}>
                  {all.map((x) => (
                    <label key={x.p.id} style={{ display: "block", fontSize: 13 }}>
                      <input type="checkbox" name="pid" value={x.p.id} defaultChecked={pid.includes(String(x.p.id))} /> {monthLabel(x.p.year, x.p.month, true)} · {x.siteName} <Badge>{x.p.status}</Badge>
                    </label>
                  ))}
                </div>
                {!all.length ? <p className="muted">No months yet for {a.stateName === "Central" ? "sites under the central acts" : `sites in ${a.stateName}`}. Open a month in Monthly run first.</p> : null}
                <div className="btnrow"><button className="btn secondary">Use these months</button></div>
              </form>
              {pid.length ? (
                <div className="btnrow">
                  {d.kind === "file" ? (can("pdf") ? <a className="btn" href={`/api/files/${d.fileKey}?periods=${periodsQs}`}>Download {FILE_KEYS[d.fileKey!]}</a> : <span className="muted">Your plan does not include upload files.</span>) : (
                    <>
                      {can("pdf") ? <><Link className="btn" href={`/reports/print/${key}?periods=${periodsQs}`}>View and print</Link> <a className="btn secondary" href={`/api/docs/${key}?periods=${periodsQs}&format=pdf`}>Download PDF</a></> : <span className="muted">Your plan does not include registers from payroll.</span>}
                      {can("xlsx") ? <a className="btn secondary" href={`/api/docs/${key}?periods=${periodsQs}&format=xlsx`}>Download Excel</a> : null}
                    </>
                  )}
                </div>
              ) : null}
            </>
          ) : scope === "half" || scope === "fy" || scope === "year" ? (
            can("pdf") ? (
              <form action={`/reports/print/${key}`} method="get" className="btnrow">
                <select name={scope} defaultValue={scope === "half" ? `${years[0]}-2` : String(years[0])}>
                  {scope === "half" ? years.flatMap((y) => [<option key={`${y}-2`} value={`${y}-2`}>Jul-Dec {y}</option>, <option key={`${y}-1`} value={`${y}-1`}>Jan-Jun {y}</option>])
                    : scope === "fy" ? [...new Set([...years, ...years.map((y) => y - 1)])].sort((x, y) => y - x).map((y) => <option key={y} value={y}>FY {y}-{String((y + 1) % 100).padStart(2, "0")}</option>)
                      : years.map((y) => <option key={y} value={y}>{y}</option>)}
                </select>
                <button className="btn">Open</button>
              </form>
            ) : <p className="muted">Your plan does not include half-yearly and yearly returns.</p>
          ) : scope && PERSON_HELP[scope] ? <p>{PERSON_HELP[scope][1]} <Link href={PERSON_HELP[scope][0]}>Open</Link></p> : <p className="muted">This document cannot be generated here.</p>}
      </div>

      <div className="card">
        <h3>Generated before</h3>
        <HistoryTable rows={history} />
      </div>

      {manage ? (
        <details className="card"><summary><b>Change this document</b></summary>
          <DocForm doc={d} action={saveDocAction.bind(null, a.id, d.id)} submit="Save document" />
          {d.centralId ? <p className="small muted">Once you change a document from the ComplyHub library, later updates from the ComplyHub team no longer change it.</p> : null}
        </details>
      ) : null}
    </>
  );
}
