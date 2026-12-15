import Link from "next/link";
import { redirect } from "next/navigation";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { audit, requireUser, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { dmy } from "@/lib/format";
import { QUICK_HEADERS } from "@/lib/quick";
import { createQuickBatch, listBatches } from "@/lib/services/quick";

export const metadata = { title: "Quick Generate" };

async function upload(fd: FormData) {
  "use server";
  const u = await requireWriter("quick");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) redirect("/quick?err=" + encodeURIComponent("Choose the filled-in sheet (CSV or Excel)."));
  if (file.size > 15 * 1024 * 1024) redirect("/quick?err=" + encodeURIComponent("The file is larger than 15 MB."));
  let id = 0;
  let msg = "";
  try {
    const r = await createQuickBatch(getDb(), u.tenantId, { userId: u.id, name: String(fd.get("name") ?? "").trim() || file.name, fileName: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
    id = r.batch.id;
    msg = `${r.ok} rows ready${r.errors.length ? `, ${r.batch.rowsFailed} rows need fixing` : ""}.`;
    await audit(u, "quick-upload", "quick_batches", id, `${file.name}: ${msg}`);
  } catch (e) {
    redirect("/quick?err=" + encodeURIComponent((e as Error).message));
  }
  redirect(`/quick/${id}?ok=${encodeURIComponent(msg)}`);
}

export default async function Quick({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser("quick");
  const batches = await listBatches(getDb(), u.tenantId);
  const canWrite = u.role !== "viewer" && u.licence.canWrite;
  return (
    <>
      <PageHead title="Quick Generate" sub="Registers and returns straight from one sheet: no masters, no monthly run. PF, ESI, PT, LWF, overtime and bonus wages use your company's rules." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="grid g2">
        <div className="card">
          <h3>1. Download the template</h3>
          <p className="small">One row per worker per site per month. 24 columns:</p>
          <p className="small muted" style={{ wordBreak: "break-word" }}>{QUICK_HEADERS.join(", ")}</p>
          <div className="btnrow"><a className="btn secondary" href="/api/quick/template?format=xlsx">Excel template</a><a className="btn secondary" href="/api/quick/template?format=csv">CSV template</a></div>
        </div>
        <div className="card">
          <h3>2. Upload the filled sheet</h3>
          {canWrite ? (
            <form action={upload}>
              <div className="fields">
                <div className="field"><label htmlFor="name">Name for this batch</label><input id="name" name="name" type="text" placeholder="e.g. Alpha Chennai Nov 2026" /></div>
                <div className="field"><label htmlFor="file">File (CSV or Excel, up to 10,000 rows)</label><input id="file" name="file" type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required /></div>
              </div>
              <div className="btnrow"><button className="btn">Upload and check</button></div>
            </form>
          ) : <p className="muted">Your role can only view.</p>}
          <p className="small muted">3. Review the totals and fix any lines shown in red. 4. Open, print or download every register, or all of them in one ZIP.</p>
        </div>
      </div>
      <div className="card">
        <h3>Earlier batches</h3>
        {batches.length ? (
          <table className="data">
            <thead><tr><th>Batch</th><th>File</th><th className="num">Rows ready</th><th className="num">Rows to fix</th><th>Uploaded</th><th>Pack downloaded</th></tr></thead>
            <tbody>{batches.map((b) => (
              <tr key={b.id}><td><Link href={`/quick/${b.id}`}>{b.name}</Link></td><td className="small">{b.fileName}</td><td className="num">{b.rowsOk}</td>
                <td className="num">{b.rowsFailed ? <span className="badge bad">{b.rowsFailed}</span> : 0}</td><td>{dmy(b.createdAt.toISOString())}</td><td>{b.events?.pack ? dmy(b.events.pack) : "-"}</td></tr>
            ))}</tbody>
          </table>
        ) : <p className="muted small">No batches yet.</p>}
        <p className="small muted">Running a full monthly payroll instead? Use <Link href="/guide">the guide map</Link>.</p>
      </div>
    </>
  );
}
