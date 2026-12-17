import Link from "next/link";
import { eq, sql } from "drizzle-orm";
import { notFound } from "next/navigation";
import { ChatView } from "@/components/chat-view";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { getDb } from "@/lib/db";
import { tenants } from "@/lib/db/schema";
import { toChatRows } from "@/lib/chat-rows";
import { chatInbox, readChat } from "@/lib/services/chat";
import { chatAction } from "../../actions";
import { ChatList } from "../chat-list";

export const metadata = { title: "Chat" };

export default async function AdminChatThread({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const db = getDb();
  const [t] = await db.select().from(tenants).where(eq(tenants.id, Number(id)));
  if (!t || t.status === "platform") notFound();
  const rows = await readChat(db, t.id, "developer");
  const [inbox, all] = await Promise.all([chatInbox(db), db.select({ id: tenants.id, name: tenants.name }).from(tenants).where(sql`${tenants.status} <> 'platform' and ${tenants.archivedAt} is null`).orderBy(tenants.name)]);
  const started = new Set(inbox.map((i) => i.tenantId));
  return (
    <>
      <PageHead title="Chat" sub="Your messages reach the company's Super Admin in the app and by email."
        actions={<Link className="btn secondary small" href={`/admin/tenants/${t.id}`}>Open {t.name}</Link>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="chat-shell">
        <ChatList items={inbox} open={t.id} others={all.filter((x) => !started.has(x.id) || x.id === t.id).filter((x) => x.id !== t.id)} />
        <ChatView rows={toChatRows(rows)} me="developer" otherName={t.name} otherSub="Company Super Admin" action={chatAction.bind(null, t.id)} />
      </div>
    </>
  );
}
