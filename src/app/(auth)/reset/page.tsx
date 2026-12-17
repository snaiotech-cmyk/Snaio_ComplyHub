import Link from "next/link";
import { connection } from "next/server";
import { getDb } from "@/lib/db";
import { PRODUCT } from "@/lib/format";
import { mailConfigured } from "@/lib/services/mail";
import { ResetForm } from "../otp-forms";
import { Brand } from "@/components/brand";

export const metadata = { title: "Set a new password" };

export default async function ResetPage() {
  // per request: the build never opens the database here
  await connection();
  const mailOn = await mailConfigured(getDb());
  return (
    <div className="auth"><div className="box">
      <div className="logo"><Brand product={PRODUCT} size={34} /></div>
      <h3 style={{ textAlign: "center" }}>Set a new password</h3>
      <p className="small muted" style={{ textAlign: "center" }}>If the email has an account, a 6-digit code is on its way. It works for 10 minutes. Every device signed in with the old password is signed out.</p>
      {!mailOn ? <div className="alert info small">Email is not set up on this server yet: the Developer Admin can see the code under Email outbox.</div> : null}
      <ResetForm />
      <p className="small" style={{ textAlign: "center", marginTop: 8 }}><Link href="/login">Back to sign in</Link></p>
    </div></div>
  );
}
