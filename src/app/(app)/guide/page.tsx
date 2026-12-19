import Link from "next/link";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { dmy, monthLabel } from "@/lib/format";
import { canMark, type StepState } from "@/lib/guide";
import { MastersGuide } from "@/components/masters-guide";
import { guideMonths, mastersFor, monthGuideFor, setupState } from "@/lib/services/guide";
import { markStepAction, unmarkStepAction } from "./actions";
import { isCompanyAdmin, isScopedRole } from "@/lib/roles";
import { currentMonth, firstMonth, monthProgress, monthsFor, periodicItems } from "@/lib/services/maps";

export const metadata = { title: "Guide map" };

const STATE: Record<StepState, [string, string]> = {
  done: ["Done", "ok"], next: ["Do this next", ""], due: ["To do", "grey"], overdue: ["Overdue", "bad"], waiting: ["Waiting for an earlier step", "grey"], na: ["Not needed this month", "grey"],
};

export default async function Guide({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser("payroll");
  const db = getDb();
  const scoped = isScopedRole(u.role);
  const view = one(sp.view) === "half" || one(sp.view) === "year" ? (one(sp.view) as "half" | "year") : scoped ? "half" : "month";
  const who = { tenantId: u.tenantId, role: u.role, siteIds: u.siteIds };
  if (view !== "month" || scoped) {
    const cur = await currentMonth(db, who);
    const ymRaw0 = one(sp.ym);
    const anchor = /^\d{4}-\d{2}$/.test(ymRaw0) ? { year: Number(ymRaw0.slice(0, 4)), month: Number(ymRaw0.slice(5, 7)) } : cur;
    const v = view === "month" ? "half" : view;
    const months = monthsFor(v, anchor.year, anchor.month);
    const start = await firstMonth(db, u.tenantId);
    const used = (m: { year: number; month: number }) => start != null && m.year * 100 + m.month >= start;
    const [rows, items, now] = await Promise.all([Promise.all(months.map((m) => (used(m) ? monthProgress(db, who, m.year, m.month) : null))), periodicItems(db, who, v, anchor.year, anchor.month), monthProgress(db, who, cur.year, cur.month)]);
    const counted = rows.filter((r): r is NonNullable<typeof r> => !!r);
    const done = counted.reduce((s, r) => s + r.done, 0) + items.filter((i) => i.done).length;
    const total = counted.reduce((s, r) => s + r.total, 0) + items.length;
    const today = new Date().toISOString().slice(0, 10);
    return (
      <>
        <PageHead title="Guide map" sub={v === "half" ? "The 6-month map: every month of this half with its progress, and the half-yearly return." : "The yearly map: every month of the financial year, the half-yearly returns and the yearly returns."} />
        <Flash ok={one(sp.ok)} err={one(sp.err)} />
        <nav className="seg">
          {scoped ? null : <Link href="/guide">This month</Link>}
          <Link href="/guide?view=half" className={v === "half" ? "on" : ""}>6 months</Link>
          <Link href="/guide?view=year" className={v === "year" ? "on" : ""}>Year</Link>
        </nav>
        <div className="progress-hero card">
          <div><small>Now: {now.label} wages</small><b>{now.next ? now.next.title : "Everything for this month is done"}</b>
            {now.next ? <Link className="btn small" href={now.next.href}>Do it now</Link> : null}</div>
          <div className="progress-ring" style={{ ["--p" as string]: `${now.pct}` }}><span>{now.pct}%</span></div>
          <div className="progress-side"><span><b>{now.done}</b> of {now.total} steps done this month</span>{now.overdue ? <span className="bad">{now.overdue} late</span> : <span className="ok">nothing late</span>}
            <span><b>{total ? Math.round((done / total) * 100) : 0}%</b> of this {v === "half" ? "half" : "year"} done</span></div>
        </div>
        <div className="card"><h3>Month by month</h3>
          <div className="map-rows">{months.map((m, i) => {
            const r = rows[i];
            if (!r) return <div key={`${m.year}-${m.month}`} className="map-row future"><span className="map-month">{new Date(Date.UTC(m.year, m.month - 1, 1)).toLocaleDateString("en-IN", { month: "short", year: "numeric" })}</span><span className="pct" /><span className="map-pct">—</span><span className="map-state small muted">before your first month in ComplyHub</span></div>;
            const future = `${r.year}-${String(r.month).padStart(2, "0")}-01` > today;
            return (
              <Link key={`${r.year}-${r.month}`} href={scoped ? "/run-month" : `/guide?ym=${r.year}-${String(r.month).padStart(2, "0")}`} className={`map-row${future ? " future" : ""}`}>
                <span className="map-month">{r.label}</span>
                <span className="pct"><span style={{ width: `${future ? 0 : r.pct}%` }} /></span>
                <span className="map-pct">{future ? "not yet" : `${r.pct}%`}</span>
                <span className="map-state">{future ? "" : r.overdue ? <span className="badge bad">{r.overdue} late</span> : r.pct === 100 ? <span className="badge ok">done</span> : r.next ? <span className="small muted">next: {r.next.title}</span> : null}</span>
              </Link>
            );
          })}</div>
        </div>
        {items.length ? (
          <div className="card"><h3>{v === "half" ? "Half-yearly return" : "Half-yearly and yearly returns"}</h3>
            <table className="data"><thead><tr><th>Return</th><th>Form</th><th>Period</th><th>Due</th><th>Status</th></tr></thead>
              <tbody>{items.map((i) => <tr key={i.key}><td><Link href={i.href}>{i.title}</Link></td><td>{i.form}</td><td>{i.period}</td><td>{i.due ? dmy(i.due) : <span className="small muted">as per your state&apos;s rules</span>}</td>
                <td>{i.done ? <span className="badge ok">made</span> : i.due && i.due < today ? <span className="badge bad">overdue</span> : <span className="badge grey">to do</span>}</td></tr>)}</tbody></table>
            <p className="small muted">A return shows as made once it has been generated on Registers and files for that period.</p>
          </div>
        ) : null}
      </>
    );
  }
  const months = await guideMonths(db, u.tenantId);
  const ymRaw = one(sp.ym);
  const sel = /^\d{4}-\d{2}$/.test(ymRaw) ? { year: Number(ymRaw.slice(0, 4)), month: Number(ymRaw.slice(5, 7)) } : months[0];
  const ym = `${sel.year}-${String(sel.month).padStart(2, "0")}`;
  const { facts, steps, summary } = await monthGuideFor(db, u.tenantId, sel.year, sel.month);
  const setup = await setupState(db, u.tenantId);
  const periods = facts.periodIds.join(",");
  const href = (h: string) => h.replace("{periods}", periods).replace("{ym}", ym);
  const canWrite = u.licence.canWrite;

  return (
    <>
      <PageHead title="Guide map" sub="Every step of the monthly compliance run, in order, with due dates. Steps tick themselves when you do them; a few are marked by hand." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <nav className="seg"><Link href="/guide" className="on">This month</Link><Link href="/guide?view=half">6 months</Link><Link href="/guide?view=year">Year</Link></nav>
      <div className="progress-hero card">
        <div><small>{monthLabel(sel.year, sel.month)} wages</small><b>{summary.next ? summary.next.title : "Every step of this month is done"}</b>
          {summary.next ? <Link className="btn small" href={href(summary.next.href)}>Do it now</Link> : null}</div>
        <div className="progress-ring" style={{ ["--p" as string]: `${summary.total ? Math.round((summary.done / summary.total) * 100) : 100}` }}><span>{summary.total ? Math.round((summary.done / summary.total) * 100) : 100}%</span></div>
        <div className="progress-side"><span><b>{summary.done}</b> of {summary.total} steps done</span>{summary.overdue.length ? <span className="bad">{summary.overdue.length} overdue</span> : <span className="ok">nothing overdue</span>}</div>
      </div>
      {setup.progress.requiredLeft > 0 && !setup.completedAt ? (
        <div className="alert warn">Setup is not finished: {setup.progress.requiredLeft} step(s) left. <Link href="/setup">Continue the setup wizard</Link></div>
      ) : null}

      <div className="card no-print">
        <form className="btnrow" style={{ margin: 0 }}>
          <label htmlFor="ym">Wage month</label>
          <select id="ym" name="ym" defaultValue={ym}>
            {months.map((m) => { const v = `${m.year}-${String(m.month).padStart(2, "0")}`; return <option key={v} value={v}>{monthLabel(m.year, m.month)}</option>; })}
          </select>
          <button className="btn secondary small">Show</button>
        </form>
      </div>

      <div className="grid g3">
        <div className="card">
          <h3>Next task</h3>
          {summary.next ? (
            <>
              <p><b>{summary.next.title}</b><br /><span className="small muted">{summary.next.help}</span></p>
              <p className="small">Due {dmy(summary.next.due)} {summary.next.state === "overdue" ? <span className="badge bad">Overdue</span> : null}</p>
              <Link className="btn" href={href(summary.next.href)}>Go</Link>
            </>
          ) : <p className="muted">All steps for {monthLabel(sel.year, sel.month)} are done.</p>}
        </div>
        <div className="card">
          <h3>Progress</h3>
          <div className="kpi" style={{ boxShadow: "none", padding: 0 }}><div className="value">{summary.done} / {summary.total}</div><div className="sub">steps done for {monthLabel(sel.year, sel.month)}</div></div>
          <div className="track" style={{ height: 8, background: "#e2e8f0", borderRadius: 4, marginTop: 8 }}>
            <div style={{ width: `${summary.total ? (summary.done / summary.total) * 100 : 0}%`, height: 8, background: "var(--brand-2, #16a34a)", borderRadius: 4 }} />
          </div>
        </div>
        <div className="card">
          <h3>Missed or late</h3>
          {summary.overdue.length + summary.missed.length === 0 ? <p className="muted small">Nothing missed.</p> : (
            <ul className="small">
              {summary.overdue.map((s) => <li key={`o${s.key}`}><span className="badge bad">Overdue</span> {s.title} (due {dmy(s.due)})</li>)}
              {summary.missed.filter((s) => s.state !== "overdue").map((s) => <li key={`m${s.key}`}><span className="badge warn">Skipped</span> {s.title}: a later step was done before it</li>)}
            </ul>
          )}
        </div>
      </div>

      <div className="card">
        <h3>{monthLabel(sel.year, sel.month)}: {facts.periods.length} of {facts.activeSites} sites opened</h3>
        <ol className="guide-map">
          {steps.map((s) => {
            const [label, tone] = STATE[s.state];
            return (
              <li key={s.key} className={`step ${s.state}${s.missed ? " missed" : ""}`}>
                <div className="step-head">
                  <span className={`badge ${tone}`}>{label}</span> <b>{s.title}</b>
                  <span className="small muted"> · due {dmy(s.due)}</span>
                  {s.missed ? <span className="badge warn"> skipped</span> : null}
                </div>
                <div className="small muted">{s.help}</div>
                {s.state === "done" && s.doneAt ? <div className="small">Done {dmy(s.doneAt)}{s.doneBy ? ` by ${s.doneBy}` : ""}{s.note ? `: ${s.note}` : ""}</div> : null}
                <div className="btnrow" style={{ marginTop: 4 }}>
                  {s.state !== "done" && s.state !== "na" ? <Link className="btn secondary small" href={href(s.href)}>Open</Link> : null}
                  {canWrite && canMark(s, u.role) && s.state !== "done" && s.state !== "na" && s.state !== "waiting" ? (
                    <form action={markStepAction.bind(null, sel.year, sel.month, s.key)} className="btnrow" style={{ margin: 0 }}>
                      {s.key === "auditor" || s.how === "manual" ? <input type="text" name="note" placeholder={s.key === "auditor" ? "Sent to (name, email or portal)" : "Challan / reference (optional)"} style={{ width: 240 }} required={s.key === "auditor"} /> : null}
                      <button className="btn small">{s.key === "owner-signoff" ? "Sign off" : s.key === "auditor" ? "Mark submitted" : "Mark done"}</button>
                    </form>
                  ) : null}
                  {canWrite && canMark(s, u.role) && s.state === "done" ? (
                    <form action={unmarkStepAction.bind(null, sel.year, sel.month, s.key)} style={{ margin: 0 }}><button className="btn secondary small">Undo</button></form>
                  ) : null}
                  {s.ownerOnly && !isCompanyAdmin(u.role) && s.state !== "done" ? <span className="small muted">Only the Super Admin can sign off.</span> : null}
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      <MastersGuide list={await mastersFor(db, u.tenantId, u.features)} />

      <div className="card">
        <h3>The attendance file</h3>
        <p>One CSV per month for all sites. One row per worker per site with month totals: Site_Code, Wage_Month, Wage_Year, Employee_ID, Days_Worked, Weekly_Offs, Paid_Holidays, CL_Days, SL_Days, EL_Days, LOP_Days, Overtime_Hours, Daily_Muster_Codes, Remarks.</p>
        <p>The total of days cannot be more than the days in the month. The old 12-column file (Paid_Leave_Days without the CL/SL/EL split) is also accepted. You never type day codes: the muster roll is built from the totals, the site&apos;s weekly off day and the holiday calendar.</p>
        <p className="small">No payroll yet? <Link href="/quick">Quick Generate</Link> makes the registers straight from one 24-column sheet.</p>
      </div>
      <div className="card">
        <h3>How pay is calculated</h3>
        <ul className="small">
          <li>Paid days = worked + weekly offs + paid holidays + paid leave (capped at days in month). Monthly salary is reduced by paid days / wage basis (calendar days, 26 or 30).</li>
          <li>Overtime = (Basic + DA) / wage basis / 8 hours x 2 x OT hours.</li>
          <li>PF 12%: from September 2026, when Basic + DA is below Rs 25,000 the other monthly components except HRA are added, up to Rs 25,000. Overtime and bonus do not count. Earlier months: Basic + DA.</li>
          <li>ESI 0.75% / 3.25% when the monthly rate is within the ESI ceiling (Rs 25,000 for disabled workers); no employee share when the average daily wage is Rs 176 or less.</li>
          <li>PT from the state slab: Tamil Nadu in August and January, Kerala and Puducherry in September and March, on the income of the half-year, other states monthly. LWF in the state&apos;s LWF months.</li>
          <li>Bonus wages each month: Basic + DA earned, counted up to the higher of Rs 7,000 or the minimum wage (Payment of Bonus Act).</li>
          <li>TDS = yearly projection of the monthly salary on the chosen regime, with standard deduction, rebate and 4% cess, divided by 12.</li>
          <li>Advances and fines are recovered within the 50% total deduction limit; fines are limited to 3% of wages.</li>
        </ul>
      </div>
    </>
  );
}
