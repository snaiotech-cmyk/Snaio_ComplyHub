import { ne, sql } from "drizzle-orm";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { requireSuperAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { tenants } from "@/lib/db/schema";
import { PLATFORM_STATUS } from "@/lib/services/central";
import { deleteCompaniesAction } from "./actions";

export const metadata = { title: "Delete test data" };

/** Before go-live: remove the test and demo companies in one go. */
export default async function Cleanup({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  await requireSuperAdmin();
  const db = getDb();
  const list = await db.select({
    id: tenants.id, name: tenants.name, status: tenants.status, plan: tenants.planCode, createdAt: tenants.createdAt,
    users: sql<number>`(select count(*)::int from users u where u.tenant_id = "tenants"."id")`,
    employees: sql<number>`(select count(*)::int from employees e where e.tenant_id = "tenants"."id")`,
    sites: sql<number>`(select count(*)::int from sites s where s.tenant_id = "tenants"."id")`,
  }).from(tenants).where(ne(tenants.status, PLATFORM_STATUS)).orderBy(tenants.id);
  return (
    <>
      <PageHead title="Delete test data" sub="Before you go live: delete the test and demo companies with everything in them, so your first client sees a clean system." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="alert warn">Deleting a company removes <b>all</b> of it for good: logins, employees, sites, payroll, attendance, documents and their history, uploaded files, chats, bug reports and notifications.
        It cannot be undone. Your Developer Admin login, the plans, the central masters and the acts library stay.</div>
      <form action={deleteCompaniesAction} className="card">
        {list.length ? (
          <>
            <label className="check" style={{ fontSize: 16, padding: "10px 0" }}><input type="checkbox" name="all" value="1" style={{ width: 22, height: 22 }} /> <b>Delete every company below ({list.length})</b></label>
            <p className="small muted">Or tick only the ones to delete:</p>
            <table className="data">
              <thead><tr><th /><th>Company</th><th>Plan</th><th>Status</th><th className="num">Logins</th><th className="num">Sites</th><th className="num">Employees</th><th>Created</th></tr></thead>
              <tbody>{list.map((t) => (
                <tr key={t.id}>
                  <td><input type="checkbox" name="id" value={t.id} aria-label={`Delete ${t.name}`} style={{ width: 18, height: 18 }} /></td>
                  <td><b>{t.name}</b></td><td>{t.plan}</td><td><Badge tone={t.status === "active" ? "ok" : "grey"}>{t.status}</Badge></td>
                  <td className="num">{t.users}</td><td className="num">{t.sites}</td><td className="num">{t.employees}</td>
                  <td className="small">{t.createdAt.toISOString().slice(0, 10)}</td>
                </tr>
              ))}</tbody>
            </table>
            <div className="btnrow" style={{ marginTop: 12, alignItems: "center" }}>
              <label>Type <b>DELETE</b> to confirm <input name="confirm" autoComplete="off" style={{ maxWidth: 140 }} required /></label>
              <button className="btn danger solid">Delete the ticked companies</button>
            </div>
          </>
        ) : <p className="muted">No companies. The system is clean.</p>}
      </form>
    </>
  );
}
