import { Brand } from "@/components/brand";
import Link from "next/link";
import { requireEmployee } from "@/lib/auth";
import { PRODUCT } from "@/lib/format";
import { logoutAction } from "../(auth)/actions";

/** The employee portal: the worker's own pages only, simple and phone-friendly. */
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const u = await requireEmployee();
  return (
    <div className="portal">
      <header className="portal-top no-print">
        <div>
          <Brand product={PRODUCT} size={32} tile />
          <div className="small" style={{ opacity: 0.9 }}>{u.name} · {u.tenantName}</div>
        </div>
        <nav className="small">
          <Link href="/me">Home</Link><Link href="/me/payslips">Payslips</Link><Link href="/me/profile">My details</Link>
          <form action={logoutAction} className="inline"><button className="btn secondary small">Sign out</button></form>
        </nav>
      </header>
      {children}
    </div>
  );
}
