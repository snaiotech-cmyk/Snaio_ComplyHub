import Link from "next/link";
import { and, desc, eq, inArray } from "drizzle-orm";
import { redirect } from "next/navigation";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { Icon } from "@/components/icons";
import { audit, requireUser, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { savedReports, sites, users } from "@/lib/db/schema";
import { DATASETS, getDataset, runReport } from "@/lib/services/report-builder";

export const metadata = { title: "Custom reports" };

async function saveReport(fd: FormData) {
  "use server";
  const u = await requireWriter("report-builder");
  const name = String(fd.get("name") ?? "").trim();
  const query = String(fd.get("query") ?? "");
  if (!name) redirect(`/reports/builder?${query}&err=${encodeURIComponent("Give the report a name.")}`);
  const q = new URLSearchParams(query);
  const [r] = await getDb().insert(savedReports).values({ tenantId: u.tenantId, userId: u.id, name: name.slice(0, 120), dataset: q.get("ds") ?? "employees", columns: q.getAll("c"),
    filters: { site: q.get("site") ?? "", from: q.get("from") ?? "", to: q.get("to") ?? "", status: q.get("status") ?? "" } }).returning();
  await audit(u, "report-save", "saved_reports", r.id, name);
  redirect(`/reports/builder?${query}&ok=${encodeURIComponent(`Saved as "${name}".`)}`);
}

async function deleteReport(id: number) {
  "use server";
  const u = await requireWriter("report-builder");
  await getDb().delete(savedReports).where(and(eq(savedReports.tenantId, u.tenantId), eq(savedReports.id, id), u.role === "owner" ? undefined : eq(savedReports.userId, u.id)));
  redirect("/reports/builder?ok=" + encodeURIComponent("Report deleted."));
}

export default async function Builder({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser("report-builder");
  const db = getDb();
  const ds = getDataset(one(sp.ds));
  const raw = sp.c;
  const chosen = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const filters = { site: one(sp.site), from: one(sp.from), to: one(sp.to), status: one(sp.status) };
  const run = one(sp.run) === "1";
  const [siteList, saved] = await Promise.all([
    db.select({ id: sites.id, name: sites.siteName, code: sites.siteCode }).from(sites).where(and(eq(sites.tenantId, u.tenantId), u.siteIds ? inArray(sites.id, u.siteIds.length ? u.siteIds : [-1]) : undefined)).orderBy(sites.siteCode),
    // the Super Admin sees every saved report (e.g. those made for them by a Division Manager); others see their own
    db.select({ r: savedReports, by: users.name }).from(savedReports).leftJoin(users, eq(users.id, savedReports.userId))
      .where(and(eq(savedReports.tenantId, u.tenantId), u.role === "owner" ? undefined : eq(savedReports.userId, u.id))).orderBy(desc(savedReports.id)).limit(50),
  ]);
  const result = run ? await runReport(db, u.tenantId, u.siteIds, ds.key, chosen, filters) : null;
  const qs = new URLSearchParams({ ds: ds.key, ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v)) });
  for (const c of chosen) qs.append("c", c);
  const savedHref = (r: typeof saved[number]["r"]) => {
    const q = new URLSearchParams({ ds: r.dataset, run: "1", ...Object.fromEntries(Object.entries(r.filters).filter(([, v]) => v)) });
    for (const c of r.columns) q.append("c", c);
    return `/reports/builder?${q}`;
  };
  return (
    <>
      <PageHead title="Custom reports" sub="Pick the data, the columns and the filters, then run, download or save the report. Saved reports also show to your Super Admin." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <nav className="seg">{DATASETS.map((d) => <Link key={d.key} href={`/reports/builder?ds=${d.key}`} className={d.key === ds.key ? "on" : ""}><Icon name={d.key === "payroll" ? "wallet" : d.key === "attendance" ? "calendar" : "users"} size={16} />{d.label}</Link>)}</nav>
      <form className="card" method="get">
        <input type="hidden" name="ds" value={ds.key} /><input type="hidden" name="run" value="1" />
        <h3>Columns</h3>
        <div className="checks">{ds.columns.map((c, i) => <label key={c.key} className="check"><input type="checkbox" name="c" value={c.key} defaultChecked={chosen.length ? chosen.includes(c.key) : i < 6} /> {c.label}</label>)}</div>
        <h3>Filters</h3>
        <div className="fields">
          <div className="field"><label>Site</label><select name="site" defaultValue={filters.site}><option value="">All my sites</option>{siteList.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></div>
          {ds.months ? <><div className="field"><label>From month</label><input type="month" name="from" defaultValue={filters.from} /></div><div className="field"><label>To month</label><input type="month" name="to" defaultValue={filters.to} /></div></> : (
            <div className="field"><label>Status</label><select name="status" defaultValue={filters.status}><option value="">Any</option><option>Active</option><option>Exited</option></select></div>
          )}
        </div>
        <div className="btnrow"><button className="btn"><Icon name="play" size={16} />Run report</button></div>
      </form>
      {result ? (
        <div className="card">
          <div className="toolbar"><h3 style={{ margin: 0 }}>{result.rows.length} row{result.rows.length === 1 ? "" : "s"}{result.capped ? " (first 2,000; the download has all)" : ""}</h3>
            <div className="btnrow" style={{ marginTop: 0 }}>
              <a className="btn secondary small" href={`/api/report?${qs}`}><Icon name="download" size={15} />Download CSV</a>
              {u.licence.canWrite ? <form action={saveReport} className="btnrow" style={{ marginTop: 0 }}><input type="hidden" name="query" value={qs.toString()} /><input type="text" name="name" placeholder="Report name" style={{ width: 180 }} /><button className="btn small">Save</button></form> : null}
            </div></div>
          <div className="table-wrap" style={{ boxShadow: "none" }}><table className="data">
            <thead><tr>{result.columns.map((c) => <th key={c.key} className={c.num ? "num" : undefined}>{c.label}</th>)}</tr></thead>
            <tbody>{result.rows.map((r, i) => <tr key={i}>{result.columns.map((c) => <td key={c.key} className={c.num ? "num" : undefined}>{r[c.key] == null ? "" : String(r[c.key])}</td>)}</tr>)}</tbody>
            {Object.keys(result.totals).length && result.rows.length ? <tfoot><tr>{result.columns.map((c, i) => <td key={c.key} className={c.num ? "num" : undefined}>{c.num ? Math.round(result.totals[c.key] * 100) / 100 : i === 0 ? "Total" : ""}</td>)}</tr></tfoot> : null}
          </table></div>
        </div>
      ) : null}
      <div className="card"><h3>Saved reports</h3>
        {saved.length ? <table className="data"><thead><tr><th>Name</th><th>Data</th><th>Made by</th><th /></tr></thead>
          <tbody>{saved.map(({ r, by }) => <tr key={r.id}><td><Link href={savedHref(r)}><b>{r.name}</b></Link></td><td>{getDataset(r.dataset).label}</td><td>{by ?? ""}</td>
            <td className="right"><form action={deleteReport.bind(null, r.id)}><button className="btn danger small">Delete</button></form></td></tr>)}</tbody></table>
          : <p className="small muted">No saved reports yet. Run one above and save it.</p>}
      </div>
    </>
  );
}
