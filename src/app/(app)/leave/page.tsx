import { and, desc, eq, inArray } from "drizzle-orm";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { IdPicker } from "@/components/id-picker";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { attendanceRequests, employees, leaveRequests, leaveTypes, placements } from "@/lib/db/schema";
import { dmy } from "@/lib/format";
import { DAY_CODES, DAY_LABELS } from "@/lib/services/daily";
import { hrEntryAction } from "../approvals/actions";

export const metadata = { title: "Leave and attendance corrections" };

/** HR enters leave and corrected days for employees; employees with the portal ask for them there. */
export default async function Leave({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser("hr-modules");
  const db = getDb();
  const sf = u.siteIds ? inArray(placements.siteId, u.siteIds.length ? u.siteIds : [-1]) : undefined;
  const [types, lv, at] = await Promise.all([
    db.select().from(leaveTypes).where(and(eq(leaveTypes.tenantId, u.tenantId), eq(leaveTypes.active, true))).orderBy(leaveTypes.code),
    db.select({ r: leaveRequests, code: employees.employeeCode, name: employees.name }).from(leaveRequests).innerJoin(employees, eq(employees.id, leaveRequests.employeeId))
      .leftJoin(placements, eq(placements.id, leaveRequests.placementId)).where(and(eq(leaveRequests.tenantId, u.tenantId), sf)).orderBy(desc(leaveRequests.id)).limit(50),
    db.select({ r: attendanceRequests, code: employees.employeeCode, name: employees.name }).from(attendanceRequests).innerJoin(employees, eq(employees.id, attendanceRequests.employeeId))
      .leftJoin(placements, eq(placements.id, attendanceRequests.placementId)).where(and(eq(attendanceRequests.tenantId, u.tenantId), sf)).orderBy(desc(attendanceRequests.id)).limit(50),
  ]);
  const canWrite = u.licence.canWrite;
  const portal = u.features.includes("employee-portal");
  return (
    <>
      <PageHead title="Leave and attendance corrections" sub={portal ? "Enter leave or a corrected day for an employee; employees can also ask from their portal (those wait in Approvals)." : "Enter leave or a corrected day for an employee. It is marked in the daily attendance straight away."} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {canWrite ? (
        <div className="grid g2">
          <div className="card"><h3>Enter leave</h3>
            <form action={hrEntryAction.bind(null, "leave")}><div className="fields">
              <div className="field"><label>Employee</label><IdPicker name="employeeId" refKind="employees" required /></div>
              <div className="field"><label>Leave type</label><select name="leaveType" required>{types.map((t) => <option key={t.code} value={t.code}>{t.code} · {t.name}</option>)}</select></div>
              <div className="field"><label>From</label><input type="date" name="from" required /></div>
              <div className="field"><label>To</label><input type="date" name="to" /></div>
              <div className="field" style={{ gridColumn: "1 / -1" }}><label>Reason</label><input type="text" name="reason" /></div>
            </div><div className="btnrow"><button className="btn">Enter leave</button></div></form>
          </div>
          <div className="card"><h3>Correct a day</h3>
            <form action={hrEntryAction.bind(null, "attendance")}><div className="fields">
              <div className="field"><label>Employee</label><IdPicker name="employeeId" refKind="employees" required /></div>
              <div className="field"><label>Day</label><input type="date" name="day" required /></div>
              <div className="field"><label>Should be</label><select name="code" required>{DAY_CODES.map((c) => <option key={c} value={c}>{c} · {DAY_LABELS[c]}</option>)}</select></div>
              <div className="field" style={{ gridColumn: "1 / -1" }}><label>Reason</label><input type="text" name="reason" /></div>
            </div><div className="btnrow"><button className="btn">Correct the day</button></div></form>
          </div>
        </div>
      ) : null}
      <div className="grid g2">
        <div className="card"><h3>Leave</h3>
          <table className="data"><thead><tr><th>Employee</th><th>Type</th><th>Dates</th><th>Status</th></tr></thead>
            <tbody>{lv.length ? lv.map(({ r, code, name }) => <tr key={r.id}><td>{code} {name}</td><td>{r.leaveType}</td><td>{dmy(r.fromDate)}{r.toDate !== r.fromDate ? ` – ${dmy(r.toDate)}` : ""}</td><td><Badge>{r.status}</Badge></td></tr>) : <tr><td colSpan={4} className="small muted">None yet.</td></tr>}</tbody></table>
        </div>
        <div className="card"><h3>Corrections</h3>
          <table className="data"><thead><tr><th>Employee</th><th>Day</th><th>To</th><th>Status</th></tr></thead>
            <tbody>{at.length ? at.map(({ r, code, name }) => <tr key={r.id}><td>{code} {name}</td><td>{dmy(r.day)}</td><td>{r.code}</td><td><Badge>{r.status}</Badge></td></tr>) : <tr><td colSpan={4} className="small muted">None yet.</td></tr>}</tbody></table>
        </div>
      </div>
    </>
  );
}
