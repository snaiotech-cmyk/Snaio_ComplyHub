import Link from "next/link";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { requireSuperAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { PRODUCT } from "@/lib/format";
import { MAIL_PROVIDERS, mailProblem, mailStatus } from "@/lib/services/mail";
import { MailForm } from "./mail-form";
import { clearMailAction, saveMailAction, testMailAction } from "./actions";

export const metadata = { title: "Email settings" };


export default async function EmailSettings({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const me = await requireSuperAdmin();
  const st = await mailStatus(getDb());
  const c = st.source === "screen" ? st.config : null;
  const problem = c ? mailProblem({ host: c.host, user: c.user, fromAddr: (c.from.match(/<([^>]+)>/)?.[1] ?? c.from).trim().toLowerCase() }) : null;
  return (
    <>
      <PageHead title="Email settings" sub={`The mail server ${PRODUCT} uses to send sign-in codes, password resets and notifications.`} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {st.source === "none" ? <div className="alert warn">Email is not set up: nothing is sent. Fill in the form below. Until then, emails wait in the <Link href="/admin/outbox">Email outbox</Link>.</div>
        : st.source === "server" ? <div className="alert info">Email currently uses the server settings (SMTP_HOST {st.config?.host}). Saving this form replaces them.</div>
        : st.passUnreadable ? <div className="alert warn">The saved password can no longer be read (the server secret changed). Enter the password again and save.</div>
        : problem ? <div className="alert warn">These settings cannot work: {problem} Fix them below and save.</div>
        : <div className="alert info">Email is set up: {c?.host}, port {c?.port}. Send a test email to check it.</div>}

      <div className="card">
        <h3>Mail server (SMTP or HTTPS API)</h3>
        <MailForm providers={MAIL_PROVIDERS} product={PRODUCT} action={saveMailAction} passSaved={st.source === "screen" && st.passSaved && !st.passUnreadable}
          values={{ host: c?.host ?? "", port: c?.port ?? 465, security: c?.security ?? "ssl", user: c?.user ?? "", from: c?.from ?? "", developerEmail: c?.developerEmail ?? "" }} />
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3>Send a test email</h3>
        <form action={testMailAction}><div className="fields">
          <div className="field"><label>Send to</label><input name="to" type="email" required defaultValue={me.email} /></div>
        </div><div className="btnrow"><button className="btn secondary" disabled={st.source === "none"}>Send test email</button></div></form>
        <p className="small muted">The result also appears in the <Link href="/admin/outbox">Email outbox</Link>.</p>
      </div>

      {st.source === "screen" ? (
        <div className="card" style={{ marginTop: 16 }}>
          <h3>Remove these settings</h3>
          <p className="small muted">Email stops (or goes back to the server settings, if there are any). Sign-in codes then wait in the outbox again.</p>
          <form action={clearMailAction}><button className="btn danger">Remove email settings</button></form>
        </div>
      ) : null}
    </>
  );
}
