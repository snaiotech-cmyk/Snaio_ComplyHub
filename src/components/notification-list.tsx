import Link from "next/link";

type N = { id: number; kind: string; title: string; body: string; link: string | null; readAt: Date | null; createdAt: Date };
const KIND: Record<string, string> = { notice: "Notice", bug: "Bug", chat: "Chat", renewal: "Licence", act: "New act", system: "System" };

/** A list of notifications; unread ones are marked. */
export function NotificationList({ rows }: { rows: N[] }) {
  if (!rows.length) return <p className="muted">No notifications yet.</p>;
  return (
    <div>{rows.map((n) => (
      <div key={n.id} className={`card ${n.readAt ? "" : "note-unread"}`} style={{ padding: "10px 14px", marginBottom: 8 }}>
        <div className="small muted">{KIND[n.kind] ?? n.kind} · {n.createdAt.toISOString().slice(0, 16).replace("T", " ")}{n.readAt ? "" : " · new"}</div>
        <b>{n.link ? <Link href={n.link}>{n.title}</Link> : n.title}</b>
        {n.body ? <div className="small" style={{ whiteSpace: "pre-wrap", marginTop: 4 }}>{n.body}</div> : null}
      </div>
    ))}</div>
  );
}
