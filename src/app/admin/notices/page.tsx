import { desc, sql } from "drizzle-orm";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { getDb } from "@/lib/db";
import { developerNotices, tenants } from "@/lib/db/schema";
import { noticeAction } from "../actions";

export const metadata = { title: "Notices" };

export default async function Notices({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const db = getDb();
  const [list, cos] = await Promise.all([
    db.select().from(developerNotices).orderBy(desc(developerNotices.id)).limit(100),
    db.select({ id: tenants.id, name: tenants.name, plan: tenants.planCode }).from(tenants).where(sql`${tenants.status} <> 'platform' and ${tenants.archivedAt} is null`).orderBy(tenants.name),
  ]);
  return (
    <>
      <PageHead title="Notices to client Super Admins" sub="A notice reaches only the Super Admins of the companies you choose: in the app (bell) and by email. Division Managers, Site HRs and employees do not see it." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="card">
        <form action={noticeAction}>
          <div className="fields">
            <div className="field" style={{ gridColumn: "1 / -1" }}><label>Title</label><input name="title" required maxLength={200} placeholder="New Tamil Nadu minimum wages published" /></div>
            <div className="field" style={{ gridColumn: "1 / -1" }}><label>Message</label><textarea name="body" required rows={5} /></div>
          </div>
          <p><label><input type="radio" name="to" value="all" defaultChecked /> Every company ({cos.length})</label>{" "}
            <label style={{ marginLeft: 16 }}><input type="radio" name="to" value="chosen" /> Only the companies ticked below</label></p>
          <div className="checks">{cos.map((c) => <label key={c.id} className="check"><input type="checkbox" name="tenant" value={c.id} /> {c.name} <span className="small muted">({c.plan})</span></label>)}</div>
          <div className="btnrow"><button className="btn">Send notice</button></div>
        </form>
      </div>
      <h2>Sent</h2>
      <div className="table-wrap"><table className="data"><thead><tr><th>Date</th><th>Title</th><th>Message</th><th className="num">Companies</th></tr></thead>
        <tbody>{list.map((n) => <tr key={n.id}><td className="nowrap">{n.createdAt.toISOString().slice(0, 16).replace("T", " ")}</td><td>{n.title}</td><td className="small">{n.body.slice(0, 200)}</td><td className="num">{n.sentTo}{n.tenantIds.length ? "" : " (all)"}</td></tr>)}</tbody>
      </table></div>
    </>
  );
}
