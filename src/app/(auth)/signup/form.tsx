"use client";
import { useActionState } from "react";
import { signupAction, type FormState } from "../actions";

export interface PlanOption { code: string; name: string; description: string }

export function SignupForm({ plans, defaultPlan }: { plans: PlanOption[]; defaultPlan?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(signupAction, {});
  const v = state.values ?? {};
  const chosen = v.plan ?? (plans.some((p) => p.code === defaultPlan) ? defaultPlan : plans.find((p) => p.code === "standard")?.code ?? plans[0]?.code);
  return (
    <form action={action}>
      {state.error ? <div className="alert err">{state.error}</div> : null}
      <div className="field"><label htmlFor="companyName">Company name</label><input id="companyName" name="companyName" type="text" defaultValue={v.companyName} required /></div>
      <div className="field"><label htmlFor="ownerName">Your name</label><input id="ownerName" name="ownerName" type="text" defaultValue={v.ownerName} required /></div>
      <div className="field"><label htmlFor="email">Work email</label><input id="email" name="email" type="email" defaultValue={v.email} required /></div>
      <div className="field"><label htmlFor="phone">Mobile</label><input id="phone" name="phone" type="text" defaultValue={v.phone} /></div>
      <fieldset className="field" style={{ border: 0, padding: 0 }}>
        <legend style={{ fontWeight: 600, marginBottom: 4 }}>Plan (free for the first month)</legend>
        {plans.map((p) => (
          <label key={p.code} style={{ display: "block", margin: "4px 0" }}>
            <input type="radio" name="plan" value={p.code} defaultChecked={p.code === chosen} required /> <b>{p.name}</b>
            {p.description ? <span className="small muted"> · {p.description}</span> : null}
          </label>
        ))}
      </fieldset>
      <div className="field"><label htmlFor="cycle">Billing after the free month</label>
        <select id="cycle" name="cycle" defaultValue={v.cycle ?? "yearly"}><option value="yearly">Yearly</option><option value="monthly">Monthly</option></select>
      </div>
      <div className="field"><label htmlFor="password">Password (10+ characters, letters and numbers)</label><input id="password" name="password" type="password" autoComplete="new-password" required /></div>
      <div className="field"><label htmlFor="password2">Password again</label><input id="password2" name="password2" type="password" autoComplete="new-password" required /></div>
      <button className="btn" style={{ width: "100%", justifyContent: "center" }} disabled={pending}>{pending ? "Creating..." : "Start free month"}</button>
    </form>
  );
}
