"use client";
/** The SMTP form. Picking a provider fills in the server, port and security, and shows what to enter for it. */
import { useState } from "react";

interface Provider { key: string; name: string; host: string; port: number; security: string; note: string }
interface Values { host: string; port: number; security: string; user: string; from: string; developerEmail: string }

export function MailForm({ providers, values, passSaved, product, action }: {
  providers: Provider[]; values: Values; passSaved: boolean; product: string; action: (fd: FormData) => void | Promise<void>;
}) {
  const [v, setV] = useState(values);
  const [busy, setBusy] = useState(false);
  const match = providers.find((p) => p.host === v.host);
  const [prov, setProv] = useState(match?.key ?? (v.host ? "custom" : ""));
  const p = providers.find((x) => x.key === prov);
  const set = (k: keyof Values) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: k === "port" ? Number(e.target.value) : e.target.value });
  const pick = (key: string) => {
    setProv(key);
    const x = providers.find((y) => y.key === key);
    if (x) setV({ ...v, host: x.host, port: x.port, security: x.security, ...(key === "resend" && !v.from ? { from: `${product} <onboarding@resend.dev>` } : {}) });
  };
  // Gmail sends only from the signed-in address: keep From in step with the user name (SMTP only)
  const onUser = (e: React.ChangeEvent<HTMLInputElement>) => {
    const user = e.target.value;
    const gmail = prov === "gmail" || (v.security !== "https" && /@(gmail|googlemail)\.com$/i.test(user));
    setV({ ...v, user, ...(gmail && /@/.test(user) ? { from: `${product} <${user.trim()}>` } : {}), ...(gmail && prov !== "gmail" ? { host: "smtp.gmail.com", port: 465, security: "ssl" } : {}) });
    if (gmail && prov !== "gmail") setProv("gmail");
  };
  return (
    <form action={action} onSubmit={() => setBusy(true)}>
      <div className="fields">
        <div className="field"><label>Email provider</label>
          <select value={prov} onChange={(e) => pick(e.target.value)} required>
            <option value="" disabled>Pick your provider</option>
            {providers.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}
            <option value="custom">Other (type the server)</option>
          </select>
        </div>
        <div className="field"><label>Mail server</label><input type="text" name="host" required value={v.host} onChange={set("host")} readOnly={!!p} placeholder="smtp.yourprovider.com" autoComplete="off" /></div>
        <div className="field"><label>Port</label><input type="number" name="port" required min={1} max={65535} value={v.port} onChange={set("port")} readOnly={!!p} /></div>
        <div className="field"><label>Security</label>
          <select name="security" value={v.security} onChange={set("security")}>
            <option value="ssl">SSL / TLS (port 465)</option>
            <option value="starttls">STARTTLS (port 587)</option>
            <option value="https">HTTPS API (port 443)</option>
          </select>
        </div>
        {p ? <div className="alert info small" style={{ gridColumn: "1 / -1", marginBottom: 0 }}>{p.note}</div> : null}
        <div className="field"><label>User name (email address)</label><input type="text" name="user" value={v.user} onChange={onUser} placeholder={v.security === "https" ? "Optional for HTTPS API" : "you@yourdomain.com"} autoComplete="off" /></div>
        <div className="field"><label>{v.security === "https" ? "API key" : prov === "gmail" ? "App password (16 letters)" : "Password"}</label>
          <input type="password" name="pass" autoComplete="new-password" placeholder={passSaved ? "Saved. Leave blank to keep it" : v.security === "https" ? "Paste API key" : prov === "gmail" ? "abcd efgh ijkl mnop" : "Mailbox password"} />
          {prov === "gmail" ? <div className="help">Not your Gmail password. Create one at <a href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">myaccount.google.com/apppasswords</a> (needs 2-Step Verification).</div> : null}
        </div>
        <div className="field"><label>From address</label><input type="text" name="from" required value={v.from} onChange={set("from")} placeholder={`${product} <you@yourdomain.com>`} />
          {prov === "gmail" ? <div className="help">The name before &lt;…&gt; is what people see. To send from another address (for example no-reply@yourcompany.com), first add it in Gmail: Settings &gt; Accounts &gt; Send mail as. Otherwise Gmail shows your Gmail address.</div> : null}</div>
        <div className="field"><label>Developer email (optional)</label><input type="text" name="developerEmail" value={v.developerEmail} onChange={set("developerEmail")} placeholder="support@yourdomain.com" />
          <div className="help">Bug reports, chats and renewals go here. Blank = every Developer Admin.</div></div>
      </div>
      <p className="small muted">The password is stored encrypted and never shown again. Saving signs in to the mail server to check the settings (up to 15 seconds).</p>
      <div className="btnrow"><button className="btn" disabled={busy}>{busy ? "Saving and checking…" : "Save and check"}</button></div>
    </form>
  );
}
