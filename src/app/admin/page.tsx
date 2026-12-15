import Link from "next/link";
import { sql } from "drizzle-orm";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { getDb } from "@/lib/db";
import { dmy, int } from "@/lib/format";
import { licenceState } from "@/lib/licence";
import { ensurePlans, listPlans } from "@/lib/services/plans";
import { createTenantAction } from "./actions";

export const metadata = { title: "Companies" };

export default async function AdminHome({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const db = getDb();
  await ensurePlans(db);
  const plans = await listPlans(db, { activeOnly: true });
  const planName = new Map(plans.map((p) => [p.code, p.name]));
  const rows = (await db.execute(sql`
    select t.*, (select count(*) from employees e where e.tenant_id = t.id and e.status = 'Active')::int as employees,
      (select count(*) from users u where u.tenant_id = t.id)::int as users,
      (select max(u.last_login_at) from users u where u.tenant_id = t.id) as last_login
    from tenants t where t.status <> 'platform' order by t.id desc`)) as unknown as {
      id: number; name: string; status: string; plan_code: string; billing_cycle: string; trial_ends_at: string | null; valid_till: string | null; employees: number; users: number; last_login: Date | null; contact_email: string | null;
    }[];
  return (
    <>
      <PageHead title="Companies" sub={`${rows.length} customer companies`} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="table-wrap"><table className="data">
        <thead><tr><th>#</th><th>Company</th><th>Contact</th><th>Plan</th><th>Status</th><th>Demo ends</th><th>Valid till</th><th className="num">Employees</th><th className="num">Users</th><th>Last sign-in</th><th></th></tr></thead>
        <tbody>{rows.map((t) => (
          <tr key={t.id}><td>{t.id}</td><td>{t.name}</td><td>{t.contact_email}</td><td>{planName.get(t.plan_code) ?? t.plan_code} <span className="small muted">{t.billing_cycle}</span></td>
            <td><Badge>{t.status}</Badge> <span className="small muted">{licenceState({ status: t.status, trialEndsAt: t.trial_ends_at ? String(t.trial_ends_at).slice(0, 10) : null, validTill: t.valid_till ? String(t.valid_till).slice(0, 10) : null }).label}</span></td>
            <td>{dmy(t.trial_ends_at ? String(t.trial_ends_at) : null)}</td><td>{dmy(t.valid_till ? String(t.valid_till) : null)}</td>
            <td className="num">{int(t.employees)}</td><td className="num">{t.users}</td><td>{t.last_login ? new Date(t.last_login).toISOString().slice(0, 10) : ""}</td>
            <td><Link href={`/admin/tenants/${t.id}`}>Manage</Link></td></tr>
        ))}</tbody>
      </table></div>
      <div className="card" style={{ marginTop: 16 }}>
        <h3>Create a company</h3>
        <form action={createTenantAction}><div className="fields">
          <div className="field"><label>Company name</label><input type="text" name="companyName" required /></div>
          <div className="field"><label>Owner name</label><input type="text" name="ownerName" required /></div>
          <div className="field"><label>Owner email</label><input type="email" name="ownerEmail" required /></div>
          <div className="field"><label>Starting password</label><input type="password" name="password" required autoComplete="new-password" /></div>
          <div className="field"><label>Plan</label><select name="planCode" defaultValue="standard">{plans.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</select></div>
          <div className="field"><label>Billing</label><select name="billingCycle" defaultValue="yearly"><option value="yearly">Yearly</option><option value="monthly">Monthly</option></select></div>
          <div className="field"><label>Quantity (sites or employees, for banded plans)</label><input type="number" min={1} name="quantity" defaultValue={1} /></div>
          <div className="field"><label>Free demo days</label><input type="number" name="trialDays" defaultValue={Number(process.env.TRIAL_DAYS ?? 30)} /></div>
        </div><div className="btnrow"><button className="btn">Create</button></div></form>
      </div>
    </>
  );
}
