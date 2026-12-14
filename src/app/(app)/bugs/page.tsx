import { desc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { audit, requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { bugReports } from "@/lib/db/schema";
import { dmy } from "@/lib/format";

export const metadata = { title: "Report a bug" };

async function reportBug(fd: FormData) {
  "use server";
  const u = await requireUser();
  const g = (k: string) => String(fd.get(k) ?? "").trim().slice(0, 4000);
  if (!g("screen") || !g("steps") || !g("actual")) redirect("/bugs?err=" + encodeURIComponent("Fill screen, steps and what happened."));
  const sev = ["Critical", "High", "Medium", "Low"].includes(g("severity")) ? g("severity") : "Medium";
  const [b] = await getDb().insert(bugReports).values({
    tenantId: u.tenantId, reportedBy: u.id, screen: g("screen"), steps: g("steps"), expected: g("expected"), actual: g("actual"),
    severity: sev, testCaseId: g("testCaseId") || null, screenshotLink: g("screenshotLink") || null,
  }).returning();
  await audit(u, "bug-report", "bug_reports", b.id);
  redirect("/bugs?ok=" + encodeURIComponent(`Bug #${b.id} logged. Thank you.`));
}

export default async function Bugs({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser();
  const list = await getDb().select().from(bugReports).where(eq(bugReports.tenantId, u.tenantId)).orderBy(desc(bugReports.id)).limit(200);
  return (
    <>
      <PageHead title="Report a bug" sub="Tell us what went wrong. The ComplyHub team sees it and updates the status here." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="card">
        <form action={reportBug}>
          <div className="fields">
            <div className="field"><label>Screen / module *</label><input type="text" name="screen" required placeholder="for example Monthly run" /></div>
            <div className="field"><label>Severity</label><select name="severity" defaultValue="Medium"><option>Critical</option><option>High</option><option>Medium</option><option>Low</option></select></div>
            <div className="field"><label>Test case ID (if testing)</label><input type="text" name="testCaseId" /></div>
            <div className="field"><label>Screenshot link (optional)</label><input type="text" name="screenshotLink" /></div>
            <div className="field" style={{ gridColumn: "1 / -1" }}><label>Steps to reproduce *</label><textarea name="steps" required /></div>
            <div className="field"><label>What you expected</label><textarea name="expected" /></div>
            <div className="field"><label>What happened *</label><textarea name="actual" required /></div>
          </div>
          <div className="btnrow"><button className="btn">Send bug report</button></div>
        </form>
      </div>
      <div className="table-wrap"><table className="data">
        <thead><tr><th>#</th><th>Date</th><th>Screen</th><th>Severity</th><th>What happened</th><th>Status</th><th>Fixed in</th><th>Notes from developer</th></tr></thead>
        <tbody>{list.map((b) => (
          <tr key={b.id}><td>{b.id}</td><td className="nowrap">{dmy(b.createdAt.toISOString())}</td><td>{b.screen}</td><td><Badge>{b.severity}</Badge></td><td className="small">{b.actual}</td><td><Badge>{b.status}</Badge></td><td>{b.fixedInBuild}</td><td className="small">{b.developerNotes}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
