import Link from "next/link";
import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { ChatView } from "@/components/chat-view";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { getDb } from "@/lib/db";
import { tenants } from "@/lib/db/schema";
import { readChat } from "@/lib/services/chat";
import { chatAction } from "../../actions";

export const metadata = { title: "Chat" };

export default async function AdminChatThread({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const db = getDb();
  const [t] = await db.select().from(tenants).where(eq(tenants.id, Number(id)));
  if (!t || t.status === "platform") notFound();
  const rows = await readChat(db, t.id, "developer");
  return (
    <>
      <PageHead title={`Chat: ${t.name}`} sub="Your messages reach the company's Super Admins in the app and by email." actions={<><Link className="btn secondary" href={`/admin/tenants/${t.id}`}>Company</Link> <Link className="btn secondary" href="/admin/chat">All chats</Link></>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <ChatView rows={rows} me="developer" otherName={t.name} action={chatAction.bind(null, t.id)} fileHref={(f) => `/api/chat-file/${f}`} />
    </>
  );
}
