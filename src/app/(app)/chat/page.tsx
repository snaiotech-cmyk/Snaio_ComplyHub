import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ChatView } from "@/components/chat-view";
import { toChatRows } from "@/lib/chat-rows";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { readChat, sendChat } from "@/lib/services/chat";
import { isCompanyAdmin } from "@/lib/roles";

export const metadata = { title: "Chat with us" };

async function send(fd: FormData) {
  "use server";
  const u = await requireUser();
  if (!isCompanyAdmin(u.role)) redirect("/dashboard");
  const f = fd.get("file");
  const file = f instanceof File && f.size ? { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) } : undefined;
  try {
    await sendChat(getDb(), u.tenantId, "company", u.id, String(fd.get("body") ?? ""), file);
  } catch (e) {
    redirect("/chat?err=" + encodeURIComponent((e as Error).message));
  }
  revalidatePath("/chat");
}

export default async function Chat({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser();
  if (!isCompanyAdmin(u.role)) redirect("/dashboard");
  const rows = await readChat(getDb(), u.tenantId, "company");
  return (
    <>
      <PageHead title="Chat with us" sub="Questions, renewals, help with a document: write here. We reply in the app and by email." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="chat-shell single">
        <ChatView rows={toChatRows(rows)} me="company" otherName="ComplyHub Support" otherSub="The ComplyHub team · replies here and by email" action={send} />
      </div>
    </>
  );
}
