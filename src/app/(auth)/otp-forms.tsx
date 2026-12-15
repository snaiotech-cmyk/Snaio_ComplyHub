"use client";
import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { forgotAction, resendAction, resetAction, verifyAction, type FormState } from "./actions";

const full = { width: "100%", justifyContent: "center" } as const;

function Resend({ purpose }: { purpose: "verify" | "reset" }) {
  const [msg, setMsg] = useState<FormState>({});
  const [pending, start] = useTransition();
  return (
    <p className="small" style={{ textAlign: "center", marginTop: 12 }}>
      {msg.ok ? <span>{msg.ok} </span> : null}{msg.error ? <span style={{ color: "#b91c1c" }}>{msg.error} </span> : null}
      <button type="button" className="linklike" disabled={pending} onClick={() => start(async () => setMsg(await resendAction(purpose)))}>Send a new code</button>
    </p>
  );
}

const CodeField = () => (
  <div className="field"><label htmlFor="code">6-digit code from the email</label>
    <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required style={{ letterSpacing: 6, fontSize: 20, textAlign: "center" }} /></div>
);

export function VerifyForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(verifyAction, {});
  return (
    <>
      <form action={action}>
        {state.error ? <div className="alert err">{state.error}</div> : null}
        <CodeField />
        <button className="btn" style={full} disabled={pending}>{pending ? "Checking..." : "Confirm and sign in"}</button>
      </form>
      <Resend purpose="verify" />
    </>
  );
}

export function ForgotForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(forgotAction, {});
  return (
    <form action={action}>
      {state.error ? <div className="alert err">{state.error}</div> : null}
      <div className="field"><label htmlFor="email">Your email (your login)</label><input id="email" name="email" type="email" autoComplete="username" defaultValue={state.values?.email} required /></div>
      <button className="btn" style={full} disabled={pending}>{pending ? "Sending..." : "Email me a code"}</button>
      <p className="small" style={{ textAlign: "center", marginTop: 12 }}><Link href="/login">Back to sign in</Link></p>
    </form>
  );
}

export function ResetForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(resetAction, {});
  return (
    <>
      <form action={action}>
        {state.error ? <div className="alert err">{state.error}</div> : null}
        <CodeField />
        <div className="field"><label htmlFor="password">New password (10+ characters, letters and numbers)</label><input id="password" name="password" type="password" autoComplete="new-password" required /></div>
        <div className="field"><label htmlFor="password2">New password again</label><input id="password2" name="password2" type="password" autoComplete="new-password" required /></div>
        <button className="btn" style={full} disabled={pending}>{pending ? "Saving..." : "Set new password"}</button>
      </form>
      <Resend purpose="reset" />
    </>
  );
}
