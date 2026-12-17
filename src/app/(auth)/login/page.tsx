import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { PRODUCT } from "@/lib/format";
import { Flash, one, type SP } from "@/components/ui";
import { LoginForm } from "./form";
import { Brand } from "@/components/brand";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await getCurrentUser();
  if (u) redirect(u.role === "superadmin" ? "/admin" : "/dashboard");
  return (
    <div className="auth">
      <div className="box">
        <div className="logo"><Brand product={PRODUCT} size={34} /></div>
        <p className="muted" style={{ textAlign: "center", marginBottom: 18 }}>Payroll and compliance for manpower vendors</p>
        <Flash ok={one(sp.ok)} />
        <LoginForm />
        <p className="small" style={{ textAlign: "center", marginTop: 12 }}><Link href="/forgot">Forgot password?</Link></p>
        {(process.env.ALLOW_SIGNUP ?? "true") === "true" ? (
          <p className="small" style={{ textAlign: "center", marginTop: 16 }}>New company? <Link href="/signup">Start the free month</Link></p>
        ) : null}
      </div>
    </div>
  );
}
