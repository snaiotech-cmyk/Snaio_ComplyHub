import { and, desc, eq } from "drizzle-orm";
import { Badge, Flash, one, type SP } from "@/components/ui";
import { requireEmployee } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { attendanceRequests, employees, leaveRequests, leaveTypes } from "@/lib/db/schema";
import { dmy } from "@/lib/format";
import { DAY_CODES, DAY_LABELS } from "@/lib/services/daily";
import { portalRequestAction } from "../actions";

export const metadata = { title: "Leave and corrections" };

/** The employee's own leave and attendance-correction requests. */
export default async function Requests({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireEmployee();
  const db = getDb();
  const [allTypes, lv, at, [me]] = await Promise.all([
    db.select().from(leaveTypes).where(and(eq(leaveTypes.tenantId, u.tenantId), eq(leaveTypes.active, true))).orderBy(leaveTypes.code),
    db.select().from(leaveRequests).where(and(eq(leaveRequests.tenantId, u.tenantId), eq(leaveRequests.employeeId, u.employeeId))).orderBy(desc(leaveRequests.id)).limit(30),
    db.select().from(attendanceRequests).where(and(eq(attendanceRequests.tenantId, u.tenantId), eq(attendanceRequests.employeeId, u.employeeId))).orderBy(desc(attendanceRequests.id)).limit(30),
    db.select({ gender: employees.gender }).from(employees).where(and(eq(employees.tenantId, u.tenantId), eq(employees.id, u.employeeId))),
  ]);
  // maternity leave is offered to women and paternity leave to men (both when the gender is not recorded)
  const types = allTypes.filter((t) => !(t.code === "ML" && me?.gender === "Male") && !(t.code === "PL" && me?.gender === "Female"));
  return (
    <>
      <h2>Leave and corrections</h2>
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="grid g2">
        <div className="card"><h3>Ask for leave</h3>
          <form action={portalRequestAction.bind(null, "leave")}><div className="fields">
            <div className="field"><label>Leave type</label><select name="leaveType" required>{types.map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}</select></div>
            <div className="field"><label>From</label><input type="date" name="from" required /></div>
            <div className="field"><label>To</label><input type="date" name="to" /></div>
            <div className="field"><label>Reason</label><input type="text" name="reason" /></div>
          </div><div className="btnrow"><button className="btn">Send</button></div></form>
        </div>
        <div className="card"><h3>Correct a day</h3>
          <p className="small muted">For example, you were present but the day shows absent.</p>
          <form action={portalRequestAction.bind(null, "attendance")}><div className="fields">
            <div className="field"><label>Day</label><input type="date" name="day" required /></div>
            <div className="field"><label>It should be</label><select name="code" required>{DAY_CODES.filter((c) => c !== "WO" && c !== "PH").map((c) => <option key={c} value={c}>{DAY_LABELS[c]}</option>)}</select></div>
            <div className="field"><label>Reason</label><input type="text" name="reason" /></div>
          </div><div className="btnrow"><button className="btn">Send</button></div></form>
        </div>
      </div>
      <div className="card"><h3>My requests</h3>
        <table className="data"><tbody>
          {lv.map((r) => <tr key={`l${r.id}`}><td>Leave {r.leaveType}</td><td>{dmy(r.fromDate)}{r.toDate !== r.fromDate ? ` – ${dmy(r.toDate)}` : ""}</td><td><Badge>{r.status}</Badge>{r.decisionNote ? <div className="small muted">{r.decisionNote}</div> : null}</td></tr>)}
          {at.map((r) => <tr key={`a${r.id}`}><td>Correction to {r.code}</td><td>{dmy(r.day)}</td><td><Badge>{r.status}</Badge>{r.decisionNote ? <div className="small muted">{r.decisionNote}</div> : null}</td></tr>)}
          {!lv.length && !at.length ? <tr><td className="small muted">No requests yet.</td></tr> : null}
        </tbody></table>
      </div>
    </>
  );
}
