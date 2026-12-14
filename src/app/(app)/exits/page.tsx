import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { employees, exits, placements, sites } from "@/lib/db/schema";
import { dmy, inr } from "@/lib/format";
import { EXIT_REASONS } from "@/lib/services/people";
import { refOptions } from "@/lib/services/records";
import { exitAction } from "./actions";

export const metadata = { title: "Exits and full and final" };

export default async function Exits({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser();
  const db = getDb();
  const opts = (await refOptions(db, u.tenantId, "placements")).filter((o) => !o.label.endsWith("| ended"));
  const list = await db.select({ x: exits, code: employees.employeeCode, name: employees.name, site: sites.siteCode }).from(exits)
    .innerJoin(placements, eq(placements.id, exits.placementId)).innerJoin(employees, eq(employees.id, placements.employeeId)).innerJoin(sites, eq(sites.id, placements.siteId))
    .where(eq(exits.tenantId, u.tenantId)).orderBy(desc(exits.exitDate)).limit(200);
  const canWrite = u.role !== "viewer" && u.licence.canWrite;
  return (
    <>
      <PageHead title="Exits and full and final" sub="Gratuity (5+ years), leave encashment, pro-rata bonus, advance and notice recovery are calculated. The placement is closed." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {canWrite ? (
        <div className="card">
          <h3>Record an exit</h3>
          <form action={exitAction}>
            <div className="fields">
              <div className="field"><label>Worker *</label><select name="placementId" required><option value="">Choose...</option>{opts.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select></div>
              <div className="field"><label>Last working date *</label><input type="date" name="exitDate" required /></div>
              <div className="field"><label>Reason *</label><select name="exitReason" required>{EXIT_REASONS.map((r) => <option key={r}>{r}</option>)}</select></div>
              <div className="field"><label>Notice days short (recovered)</label><input type="number" name="noticeDaysShort" defaultValue={0} min={0} step="any" /></div>
              <div className="field"><label>Remarks</label><input type="text" name="remarks" /></div>
            </div>
            <div className="btnrow"><button className="btn">Calculate and record exit</button></div>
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
