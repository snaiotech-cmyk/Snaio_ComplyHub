import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { attendance, employees, payComponents, periods, placements, sites } from "@/lib/db/schema";
import { IdPicker } from "@/components/id-picker";
import { inr, monthLabel } from "@/lib/format";
import { canApprove, isCompanyAdmin } from "@/lib/roles";
import { PERIOD_FLOW } from "@/lib/services/monthly";
import { duesSummary, payrollRows } from "@/lib/services/outputs";
import { addComponentAction, approveAttendanceAction, periodStatusAction, runPayrollAction } from "../actions";

export default async function PeriodPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const u = await requireUser("payroll");
  const comps = await getDb().select({ id: payComponents.id, code: payComponents.code, name: payComponents.name, type: payComponents.type }).from(payComponents).where(eq(payComponents.tenantId, u.tenantId)).orderBy(payComponents.type, payComponents.name);
  const db = getDb();
  const [row] = await db.select({ p: periods, s: sites }).from(periods).innerJoin(sites, eq(sites.id, periods.siteId))
    .where(and(eq(periods.tenantId, u.tenantId), eq(periods.id, Number(id))));
  if (!row || (u.siteIds && !u.siteIds.includes(row.p.siteId))) notFound();
  const { p, s } = row;
  const att = await db.select({ a: attendance, code: employees.employeeCode, name: employees.name, des: placements.designation })
    .from(attendance).innerJoin(placements, eq(placements.id, attendance.placementId)).innerJoin(employees, eq(employees.id, placements.employeeId))
    .where(and(eq(attendance.tenantId, u.tenantId), eq(attendance.periodId, p.id))).orderBy(employees.employeeCode);
  const pay = await payrollRows(db, u.tenantId, [p.id]);
  const dues = duesSummary(pay);
  const stepIdx = PERIOD_FLOW.indexOf(p.status as (typeof PERIOD_FLOW)[number]);
  const canWrite = u.licence.canWrite;
  const mayApprove = canApprove(u.role);
  const warnings = pay.filter((x) => x.r.warnings);
  const hasRemarks = att.some(({ a }) => !!a.remarks?.trim());
  return (
    <>
      <PageHead
        title={`${monthLabel(p.year, p.month)} · ${s.siteName}`}
        sub={<>{s.stateName} · wage basis {s.wageBasis} · <Badge>{p.status}</Badge></>}
        actions={<>
          <Link className="btn secondary" href={`/reports?periods=${p.id}`}>Registers and files</Link>
          <Link className="btn secondary" href={`/r/monthly-inputs?f_periodId=${p.id}`}>Monthly inputs</Link>
          <Link className="btn secondary" href="/monthly">All months</Link>
        </>}
      />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="steps">
        {PERIOD_FLOW.map((st, i) => (
          <div key={st} className={`step ${i < stepIdx ? "done" : i === stepIdx ? "now" : ""}`}><b>{i + 1}. {st}</b></div>
        ))}
      </div>
      {canWrite ? (
        <div className="card no-print">
          <div className="btnrow" style={{ marginTop: 0 }}>
            {p.status === "Attendance Validated" && !p.attendanceApprovedAt ? (
              <>
                <Link className="btn secondary" href={`/reports/print/muster-roll?periods=${p.id}`}>Check the attendance register</Link>
                <form action={approveAttendanceAction.bind(null, p.id)}><button className="btn ok">Attendance checked: approve the register</button></form>
                <span className="small muted">Payroll runs only on an approved register. Waiting leave or correction requests must be decided first.</span>
              </>
            ) : null}
            {["Attendance Validated", "Payroll Processed"].includes(p.status) && p.attendanceApprovedAt ? (
              <>
                <form action={runPayrollAction.bind(null, p.id)}><button className="btn">{p.status === "Payroll Processed" ? "Run payroll again" : "Run payroll"}</button></form>
                <span className="small muted">Attendance approved{p.attendanceApprovedBy ? ` by ${p.attendanceApprovedBy}` : ""}.</span>
              </>
            ) : null}
            {p.status === "Payroll Processed" && !p.submittedAt && !mayApprove ? <form action={periodStatusAction.bind(null, p.id, "submit")}><button className="btn ok">Checked: send for approval</button></form> : null}
            {p.status === "Payroll Processed" && mayApprove && !(u.role === "division" && p.divisionApprovedAt) ? (
              <form action={periodStatusAction.bind(null, p.id, "approve")}><button className="btn ok">{u.role === "division" ? "Approve (division)" : "Final approval"}</button></form>
            ) : null}
            {p.status === "Approved" && mayApprove ? <form action={periodStatusAction.bind(null, p.id, "lock")}><button className="btn ok">Lock month</button></form> : null}
            {p.status === "Payroll Processed" ? (
              <span className="approval-chain">
                <span className={p.submittedAt ? "done" : ""}>Draft checked{p.submittedBy ? ` by ${p.submittedBy}` : ""}</span>
                <span className={p.divisionApprovedAt ? "done" : ""}>Division approval{p.divisionApprovedBy ? ` by ${p.divisionApprovedBy}` : ""}</span>
                <span>Super Admin final approval</span>
              </span>
            ) : null}
            {p.status === "Open" ? <span className="muted">Upload this month&apos;s attendance from the Monthly run page.</span> : null}
          </div>
          {["Payroll Processed", "Approved", "Locked"].includes(p.status) && isCompanyAdmin(u.role) ? (
            <form action={periodStatusAction.bind(null, p.id, "reopen")} className="btnrow">
              <input type="text" name="reason" placeholder="Reason to reopen (Super Admin only)" style={{ maxWidth: 360 }} required minLength={5} />
              <button className="btn danger small">Reopen month</button>
            </form>
          ) : null}
          {p.reopenLog ? <pre className="small muted" style={{ whiteSpace: "pre-wrap" }}>{p.reopenLog}</pre> : null}
          {["Attendance Validated", "Payroll Processed"].includes(p.status) ? (
            <details style={{ marginTop: 12 }}><summary className="btn secondary small">+ Add an earning or deduction</summary>
              <form action={addComponentAction.bind(null, p.id)} style={{ marginTop: 10 }}><div className="fields">
                <div className="field"><label>Worker</label><IdPicker name="placementId" refKind="placements" required /></div>
                <div className="field"><label>Component</label><select name="componentId" required defaultValue="">
                  <option value="" disabled>Pick from the master</option>
                  {comps.map((c) => <option key={c.id} value={c.id}>{c.type === "Deduction" ? "− " : "+ "}{c.name} ({c.code})</option>)}</select></div>
                <div className="field"><label>Amount (Rs)</label><input type="number" min={0} step="0.01" name="amount" required /></div>
                <div className="field"><label>Remarks</label><input type="text" name="remarks" /></div>
              </div><div className="btnrow"><button className="btn small">Add</button><span className="small muted">New components are added on Masters › Pay components.</span></div></form>
            </details>
          ) : null}
        </div>
      ) : null}
      {pay.length ? (
        <div className="grid g4">
          <div className="kpi"><div className="label">Gross</div><div className="value">{inr(dues.gross, 0)}</div></div>
          <div className="kpi"><div className="label">Net pay</div><div className="value">{inr(dues.net, 0)}</div></div>
          <div className="kpi"><div className="label">PF (both shares)</div><div className="value">{inr(dues.pf, 0)}</div></div>
          <div className="kpi"><div className="label">ESI + PT + LWF + TDS</div><div className="value">{inr(dues.esi + dues.pt + dues.lwf + dues.tds, 0)}</div></div>
        </div>
      ) : null}
      {warnings.length ? (
        <div className="alert warn" style={{ marginTop: 14 }}>Check: <ul className="errors">{warnings.map((w) => <li key={w.r.id}>{w.e.employeeCode} {w.e.name}: {w.r.warnings}</li>)}</ul></div>
      ) : null}
      <h2>Payroll</h2>
      {pay.length === 0 ? <p className="muted">Not run yet.</p> : (
        <div className="table-wrap"><table className="data">
          <thead><tr>
            <th>Employee</th><th className="num">Paid days</th><th className="num">Gross</th><th className="num">EPF</th><th className="num">ESI</th><th className="num">PT</th>
            <th className="num">LWF</th><th className="num">TDS</th><th className="num">Advance/fine</th><th className="num">Other ded.</th><th className="num">Net pay</th><th className="num">CTC</th><th>Components</th>
          </tr></thead>
          <tbody>{pay.map(({ r, e }) => (
            <tr key={r.id}>
              <td className="nowrap">{e.employeeCode} {e.name}</td><td className="num">{r.paidDays}</td><td className="num">{inr(r.gross)}</td>
              <td className="num">{inr(r.epfEmployee, 0)}</td><td className="num">{inr(r.esiEmployee, 0)}</td><td className="num">{inr(r.pt, 0)}</td>
              <td className="num">{inr(r.lwfEmployee, 0)}</td><td className="num">{inr(r.tds, 0)}</td><td className="num">{inr(r.advanceDeduction + r.fineDeduction)}</td>
              <td className="num">{inr(r.otherDeductions)}</td><td className="num"><b>{inr(r.netPay)}</b></td><td className="num">{inr(r.ctc)}</td>
              <td className="small">{r.componentBreakup}</td>
            </tr>
          ))}</tbody>
          <tfoot><tr><td>Total ({pay.length})</td><td></td><td className="num">{inr(dues.gross)}</td><td colSpan={7}></td><td className="num">{inr(dues.net)}</td><td colSpan={2}></td></tr></tfoot>
        </table></div>
      )}
      <h2>Attendance ({att.length})</h2>
      {/* the Remarks column shows only when some row has a remark */}
      <div className="table-wrap"><table className="data">
        <thead><tr><th>Employee</th><th>Designation</th><th className="num">Worked</th><th className="num">WO</th><th className="num">PH</th><th className="num">CL</th><th className="num">SL</th><th className="num">EL</th><th className="num">LOP</th><th className="num">Paid days</th><th className="num">OT hrs</th>{hasRemarks ? <th>Remarks</th> : null}</tr></thead>
        <tbody>{att.map(({ a, code, name, des }) => (
          <tr key={a.id}><td className="nowrap">{code} {name}</td><td>{des}</td><td className="num">{a.worked}</td><td className="num">{a.weeklyOffs}</td><td className="num">{a.holidays}</td>
            <td className="num">{a.cl}</td><td className="num">{a.sl}</td><td className="num">{a.el}</td><td className="num">{a.lop}</td><td className="num">{a.paidDays}</td><td className="num">{a.otHours}</td>{hasRemarks ? <td className="small">{a.remarks}</td> : null}</tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
