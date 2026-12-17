import Link from "next/link";
import { otpTicket } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { PRODUCT } from "@/lib/format";
import { mailConfigured } from "@/lib/services/mail";
import { ticketUser } from "@/lib/services/otp";
import { VerifyForm } from "../otp-forms";
import { Brand } from "@/components/brand";

export const metadata = { title: "Confirm your email" };

const mask = (e: string) => e.replace(/^(.)(.*)(@.*)$/, (_, a: string, b: string, c: string) => a + "*".repeat(Math.min(6, b.length)) + c);

export default async function VerifyPage() {
  // read the cookie first: it makes the page per-request, so the build never opens the database here
  const ticket = await otpTicket();
  const db = getDb();
  const who = await ticketUser(db, ticket, "verify");
  const mailOn = await mailConfigured(db);
  return (
    <div className="auth"><div className="box">
      <div className="logo"><Brand product={PRODUCT} size={34} /></div>
      <h3 style={{ textAlign: "center" }}>Confirm your email</h3>
      {who ? <p className="small muted" style={{ textAlign: "center" }}>This is your first sign-in. We sent a 6-digit code to {mask(who.email)}. It works for 10 minutes.</p>
        : <div className="alert warn">The code has expired. Ask for a new one below, or <Link href="/login">sign in again</Link>.</div>}
      {!mailOn ? <div className="alert info small">Email is not set up on this server yet: the Developer Admin can see the code under Email outbox.</div> : null}
      <VerifyForm />
    </div></div>
  );
}
