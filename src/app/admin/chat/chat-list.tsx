import Link from "next/link";
import { swatch } from "@/components/brand";
import { initials } from "@/components/user-foot";

type Item = { tenantId: number; company: string; last: Date; lastBody: string; lastSide: string; lastFile: boolean; unread: number };

const when = (d: Date) => {
  const x = new Date(d);
  return x.toDateString() === new Date().toDateString() ? x.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : x.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

/** The list of conversations beside the open chat, like a phone messenger. */
export function ChatList({ items, open, others }: { items: Item[]; open?: number; others: { id: number; name: string }[] }) {
  return (
    <aside className="chat-list">
      <div className="chat-list-head"><b>Chats</b>
        <form action="/admin/chat" className="chat-new">
          <select name="t" defaultValue="" aria-label="Start a chat with a company">
            <option value="" disabled>New chat with…</option>
            {others.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <button className="btn small secondary">Open</button>
        </form>
      </div>
      <div className="chat-list-items">
        {items.length ? items.map((i) => (
          <Link key={i.tenantId} href={`/admin/chat/${i.tenantId}`} className={`chat-item${open === i.tenantId ? " on" : ""}${i.unread ? " unread" : ""}`}>
            <span className="chat-avatar" style={{ background: swatch(i.company) }}>{initials(i.company)}</span>
            <span className="chat-item-text">
              <span className="chat-item-top"><b>{i.company}</b><small>{when(i.last)}</small></span>
              <span className="chat-item-bottom"><span>{i.lastSide === "developer" ? "You: " : ""}{i.lastBody || (i.lastFile ? "📎 File" : "")}</span>{i.unread ? <em>{i.unread}</em> : null}</span>
            </span>
          </Link>
        )) : <p className="small muted" style={{ padding: 14 }}>No conversations yet. Start one above.</p>}
      </div>
    </aside>
  );
}
