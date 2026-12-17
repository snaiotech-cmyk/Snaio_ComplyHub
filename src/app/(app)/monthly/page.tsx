import Link from "next/link";
import { and, eq, inArray, sql } from "drizzle-orm";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { attendance, attendanceUploads, payrollRecords } from "@/lib/db/schema";
import { inr, monthLabel } from "@/lib/format";
import { latestPeriods } from "@/lib/services/monthly";
import { openMonthAction, runAllPayrollAction, uploadAttendanceAction } from "./actions";

export const metadata = { title: "Monthly run" };

export default async function MonthlyPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser("payroll");
  const db = getDb();
  const list = await latestPeriods(db, u.tenantId, 200, u.siteIds);
  const ids = list.map((x) => x.p.id);
  const attCounts = ids.length ? await db.select({ id: attendance.periodId, n: sql<number>`count(*)::int` }).from(attendance).where(inArray(attendance.periodId, ids)).groupBy(attendance.periodId) : [];
  const pay = ids.length ? await db.select({ id: payrollRecords.periodId, g: sql<number>`sum(gross)::float`, n: sql<number>`sum(net_pay)::float` }).from(payrollRecords).where(inArray(payrollRecords.periodId, ids)).groupBy(payrollRecords.periodId) : [];
  const uploads = await db.select().from(attendanceUploads).where(and(eq(attendanceUploads.tenantId, u.tenantId), u.allowedSiteIds ? eq(attendanceUploads.uploadedBy, u.id) : undefined)).orderBy(sql`${attendanceUploads.id} desc`).limit(5);
  const now = new Date();
  // wages are run in the month after: offer last month, and the template follows the newest month still open
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const thisMonth = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`;
  const openOne = list.find((x) => x.p.status === "Open" || x.p.status === "Attendance Validated");
  const templateMonth = openOne ? `${openOne.p.year}-${String(openOne.p.month).padStart(2, "0")}` : thisMonth;
  const groups = new Map<string, typeof list>();
  for (const x of list) {
    const k = `${x.p.year}-${x.p.month}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(x);
  }
  const canWrite = u.licence.canWrite;
  return (
    <>
      <PageHead title="Monthly run" sub="1. Open the month  2. Upload attendance  3. Add monthly inputs  4. Run payroll  5. Approve  6. Lock and file" />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {canWrite ? (
        <div className="grid g2">
          <div className="card">
            <h3>1. Open a month</h3>
            <p className="small muted">{u.siteIds ? "Creates the month for your site(s)." : "Creates the month for every active site."} Earlier months work the same way: open a past month to run its payroll and keep its records (for example a client who joined mid-year).</p>
            <form action={openMonthAction} className="btnrow">
              <input type="month" name="month" defaultValue={thisMonth} style={{ maxWidth: 200 }} required />
              <button className="btn">Open month</button>
            </form>
          </div>
          <div className="card">
            <h3>2. Upload attendance ({u.siteIds ? "one file for your site(s)" : "one file, all sites"})</h3>
            <p className="small muted">Monthly totals per worker. <a href={`/api/files/attendance-template?month=${templateMonth}`}>Download the {monthLabel(Number(templateMonth.slice(0, 4)), Number(templateMonth.slice(5, 7)))} template with your workers</a>.</p>
            <form action={uploadAttendanceAction} className="btnrow">
              <input type="file" name="file" accept=".csv,text/csv" required style={{ maxWidth: 320 }} />
              <button className="btn">Upload and check</button>
            </form>
          </div>
        </div>
      ) : null}
      {uploads.length ? (
        <p className="small">Recent uploads: {uploads.map((x) => (
          <span key={x.id}><Link href={`/monthly/uploads/${x.id}`}>{x.fileName}</Link> ({x.rowsOk} ok, {x.rowsFailed} problems) · </span>
        ))}</p>
      ) : null}
      {groups.size === 0 ? <div className="card muted">No months yet. Add clients, sites and placements first (see the Setup wizard), then open a month.</div> : null}
      {[...groups.entries()].map(([k, rows]) => {
        const [y, m] = k.split("-").map(Number);
        const ready = rows.filter((x) => x.p.status === "Attendance Validated" || x.p.status === "Payroll Processed");
        return (
          <div className="card" key={k}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <h2 style={{ margin: 0 }}>{monthLabel(y, m)}</h2>
              <div className="btnrow" style={{ marginTop: 0 }}>
                {canWrite && ready.length ? (
                  <form action={runAllPayrollAction}>
                    {ready.map((x) => <input key={x.p.id} type="hidden" name="periodId" value={x.p.id} />)}
                    <button className="btn small">Run payroll for {ready.length} site(s)</button>
                  </form>
                ) : null}
                <Link className="btn secondary small" href={`/reports?periods=${rows.map((x) => x.p.id).join(",")}`}>Registers and files</Link>
              </div>
            </div>
            <div className="table-wrap" style={{ marginTop: 10 }}>
              <table className="data">
                <thead><tr><th>Site</th><th>State</th><th>Status</th><th className="num">Attendance rows</th><th className="num">Gross</th><th className="num">Net pay</th><th></th></tr></thead>
                <tbody>
                  {rows.map((x) => {
                    const pr = pay.find((p) => p.id === x.p.id);
                    return (
                      <tr key={x.p.id}>
                        <td>{x.siteName} <span className="muted small">({x.siteCode})</span></td>
                        <td>{x.state}</td>
                        <td><Badge>{x.p.status}</Badge></td>
                        <td className="num">{attCounts.find((a) => a.id === x.p.id)?.n ?? 0}</td>
                        <td className="num">{pr ? inr(pr.g) : ""}</td>
                        <td className="num">{pr ? inr(pr.n) : ""}</td>
                        <td><Link href={`/monthly/${x.p.id}`}>Open</Link></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </>
  );
}
