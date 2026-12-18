import Link from "next/link";
import { and, desc, eq, inArray } from "drizzle-orm";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { employees, exits, placements, sites } from "@/lib/db/schema";
import { dmy, inr } from "@/lib/format";
import { EXIT_REASONS, exitPreview } from "@/lib/services/people";
import { assertPlacementInSites } from "@/lib/services/records";
import { IdPicker } from "@/components/id-picker";
import { exitAction } from "./actions";

export const metadata = { title: "Exits and full and final" };

export default async function Exits({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser("exits");
  const db = getDb();
  const list = await db.select({ x: exits, code: employees.employeeCode, name: employees.name, site: sites.siteCode }).from(exits)
    .innerJoin(placements, eq(placements.id, exits.placementId)).innerJoin(employees, eq(employees.id, placements.employeeId)).innerJoin(sites, eq(sites.id, placements.siteId))
    .where(and(eq(exits.tenantId, u.tenantId), u.siteIds ? inArray(placements.siteId, u.siteIds.length ? u.siteIds : [-1]) : undefined)).orderBy(desc(exits.exitDate)).limit(200);
  const canWrite = u.licence.canWrite;
  // preview of the full and final before it is recorded (nothing saved)
  const pv = Number(one(sp.pv)) || 0;
  const pvIn = { exitDate: one(sp.exitDate), exitReason: one(sp.exitReason), noticeDaysShort: Number(one(sp.noticeDaysShort)) || 0, remarks: one(sp.remarks) };
  let preview: Awaited<ReturnType<typeof exitPreview>> | null = null;
  let previewErr = "";
  let pvWorker = "";
  if (pv && canWrite) {
    try {
      await assertPlacementInSites(db, u.tenantId, pv, u.siteIds);
      preview = await exitPreview(db, u.tenantId, pv, pvIn.exitDate, pvIn.exitReason, pvIn.noticeDaysShort);
      const [w] = await db.select({ code: employees.employeeCode, name: employees.name, site: sites.siteCode }).from(placements)
        .innerJoin(employees, eq(employees.id, placements.employeeId)).innerJoin(sites, eq(sites.id, placements.siteId)).where(eq(placements.id, pv));
      pvWorker = w ? `${w.code} ${w.name} (${w.site})` : "";
    } catch (e) { previewErr = (e as Error).message; }
  }
  return (
    <>
      <PageHead title="Exits and full and final" sub="Gratuity (5+ years), leave encashment, pro-rata bonus, advance and notice recovery are calculated. Service and experience letters come after the exit is completed." />
      <Flash ok={one(sp.ok)} err={one(sp.err) || previewErr} />
      {preview ? (
        <div className="card" style={{ borderColor: "#c7d2fe" }}>
          <h3>Preview: {pvWorker}, last day {dmy(pvIn.exitDate)}</h3>
          <p className="small muted">Nothing is saved yet. Check the figures, then start the exit.</p>
          <table className="data"><tbody>
            <tr><td>Leave encashment</td><td className="small muted">{preview.calc.elBalance ?? ""} EL days</td><td className="num">{inr(preview.calc.leaveEncashment)}</td></tr>
            <tr><td>Gratuity</td><td className="small muted">{preview.calc.gratuity ? `${preview.calc.fullYears} years` : "Less than 5 years of service"}</td><td className="num">{inr(preview.calc.gratuity)}</td></tr>
            <tr><td>Bonus due (pro rata)</td><td></td><td className="num">{inr(preview.calc.bonusDue)}</td></tr>
            <tr><td><b>Less: advance / loan to recover</b></td><td className="small">{preview.advances.length
              ? preview.advances.map((a) => `${a.kind} of ${dmy(a.date)}: Rs ${inr(a.amount, 0)}, balance Rs ${inr(a.balance, 0)}`).join("; ")
              : <span className="muted">No advance pending</span>}</td><td className="num">{preview.calc.pendingAdvance ? `-${inr(preview.calc.pendingAdvance)}` : inr(0)}</td></tr>
            <tr><td>Less: notice pay recovery</td><td className="small muted">{pvIn.noticeDaysShort} days</td><td className="num">{preview.calc.noticeRecovery ? `-${inr(preview.calc.noticeRecovery)}` : inr(0)}</td></tr>
          </tbody><tfoot><tr><td>Net settlement</td><td></td><td className="num">{inr(preview.calc.netSettlement)}</td></tr></tfoot></table>
          <form action={exitAction} className="btnrow">
            <input type="hidden" name="placementId" value={pv} /><input type="hidden" name="exitDate" value={pvIn.exitDate} />
            <input type="hidden" name="exitReason" value={pvIn.exitReason} /><input type="hidden" name="noticeDaysShort" value={pvIn.noticeDaysShort} />
            <input type="hidden" name="remarks" value={pvIn.remarks} />
            <button className="btn">Start this exit</button><Link className="btn secondary" href="/exits">Cancel</Link>
          </form>
        </div>
      ) : null}
      {canWrite ? (
        <div className="card">
          <h3>Start an exit</h3>
          <p className="small muted">Start → approve → mark as exited → settlement paid. The site&apos;s HR can do every step. The worker stays active until marked as exited.</p>
          <form action={exitAction}>
            <div className="fields">
              <div className="field"><label>Worker *</label><IdPicker name="placementId" refKind="placements" required /></div>
              <div className="field"><label>Last working date *</label><input type="date" name="exitDate" required /></div>
              <div className="field"><label>Reason *</label><select name="exitReason" required>{EXIT_REASONS.map((r) => <option key={r}>{r}</option>)}</select></div>
              <div className="field"><label>Notice days short (recovered)</label><input type="number" name="noticeDaysShort" defaultValue={0} min={0} step="any" /></div>
              <div className="field"><label>Remarks</label><input type="text" name="remarks" /></div>
            </div>
            <div className="btnrow"><button className="btn" name="intent" value="preview">Preview full and final</button><button className="btn secondary">Start the exit</button></div>
          </form>
        </div>
      ) : null}
      <div className="table-wrap"><table className="data">
        <thead><tr><th>Worker</th><th>Site</th><th>Last day</th><th>Reason</th><th className="num">Gratuity</th><th className="num">Leave encash</th><th className="num">Bonus</th><th className="num">Net settlement</th><th>Status</th><th></th></tr></thead>
        <tbody>{list.map(({ x, code, name, site }) => (
          <tr key={x.id}><td>{code} {name}</td><td>{site}</td><td>{dmy(x.exitDate)}</td><td>{x.exitReason}</td><td className="num">{inr(x.gratuity, 0)}</td><td className="num">{inr(x.leaveEncashment, 0)}</td>
            <td className="num">{inr(x.bonusDue, 0)}</td><td className="num"><b>{inr(x.netSettlement, 0)}</b></td><td><Badge>{x.status}</Badge></td><td><Link href={`/exits/${x.id}`}>Open</Link></td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
