import Link from "next/link";
import { one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { listActs, listGenerated } from "@/lib/services/statutory";
import { HistoryTable } from "./table";

export const metadata = { title: "Generated documents" };

export default async function History({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser();
  const db = getDb();
  const month = one(sp.month);
  const doc = one(sp.doc);
  const [rows, acts] = await Promise.all([
    listGenerated(db, u.tenantId, { scopeSites: u.siteIds, userId: u.id, month: month || undefined, docKey: doc || undefined, limit: 500 }),
    listActs(db, u.tenantId),
  ]);
  const docs = acts.flatMap((x) => x.docs).filter((d) => d.kind !== "reference")
    .map((d) => ({ key: d.kind === "builtin" ? d.builderKey! : d.kind === "file" ? `file-${d.fileKey}` : d.code, title: d.title }));
  const options = [...new Map([...docs, { key: "pack", title: "All registers (ZIP)" }].map((d) => [d.key, d])).values()];
  return (
    <>
      <PageHead title="Generated documents" sub={u.siteIds ? "Documents generated for your sites, and the ones you made. Past months can be made again." : "Every document viewed, printed or downloaded: what, for which months and sites, by whom and when. Past months can be made again."}
        actions={<Link className="btn secondary" href="/statutory">Acts and documents</Link>} />
      <form className="card btnrow" method="get">
        <label>Month <input type="month" name="month" defaultValue={month} /></label>
        <label>Document <select name="doc" defaultValue={doc}><option value="">All</option>{options.map((o) => <option key={o.key} value={o.key}>{o.title}</option>)}</select></label>
        <button className="btn secondary">Show</button>
        {month || doc ? <Link href="/statutory/history">Clear</Link> : null}
      </form>
      <div className="card">
        <HistoryTable rows={rows} />
        <p className="small muted">Making a past document again uses the details kept when that month was approved, so an approved or locked month comes out the same.</p>
      </div>
    </>
  );
}
