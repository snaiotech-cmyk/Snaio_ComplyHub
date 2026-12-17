import { Brand } from "@/components/brand";
import Link from "next/link";
import { requireEmployee } from "@/lib/auth";
import { ViewAsBanner } from "@/components/view-as";
import { Assistant } from "@/components/assistant";
import { PRODUCT } from "@/lib/format";
import { logoutAction } from "../(auth)/actions";

/** The employee portal: the worker's own pages only, simple and phone-friendly. */
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const u = await requireEmployee();
  return (
    <div className="portal">
      {u.viewAs ? <ViewAsBanner kind={u.viewAs.kind} label={u.viewAs.label} /> : null}
      <header className="portal-top no-print">
        <div>
          <Brand product={PRODUCT} size={32} tile />
          <div className="small" style={{ opacity: 0.9 }}>{u.viewAs ? u.viewAs.label : u.name} · {u.tenantName}</div>
        </div>
        <nav className="small">
          <Link href="/me">Home</Link><Link href="/me/payslips">Payslips</Link><Link href="/me/requests">Leave</Link><Link href="/me/profile">My details</Link>
          {u.viewAs ? null : <form action={logoutAction} className="inline"><button className="btn secondary small">Sign out</button></form>}
        </nav>
      </header>
      {children}
      {u.features.includes("assistant") ? <Assistant name={u.viewAs ? u.viewAs.label : u.name} /> : null}
    </div>
  );
}
