"use client";
import { useActionState } from "react";
import { signupAction, type FormState } from "../actions";

export function SignupForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(signupAction, {});
  const v = state.values ?? {};
  return (
    <form action={action}>
      {state.error ? <div className="alert err">{state.error}</div> : null}
      <div className="field"><label htmlFor="companyName">Company name</label><input id="companyName" name="companyName" type="text" defaultValue={v.companyName} required /></div>
      <div className="field"><label htmlFor="ownerName">Your name</label><input id="ownerName" name="ownerName" type="text" defaultValue={v.ownerName} required /></div>
      <div className="field"><label htmlFor="email">Work email</label><input id="email" name="email" type="email" defaultValue={v.email} required /></div>
      <div className="field"><label htmlFor="phone">Mobile</label><input id="phone" name="phone" type="text" defaultValue={v.phone} /></div>
      <div className="field"><label htmlFor="password">Password (10+ characters, letters and numbers)</label><input id="password" name="password" type="password" autoComplete="new-password" required /></div>
      <div className="field"><label htmlFor="password2">Password again</label><input id="password2" name="password2" type="password" autoComplete="new-password" required /></div>
      <button className="btn" style={{ width: "100%", justifyContent: "center" }} disabled={pending}>{pending ? "Creating..." : "Start free month"}</button>
    </form>
  );
}
