"use client";
import { useActionState, useState } from "react";

export interface LinkState { link?: string; note?: string; error?: string }

/** Sends the employment form to the person; the link can also be copied (for WhatsApp, or when there is no email). */
export function EmploymentFormLink({ action, again }: { action: (s: LinkState) => Promise<LinkState>; again: boolean }) {
  const [s, send, pending] = useActionState<LinkState>(action, {});
  const [copied, setCopied] = useState("");
  return (
    <form action={send}>
      {s.error ? <div className="alert err">{s.error}</div> : null}
      {s.note ? <div className="alert ok">{s.note}</div> : null}
      {s.link ? (
        <div className="field"><label htmlFor="form_link">Private link (shown only now)</label>
          <div style={{ display: "flex", gap: 8 }}><input id="form_link" type="text" readOnly value={s.link} onFocus={(e) => e.target.select()} />
            <button type="button" className="btn secondary" onClick={async () => { try { await navigator.clipboard.writeText(s.link!); setCopied(s.link!); } catch { setCopied(""); } }}>{copied === s.link ? "Copied" : "Copy"}</button></div></div>
      ) : null}
      <div className="btnrow"><button className="btn secondary" disabled={pending}>{pending ? "Sending..." : again ? "Send a new link" : "Send the employment form"}</button></div>
    </form>
  );
}
