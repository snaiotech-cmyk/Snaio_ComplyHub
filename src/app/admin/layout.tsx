import Link from "next/link";
import { BrandMark, swatch } from "@/components/brand";
import { Icon } from "@/components/icons";
import { SearchButton, SideNav, type NavGroup } from "@/components/nav";
import { initials, UserFoot } from "@/components/user-foot";
import { requireSuperAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { PRODUCT } from "@/lib/format";
import { bugCounts } from "@/lib/services/bugs";
import { chatUnread } from "@/lib/services/chat";
import { unreadCount } from "@/lib/services/notify";
import { logoutAction } from "../(auth)/actions";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const u = await requireSuperAdmin();
  const db = getDb();
  const [notes, chats, bugs] = await Promise.all([unreadCount(db, null), chatUnread(db, "developer", null), bugCounts(db)]);
  const groups: NavGroup[] = [
    { title: "Overview", items: [{ href: "/admin", label: "Dashboard", icon: "grid" }, { href: "/admin/notifications", label: "Notifications", icon: "bell", badge: notes || undefined }] },
    { title: "Customers", icon: "building", items: [
      { href: "/admin/companies", label: "Companies", icon: "building" }, { href: "/admin/plans", label: "Plans", icon: "tag" }, { href: "/admin/packages", label: "Add-on packages", icon: "box" },
    ] },
    { title: "Support", icon: "chat", items: [
      { href: "/admin/bugs", label: "Bug reports", icon: "bug", badge: bugs.open || undefined }, { href: "/admin/chat", label: "Chat", icon: "chat", badge: chats || undefined },
      { href: "/admin/notices", label: "Send a notice", icon: "megaphone" },
    ] },
    { title: "Content", icon: "book", items: [{ href: "/admin/masters", label: "Central masters", icon: "database" }, { href: "/admin/acts", label: "Statutory master (acts and documents)", icon: "book" }] },
    { title: "System", icon: "settings", items: [
      { href: "/admin/email", label: "Email settings", icon: "mail" }, { href: "/admin/outbox", label: "Email outbox", icon: "inbox" },
      { href: "/admin/activity", label: "Activity", icon: "activity" }, { href: "/admin/account", label: "My account", icon: "user" },
      { href: "/admin/cleanup", label: "Delete test data", icon: "trash" },
    ] },
  ];
  return (
    <div className="shell">
      <SideNav groups={groups} product={PRODUCT} company="Developer Admin console" licence={`${PRODUCT} platform`} coIcon={<span className="side-co-avatar console"><Icon name="shield" size={18} /></span>}
        footer={<UserFoot name={u.name} role="Developer Admin" href="/admin/account" logout={logoutAction} />} />
      <main className="main">
        <header className="topbar no-print">
          <div className="topbar-co">
            <span className="topbar-logo mark"><BrandMark size={40} /></span>
            <div><div className="topbar-name">Developer Admin</div><div className="topbar-site muted">Every company, plan and message</div></div>
          </div>
          <div className="topbar-user">
            <SearchButton />
            <Link href="/admin/notifications" className="bell" title="Notifications"><Icon name="bell" size={19} />{notes ? <span className="bell-dot">{notes}</span> : null}</Link>
            <span className="me-chip"><span className="avatar" style={{ background: swatch(u.name) }}>{initials(u.name)}</span><span className="me-text"><b>{u.name}</b><span>Developer Admin</span></span></span>
          </div>
        </header>
        {children}
      </main>
    </div>
  );
}
