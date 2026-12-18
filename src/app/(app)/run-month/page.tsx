import Link from "next/link";
import { and, eq, inArray, sql } from "drizzle-orm";
import { Badge, one, PageHead, type SP } from "@/components/ui";
import { canApprove } from "@/lib/roles";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { attendance, dailyAttendance, payrollRecords, periods, placements, sites } from "@/lib/db/schema";
import { inr, monthLabel } from "@/lib/format";
import { localToday } from "@/lib/services/daily";
import { monthEnd, monthStart } from "@/lib/services/rules";
import { runMonthAction } from "./actions";

export const metadata = { title: "Run month" };

/** The month's process: register made from the attendance, approved by HR, then payroll, approval and lock. */
const STEPS = ["Opened", "Attendance register", "Attendance approved", "Payroll run", "Approved", "Locked"];
const stepOf = (p: { status: string; attendanceApprovedAt: Date | null }) =>
  p.status === "Open" ? 0 : p.status === "Attendance Validated" ? (p.attendanceApprovedAt ? 2 : 1) : p.status === "Payroll Processed" ? 3 : p.status === "Approved" ? 4 : 5;

/** Shows each line of a multi-line message (one line per site). */
function Lines({ text, kind }: { text: string; kind: "ok" | "err" }) {
  return text ? <div className={`alert ${kind}`}>{text.split("\n").map((l, i) => <div key={i}>{l}</div>)}</div> : null;
}

export default async function RunMonthPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser("payroll");
  const db = getDb();
  const today = localToday();
  // early in the month, the month to run is usually the one just ended
  const d = new Date(today + "T00:00:00Z");
  if (d.getUTCDate() <= 10) d.setUTCMonth(d.getUTCMonth() - 1);
  const want = one(sp.ym);
  const ym = /^\d{4}-\d{2}$/.test(want) ? want : d.toISOString().slice(0, 7);
  const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7));
  const mine = await db.select({ id: sites.id, code: sites.siteCode, name: sites.siteName }).from(sites)
    .where(and(eq(sites.tenantId, u.tenantId), eq(sites.status, "Active"), u.allowedSiteIds ? inArray(sites.id, u.allowedSiteIds.length ? u.allowedSiteIds : [0]) : undefined)).orderBy(sites.siteCode);
  const ids = mine.map((s) => s.id);
  const pers = ids.length ? await db.select().from(periods).where(and(eq(periods.tenantId, u.tenantId), eq(periods.year, y), eq(periods.month, m), inArray(periods.siteId, ids))) : [];
  const perIds = pers.map((p) => p.id);
  const [att, pay, daily] = await Promise.all([
    perIds.length ? db.select({ id: attendance.periodId, n: sql<number>`count(*)::int` }).from(attendance).where(inArray(attendance.periodId, perIds)).groupBy(attendance.periodId) : [],
    perIds.length ? db.select({ id: payrollRecords.periodId, net: sql<number>`sum(net_pay)::float`, n: sql<number>`count(*)::int` }).from(payrollRecords).where(inArray(payrollRecords.periodId, perIds)).groupBy(payrollRecords.periodId) : [],
    ids.length ? db.select({ site: placements.siteId, n: sql<number>`count(*)::int` }).from(dailyAttendance).innerJoin(placements, eq(placements.id, dailyAttendance.placementId))
      .where(and(eq(dailyAttendance.tenantId, u.tenantId), inArray(placements.siteId, ids), sql`${dailyAttendance.day} between ${monthStart(y, m)} and ${monthEnd(y, m)}`)).groupBy(placements.siteId) : [],
  ]);
  const canWrite = u.licence.canWrite;
  return (
    <>
      <PageHead title={`Run month: ${monthLabel(y, m)}`} sub="In order: the button makes each site's attendance register from the daily marks; HR opens it, checks the days and approves it; the button then runs payroll. If something is missing, it says what to fix." />
      <Lines text={one(sp.ok)} kind="ok" /><Lines text={one(sp.err)} kind="err" />
      <form className="btnrow" method="get"><input type="month" name="ym" defaultValue={ym} style={{ maxWidth: 180 }} /><button className="btn small secondary">Change month</button></form>
      <div className="table-wrap" style={{ marginTop: 10 }}><table className="data">
        <thead><tr><th>Site</th><th>Progress</th><th className="num">Days marked</th><th className="num">Attendance rows</th><th className="num">Net pay</th><th></th></tr></thead>
        <tbody>{mine.map((s) => {
          const p = pers.find((x) => x.siteId === s.id);
          const at = p ? stepOf(p) : -1;
          const pr = p ? pay.find((x) => x.id === p.id) : undefined;
          return (
            <tr key={s.id}>
              <td><b>{s.name}</b><div className="small muted">{s.code}</div></td>
              <td><div className="steps" style={{ margin: 0 }}>{STEPS.map((st, i) => <span key={st} className={`step ${i <= at ? "done" : i === at + 1 ? "next" : ""}`} style={{ padding: "4px 8px", flex: "0 1 auto" }}>{st}</span>)}</div></td>
              <td className="num">{daily.find((x) => x.site === s.id)?.n ?? 0}</td>
              <td className="num">{p ? att.find((x) => x.id === p.id)?.n ?? 0 : 0}</td>
              <td className="num">{pr ? inr(pr.net) : ""}</td>
              <td className="nowrap">{p ? <><Badge>{p.status}</Badge> <Link href={`/monthly/${p.id}`}>Open</Link></> : <span className="muted small">Not opened</span>}</td>
            </tr>
          );
        })}</tbody>
      </table></div>
      {canWrite && mine.length ? (
        <form action={runMonthAction} className="btnrow" style={{ marginTop: 14 }}>
          <input type="hidden" name="ym" value={ym} />
          <button className="btn checkin">▶️ Run {monthLabel(y, m)} for {mine.length} site{mine.length === 1 ? "" : "s"}</button>
        </form>
      ) : null}
      <p className="small muted" style={{ marginTop: 12 }}>
        {canApprove(u.role) ? "After the run, check the figures and approve each site's month on the Monthly run page." : "After the run, your admin or Division Manager approves and locks the month."}
        {" "}Then download the registers from <Link href={`/documents?ym=${ym}`}>Documents</Link>.
      </p>
    </>
  );
}
