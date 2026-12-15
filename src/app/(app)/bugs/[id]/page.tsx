import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getBug, replyBug } from "@/lib/services/bugs";

export const metadata = { title: "Bug" };

async function reply(id: number, fd: FormData) {
  "use server";
  const u = await requireUser();
  try {
    await replyBug(getDb(), id, "company", u.id, String(fd.get("body") ?? ""), u.tenantId);
  } catch (e) {
    redirect(`/bugs/${id}?err=` + encodeURIComponent((e as Error).message));
  }
  redirect(`/bugs/${id}?ok=` + encodeURIComponent("Reply sent to the ComplyHub team."));
}

export default async function Bug({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  const u = await requireUser();
  if (!/^\d+$/.test(id)) notFound();
  const bug = await getBug(getDb(), Number(id), u.tenantId);
  if (!bug) notFound();
  const { b } = bug;
  return (
    <>
      <PageHead title={`Bug #${b.id}: ${b.screen}`} sub={`Reported ${b.createdAt.toISOString().slice(0, 10)}`} actions={<Link className="btn secondary" href="/bugs">All bugs</Link>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="card thread">
        <p><Badge tone={b.severity === "High" ? "bad" : b.severity === "Medium" ? "warn" : "grey"}>{b.severity}</Badge> <Badge>{b.status}</Badge>{b.fixedInBuild ? <span className="small muted"> · fixed in {b.fixedInBuild}</span> : null}</p>
        <p className="small"><b>Steps:</b><br />{b.steps}</p>
        {b.expected ? <p className="small"><b>Expected:</b><br />{b.expected}</p> : null}
        <p className="small"><b>What happened:</b><br />{b.actual}</p>
        {b.developerNotes ? <div className="reply dev"><div className="small muted">Note from the ComplyHub team</div>{b.developerNotes}</div> : null}
        <h4>Replies</h4>
        {bug.messages.length ? bug.messages.map((m) => (
          <div key={m.id} className={`reply ${m.side === "developer" ? "dev" : ""}`}><div className="small muted">{m.side === "developer" ? "ComplyHub team" : "Your company"} · {m.createdAt.toISOString().slice(0, 16).replace("T", " ")}</div>{m.body}</div>
        )) : <p className="small muted">No replies yet.</p>}
        <form action={reply.bind(null, b.id)}>
          <div className="field"><label>Your reply</label><textarea name="body" required /></div>
          <div className="btnrow"><button className="btn">Send reply</button></div>
          {["Fixed", "Rejected", "Closed"].includes(b.status) ? <p className="small muted">This bug is {b.status.toLowerCase()}. A reply opens it again.</p> : null}
        </form>
      </div>
    </>
  );
}
