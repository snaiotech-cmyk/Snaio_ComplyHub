import { desc, eq } from "drizzle-orm";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { getDb } from "@/lib/db";
import { bugReports, tenants } from "@/lib/db/schema";
import { updateBugAction } from "../actions";

export const metadata = { title: "Bug reports" };

export default async function AdminBugs({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const rows = await getDb().select({ b: bugReports, t: tenants.name }).from(bugReports).leftJoin(tenants, eq(tenants.id, bugReports.tenantId)).orderBy(desc(bugReports.id)).limit(300);
  return (
    <>
      <PageHead title="Bug reports from all companies" />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {rows.map(({ b, t }) => (
        <div className="card" key={b.id}>
          <b>#{b.id} {b.screen}</b> · {t} · <Badge>{b.severity}</Badge> <Badge>{b.status}</Badge> <span className="small muted">{b.createdAt.toISOString().slice(0, 10)}</span>
          <p className="small"><b>Steps:</b> {b.steps}<br /><b>Expected:</b> {b.expected}<br /><b>Actual:</b> {b.actual}{b.screenshotLink ? <><br /><b>Screenshot:</b> {b.screenshotLink}</> : null}</p>
          <form action={updateBugAction.bind(null, b.id)} className="btnrow">
            <select name="status" defaultValue={b.status} style={{ width: 160 }}>{["Open", "In Progress", "Fixed", "Retest Passed", "Rejected"].map((s) => <option key={s}>{s}</option>)}</select>
            <input type="text" name="fixedInBuild" defaultValue={b.fixedInBuild ?? ""} placeholder="Fixed in build" style={{ width: 140 }} />
            <input type="text" name="developerNotes" defaultValue={b.developerNotes ?? ""} placeholder="Notes for the customer" style={{ width: 320 }} />
            <button className="btn small">Update</button>
          </form>
        </div>
      ))}
    </>
  );
}
