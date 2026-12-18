import Link from "next/link";
import { and, eq, inArray } from "drizzle-orm";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { hasFeature, requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { sites } from "@/lib/db/schema";
import { dmy, monthLabel } from "@/lib/format";
import { DAY_CODES, DAY_LABELS, dayRoster, localToday, monthGrid, totalsFromCodes } from "@/lib/services/daily";
import { uploadAttendanceAction } from "../monthly/actions";
import { RANGE_KINDS } from "@/lib/services/attendance-range";
import { saveDayAction, uploadRangeAction } from "./actions";

export const metadata = { title: "Attendance" };

export default async function AttendancePage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser("payroll");
  const db = getDb();
  const today = localToday();
  const ym = today.slice(0, 7);
  const daily = hasFeature(u, "daily-attendance");
  const canWrite = u.licence.canWrite;
  const mySites = await db.select({ id: sites.id, code: sites.siteCode, name: sites.siteName }).from(sites)
    .where(and(eq(sites.tenantId, u.tenantId), eq(sites.status, "Active"), u.allowedSiteIds ? inArray(sites.id, u.allowedSiteIds.length ? u.allowedSiteIds : [0]) : undefined))
    .orderBy(sites.siteCode);

  // Standard plan: one upload a month, with a template that already lists the site's workers
  if (!daily) {
    return (
      <>
        <PageHead title="Attendance" sub="Once a month: download the template with your workers, fill the day totals, upload it." />
        <Flash ok={one(sp.ok)} err={one(sp.err)} />
        <div className="card">
          <h3>1. Download the template</h3>
          <p>It already lists every worker{u.allowedSiteIds ? " at your sites" : ""} for {monthLabel(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)))}. Fill days worked, weekly offs, holidays, leave, LOP and overtime.</p>
          <a className="btn" href={`/api/files/attendance-template?month=${ym}`}>Download template</a>
        </div>
        {canWrite ? (
          <div className="card"><h3>2. Upload the filled file</h3>
            <form action={uploadAttendanceAction} className="btnrow">
              <input type="file" name="file" accept=".csv,text/csv" required style={{ maxWidth: 320 }} />
              <button className="btn">Upload and check</button>
            </form>
            <p className="small muted">Daily attendance (marking each day) comes with the Professional plan.</p>
          </div>
        ) : null}
      </>
    );
  }

  if (!mySites.length) return <><PageHead title="Attendance" /><div className="card muted">No active site yet.</div></>;
  const siteId = Number(one(sp.site)) || u.currentSiteId || mySites[0].id;
  const site = mySites.find((s) => s.id === siteId) ?? mySites[0];
  const view = one(sp.view) === "month" ? "month" : "day";
  const siteLinks = mySites.length > 1 ? (
    <div className="btnrow">{mySites.map((s) => (
      <Link key={s.id} className={`btn small ${s.id === site.id ? "" : "secondary"}`} href={`/attendance?site=${s.id}${view === "month" ? "&view=month" : ""}`}>{s.code}</Link>
    ))}</div>
  ) : null;

  if (view === "month") {
    const want = one(sp.ym);
    const [y, m] = (/^\d{4}-\d{2}$/.test(want) ? want : ym).split("-").map(Number);
    const g = await monthGrid(db, u.tenantId, site.id, y, m, u.allowedSiteIds);
    return (
      <>
        <PageHead title={`Attendance: ${monthLabel(y, m)}`} sub={`${site.name} (${site.code}). Past days left blank (red) count as absent when the month is run; days still to come are not counted.`}
          actions={<><Link className="btn secondary" href={`/attendance?site=${site.id}`}>Mark a day</Link><Link className="btn" href={`/run-month?ym=${y}-${String(m).padStart(2, "0")}`}>Run month</Link></>} />
        {siteLinks}
        <form className="btnrow" method="get"><input type="hidden" name="site" value={site.id} /><input type="hidden" name="view" value="month" />
          <input type="month" name="ym" defaultValue={`${y}-${String(m).padStart(2, "0")}`} style={{ maxWidth: 180 }} /><button className="btn small secondary">Show</button></form>
        <div className="table-wrap att-grid" style={{ marginTop: 10 }}><table className="data">
          <thead><tr><th>Worker</th>{Array.from({ length: g.days }, (_, i) => <th key={i} className="code">{i + 1}</th>)}<th className="num">Present</th><th className="num">Leave</th><th className="num">Absent</th><th className="num">OT h</th></tr></thead>
          <tbody>{g.rows.map((r) => {
            const t = totalsFromCodes(r.codes);
            return (
              <tr key={r.placementId}><td className="nowrap"><b>{r.code}</b> {r.name}</td>
                {r.codes.map((c, i) => <td key={i} className={`code ${c === "~" ? "future" : c || "empty"}`}>{c === "-" || c === "~" ? "" : c}</td>)}
                <td className="num">{t.worked}</td><td className="num">{t.cl + t.sl + t.el + t.ml}</td><td className="num">{t.lop}</td><td className="num">{r.otHours}</td></tr>
            );
          })}</tbody>
        </table></div>
        {!g.rows.length ? <p className="muted">No workers placed at this site in this month.</p> : null}
      </>
    );
  }

  const day = /^\d{4}-\d{2}-\d{2}$/.test(one(sp.day)) ? one(sp.day) : today;
  const r = await dayRoster(db, u.tenantId, site.id, day, u.allowedSiteIds);
  const marked = r.rows.filter((x) => x.mark).length;
  const locked = r.closed || !canWrite || day > today;
  return (
    <>
      <PageHead title="Attendance" sub={`${site.name} (${site.code}) · ${dmy(day)}${r.isWeeklyOff ? " · weekly off day" : ""}`}
        actions={<Link className="btn secondary" href={`/attendance?site=${site.id}&view=month&ym=${day.slice(0, 7)}`}>Whole month</Link>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {siteLinks}
      <form className="btnrow" method="get"><input type="hidden" name="site" value={site.id} />
        <input type="date" name="day" defaultValue={day} max={today} style={{ maxWidth: 180 }} /><button className="btn small secondary">Open day</button>
        <span className="small muted">{marked} of {r.rows.length} marked</span></form>
      {r.closed ? <div className="alert warn">This month is {r.monthStatus} for the site. Attendance cannot be changed until your admin reopens it.</div> : null}
      {!r.rows.length ? <div className="card muted">No workers are placed at this site on this day.</div> : (
        <form action={saveDayAction}>
          <input type="hidden" name="site" value={site.id} /><input type="hidden" name="day" value={day} />
          <div className="table-wrap att-grid" style={{ marginTop: 10 }}><table className="data">
            <thead><tr><th>Worker</th><th>Designation</th><th>Today</th><th>OT hours</th><th></th></tr></thead>
            <tbody>{r.rows.map((x) => (
              <tr key={x.placementId}>
                <td className="nowrap"><b>{x.code}</b> {x.name}</td><td>{x.designation}</td>
                <td><select name={`code_${x.placementId}`} defaultValue={x.mark ?? (r.isWeeklyOff ? "WO" : "")} disabled={locked}>
                  <option value="">Not marked</option>
                  {DAY_CODES.map((c) => <option key={c} value={c}>{DAY_LABELS[c]}</option>)}
                </select></td>
                <td><input type="number" name={`ot_${x.placementId}`} min={0} max={24} step={0.5} defaultValue={x.otHours ?? 0} disabled={locked} style={{ maxWidth: 90 }} /></td>
                <td>{x.source === "checkin" ? <Badge tone="grey">from check-in</Badge> : null}</td>
              </tr>
            ))}</tbody>
          </table></div>
          {!locked ? (
            <div className="btnrow">
              <button className="btn">Save</button>
              <button className="btn secondary" name="allPresent" value="1">Mark the rest present and save</button>
            </div>
          ) : null}
        </form>
      )}
      <p className="small muted">Codes: {DAY_CODES.map((c) => `${c} = ${DAY_LABELS[c]}`).join(" · ")}. At month end, press Run month: the days are added up and payroll runs.</p>
      {canWrite ? (
        <div className="card">
          <h3>Upload attendance for a period</h3>
          <p className="small">For many workers at once: pick the period, download the sheet (one row per worker, one column per day, marks already made are filled in), enter the codes and upload it.</p>
          <form method="get" action="/api/attendance-range" className="btnrow">
            <input type="hidden" name="site" value={site.id} />
            <select name="kind" defaultValue="month">{RANGE_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select>
            <label className="small">starting <input type="date" name="start" defaultValue={`${today.slice(0, 8)}01`} max={today} /></label>
            <button className="btn secondary">Download sheet</button>
          </form>
          <form action={uploadRangeAction} className="btnrow" style={{ marginTop: 8 }}>
            <input type="hidden" name="site" value={site.id} />
            <input type="file" name="file" accept=".xlsx,.csv" required style={{ maxWidth: 320 }} />
            <button className="btn">Upload and save</button>
          </form>
        </div>
      ) : null}
    </>
  );
}
