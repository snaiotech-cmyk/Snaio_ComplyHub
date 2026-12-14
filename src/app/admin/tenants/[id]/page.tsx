import Link from "next/link";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { getDb } from "@/lib/db";
import { tenants, users } from "@/lib/db/schema";
import { updateTenantAction } from "../../actions";

export default async function TenantPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const db = getDb();
  const [t] = await db.select().from(tenants).where(eq(tenants.id, Number(id)));
  if (!t) notFound();
  const us = await db.select().from(users).where(eq(users.tenantId, t.id));
  return (
    <>
      <PageHead title={t.name} sub={`Company #${t.id} · created ${t.createdAt.toISOString().slice(0, 10)}`} actions={<Link className="btn secondary" href="/admin">All companies</Link>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="card">
        <h3>Licence</h3>
        <form action={updateTenantAction.bind(null, t.id)}><div className="fields">
          <div className="field"><label>Status</label><select name="status" defaultValue={t.status}><option value="trial">Free demo</option><option value="active">Active (paid)</option><option value="suspended">Suspended</option></select></div>
          <div className="field"><label>Demo ends</label><input type="date" name="trialEndsAt" defaultValue={t.trialEndsAt ?? ""} /></div>
          <div className="field"><label>Licence valid till</label><input type="date" name="validTill" defaultValue={t.validTill ?? ""} /></div>
          <div className="field"><label>Yearly price (Rs)</label><input type="number" name="yearlyPrice" defaultValue={t.yearlyPrice} /></div>
          <div className="field"><label>Contact email</label><input type="email" name="contactEmail" defaultValue={t.contactEmail ?? ""} /></div>
          <div className="field"><label>Contact phone</label><input type="text" name="contactPhone" defaultValue={t.contactPhone ?? ""} /></div>
          <div className="field" style={{ gridColumn: "1 / -1" }}><label>Notes (invoice no, payment ref)</label><textarea name="notes" defaultValue={t.notes ?? ""} /></div>
        </div><div className="btnrow"><button className="btn">Save</button></div></form>
      </div>
      <div className="card"><h3>Users</h3>
        <table className="data"><tbody>{us.map((x) => <tr key={x.id}><td>{x.name}</td><td>{x.email}</td><td>{x.role}</td><td>{x.active ? "Active" : "Inactive"}</td></tr>)}</tbody></table>
      </div>
    </>
  );
}
