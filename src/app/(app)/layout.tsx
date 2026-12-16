import Link from "next/link";
import { eq } from "drizzle-orm";
import { SideNav, type NavGroup } from "@/components/nav";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { companyProfile } from "@/lib/db/schema";
import { roleAllowsPath, roleLabel } from "@/lib/roles";
import { siteForBanner } from "@/lib/site-context";
import { unreadCount } from "@/lib/services/notify";
import { chatUnread } from "@/lib/services/chat";
import { PRODUCT } from "@/lib/format";
import { featureForPath } from "@/lib/plans";
import { navBadges } from "@/lib/services/guide";
import { logoutAction } from "../(auth)/actions";

const NAV: NavGroup[] = [
  { title: "Home", items: [{ href: "/dashboard", label: "Dashboard" }, { href: "/sites", label: "Sites (open one)" },{ href: "/guide", label: "Guide map" }, { href: "/setup", label: "Setup wizard" }, { href: "/quick", label: "Quick Generate" }] },
  { title: "Statutory", items: [{ href: "/statutory", label: "Acts and documents" }, { href: "/statutory/history", label: "Generated documents" }] },
  { title: "Monthly run", items: [
    { href: "/monthly", label: "Monthly run" }, { href: "/attendance", label: "Daily attendance" }, { href: "/run-month", label: "Run month (one button)" }, { href: "/r/monthly-inputs", label: "Monthly inputs" },
    { href: "/r/advances", label: "Advances and fines" }, { href: "/compliance", label: "Compliance calendar" },
  ] },
  { title: "People", items: [
    { href: "/joining", label: "New joining" }, { href: "/r/employees", label: "Employees" }, { href: "/r/placements", label: "Placements" }, { href: "/revisions", label: "Salary revision" },
    { href: "/transfers", label: "Transfers" }, { href: "/exits", label: "Exits and F&F" }, { href: "/r/leave-balances", label: "Leave balances" }, { href: "/r/accidents", label: "Accident reports" }, { href: "/r/maternity", label: "Maternity benefit" },
  ] },
  { title: "Reports", items: [{ href: "/reports", label: "Registers and files" }, { href: "/data-health", label: "Data health" }] },
  { title: "Clients and sites", items: [{ href: "/r/clients", label: "Clients" }, { href: "/r/sites", label: "Sites" }] },
  { title: "Masters", items: [
    { href: "/r/minimum-wages", label: "Minimum wages" }, { href: "/r/pay-components", label: "Pay components" },
    { href: "/r/salary-templates", label: "Salary templates" }, { href: "/r/template-components", label: "Template lines" }, { href: "/r/holidays", label: "Holidays" },
  ] },
  { title: "Statutory rules", items: [
    { href: "/r/statutory", label: "PF, ESI and LWF" }, { href: "/r/pt-slabs", label: "Professional tax" }, { href: "/r/leave-policies", label: "Leave policies" },
    { href: "/r/tds-settings", label: "TDS settings" }, { href: "/r/tds-slabs", label: "TDS slabs" }, { href: "/r/form-numbers", label: "Form numbers" },
  ] },
  { title: "Settings", items: [
    { href: "/settings/company", label: "Company profile" }, { href: "/settings/users", label: "Users" }, { href: "/settings/account", label: "My account" }, { href: "/r/bank-layouts", label: "Bank file layouts" },
    { href: "/settings/licence", label: "Licence" }, { href: "/bugs", label: "Report a bug" }, { href: "/notifications", label: "Notifications" }, { href: "/chat", label: "Chat with us" }, { href: "/settings/audit", label: "Activity log" },
  ] },
];

/** Site HR is not an HR professional: five big, plain screens for their own sites, nothing else. */
const SITE_HR_NAV: NavGroup[] = [
  { title: "My site", items: [
    { href: "/dashboard", label: "🏠 Home" }, { href: "/r/employees", label: "👤 Employees" }, { href: "/attendance", label: "📅 Attendance" },
    { href: "/run-month", label: "▶️ Run month" }, { href: "/documents", label: "📄 Documents" },
  ] },
  { title: "More", items: [{ href: "/transfers", label: "Transfers" }, { href: "/joining", label: "New joining" }, { href: "/settings/account", label: "My account" }] },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  const db = getDb();
  const b = await navBadges(db, u.tenantId, undefined, u.siteIds).catch(() => ({ guide: 0, monthly: 0, joining: 0 }));
  const sitesOn = u.features.includes("masters");
  const site = sitesOn ? await siteForBanner(db, u.tenantId, u.currentSiteId) : null;
  // a site HR with one site cannot change site
  const canSwitch = sitesOn && (u.allowedSiteIds == null || u.allowedSiteIds.length > 1);
  const [cp] = await db.select({ logoId: companyProfile.logoId, companyName: companyProfile.companyName }).from(companyProfile).where(eq(companyProfile.tenantId, u.tenantId));
  const logoId = cp?.logoId ?? null;
  const companyName = cp?.companyName || u.tenantName || "";
  const owner = u.role === "owner";
  const [notes, chats] = owner ? await Promise.all([unreadCount(db, u.tenantId), chatUnread(db, "company", u.tenantId)]) : [0, 0];
  const badge: Record<string, number> = { "/guide": b.guide, "/monthly": b.monthly, "/joining": b.joining, "/notifications": notes, "/chat": chats };
  // notifications and chat with the Developer Admin are for the company's Super Admin only
  const ownerOnly = new Set(["/notifications", "/chat"]);
  const allowed = (href: string) => { const f = featureForPath(href); return (!f || u.features.includes(f)) && roleAllowsPath(u.role, href) && (owner || !ownerOnly.has(href)); };
  const nav = (u.role === "sitehr" ? SITE_HR_NAV : NAV).map((g) => ({ ...g, items: g.items.filter((i) => allowed(i.href)).map((i) => ({ ...i, badge: badge[i.href] || undefined })) })).filter((g) => g.items.length);
  return (
    <div className="shell">
      <SideNav groups={nav} product={PRODUCT} company={u.tenantName ?? ""} licence={`${u.planName ? `${u.planName} · ` : ""}${u.licence.label}`} />
      <main className="main">
        <header className="topbar no-print" style={site ? { background: site.colors.bg, borderColor: site.colors.border } : undefined}>
          <div className="topbar-co">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {logoId ? <img className="topbar-logo" src={`/api/logo?v=${logoId}`} alt="" /> : <span className="topbar-logo none">{(companyName || "?").slice(0, 1)}</span>}
            <div>
              <div className="topbar-name">{companyName}</div>
              {site ? (
                <div className="topbar-site" style={{ color: site.colors.ink }}>
                  <span className="dot" style={{ background: site.colors.border }} />
                  {site.siteName} <span className="muted">({site.siteCode} · {site.stateName})</span>
                  {canSwitch ? <> · <Link href="/sites">Change site</Link></> : null}
                </div>
              ) : sitesOn ? <div className="topbar-site muted">{u.allowedSiteIds ? `Your ${u.allowedSiteIds.length} sites` : "All sites"} · <Link href="/sites">Open a site</Link></div> : null}
            </div>
          </div>
          <div className="topbar-user">
            {owner ? <Link href="/notifications" className="bell" title="Notifications">🔔{notes ? <span className="navbadge">{notes}</span> : null}</Link> : null}
            <span className="userbox">{u.name} ({roleLabel(u.role)})</span>
            <form action={logoutAction} className="inline"><button className="btn secondary small">Sign out</button></form>
          </div>
        </header>
        {!u.licence.canWrite ? (
          <div className="alert warn no-print">{u.licence.message} <Link href="/settings/licence">Licence details</Link></div>
        ) : u.licence.daysLeft != null && u.licence.daysLeft <= 7 ? (
          <div className="alert warn no-print">{u.licence.label}. <Link href="/settings/licence">Renew</Link></div>
        ) : null}
        {children}
      </main>
    </div>
  );
}
