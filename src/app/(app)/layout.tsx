import Link from "next/link";
import { SideNav, type NavGroup } from "@/components/nav";
import { requireUser } from "@/lib/auth";
import { PRODUCT } from "@/lib/format";
import { logoutAction } from "../(auth)/actions";

const NAV: NavGroup[] = [
  { title: "Home", items: [{ href: "/dashboard", label: "Dashboard" }, { href: "/guide", label: "Getting started" }] },
  { title: "Monthly run", items: [
    { href: "/monthly", label: "Monthly run" }, { href: "/r/monthly-inputs", label: "Monthly inputs" },
    { href: "/r/advances", label: "Advances and fines" }, { href: "/compliance", label: "Compliance calendar" },
  ] },
  { title: "People", items: [
    { href: "/r/employees", label: "Employees" }, { href: "/r/placements", label: "Placements" }, { href: "/revisions", label: "Salary revision" },
    { href: "/exits", label: "Exits and F&F" }, { href: "/r/leave-balances", label: "Leave balances" }, { href: "/r/accidents", label: "Accident reports" },
  ] },
  { title: "Reports", items: [{ href: "/reports", label: "Registers and files" }, { href: "/data-health", label: "Data health" }] },
  { title: "Clients and sites", items: [{ href: "/r/clients", label: "Clients" }, { href: "/r/sites", label: "Sites" }] },
  { title: "Masters", items: [
    { href: "/r/minimum-wages", label: "Minimum wages" }, { href: "/r/pay-components", label: "Pay components" },
    { href: "/r/salary-templates", label: "Salary templates" }, { href: "/r/template-components", label: "Template lines" }, { href: "/r/holidays", label: "Holidays" },
  ] },
  { title: "Statutory rules", items: [
    { href: "/r/statutory", label: "PF, ESI and LWF" }, { href: "/r/pt-slabs", label: "Professional tax" }, { href: "/r/leave-policies", label: "Leave policies" },
    { href: "/r/tds-settings", label: "TDS settings" }, { href: "/r/tds-slabs", label: "TDS slabs" },
  ] },
  { title: "Settings", items: [
    { href: "/settings/company", label: "Company profile" }, { href: "/settings/users", label: "Users" }, { href: "/r/bank-layouts", label: "Bank file layouts" },
    { href: "/settings/licence", label: "Licence" }, { href: "/bugs", label: "Report a bug" }, { href: "/settings/audit", label: "Activity log" },
  ] },
];

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  return (
    <div className="shell">
      <SideNav groups={NAV} product={PRODUCT} company={u.tenantName ?? ""} licence={u.licence.label} />
      <main className="main">
        <div className="no-print" style={{ display: "flex", justifyContent: "flex-end", gap: 12, alignItems: "center", marginBottom: 6 }}>
          <span className="userbox">{u.name} ({u.role})</span>
          <form action={logoutAction} className="inline"><button className="btn secondary small">Sign out</button></form>
        </div>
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
