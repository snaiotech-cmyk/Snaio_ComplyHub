import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { getDb } from "@/lib/db";
import { BUG_PRIORITIES, BUG_STATUSES, getBug } from "@/lib/services/bugs";
import { replyBugAction, updateBugAction } from "../../actions";

export const metadata = { title: "Bug" };

export default async function AdminBug({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const bug = await getBug(getDb(), Number(id), null);
  if (!bug) notFound();
  const { b } = bug;
  return (
    <>
      <PageHead title={`Bug #${b.id}: ${b.screen}`} sub={<>{bug.company ? <Link href={`/admin/tenants/${b.tenantId}`}>{bug.company}</Link> : null} · reported {b.createdAt.toISOString().slice(0, 16).replace("T", " ")}</>}
        actions={<Link className="btn secondary" href="/admin/bugs">All bugs</Link>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="grid g2">
        <div className="card thread">
          <p><Badge tone={b.severity === "High" ? "bad" : b.severity === "Medium" ? "warn" : "grey"}>{b.severity}</Badge> <Badge>{b.status}</Badge>{b.testCaseId ? <span className="small muted"> · test {b.testCaseId}</span> : null}</p>
          <p className="small"><b>Steps:</b><br />{b.steps}</p>
          {b.expected ? <p className="small"><b>Expected:</b><br />{b.expected}</p> : null}
          <p className="small"><b>What happened:</b><br />{b.actual}</p>
          {b.screenshotLink ? <p className="small"><b>Screenshot:</b> {b.screenshotLink}</p> : null}
          <h4>Replies</h4>
          {bug.messages.length ? bug.messages.map((m) => (
            <div key={m.id} className={`reply ${m.side === "developer" ? "dev" : ""}`}><div className="small muted">{m.side === "developer" ? "Super Admin" : bug.company} · {m.createdAt.toISOString().slice(0, 16).replace("T", " ")}</div>{m.body}</div>
          )) : <p className="small muted">No replies yet.</p>}
          <form action={replyBugAction.bind(null, b.id)}>
            <div className="field"><label>Reply to the company</label><textarea name="body" required placeholder="Ask for details, or say what was changed." /></div>
            <div className="btnrow"><button className="btn">Send reply</button></div>
          </form>
        </div>
        <div className="card">
          <h3>Status</h3>
          <form action={updateBugAction.bind(null, b.id)}>
            <div className="fields">
              <div className="field"><label>Status</label><select name="status" defaultValue={b.status}>{BUG_STATUSES.map((s) => <option key={s}>{s}</option>)}</select></div>
              <div className="field"><label>Priority</label><select name="priority" defaultValue={BUG_PRIORITIES.includes(b.severity as never) ? b.severity : "Medium"}>{BUG_PRIORITIES.map((s) => <option key={s}>{s}</option>)}</select></div>
              <div className="field"><label>Fixed in build</label><input name="fixedInBuild" defaultValue={b.fixedInBuild ?? ""} /></div>
              <div className="field" style={{ gridColumn: "1 / -1" }}><label>Note for the customer (shown on their bug)</label><textarea name="developerNotes" defaultValue={b.developerNotes ?? ""} /></div>
            </div>
            <div className="btnrow"><button className="btn">Save</button></div>
          </form>
          <p className="small muted">Fixed, Rejected or Closed tells the company&apos;s Owner or Admins in the app and by email. If the company replies after that, the bug opens again.</p>
        </div>
      </div>
    </>
  );
}
