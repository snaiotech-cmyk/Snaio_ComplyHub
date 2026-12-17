import Link from "next/link";
import { notFound } from "next/navigation";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { hasFeature, requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getDocDef } from "@/lib/docs";
import { dmy, inr, int, monthLabel } from "@/lib/format";
import { batchRegRows, batchSummary, enabledQuickDocs, getBatch, type QuickError } from "@/lib/services/quick";

export const metadata = { title: "Quick Generate batch" };

export default async function QuickBatch({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const u = await requireUser("quick");
  const db = getDb();
  const b = await getBatch(db, u.tenantId, Number(id));
  if (!b) notFound();
  const rows = await batchRegRows(db, u.tenantId, b.id);
  const sites = batchSummary(rows);
  // only the documents switched on under Statutory › Setup
  const QUICK_DOCS = await enabledQuickDocs(db, u.tenantId);
  const errors = (b.errors ?? []) as QuickError[];
  const ev = b.events ?? {};
  const steps: [string, string, boolean][] = [
    ["upload", "Sheet uploaded and checked", !!ev.upload],
    ["review", "Lines with errors fixed (or left out)", errors.length === 0 || !!ev.review],
    ["documents", "Registers opened or downloaded", !!ev.documents],
    ["pack", "Full pack (ZIP) downloaded", !!ev.pack],
  ];
  const next = steps.find((s) => !s[2]);
  const totals = sites.reduce((t, s) => ({ heads: t.heads + s.heads, gross: t.gross + s.gross, net: t.net + s.net, pf: t.pf + s.pf, esi: t.esi + s.esi }), { heads: 0, gross: 0, net: 0, pf: 0, esi: 0 });
  return (
    <>
      <PageHead title={b.name} sub={`${b.fileName ?? ""} · uploaded ${dmy(b.createdAt.toISOString())}`} actions={<Link className="btn secondary" href="/quick">All batches</Link>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="grid g2">
        <div className="card">
          <h3>Guide</h3>
          <ol className="guide-map">
            {steps.map(([k, t, done]) => <li key={k} className={`step ${done ? "done" : next?.[0] === k ? "next" : ""}`}><b>{t}</b></li>)}
          </ol>
          {next?.[0] === "review" ? <p className="small">Fix the lines below in your sheet and upload it again as a new batch, or carry on: the registers include only the {b.rowsOk} rows that passed.</p> : null}
        </div>
        <div className="card">
          <h3>Totals</h3>
          <table className="data"><tbody>
            <tr><td>Worker-months</td><td className="num">{int(totals.heads)}</td></tr>
            <tr><td>Gross wages</td><td className="num">{inr(totals.gross)}</td></tr>
            <tr><td>Net pay</td><td className="num">{inr(totals.net)}</td></tr>
            <tr><td>PF (employee + employer)</td><td className="num">{inr(totals.pf)}</td></tr>
            <tr><td>ESI (employee + employer)</td><td className="num">{inr(totals.esi)}</td></tr>
            <tr><td>Rows needing a fix</td><td className="num">{b.rowsFailed ? <span className="badge bad">{b.rowsFailed}</span> : 0}</td></tr>
          </tbody></table>
        </div>
      </div>
      {errors.length ? (
        <div className="card">
          <h3>Lines to fix ({b.rowsFailed} rows)</h3>
          <div className="table-wrap" style={{ maxHeight: 300, overflowY: "auto" }}><table className="data">
            <thead><tr><th>Line</th><th>Problem</th></tr></thead>
            <tbody>{errors.slice(0, 500).map((e, i) => <tr key={i}><td>{e.line}</td><td>{e.message}</td></tr>)}</tbody>
          </table></div>
          <a className="btn secondary small" href={`/api/quick/${b.id}/errors`}>Download the list</a>
        </div>
      ) : null}
      {rows.length ? (
        <>
          <div className="card">
            <h3>Documents</h3>
            <div className="btnrow" style={{ marginBottom: 8 }}>
              <a className="btn" href={`/api/quick/${b.id}/pack?format=pdf`}>All registers (ZIP of PDFs)</a>
              {hasFeature(u, "excel") ? <a className="btn secondary" href={`/api/quick/${b.id}/pack?format=xlsx`}>All registers (ZIP of Excel)</a> : null}
              {hasFeature(u, "clm") ? <a className="btn secondary" href={`/api/clm?batch=${b.id}`}>CLM auditor export</a> : null}
            </div>
            <table className="data"><tbody>
              {QUICK_DOCS.map((k) => (
                <tr key={k}>
                  <td><Link href={`/quick/${b.id}/print/${k}`}>{getDocDef(k)?.name ?? k}</Link><div className="small muted">{getDocDef(k)?.act}</div></td>
                  <td className="nowrap small"><Link href={`/quick/${b.id}/print/${k}`}>View</Link> · <a href={`/api/quick/${b.id}/${k}?format=pdf`}>PDF</a>{hasFeature(u, "excel") ? <> · <a href={`/api/quick/${b.id}/${k}?format=xlsx`}>Excel</a></> : null}</td>
                </tr>
              ))}
            </tbody></table>
          </div>
          <div className="card">
            <h3>Sites in this batch</h3>
            <table className="data">
              <thead><tr><th>Site</th><th>Client</th><th>State</th><th>Months</th><th className="num">Workers</th><th className="num">Gross</th><th className="num">Net</th></tr></thead>
              <tbody>{sites.map((s) => (
                <tr key={s.code}><td>{s.name} <span className="small muted">({s.code})</span></td><td>{s.client}</td><td>{s.state}</td>
                  <td className="small">{s.months.map((m) => monthLabel(Number(m.slice(0, 4)), Number(m.slice(5, 7)), true)).join(", ")}</td>
                  <td className="num">{s.heads}</td><td className="num">{inr(s.gross)}</td><td className="num">{inr(s.net)}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </>
      ) : <div className="alert warn">No row passed the checks. Fix the lines above and upload again.</div>}
    </>
  );
}
