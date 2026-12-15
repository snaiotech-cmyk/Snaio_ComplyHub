import Link from "next/link";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { getDb } from "@/lib/db";
import { centralStatus, publishCentral } from "@/lib/services/central";
import { publishCentralAction } from "./actions";

export const metadata = { title: "Central masters" };

export default async function CentralMasters({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const db = getDb();
  const status = await centralStatus(db);
  const preview = await publishCentral(db, { dryRun: true });
  const pending = preview.totals.reduce((n, t) => n + t.added + t.updated + t.retired + t.linked, 0);
  return (
    <>
      <PageHead title="Central masters" sub="One set of statutory masters for every company. Edit here, check the preview, then publish." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="alert info">
        New companies start with a copy of these masters. Publishing updates every company&apos;s copy, except rows a company has changed itself (those are kept and counted).
        Rows stay marked <b>not verified</b> until your compliance expert ticks Verified.
      </div>
      <div className="grid g2">
        <div className="card">
          <h3>Masters</h3>
          <table className="data">
            <thead><tr><th>Master</th><th className="num">Rows</th><th className="num">Not verified</th></tr></thead>
            <tbody>{status.map((s) => (
              <tr key={s.key}><td><Link href={`/admin/masters/${s.key}`}>{s.title}</Link></td><td className="num">{s.rows}</td>
                <td className="num">{s.unverified ? <span className="badge warn">{s.unverified}</span> : 0}</td></tr>
            ))}</tbody>
          </table>
        </div>
        <div className="card">
          <h3>Publish preview</h3>
          <p className="small muted">What publishing now would change across {preview.companies} companies.</p>
          <table className="data">
            <thead><tr><th>Master</th><th className="num">Add</th><th className="num">Update</th><th className="num">Make inactive</th><th className="num">Kept (company changed)</th></tr></thead>
            <tbody>{preview.totals.map((t) => (
              <tr key={t.table}><td>{t.table}</td><td className="num">{t.added}</td><td className="num">{t.updated}</td><td className="num">{t.retired}</td><td className="num">{t.skipped}</td></tr>
            ))}</tbody>
          </table>
          <form action={publishCentralAction} className="btnrow">
            <button className="btn" disabled={!pending}>{pending ? `Publish ${pending} changes` : "Nothing to publish"}</button>
          </form>
        </div>
      </div>
    </>
  );
}
