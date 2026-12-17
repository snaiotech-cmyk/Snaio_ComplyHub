import Link from "next/link";
import { desc } from "drizzle-orm";
import { Badge, PageHead } from "@/components/ui";
import { getDb } from "@/lib/db";
import { emailOutbox } from "@/lib/db/schema";
import { mailConfigured } from "@/lib/services/mail";

export const metadata = { title: "Email outbox" };

export default async function Outbox() {
  const db = getDb();
  const mailOn = await mailConfigured(db);
  const rows = await db.select().from(emailOutbox).orderBy(desc(emailOutbox.id)).limit(200);
  return (
    <>
      <PageHead title="Email outbox" sub="Every email the application sent or tried to send." />
      {mailOn ? <div className="alert info">Email is set up (<Link href="/admin/email">Email settings</Link>). Sign-in codes are not kept here.</div>
        : <div className="alert warn">Email is not set up: nothing is sent. <Link href="/admin/email">Set up email</Link>. Until then, sign-in codes appear here so you can pass them on.</div>}
      <div className="table-wrap"><table className="data"><thead><tr><th>Time</th><th>To</th><th>Subject</th><th>Status</th><th>Message</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id}><td className="nowrap">{r.createdAt.toISOString().slice(0, 16).replace("T", " ")}</td><td>{r.toAddress}</td><td>{r.subject}</td>
            <td><Badge tone={r.status === "sent" ? "ok" : r.status === "failed" ? "bad" : "grey"}>{r.status}</Badge>{r.error ? <div className="small">{r.error}</div> : null}</td>
            <td className="small" style={{ whiteSpace: "pre-wrap", maxWidth: 420 }}>{r.body.slice(0, 600)}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
