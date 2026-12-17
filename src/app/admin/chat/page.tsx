import { redirect } from "next/navigation";
import { sql } from "drizzle-orm";
import { Icon } from "@/components/icons";
import { one, PageHead, type SP } from "@/components/ui";
import { getDb } from "@/lib/db";
import { tenants } from "@/lib/db/schema";
import { chatInbox } from "@/lib/services/chat";
import { ChatList } from "./chat-list";

export const metadata = { title: "Chat" };

export default async function AdminChat({ searchParams }: { searchParams: SP }) {
  const go = one((await searchParams).t);
  if (go && /^\d+$/.test(go)) redirect(`/admin/chat/${go}`);
  const db = getDb();
  const [inbox, all] = await Promise.all([chatInbox(db), db.select({ id: tenants.id, name: tenants.name }).from(tenants).where(sql`${tenants.status} <> 'platform' and ${tenants.archivedAt} is null`).orderBy(tenants.name)]);
  const started = new Set(inbox.map((i) => i.tenantId));
  return (
    <>
      <PageHead title="Chat" sub="One conversation per company with its Super Admin. New messages also arrive as a notification and by email." />
      <div className="chat-shell">
        <ChatList items={inbox} others={all.filter((t) => !started.has(t.id))} />
        <div className="chat-pane chat-pane-empty">
          <div className="chat-empty"><span className="chat-empty-ico"><Icon name="chat" size={28} /></span><b>Pick a conversation</b><span>Or start a new chat with a company from the list.</span></div>
        </div>
      </div>
    </>
  );
}
