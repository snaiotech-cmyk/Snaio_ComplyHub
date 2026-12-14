import Link from "next/link";
import { PRODUCT } from "@/lib/format";
import { SignupForm } from "./form";

export const metadata = { title: "Start free month" };
export const dynamic = "force-dynamic";

export default function SignupPage() {
  const days = Number(process.env.TRIAL_DAYS ?? 30);
  return (
    <div className="auth">
      <div className="box">
        <div className="logo">{PRODUCT}</div>
        <p className="muted" style={{ textAlign: "center" }}>{days} days free, then a fixed yearly licence.</p>
        {(process.env.ALLOW_SIGNUP ?? "true") === "true" ? <SignupForm /> : <div className="alert info">Sign-up is closed. Please contact us for an account.</div>}
        <p className="small" style={{ textAlign: "center", marginTop: 16 }}>Already registered? <Link href="/login">Sign in</Link></p>
      </div>
    </div>
  );
}
