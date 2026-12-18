import Link from "next/link";
import { notFound } from "next/navigation";
import { WageBoard } from "@/components/wage-board";
import { wageGroups } from "@/lib/services/wage-grid";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { getDb } from "@/lib/db";
import { dmy, inr, qs } from "@/lib/format";
import { getResource } from "@/lib/resources";
import { CENTRAL_TABLES, ensurePlatform } from "@/lib/services/central";
import { listRecords } from "@/lib/services/records";
import { importCentralAction } from "../actions";

export default async function CentralList({ params, searchParams }: { params: Promise<{ resource: string }>; searchParams: SP }) {
  const { resource } = await params;
  const sp = await searchParams;
  const res = CENTRAL_TABLES.some((t) => t.key === resource) ? getResource(resource) : undefined;
  if (!res) notFound();
  const db = getDb();
  const platformId = await ensurePlatform(db);
  const q = one(sp.q);
  const page = Number(one(sp.page) || 1);
  const { rows, total, pageSize } = await listRecords(db, platformId, res, { q, page, pageSize: 100 });
  const cols = res.fields.filter((f) => f.list && f.name !== "centralId" && f.name !== "overridden");
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <>
      <PageHead title={`Central: ${res.title}`} sub={res.help}
        actions={<><Link className="btn" href={`/admin/masters/${res.key}/new`}>Add {res.singular.toLowerCase()}</Link><Link className="btn secondary" href="/admin/masters">Back</Link></>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {res.search?.length ? (
        <form className="search" style={{ marginBottom: 12 }}>
          <input type="text" name="q" defaultValue={q} placeholder={`Search ${res.title.toLowerCase()}`} /><button className="btn secondary">Search</button>
        </form>
      ) : null}
      {res.key === "minimum-wages" ? <WageBoard groups={await wageGroups(db, platformId)} base="/admin/masters/minimum-wages" edit /> : <>
      <div className="table-wrap"><table className="data">
        <thead><tr>{cols.map((c) => <th key={c.name} className={c.type === "money" ? "num" : ""}>{c.label}</th>)}<th></th></tr></thead>
        <tbody>
          {rows.length === 0 ? <tr><td colSpan={cols.length + 1} className="muted">Nothing here yet.</td></tr> : null}
          {rows.map((r) => (
            <tr key={r.id as number}>
              {cols.map((c) => {
                const v = r[c.name];
                const out = c.type === "checkbox" ? (v ? "Yes" : <span className={c.name === "verified" ? "badge warn" : ""}>No</span>)
                  : c.type === "money" ? inr(v as number) : c.type === "date" ? dmy(v as string) : String(v ?? "");
                return <td key={c.name} className={c.type === "money" ? "num" : ""}>{out}</td>;
              })}
              <td><Link href={`/admin/masters/${res.key}/${r.id}`}>Edit</Link></td>
            </tr>
          ))}
        </tbody>
      </table></div>
      <div className="pager">
        <span className="muted">{total} records</span>
        {page > 1 ? <Link href={`/admin/masters/${res.key}${qs({ q, page: page - 1 })}`}>Previous</Link> : null}
        <span>Page {page} of {pages}</span>
        {page < pages ? <Link href={`/admin/masters/${res.key}${qs({ q, page: page + 1 })}`}>Next</Link> : null}
      </div>
      </>}
      {res.importable ? (
        <div className="card">
          <h3>Import CSV into the central master</h3>
          <p className="small muted">Same columns as the company import (download a company export to see them). Existing rows with the same key are updated.</p>
          <form action={importCentralAction.bind(null, res.key)} className="btnrow"><input type="file" name="file" accept=".csv,text/csv" required /><button className="btn secondary">Import</button></form>
        </div>
      ) : null}
    </>
  );
}
