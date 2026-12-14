"use client";
import { useActionState } from "react";
import { loginAction, type FormState } from "../actions";

export function LoginForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(loginAction, {});
  return (
    <form action={action}>
      {state.error ? <div className="alert err">{state.error}</div> : null}
      <div className="field"><label htmlFor="email">Email</label><input id="email" name="email" type="email" autoComplete="username" defaultValue={state.values?.email} required /></div>
      <div className="field"><label htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="current-password" required /></div>
      <button className="btn" style={{ width: "100%", justifyContent: "center" }} disabled={pending}>{pending ? "Signing in..." : "Sign in"}</button>
    </form>
  );
}
