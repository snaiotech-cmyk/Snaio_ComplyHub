import Link from "next/link";
import { redirect } from "next/navigation";
import { one, PageHead, type SP } from "@/components/ui";
import { getDb } from "@/lib/db";
import { chatInbox } from "@/lib/services/chat";
import { tenants } from "@/lib/db/schema";
import { sql } from "drizzle-orm";

export const metadata = { title: "Chat" };

export default async function AdminChat({ searchParams }: { searchParams: SP }) {
  const go = one((await searchParams).t);
  if (go && /^\d+$/.test(go)) redirect(`/admin/chat/${go}`);
  const db = getDb();
  const [inbox, all] = await Promise.all([chatInbox(db), db.select({ id: tenants.id, name: tenants.name }).from(tenants).where(sql`${tenants.status} <> 'platform'`).orderBy(tenants.name)]);
  const started = new Set(inbox.map((i) => i.tenantId));
  return (
    <>
      <PageHead title="Chat with client Super Admins" sub="One conversation per company. New messages from a company also arrive as a notification and by email." />
      <div className="table-wrap"><table className="data">
        <thead><tr><th>Company</th><th>Last message</th><th className="num">Unread</th></tr></thead>
        <tbody>{inbox.map((i) => (
          <tr key={i.tenantId}><td><Link href={`/admin/chat/${i.tenantId}`}>{i.company}</Link></td><td>{new Date(i.last).toISOString().slice(0, 16).replace("T", " ")}</td>
            <td className="num">{i.unread ? <span className="navbadge">{i.unread}</span> : 0}</td></tr>
        ))}</tbody>
      </table></div>
      <div className="card"><h3>Start a conversation</h3>
        <form action="/admin/chat" className="btnrow">
          <select name="t" style={{ width: 320 }}>{all.filter((t) => !started.has(t.id)).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
          <button className="btn secondary small">Open</button>
        </form>
      </div>
    </>
  );
}
