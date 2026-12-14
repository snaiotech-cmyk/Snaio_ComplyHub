import { desc, eq } from "drizzle-orm";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { employees, placements, salaryRevisions } from "@/lib/db/schema";
import { dmy, inr } from "@/lib/format";
import { refOptions } from "@/lib/services/records";
import { revisionAction } from "../exits/actions";

export const metadata = { title: "Salary revision" };

export default async function Revisions({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser();
  const db = getDb();
  const opts = (await refOptions(db, u.tenantId, "placements")).filter((o) => !o.label.endsWith("| ended"));
  const list = await db.select({ r: salaryRevisions, code: employees.employeeCode, name: employees.name }).from(salaryRevisions)
    .innerJoin(placements, eq(placements.id, salaryRevisions.placementId)).innerJoin(employees, eq(employees.id, placements.employeeId))
    .where(eq(salaryRevisions.tenantId, u.tenantId)).orderBy(desc(salaryRevisions.id)).limit(200);
  return (
    <>
      <PageHead title="Salary revision" sub="Changes a worker's rates and keeps the old ones on record. Use it after a minimum wage notification, increment or promotion." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {u.role !== "viewer" ? (
        <div className="card">
          <form action={revisionAction}>
            <div className="fields">
              <div className="field" style={{ gridColumn: "1 / -1" }}><label>Worker *</label><select name="placementId" required><option value="">Choose...</option>{opts.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</select></div>
              <div className="field"><label>Effective from *</label><input type="date" name="effectiveFrom" required /></div>
              <div className="field"><label>Reason *</label><select name="reason">{["Minimum wage revision", "Increment", "Promotion", "Correction"].map((r) => <option key={r}>{r}</option>)}</select></div>
              <div className="field"><label>New Basic (monthly)</label><input type="number" step="any" name="basic" /></div>
              <div className="field"><label>New DA</label><input type="number" step="any" name="da" /></div>
              <div className="field"><label>New HRA</label><input type="number" step="any" name="hra" /></div>
              <div className="field"><label>New conveyance</label><input type="number" step="any" name="conveyance" /></div>
              <div className="field"><label>New special allowance</label><input type="number" step="any" name="special" /></div>
              <div className="field"><label>New daily rate (daily-wage workers)</label><input type="number" step="any" name="dailyRate" /></div>
              <div className="field"><label>Remarks</label><input type="text" name="remarks" /></div>
            </div>
            <div className="btnrow"><button className="btn">Save revision</button></div>
          </form>
        </div>
      ) : null}
      <div className="table-wrap"><table className="data">
        <thead><tr><th>Worker</th><th>From</th><th>Reason</th><th className="num">Old Basic + DA</th><th className="num">New Basic + DA</th><th>Remarks</th></tr></thead>
        <tbody>{list.map(({ r, code, name }) => {
          const o = r.oldValues as { basic: number; da: number };
          return <tr key={r.id}><td>{code} {name}</td><td>{dmy(r.effectiveFrom)}</td><td>{r.reason}</td><td className="num">{inr(o.basic + o.da)}</td><td className="num">{inr(r.newBasic + r.newDa)}</td><td>{r.remarks}</td></tr>;
        })}</tbody>
      </table></div>
    </>
  );
}
