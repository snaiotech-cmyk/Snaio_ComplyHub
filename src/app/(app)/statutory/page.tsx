import Link from "next/link";
import { kindTone, KIND_SHORT } from "@/components/statutory";
import { Icon } from "@/components/icons";
import { SwitchForm } from "@/components/switch-form";
import { Badge, Flash, Kpi, one, PageHead, type SP } from "@/components/ui";
import { hasFeature, requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getDocDef } from "@/lib/docs";
import { monthLabel } from "@/lib/format";
import { featuresForDoc } from "@/lib/plans";
import { formResolver } from "@/lib/registers/load";
import { canManageActs } from "@/lib/roles";
import { listBatches } from "@/lib/services/quick";
import { ensureCompanyActs, listGenerated, monthTracker, setupView, type TrackRow } from "@/lib/services/statutory";
import { FILE_KEYS } from "@/lib/statutory";
import { ALL_INDIA, formState, stateLabel } from "@/lib/statutory-library";
import { siteSummary } from "@/lib/services/site-docs";
import { addStateAction, requestDocAction, setActOnAction, setDocOnAction } from "./actions";
import { HistoryTable } from "./history/table";

export const metadata = { title: "Statutory" };

const STEPS = [
  { key: "setup", label: "Setup", sub: "States, sites, acts and documents" },
  { key: "documents", label: "Documents", sub: "What is due and what is done" },
  { key: "generate", label: "Generate", sub: "Make this month's documents" },
  { key: "archive", label: "Archive", sub: "Every month, kept" },
] as const;

/** Documents by how often they are made. */
const GROUPS = [
  { key: "monthly", label: "Monthly", has: (f: string) => f === "Monthly", title: (m: string) => `Every month: ${m}` },
  { key: "half", label: "Half-yearly", has: (f: string) => f === "Half-yearly", title: () => "Every half-year" },
  { key: "year", label: "Yearly", has: (f: string) => f === "Yearly", title: () => "Once a year" },
  { key: "other", label: "When needed", has: (f: string) => !["Monthly", "Half-yearly", "Yearly"].includes(f), title: () => "Per worker, on joining, on exit or after an event" },
];

/** The wage month being worked on: last month. */
function defaultMonth() {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default async function Statutory({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser();
  const db = getDb();
  await ensureCompanyActs(db, u.tenantId);
  const manage = canManageActs(u.role) && u.licence.canWrite;
  const ym = /^\d{4}-\d{2}$/.test(one(sp.m)) ? one(sp.m) : defaultMonth();
  const [y, m] = [Number(ym.slice(0, 4)), Number(ym.slice(5))];
  const [setup, track] = await Promise.all([setupView(db, u.tenantId), monthTracker(db, u.tenantId, y, m, u.siteIds)]);
  const actsOn = setup.states.flatMap((s) => s.acts).filter((a) => a.on).length + setup.codes.filter((a) => a.on).length + setup.own.filter((o) => o.act.active).length;
  const stepParam = one(sp.step);
  const step = STEPS.some((s) => s.key === stepParam) ? stepParam : actsOn ? "documents" : "setup";
  const pct = track.due ? Math.round((track.done / track.due) * 100) : 0;
  const here = (s: string, extra = "") => `/statutory?step=${s}&m=${ym}${extra}`;
  const stored = hasFeature(u, "registers");
  const group = GROUPS.find((g) => g.key === one(sp.f)) ?? GROUPS[0];
  const shown = track.rows.filter((r) => group.has(r.doc.frequency));
  const siteRows = step === "setup" ? await siteSummary(db, u.tenantId, u.siteIds) : [];

  return (
    <>
      <PageHead title="Statutory" sub="Set up your states and acts once, then each month see what is due, generate it and keep it in the archive."
        actions={manage ? <Link className="btn secondary" href="/statutory/acts/new">Add your own act</Link> : null} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="flow-steps">
        {STEPS.map((s, i) => (
          <Link key={s.key} href={here(s.key)} className={`flow-step${step === s.key ? " on" : ""}`}>
            <span className="flow-num">{i + 1}</span>
            <span><b>{s.label}</b><small>{s.key === "setup" ? `${actsOn} acts on` : s.key === "documents" ? `${track.done} of ${track.due} done` : s.sub}</small></span>
            {i < STEPS.length - 1 ? <Icon name="chevron" size={16} className="flow-arrow" /> : null}
          </Link>
        ))}
      </div>

      {step === "setup" ? <SetupStep setup={setup} manage={manage} back={here("setup")} siteRows={siteRows} chat={hasFeature(u, "registers") || hasFeature(u, "quick")} /> : null}

      {step !== "setup" ? (
        <form method="get" className="card btnrow" style={{ alignItems: "center" }}>
          <input type="hidden" name="step" value={step} />
          <label>Wage month <input type="month" name="m" defaultValue={ym} /></label>
          <button className="btn secondary">Show</button>
          <span className="small muted">{monthLabel(y, m)} · {track.sites} {track.sites === 1 ? "site" : "sites"} with this month open</span>
        </form>
      ) : null}

      {step === "documents" ? (
        <>
          <div className="grid g4">
            <Kpi tone={1} label="Due this month" value={track.due} sub="documents switched on" />
            <Kpi tone={3} label="Generated" value={track.done} sub={<span className="pct"><span style={{ width: `${pct}%` }} /></span>} />
            <Kpi tone={track.due - track.done ? 5 : 3} label="Still to do" value={track.due - track.done} sub={track.due - track.done ? <Link href={here("generate")}>Generate them</Link> : "all done"} />
            <Kpi tone={2} label="Complete" value={`${pct}%`} sub={monthLabel(y, m)} />
          </div>
          <nav className="seg" aria-label="How often">{GROUPS.map((g) => {
            const rows = track.rows.filter((r) => g.has(r.doc.frequency));
            return <Link key={g.key} href={here("documents", `&f=${g.key}`)} className={g === group ? "on" : ""}>{g.label} ({rows.length})</Link>;
          })}</nav>
          {shown.length ? <TrackTable rows={shown} ym={ym} title={group.title(monthLabel(y, m))} /> : <div className="card"><p className="muted">No {group.label.toLowerCase()} documents are switched on.</p></div>}
          {!track.rows.length ? <div className="card"><p className="muted">No documents are switched on yet. <Link href={here("setup")}>Open Setup</Link> and switch on the acts for your states.</p></div> : null}
        </>
      ) : null}

      {step === "generate" ? <GenerateStep rows={track.rows.filter((r) => r.due)} ym={ym} stored={stored} quick={hasFeature(u, "quick")} u={u} tenantId={u.tenantId} /> : null}

      {step === "archive" ? <ArchiveStep tenantId={u.tenantId} siteIds={u.siteIds} userId={u.id} ym={ym} /> : null}
    </>
  );
}

// ------------------------------------------------------------------ 1 Setup

type Setup = Awaited<ReturnType<typeof setupView>>;

function SetupStep({ setup, manage, back, siteRows, chat }: { setup: Setup; manage: boolean; back: string; siteRows: { id: number; code: string; name: string; state: string; on: number; total: number }[]; chat: boolean }) {
  return (
    <>
      {siteRows.length ? (
        <div className="card">
          <h3>Choose per site</h3>
          <p className="small muted">A site follows every act and document switched on below for its state. Open a site to switch off what does not apply there: only its own documents are then made.</p>
          <table className="data"><tbody>{siteRows.map((s) => (
            <tr key={s.id}><td><b>{s.name}</b> <span className="small muted">{s.code}, {s.state}</span></td><td className="num nowrap">{s.on} of {s.total} documents on</td><td className="num"><Link href={`/statutory/sites/${s.id}`}>{manage ? "Choose" : "See"}</Link></td></tr>
          ))}</tbody></table>
        </div>
      ) : null}
      <div className="card">
        <h3>Your states and sites</h3>
        <p className="small muted">Each state where you have a site gets its standard acts and documents from the ComplyHub master, switched on. Switch off what does not apply to you.
          Sites in a state outside South India follow the central acts.</p>
        <table className="data"><tbody>{setup.states.map((s) => (
          <tr key={s.state}>
            <td><b>{stateLabel(s.state)}</b></td>
            <td className="small">{s.state === ALL_INDIA ? "Apply to every company" : s.sitesHere.length ? `Sites in ${[...new Set(s.sitesHere)].join(", ")}` : "No site here yet"}</td>
            <td className="num nowrap">{s.acts.filter((a) => a.on).length} of {s.acts.length} acts on</td>
          </tr>
        ))}</tbody></table>
        {!setup.states.length ? <p className="muted">No states yet. Add your sites under Clients and sites, or pick a state below.</p> : null}
        {manage && setup.available.length ? (
          <form action={addStateAction} className="btnrow" style={{ marginTop: 10 }}>
            <select name="state" defaultValue="">{[<option key="" value="">Add a state…</option>, ...setup.available.map((s) => <option key={s} value={s}>{stateLabel(s)}</option>)]}</select>
            <button className="btn secondary">Switch on its acts</button>
          </form>
        ) : null}
      </div>

      {setup.states.map((s) => (
        <div className="card" key={s.state}>
          <h3>{stateLabel(s.state)}</h3>
          <ActRows rows={s.acts} manage={manage} back={back} />
        </div>
      ))}

      <div className="card">
        <h3>Labour Codes</h3>
        <p className="small muted">The four Labour Codes are in force from 21 November 2025. Until your state notifies its own rules under them, the registers of the old Acts above still apply.
          Switch a Code on when your state's rules are notified; its new forms then appear under Documents.</p>
        <ActRows rows={setup.codes} manage={manage} back={back} />
      </div>

      {manage && chat ? (
        <form className="card" action={requestDocAction}>
          <h3>Something missing?</h3>
          <p className="small muted">Ask the ComplyHub team to add an act or a document. The answer comes in Chat with us.</p>
          <div className="fields">
            <div className="field"><label htmlFor="rq_name">Act or document *</label><input id="rq_name" type="text" name="name" required maxLength={200} placeholder="For example Form 25, Factories Act" /></div>
            <div className="field"><label htmlFor="rq_state">State</label><input id="rq_state" type="text" name="state" maxLength={60} /></div>
            <div className="field"><label htmlFor="rq_note">Why you need it</label><input id="rq_note" type="text" name="note" maxLength={500} /></div>
          </div>
          <div className="btnrow"><button className="btn secondary">Send the request</button></div>
        </form>
      ) : null}

      {setup.own.length ? (
        <div className="card"><h3>Acts your company added</h3>
          <table className="data"><tbody>{setup.own.map(({ act, docs }) => (
            <tr key={act.id}><td><Link href={`/statutory/acts/${act.id}`}><b>{act.shortName || act.name}</b></Link> <span className="small muted">{act.stateName}</span></td>
              <td className="num">{docs.filter((d) => d.active).length} documents</td><td>{act.active ? <Badge tone="ok">on</Badge> : <Badge tone="grey">off</Badge>}</td></tr>
          ))}</tbody></table>
        </div>
      ) : null}
    </>
  );
}

function ActRows({ rows, manage, back }: { rows: Setup["codes"]; manage: boolean; back: string }) {
  return (
    <div className="act-rows">{rows.map(({ central, copy, on, docs, docCount }) => (
      <details key={central.id} className="act-row">
        <summary>
          {manage ? <SwitchForm action={setActOnAction.bind(null, central.id)} on={on} back={back} label={`${on ? "Switch off" : "Switch on"} ${central.shortName}`} /> : on ? <Badge tone="ok">on</Badge> : <Badge tone="grey">off</Badge>}
          <span className="act-name"><b>{central.shortName || central.name}</b><small>{central.name}</small></span>
          <span className="small muted nowrap">{on ? `${docs.filter((d) => d.active).length} of ${docs.length}` : docCount} documents</span>
          {copy && on ? <Link className="small" href={`/statutory/acts/${copy.id}`}>Open</Link> : null}
        </summary>
        <div className="act-body">
          {central.covers ? <p className="small"><b>Covers.</b> {central.covers}</p> : null}
          {central.appliesTo ? <p className="small"><b>Applies to.</b> {central.appliesTo}</p> : null}
          {central.source ? <p className="small muted">Forms from: {central.source}</p> : null}
          {on ? (
            <table className="data"><tbody>{docs.map((d) => (
              <tr key={d.id}>
                <td style={{ width: 44 }}>{manage ? <SwitchForm action={setDocOnAction.bind(null, d.id)} on={d.active} back={back} label={`${d.active ? "Switch off" : "Switch on"} ${d.title}`} /> : d.active ? <Badge tone="ok">on</Badge> : <Badge tone="grey">off</Badge>}</td>
                <td><Link href={`/statutory/documents/${d.id}`}>{d.title}</Link> {d.formNo !== d.title ? <span className="small muted">{d.formNo}</span> : null}</td>
                <td className="small">{d.frequency}</td>
                <td><Badge tone={kindTone(d.kind)}>{KIND_SHORT[d.kind]}</Badge></td>
              </tr>
            ))}</tbody></table>
          ) : <p className="small muted">Switch the act on to see and choose its {docCount} documents.</p>}
        </div>
      </details>
    ))}</div>
  );
}

// ------------------------------------------------------------------ 2 Documents

function TrackTable({ rows, ym, title, bare }: { rows: TrackRow[]; ym: string; title?: string; bare?: boolean }) {
  if (!rows.length) return bare ? <p className="small muted">None.</p> : null;
  const states = [...new Set(rows.map((r) => r.state))];
  const body = (
    <>
      {title ? <h3>{title}</h3> : null}
      {states.map((st) => (
        <div key={st}>
          <div className="small muted" style={{ marginTop: 8 }}><b>{stateLabel(st)}</b></div>
          <div className="table-wrap"><table className="data">
            <thead><tr><th>Document</th><th>Act</th><th>How often</th><th>Made from</th><th>Status</th><th /></tr></thead>
            <tbody>{rows.filter((r) => r.state === st).map((r) => (
              <tr key={r.doc.id}>
                <td><Link href={`/statutory/documents/${r.doc.id}${r.periodIds.length ? `?${r.periodIds.map((p) => `pid=${p}`).join("&")}` : ""}`}>{r.doc.title}</Link> {r.doc.formNo !== r.doc.title ? <span className="small muted">{r.doc.formNo}</span> : null}</td>
                <td className="small">{r.act.shortName}</td>
                <td className="small">{r.doc.frequency}</td>
                <td className="small">{r.siteCount ? `${r.siteCount} site${r.siteCount === 1 ? "" : "s"}` : "Quick Generate sheet"}</td>
                <td>{r.done ? <Badge tone="ok">done</Badge> : r.due ? <Badge tone="warn">{r.doneSites ? `${r.doneSites} of ${r.siteCount} sites` : "to do"}</Badge> : <Badge tone="grey">when needed</Badge>}
                  {r.lastAt ? <div className="small muted">{r.lastAt.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short" })} · {r.lastBy}</div> : null}</td>
                <td className="nowrap small">{r.done ? <Link href={`/statutory?step=archive&m=${ym}`}>In archive</Link> : <Link href={`/statutory/documents/${r.doc.id}${r.periodIds.length ? `?${r.periodIds.map((p) => `pid=${p}`).join("&")}` : ""}`}>Generate</Link>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </div>
      ))}
    </>
  );
  return bare ? body : <div className="card">{body}</div>;
}

// ------------------------------------------------------------------ 3 Generate

async function GenerateStep({ rows, ym, stored, quick, u, tenantId }: { rows: TrackRow[]; ym: string; stored: boolean; quick: boolean; u: Parameters<typeof hasFeature>[0]; tenantId: number }) {
  const db = getDb();
  const forms = await formResolver(db, tenantId);
  const [y, m] = [Number(ym.slice(0, 4)), Number(ym.slice(5))];
  const todo = rows.filter((r) => !r.done);
  // the all-India acts' sites are already in their own state's pack
  const byState = [...new Set(rows.map((r) => r.state))].filter((s) => s !== ALL_INDIA);
  const can = (scope: string, format: string) => featuresForDoc(scope, format).every((f) => hasFeature(u, f));
  const links = (r: TrackRow) => {
    const q = `periods=${r.periodIds.join(",")}`;
    const def = r.doc.kind === "builtin" && r.doc.builderKey ? getDocDef(r.doc.builderKey) : undefined;
    const scope = r.doc.kind === "builtin" ? def?.scope ?? "period" : "period";
    if (r.doc.kind === "file") return hasFeature(u, "statutory-files") && r.periodIds.length ? [[`/api/files/${r.doc.fileKey}?${q}`, `Download ${FILE_KEYS[r.doc.fileKey!] ?? "file"}`]] : [];
    if (scope !== "period" || !r.periodIds.length) return [[`/statutory/documents/${r.doc.id}`, "Open"]];
    return [
      ...(can("period", "pdf") ? [[`/reports/print/${r.key}?${q}`, "View and print"], [`/api/docs/${r.key}?${q}&format=pdf`, "PDF"]] : []),
      ...(can("period", "xlsx") ? [[`/api/docs/${r.key}?${q}&format=xlsx`, "Excel"]] : []),
    ];
  };
  const batches = quick && !stored ? await listBatches(db, tenantId) : [];
  return (
    <>
      {!stored ? (
        <div className="card">
          <h3>Generate from your sheet</h3>
          <p>Your plan makes the documents from one uploaded sheet: download the sheet, fill one row per worker for {monthLabel(y, m)}, upload it, then open or download every
            register of the acts you switched on. Each document you open or download is kept in the Archive.</p>
          {quick ? <div className="btnrow"><Link className="btn" href="/quick">Open Quick Generate</Link></div> : <p className="muted">Your plan does not include document generation; write to the ComplyHub team.</p>}
          {batches.length ? <table className="data" style={{ marginTop: 10 }}><tbody>{batches.slice(0, 6).map((b) => (
            <tr key={b.id}><td><Link href={`/quick/${b.id}`}>{b.name}</Link></td><td className="small">{b.rowsOk} rows</td><td className="small muted">{b.createdAt.toISOString().slice(0, 10)}</td></tr>
          ))}</tbody></table> : null}
        </div>
      ) : null}
      {stored ? byState.map((st) => {
        const pids = [...new Set(rows.filter((r) => r.state === st).flatMap((r) => r.periodIds))];
        return pids.length && can("period", "pdf") ? (
          <div className="card btnrow" key={st} style={{ alignItems: "center" }}>
            <b>{stateLabel(st)}</b><span className="small muted">every register for {monthLabel(y, m)} in one ZIP:</span>
            <a className="btn secondary" href={`/api/docs/pack?periods=${pids.join(",")}&format=pdf`}>PDFs</a>
            {can("period", "xlsx") ? <a className="btn secondary" href={`/api/docs/pack?periods=${pids.join(",")}&format=xlsx`}>Excel</a> : null}
          </div>
        ) : null;
      }) : null}
      <div className="card">
        <h3>{todo.length ? `Still to generate (${todo.length})` : "Everything due is generated"}</h3>
        {todo.length ? (
          <div className="table-wrap"><table className="data">
            <thead><tr><th>Document</th><th>State</th><th>Sites</th><th /></tr></thead>
            <tbody>{todo.map((r) => (
              <tr key={r.doc.id}>
                <td>{r.doc.title} <span className="small muted">{r.doc.kind === "builtin" && r.doc.builderKey ? forms(r.doc.builderKey, formState(r.state)).formNo : r.doc.formNo !== r.doc.title ? r.doc.formNo : ""}</span></td>
                <td className="small">{r.state}</td>
                <td className="small">{r.siteCount || "—"}</td>
                <td className="nowrap small">{stored ? links(r).map(([href, l], i) => <span key={href}>{i ? " · " : ""}<a href={href}>{l}</a></span>) : <Link href="/quick">Quick Generate</Link>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <p className="small muted">Open the <Link href={`/statutory?step=archive&m=${ym}`}>Archive</Link> to see or make them again.</p>}
        {stored && !rows.some((r) => r.periodIds.length) ? <p className="small muted">No site has {monthLabel(y, m)} open yet. Open the month under Monthly run first.</p> : null}
      </div>
    </>
  );
}

// ------------------------------------------------------------------ 4 Archive

async function ArchiveStep({ tenantId, siteIds, userId, ym }: { tenantId: number; siteIds: number[] | null; userId: number; ym: string }) {
  const rows = await listGenerated(getDb(), tenantId, { scopeSites: siteIds, userId, month: ym, limit: 500 });
  return (
    <div className="card">
      <h3>Generated for {monthLabel(Number(ym.slice(0, 4)), Number(ym.slice(5)))} ({rows.length})</h3>
      <HistoryTable rows={rows} />
      <p className="small muted">Every document opened or downloaded is kept here by wage month: who made it, when, and for which sites. Make it again any time; an approved month comes out the same.
        {" "}<Link href="/statutory/history">All months</Link></p>
    </div>
  );
}
