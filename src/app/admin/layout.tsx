import Link from "next/link";
import { requireSuperAdmin } from "@/lib/auth";
import { PRODUCT } from "@/lib/format";
import { logoutAction } from "../(auth)/actions";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const u = await requireSuperAdmin();
  return (
    <div className="shell">
      <nav className="side">
        <div className="brand"><span className="dot">✓</span>{PRODUCT}</div>
        <div className="company">Super admin<br />{u.email}</div>
        <Link href="/admin">Companies</Link>
        <Link href="/admin/plans">Plans</Link>
        <Link href="/admin/packages">Add-on packages</Link>
        <Link href="/admin/masters">Central masters</Link>
        <Link href="/admin/bugs">Bug reports</Link>
        <form action={logoutAction} style={{ padding: "10px" }}><button className="btn secondary small">Sign out</button></form>
      </nav>
      <main className="main">{children}</main>
    </div>
  );
}
