import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { audit, requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { dmy } from "@/lib/format";
import { BUG_PRIORITIES, createBug, listBugs } from "@/lib/services/bugs";

export const metadata = { title: "Report a bug" };

async function reportBug(fd: FormData) {
  "use server";
  const u = await requireUser();
  const g = (k: string) => String(fd.get(k) ?? "");
  let id = 0;
  try {
    const b = await createBug(getDb(), u.tenantId, u.id, {
      screen: g("screen"), steps: g("steps"), expected: g("expected"), actual: g("actual"), priority: g("priority"), testCaseId: g("testCaseId"), screenshotLink: g("screenshotLink"),
    });
    id = b.id;
  } catch (e) {
    redirect("/bugs?err=" + encodeURIComponent((e as Error).message));
  }
  await audit(u, "bug-report", "bug_reports", id);
  redirect(`/bugs/${id}?ok=` + encodeURIComponent(`Bug #${id} sent to the ComplyHub team. You will see their replies here, and your Super Admin is told when it is closed.`));
}

const tone = (p: string) => (p === "High" ? "bad" : p === "Medium" ? "warn" : "grey");

export default async function Bugs({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser();
  const list = await listBugs(getDb(), u.tenantId);
  return (
    <>
      <PageHead title="Report a bug" sub="Tell us what went wrong. The ComplyHub team replies here; open a bug to read and answer." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="card">
        <form action={reportBug}>
          <div className="fields">
            <div className="field"><label>Screen / module *</label><input type="text" name="screen" required placeholder="for example Monthly run" /></div>
            <div className="field"><label>Priority</label><select name="priority" defaultValue="Medium">{BUG_PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></div>
            <div className="field"><label>Test case ID (if testing)</label><input type="text" name="testCaseId" /></div>
            <div className="field"><label>Screenshot link (optional)</label><input type="text" name="screenshotLink" /></div>
            <div className="field" style={{ gridColumn: "1 / -1" }}><label>Steps to reproduce *</label><textarea name="steps" required /></div>
            <div className="field"><label>What you expected</label><textarea name="expected" /></div>
            <div className="field"><label>What happened *</label><textarea name="actual" required /></div>
          </div>
          <p className="small muted">High: work is stopped or numbers are wrong. Medium: something does not work but there is a way round. Low: looks or wording.</p>
          <div className="btnrow"><button className="btn">Send bug report</button></div>
        </form>
      </div>
      <div className="table-wrap"><table className="data">
        <thead><tr><th>#</th><th>Date</th><th>Screen</th><th>Priority</th><th>What happened</th><th>Status</th><th className="num">Replies</th></tr></thead>
        <tbody>{list.map(({ b, replies }) => (
          <tr key={b.id}><td><Link href={`/bugs/${b.id}`}>#{b.id}</Link></td><td className="nowrap">{dmy(b.createdAt.toISOString())}</td><td><Link href={`/bugs/${b.id}`}>{b.screen}</Link></td>
            <td><Badge tone={tone(b.severity)}>{b.severity}</Badge></td><td className="small">{b.actual.slice(0, 120)}</td><td><Badge>{b.status}</Badge></td><td className="num">{replies}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
