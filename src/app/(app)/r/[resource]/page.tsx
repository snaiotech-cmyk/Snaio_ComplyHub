import Link from "next/link";
import { notFound } from "next/navigation";
import { SwitchForm } from "@/components/switch-form";
import { setActiveAction } from "../actions";
import { WageBoard } from "@/components/wage-board";
import { wageGroups } from "@/lib/services/wage-grid";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { dmy, inr, qs } from "@/lib/format";
import { featureForResource } from "@/lib/plans";
import { getResource } from "@/lib/resources";
import { listRecords, loadRefsFor } from "@/lib/services/records";

export default async function ResourceList({ params, searchParams }: { params: Promise<{ resource: string }>; searchParams: SP }) {
  const { resource } = await params;
  const sp = await searchParams;
  const res = getResource(resource);
  if (!res) notFound();
  const u = await requireUser(featureForResource(res.key));
  const db = getDb();
  const q = one(sp.q);
  const page = Number(one(sp.page) || 1);
  const filter: Record<string, string> = {};
  for (const [k, v] of Object.entries(sp)) if (k.startsWith("f_")) filter[k.slice(2)] = one(v);
  const { rows, total, pageSize } = await listRecords(db, u.tenantId, res, { q, page, filter, siteIds: u.siteIds });
  const refs = await loadRefsFor(db, u.tenantId, res, rows, u.siteIds);
  const cols = res.fields.filter((f) => f.list);
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const canWrite = u.licence.canWrite;
  const switches = ["pay-components", "salary-templates", "schedules", "designations", "departments", "leave-types"].includes(res.key);
  const board = res.key === "minimum-wages" ? await wageGroups(getDb(), u.tenantId) : null;
  const filterQs = Object.fromEntries(Object.entries(filter).map(([k, v]) => [`f_${k}`, v]));

  return (
    <>
      <PageHead
        title={res.title}
        sub={res.help}
        actions={<>
          {canWrite ? <Link className="btn" href={`/r/${res.key}/new${qs(filterQs)}`}>Add {res.singular.toLowerCase()}</Link> : null}
          {canWrite && res.importable ? <Link className="btn secondary" href={`/r/${res.key}/import`}>Import CSV</Link> : null}
          <a className="btn secondary" href={`/api/export/${res.key}`}>Export CSV</a>
        </>}
      />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {res.search?.length ? (
        <form className="search no-print" style={{ marginBottom: 12 }}>
          <input type="text" name="q" defaultValue={q} placeholder={`Search ${res.title.toLowerCase()}`} />
          <button className="btn secondary">Search</button>
        </form>
      ) : null}
      {Object.keys(filter).length ? <p className="small">Filtered. <Link href={`/r/${res.key}`}>Show all</Link></p> : null}
      {board ? <WageBoard groups={board} base="/r/minimum-wages" edit={canWrite} /> : <>
      <div className="table-wrap">
        <table className="data">
          <thead><tr>{cols.map((c) => <th key={c.name} className={c.type === "money" ? "num" : ""}>{c.label}</th>)}<th></th></tr></thead>
          <tbody>
            {rows.length === 0 ? <tr><td colSpan={cols.length + 1} className="muted">Nothing here yet.</td></tr> : null}
            {rows.map((r) => (
              <tr key={r.id}>
                {cols.map((c) => {
                  const v = r[c.name];
                  let out: React.ReactNode = v as string;
                  if (c.type === "ref") out = refs[c.ref!]?.find((o) => o.id === v)?.label ?? "";
                  else if (c.name === "active" && switches && canWrite) out = <SwitchForm action={setActiveAction.bind(null, res.key, r.id)} on={!!v} back="" label={`${v ? "Switch off" : "Switch on"} ${String(r[res.labelField] ?? "")}`} />;
                  else if (c.type === "checkbox") out = v ? "Yes" : "No";
                  else if (c.type === "money") out = inr(v as number);
                  else if (c.type === "date") out = dmy(v as string);
                  else if ((c.type === "select" && (c.name === "status" || c.name === "kind")) || c.name === "minWageCheck") out = v ? <Badge>{String(v)}</Badge> : "";
                  return <td key={c.name} className={c.type === "money" ? "num" : ""}>{out}</td>;
                })}
                <td className="nowrap">{res.key === "employees" ? <><Link href={`/employees/${r.id}`}>Record</Link> · </> : null}<Link href={`/r/${res.key}/${r.id}`}>{canWrite ? "Edit" : "View"}</Link></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="pager">
        <span className="muted">{total} records</span>
        {page > 1 ? <Link href={`/r/${res.key}${qs({ ...filterQs, q, page: page - 1 })}`}>Previous</Link> : null}
        <span>Page {page} of {pages}</span>
        {page < pages ? <Link href={`/r/${res.key}${qs({ ...filterQs, q, page: page + 1 })}`}>Next</Link> : null}
      </div>
      </>}
    </>
  );
}
