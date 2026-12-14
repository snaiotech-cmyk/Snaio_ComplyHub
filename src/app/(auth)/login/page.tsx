import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { PRODUCT } from "@/lib/format";
import { LoginForm } from "./form";

export const metadata = { title: "Sign in" };

export default async function LoginPage() {
  const u = await getCurrentUser();
  if (u) redirect(u.role === "superadmin" ? "/admin" : "/dashboard");
  return (
    <div className="auth">
      <div className="box">
        <div className="logo">{PRODUCT}</div>
        <p className="muted" style={{ textAlign: "center", marginBottom: 18 }}>Payroll and compliance for manpower vendors</p>
        <LoginForm />
        {(process.env.ALLOW_SIGNUP ?? "true") === "true" ? (
          <p className="small" style={{ textAlign: "center", marginTop: 16 }}>New company? <Link href="/signup">Start the free month</Link></p>
        ) : null}
      </div>
    </div>
  );
}
