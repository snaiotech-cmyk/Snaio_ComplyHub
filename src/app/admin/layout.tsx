import Link from "next/link";
import { requireSuperAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { PRODUCT } from "@/lib/format";
import { bugCounts } from "@/lib/services/bugs";
import { chatUnread } from "@/lib/services/chat";
import { unreadCount } from "@/lib/services/notify";
import { logoutAction } from "../(auth)/actions";

const Badge = ({ n }: { n: number }) => (n ? <span className="navbadge">{n}</span> : null);

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const u = await requireSuperAdmin();
  const db = getDb();
  const [notes, chats, bugs] = await Promise.all([unreadCount(db, null), chatUnread(db, "developer", null), bugCounts(db)]);
  return (
    <div className="shell">
      <nav className="side">
        <div className="brand"><span className="dot">✓</span>{PRODUCT}</div>
        <div className="company">Developer Admin<br />{u.email}</div>
        <Link href="/admin">Dashboard</Link>
        <Link href="/admin/notifications">Notifications<Badge n={notes} /></Link>
        <Link href="/admin/companies">Companies</Link>
        <Link href="/admin/plans">Plans</Link>
        <Link href="/admin/packages">Add-on packages</Link>
        <Link href="/admin/bugs">Bug reports<Badge n={bugs.open} /></Link>
        <Link href="/admin/chat">Chat<Badge n={chats} /></Link>
        <Link href="/admin/notices">Send a notice</Link>
        <Link href="/admin/masters">Central masters</Link>
        <Link href="/admin/acts">Acts library</Link>
        <Link href="/admin/email">Email settings</Link>
        <Link href="/admin/outbox">Email outbox</Link>
        <Link href="/admin/activity">Activity</Link>
        <Link href="/admin/team">Team</Link>
        <form action={logoutAction} style={{ padding: "10px" }}><button className="btn secondary small">Sign out</button></form>
      </nav>
      <main className="main">{children}</main>
    </div>
  );
}
