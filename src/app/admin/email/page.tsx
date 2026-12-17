import Link from "next/link";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { requireSuperAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { PRODUCT } from "@/lib/format";
import { mailStatus } from "@/lib/services/mail";
import { clearMailAction, saveMailAction, testMailAction } from "./actions";

export const metadata = { title: "Email settings" };

const PROVIDERS = [
  { name: "Hostinger mail", host: "smtp.hostinger.com", port: "465 (SSL)", note: "User is the full mailbox address." },
  { name: "Gmail / Google Workspace", host: "smtp.gmail.com", port: "587 (STARTTLS)", note: "Needs 2-step verification and an App password, not your normal password." },
  { name: "Zoho Mail (India)", host: "smtp.zoho.in", port: "465 (SSL)", note: "Use smtp.zoho.com for accounts outside India." },
  { name: "Microsoft 365 / Outlook", host: "smtp.office365.com", port: "587 (STARTTLS)", note: "SMTP sending must be allowed for the mailbox." },
  { name: "Amazon SES", host: "email-smtp.ap-south-1.amazonaws.com", port: "587 (STARTTLS)", note: "Use the SES SMTP user and password." },
];

export default async function EmailSettings({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const me = await requireSuperAdmin();
  const st = await mailStatus(getDb());
  const c = st.source === "screen" ? st.config : null;
  return (
    <>
      <PageHead title="Email settings" sub={`The mail server ${PRODUCT} uses to send sign-in codes, password resets and notifications.`} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {st.source === "none" ? <div className="alert warn">Email is not set up: nothing is sent. Fill in the form below. Until then, emails wait in the <Link href="/admin/outbox">Email outbox</Link>.</div>
        : st.source === "server" ? <div className="alert info">Email currently uses the server settings (SMTP_HOST {st.config?.host}). Saving this form replaces them.</div>
        : st.passUnreadable ? <div className="alert warn">The saved password can no longer be read (the server secret changed). Enter the password again and save.</div>
        : <div className="alert info">Email is set up: {c?.host}, port {c?.port}. Send a test email to check it.</div>}

      <div className="card">
        <h3>Mail server (SMTP)</h3>
        <form action={saveMailAction}>
          <div className="fields">
            <div className="field"><label>Mail server</label><input name="host" type="text" required defaultValue={c?.host ?? ""} placeholder="smtp.hostinger.com" autoComplete="off" /></div>
            <div className="field"><label>Port</label><input name="port" required type="number" min={1} max={65535} defaultValue={c?.port ?? 465} /></div>
            <div className="field"><label>Security</label><select name="security" defaultValue={c?.security ?? "ssl"}>
              <option value="ssl">SSL / TLS (usually port 465)</option>
              <option value="starttls">STARTTLS (usually port 587)</option>
            </select></div>
            <div className="field"><label>User name</label><input name="user" type="text" defaultValue={c?.user ?? ""} placeholder="no-reply@yourdomain.com" autoComplete="off" /></div>
            <div className="field"><label>Password</label><input name="pass" type="password" autoComplete="new-password"
              placeholder={st.source === "screen" && st.passSaved && !st.passUnreadable ? "Saved. Leave blank to keep it" : "Mailbox or app password"} /></div>
            <div className="field"><label>From address</label><input name="from" type="text" required defaultValue={c?.from ?? ""} placeholder={`${PRODUCT} <no-reply@yourdomain.com>`} /></div>
            <div className="field"><label>Developer email (optional)</label><input name="developerEmail" type="text" defaultValue={c?.developerEmail ?? ""} placeholder="support@yourdomain.com" />
              <div className="small muted">Bug reports, chats and renewals are emailed here. Separate several with commas. Blank = every Developer Admin.</div></div>
          </div>
          <p className="small muted">The password is stored encrypted and is never shown again.</p>
          <div className="btnrow"><button className="btn">Save settings</button></div>
        </form>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3>Send a test email</h3>
        <form action={testMailAction}><div className="fields">
          <div className="field"><label>Send to</label><input name="to" type="email" required defaultValue={me.email} /></div>
        </div><div className="btnrow"><button className="btn secondary" disabled={st.source === "none"}>Send test email</button></div></form>
        <p className="small muted">The result also appears in the <Link href="/admin/outbox">Email outbox</Link>.</p>
      </div>

      <div className="card" style={{ marginTop: 16 }}>
        <h3>Common settings</h3>
        <div className="table-wrap"><table className="data">
          <thead><tr><th>Provider</th><th>Mail server</th><th>Port</th><th>Note</th></tr></thead>
          <tbody>{PROVIDERS.map((p) => <tr key={p.name}><td>{p.name}</td><td><code>{p.host}</code></td><td className="nowrap">{p.port}</td><td className="small">{p.note}</td></tr>)}</tbody>
        </table></div>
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
