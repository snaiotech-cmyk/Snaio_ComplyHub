import Link from "next/link";
import { and, eq, inArray } from "drizzle-orm";
import { swatch } from "@/components/brand";
import { Icon } from "@/components/icons";
import { SearchButton, SideNav, type NavGroup } from "@/components/nav";
import { initials, UserFoot } from "@/components/user-foot";
import { ViewAsBanner, ViewAsMenu, type ViewOptions } from "@/components/view-as";
import { Assistant } from "@/components/assistant";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { companyProfile, divisions, divisionSites, sites } from "@/lib/db/schema";
import { isCompanyAdmin, roleAllowsPath, roleLabel } from "@/lib/roles";
import { siteForBanner } from "@/lib/site-context";
import { unreadCount } from "@/lib/services/notify";
import { chatUnread } from "@/lib/services/chat";
import { PRODUCT } from "@/lib/format";
import { featureForPath } from "@/lib/plans";
import { navBadges } from "@/lib/services/guide";
import { approvalCount } from "@/lib/services/approvals";
import { logoutAction } from "../(auth)/actions";

const NAV: NavGroup[] = [
  { title: "Home", items: [
    { href: "/dashboard", label: "Dashboard", icon: "home" }, { href: "/sites", label: "Sites", icon: "pin" }, { href: "/payroll-upload", label: "Payroll (run or upload)", icon: "database" }, { href: "/guide", label: "Guide map", icon: "map" },
    { href: "/setup", label: "Setup wizard", icon: "wand" }, { href: "/quick", label: "Quick Generate", icon: "bolt" }, { href: "/approvals", label: "Approvals", icon: "check" },
  ] },
  { title: "Monthly run", icon: "calendar", items: [
    { href: "/monthly", label: "Monthly run", icon: "list" }, { href: "/attendance", label: "Daily attendance", icon: "calendar" }, { href: "/run-month", label: "Run month", icon: "play" },
    { href: "/r/monthly-inputs", label: "Monthly inputs", icon: "layers" }, { href: "/r/advances", label: "Advances and fines", icon: "wallet" }, { href: "/filings", label: "PF and ESI papers", icon: "file" }, { href: "/compliance", label: "Compliance calendar", icon: "alarm" },
  ] },
  { title: "HR Management", icon: "users", items: [
    { href: "/hr", label: "Employee lifecycle", icon: "userPlus" }, { href: "/r/employees", label: "Employees", icon: "users" }, { href: "/r/placements", label: "Placements", icon: "briefcase" },
    { href: "/leave", label: "Leave and corrections", icon: "calendar" }, { href: "/r/leave-balances", label: "Leave balances", icon: "leaf" },
    { href: "/revisions", label: "Salary revision", icon: "trend" }, { href: "/transfers", label: "Transfers", icon: "swap" }, { href: "/exits", label: "Exits and F&F", icon: "logout" },
    { href: "/joining", label: "Direct joining", icon: "file" }, { href: "/r/accidents", label: "Accident reports", icon: "alert" }, { href: "/r/maternity", label: "Maternity benefit", icon: "baby" },
  ] },
  { title: "Statutory", icon: "scale", items: [{ href: "/statutory", label: "Acts and documents", icon: "scale" }, { href: "/statutory/history", label: "Generated documents", icon: "file" }] },
  { title: "Reports", icon: "chart", items: [{ href: "/reports", label: "Registers and files", icon: "chart" }, { href: "/reports/builder", label: "Custom reports", icon: "layers" }, { href: "/data-health", label: "Data health", icon: "heart" }] },
  { title: "Clients and sites", icon: "building", items: [{ href: "/r/clients", label: "Clients", icon: "building" }, { href: "/r/sites", label: "Site list", icon: "pin" }] },
  { title: "Masters", icon: "layers", items: [
    { href: "/r/schedules", label: "Schedules of employment", icon: "list" }, { href: "/r/minimum-wages", label: "Minimum wages", icon: "tag" }, { href: "/r/pay-components", label: "Pay components", icon: "layers" },
    { href: "/r/salary-templates", label: "Salary templates", icon: "file" }, { href: "/r/template-components", label: "Template lines", icon: "list" }, { href: "/r/holidays", label: "Holidays", icon: "calendar" },
    { href: "/r/departments", label: "Departments", icon: "building" }, { href: "/r/designations", label: "Designations", icon: "briefcase" },
    { href: "/r/hr-templates", label: "Letter templates (offer, NDA)", icon: "file" }, { href: "/r/leave-types", label: "Leave types", icon: "leaf" },
  ] },
  { title: "Statutory rules", icon: "shield", items: [
    { href: "/r/statutory", label: "PF, ESI and LWF", icon: "shield" }, { href: "/r/pt-slabs", label: "Professional tax", icon: "shield" }, { href: "/r/leave-policies", label: "Leave policies", icon: "leaf" },
    { href: "/r/tds-settings", label: "TDS settings", icon: "settings" }, { href: "/r/tds-slabs", label: "TDS slabs", icon: "list" }, { href: "/r/form-numbers", label: "Form numbers", icon: "file" },
  ] },
  { title: "Settings", icon: "settings", items: [
    { href: "/settings/company", label: "Company profile", icon: "building" }, { href: "/settings/users", label: "Users", icon: "users" }, { href: "/settings/account", label: "My account", icon: "user" },
    { href: "/r/bank-layouts", label: "Bank file layouts", icon: "bank" }, { href: "/settings/bank-templates", label: "Bank templates (Excel)", icon: "bank" }, { href: "/settings/licence", label: "Licence", icon: "key" }, { href: "/bugs", label: "Report a bug", icon: "bug" },
    { href: "/notifications", label: "Notifications", icon: "bell" }, { href: "/chat", label: "Chat with us", icon: "chat" }, { href: "/settings/audit", label: "Activity log", icon: "activity" },
  ] },
];

/** Site HR is not an HR professional: five big, plain screens for their own sites, nothing else. */
const SITE_HR_NAV: NavGroup[] = [
  { title: "My site", items: [
    { href: "/dashboard", label: "Home", icon: "home" }, { href: "/r/employees", label: "Employees", icon: "users" }, { href: "/attendance", label: "Attendance", icon: "calendar" },
    { href: "/run-month", label: "Run month", icon: "play" }, { href: "/documents", label: "Documents", icon: "file" },
  ] },
  { title: "More", icon: "grid", items: [
    { href: "/approvals", label: "Approvals", icon: "check" }, { href: "/leave", label: "Leave and corrections", icon: "calendar" }, { href: "/hr", label: "Employee lifecycle", icon: "userPlus" },
    { href: "/guide", label: "My map", icon: "map" }, { href: "/transfers", label: "Transfers", icon: "swap" }, { href: "/reports/builder", label: "My reports", icon: "chart" }, { href: "/settings/account", label: "My account", icon: "user" },
  ] },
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
  const owner = isCompanyAdmin(u.role);
  const [notes, chats] = owner ? await Promise.all([unreadCount(db, u.tenantId), chatUnread(db, "company", u.tenantId)]) : [0, 0];
  // approvals: Professional and up
  const approvals = u.features.includes("approvals") ? await approvalCount(db, { id: u.id, tenantId: u.tenantId, role: u.role, siteIds: u.siteIds, features: u.features }).catch(() => 0) : 0;
  const badge: Record<string, number> = { "/guide": b.guide, "/monthly": b.monthly, "/joining": b.joining, "/notifications": notes, "/chat": chats, "/approvals": approvals };
  // notifications and chat with the Developer Admin are for the company's Super Admin only
  const ownerOnly = new Set(["/notifications", "/chat"]);
  const allowed = (href: string) => { const f = featureForPath(href); return (!f || u.features.includes(f)) && roleAllowsPath(u.role, href) && (owner || !ownerOnly.has(href)); };
  const nav = (u.role === "sitehr" ? SITE_HR_NAV : NAV).map((g) => ({ ...g, items: g.items.filter((i) => allowed(i.href)).map((i) => ({ ...i, badge: badge[i.href] || undefined })) })).filter((g) => g.items.length);
  // "View as": the Super Admin picks a division, a site or an employee; a Division Manager one of their own sites
  let viewOpts: ViewOptions | null = null;
  if (u.realRole === "owner" || u.realRole === "division") {
    const divs = u.realRole === "owner" && u.features.includes("divisions") ? await db.select({ id: divisions.id, name: divisions.name }).from(divisions).where(eq(divisions.tenantId, u.tenantId)).orderBy(divisions.name) : [];
    const mySites = u.realRole === "division"
      ? (u.divisionId ? (await db.select({ s: divisionSites.siteId }).from(divisionSites).where(and(eq(divisionSites.tenantId, u.tenantId), eq(divisionSites.divisionId, u.divisionId)))).map((r) => r.s) : [])
      : null;
    const siteRows = u.features.includes("site-access") ? await db.select({ id: sites.id, name: sites.siteName, code: sites.siteCode }).from(sites)
      .where(and(eq(sites.tenantId, u.tenantId), mySites ? inArray(sites.id, mySites.length ? mySites : [-1]) : undefined)).orderBy(sites.siteCode) : [];
    viewOpts = { divisions: divs, sites: siteRows, employees: u.realRole === "owner" && u.features.includes("employee-portal") };
  }
  return (
    <div className="shell">
      <SideNav groups={nav} product={PRODUCT} company={u.tenantName ?? ""} licence={`${u.planName ? `${u.planName} · ` : ""}${u.licence.label}`}
        footer={<UserFoot name={u.name} role={roleLabel(u.role)} href="/settings/account" logout={logoutAction} />} />
      <main className="main">
        <header className="topbar no-print" style={site ? { background: site.colors.bg, borderColor: site.colors.border } : undefined}>
          <div className="topbar-co">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {logoId ? <img className="topbar-logo" src={`/api/logo?v=${logoId}`} alt="" /> : <span className="topbar-logo none" style={{ background: swatch(companyName) }}>{(companyName || "?").slice(0, 1)}</span>}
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
            {viewOpts ? <ViewAsMenu o={viewOpts} active={!!u.viewAs} /> : null}
            <SearchButton />
            <Link href={approvals || !owner ? (allowed("/approvals") ? "/approvals" : "/notifications") : "/notifications"} className="bell" title={`${approvals} waiting for your approval${owner ? `, ${notes} new notifications` : ""}`}><Icon name="bell" size={19} />{approvals + (owner ? notes : 0) ? <span className="bell-dot">{approvals + (owner ? notes : 0)}</span> : null}</Link>
            <Link href="/settings/account" className="me-chip" title="My account"><span className="avatar" style={{ background: swatch(u.name) }}>{initials(u.name)}</span><span className="me-text"><b>{u.name}</b><span>{roleLabel(u.role)}</span></span></Link>
          </div>
        </header>
        {u.viewAs ? <ViewAsBanner kind={u.viewAs.kind} label={u.viewAs.label} /> : null}
        {!u.licence.canWrite ? (
          <div className="alert warn no-print">{u.licence.message} {u.role === "owner" ? <Link href="/settings/licence">Licence details</Link> : "Your company's Super Admin can renew it."}</div>
        ) : u.licence.daysLeft != null && u.licence.daysLeft <= 7 ? (
          <div className="alert warn no-print">{u.licence.label}. {u.role === "owner" ? <Link href="/settings/licence">Renew</Link> : "Your company's Super Admin can renew it."}</div>
        ) : null}
        {children}
      </main>
      {u.features.includes("assistant") ? <Assistant name={u.name} /> : null}
    </div>
  );
}
