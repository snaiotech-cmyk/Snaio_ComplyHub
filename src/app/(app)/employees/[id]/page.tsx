import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Flash, Kpi, one, PageHead, type SP } from "@/components/ui";
import { Icon } from "@/components/icons";
import { EmployeeFiles } from "@/components/employee-files";
import { LetterLinks } from "@/components/letter-links";
import { swatch } from "@/components/brand";
import { initials } from "@/components/user-foot";
import { hasFeature, requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { dmy, inr, monthLabel } from "@/lib/format";
import { employeeRecord, monthCalendar } from "@/lib/services/employee-record";
import { CtcField } from "@/components/ctc-breakup";
import { ctcTemplateList } from "@/lib/services/salary";
import { lettersAllowed } from "@/lib/leave-exit";
import { maternityEnd, maternityOverlap } from "@/lib/maternity";
import { localToday } from "@/lib/services/daily";
import { listFiles } from "@/lib/services/employee-files";
import { listTemplates } from "@/lib/services/letters";
import { saveSalaryAction } from "./actions";
import { JOINING_CHECKLIST } from "@/lib/services/joining";
import { OFFER_PARTS, offerTotal } from "@/lib/services/lifecycle";

export const metadata = { title: "Employee record" };

const TABS = [
  { key: "overview", label: "Overview", icon: "user" }, { key: "job", label: "Job and CTC", icon: "briefcase" }, { key: "attendance", label: "Attendance calendar", icon: "calendar" },
  { key: "leave", label: "Leave", icon: "leaf" }, { key: "history", label: "History", icon: "activity" }, { key: "documents", label: "Documents", icon: "file" },
];
const mask = (v: string | null | undefined) => (v ? `XXXX${String(v).slice(-4)}` : "—");
const CODE_CLASS: Record<string, string> = { P: "p", A: "a", WO: "wo", PH: "ph", HD: "hd", LOP: "a" };

export default async function EmployeeRecord({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const u = await requireUser("masters");
  const db = getDb();
  let r;
  try { r = await employeeRecord(db, u.tenantId, Number(id), u.siteIds); } catch { notFound(); }
  const tab = TABS.some((t) => t.key === one(sp.tab)) ? one(sp.tab) : "overview";
  const e = r.e;
  const p = r.current?.p;
  const ctc = p ? (p.wageType === "Daily" ? p.dailyRate * 26 : p.basic + p.da + p.hra + p.conveyance + p.special) : 0;
  const base = `/employees/${e.id}`;

  // attendance calendar month (?m=YYYY-MM), default this month
  const now = new Date();
  const ym = /^\d{4}-\d{2}$/.test(one(sp.m)) ? one(sp.m) : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const [y, m] = ym.split("-").map(Number);
  const cal = tab === "attendance" ? await monthCalendar(db, u.tenantId, e.id, y, m) : null;
  // uploads and letters come with the joining workflow (Professional and up)
  const hrDocs = tab === "documents" && hasFeature(u, "joining")
    ? await Promise.all([listFiles(db, u.tenantId, { kind: "employee", id: e.id }, u.siteIds), listTemplates(db, u.tenantId)]) : null;
  const ctcTemplates = tab === "job" ? await ctcTemplateList(db, u.tenantId) : [];
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;

  return (
    <>
      <PageHead title={e.name} sub={`${e.employeeCode}${r.current ? ` · ${r.current.p.designation} at ${r.current.site}` : ""}${r.department ? ` · ${r.department}` : ""}`}
        actions={<><Link className="btn secondary small" href={`/r/employees/${e.id}`}>Edit details</Link><Link className="btn secondary small" href="/r/employees">All employees</Link></>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="emp-head card">
        <span className="emp-avatar" style={{ background: swatch(e.name) }}>{initials(e.name)}</span>
        <div className="emp-head-text">
          <b>{e.salutation ? `${e.salutation} ` : ""}{e.name}</b>
          <span>{e.employeeCode} · {e.gender ?? ""}{e.dateOfBirth ? ` · born ${dmy(e.dateOfBirth)}` : ""}</span>
          <span className="emp-tags"><Badge tone={e.status === "Active" ? "ok" : "grey"}>{e.status}</Badge>{r.department ? <Badge tone="grey">{r.department}</Badge> : null}{r.current ? <Badge tone="grey">{r.current.siteCode}</Badge> : null}</span>
        </div>
        <div className="emp-head-kpis">
          <div><small>Monthly gross</small><b>Rs {inr(ctc, 0)}</b></div>
          <div><small>Joined</small><b>{p ? dmy(p.dateOfJoining) : "—"}</b></div>
          <div><small>UAN</small><b>{e.uan ?? "—"}</b></div>
        </div>
      </div>
      <nav className="seg">{TABS.map((t) => <Link key={t.key} href={`${base}?tab=${t.key}`} className={tab === t.key ? "on" : ""}><Icon name={t.icon} size={16} />{t.label}</Link>)}</nav>

      {tab === "overview" ? (
        <div className="grid g2">
          <div className="card"><h3>Personal</h3><dl className="kv">
            <dt>Father / spouse</dt><dd>{e.fatherSpouseName ?? "—"}</dd><dt>Gender</dt><dd>{e.gender ?? "—"}</dd><dt>Date of birth</dt><dd>{dmy(e.dateOfBirth)}</dd>
            <dt>Mobile</dt><dd>{e.contactNo ?? "—"}</dd><dt>Email</dt><dd>{e.email ?? "—"}</dd><dt>Address</dt><dd>{e.permanentAddress ?? e.localAddress ?? "—"}</dd>
          </dl></div>
          <div className="card"><h3>KYC, statutory and bank</h3><dl className="kv">
            <dt>Aadhaar</dt><dd>{mask(e.aadhaar)}</dd><dt>PAN</dt><dd>{e.pan ?? "—"}</dd><dt>UAN</dt><dd>{e.uan ?? "—"}</dd><dt>ESI number</dt><dd>{e.esiNo ?? "—"}</dd>
            <dt>Bank</dt><dd>{e.bankName ?? "—"}</dd><dt>Account</dt><dd>{mask(e.accountNumber)}</dd><dt>IFSC</dt><dd>{e.ifsc ?? "—"}</dd><dt>Tax regime</dt><dd>{e.taxRegime ?? "—"}</dd>
          </dl></div>
        </div>
      ) : null}

      {tab === "job" ? (
        <>
          {!hasFeature(u, "hr-modules") && hasFeature(u, "payroll") && u.licence.canWrite ? (
            <form className="card" action={saveSalaryAction.bind(null, e.id)}>
              <h3>Salary</h3>
              <div className="fields">
                <div className="field"><label>Designation *</label><input name="designation" defaultValue={p?.designation ?? ""} required /></div>
                <div className="field"><label>Date of joining *</label><input type="date" name="doj" defaultValue={p?.dateOfJoining ?? ""} required /></div>
                <div className="field"><label>Skill</label><select name="skill" defaultValue={p?.skill ?? "Unskilled"}>{["Unskilled", "Semi-Skilled", "Skilled", "Highly Skilled"].map((x) => <option key={x}>{x}</option>)}</select></div>
                <div className="field"><label htmlFor="sal_tpl">Salary template</label><select id="sal_tpl" name="salaryTemplateId" defaultValue={p?.salaryTemplateId ?? ""}><option value="">(none)</option>{ctcTemplates.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
                <div className="field"><label htmlFor="sal_ctc">CTC per month</label><CtcField id="sal_ctc" defaultValue={p?.ctcMonthly ? String(p.ctcMonthly) : ""} /><input type="hidden" name="siteId" value={p?.siteId ?? ""} /></div>
                {(["basic", "da", "hra", "conveyance", "special"] as const).map((k) => (
                  <div className="field" key={k}><label>{({ basic: "Basic", da: "DA", hra: "HRA", conveyance: "Conveyance", special: "Special allowance" })[k]} per month</label><input type="number" min={0} step="0.01" name={k} defaultValue={p ? p[k] : 0} /></div>
                ))}
              </div>
              <div className="btnrow"><button className="btn">Save salary</button></div>
            </form>
          ) : null}
          {p ? (
            <div className="grid g2">
              <div className="card"><h3>Current placement</h3><dl className="kv">
                <dt>Site</dt><dd>{r.current!.site} ({r.current!.siteCode}, {r.current!.state})</dd><dt>Designation</dt><dd>{p.designation}</dd><dt>Skill</dt><dd>{p.skill}</dd>
                <dt>Joined</dt><dd>{dmy(p.dateOfJoining)}</dd><dt>Wage type</dt><dd>{p.wageType}</dd><dt>Minimum wage check</dt><dd>{p.minWageCheck ?? "—"}</dd>
              </dl></div>
              <div className="card"><h3>CTC structure (per month)</h3>
                <table className="data"><tbody>
                  {p.wageType === "Daily" ? <tr><td>Daily rate</td><td className="num">Rs {inr(p.dailyRate)}</td></tr> : (
                    [["Basic", p.basic], ["DA", p.da], ["HRA", p.hra], ["Conveyance", p.conveyance], ["Special allowance", p.special]].filter(([, v]) => Number(v)).map(([k, v]) => <tr key={k as string}><td>{k}</td><td className="num">Rs {inr(v as number)}</td></tr>)
                  )}
                </tbody><tfoot><tr><td>Gross per month</td><td className="num">Rs {inr(ctc)}</td></tr><tr><td>Gross per year</td><td className="num">Rs {inr(ctc * 12, 0)}</td></tr></tfoot></table>
                <p className="small muted">Statutory deductions (PF, ESI, PT, LWF, TDS) are worked out in each month&apos;s payroll.</p>
              </div>
            </div>
          ) : <div className="card empty">No placement yet.</div>}
          <div className="card"><h3>All placements</h3>
            <table className="data"><thead><tr><th>Site</th><th>Designation</th><th>From</th><th>To</th><th className="num">Gross / month</th><th>Status</th></tr></thead>
              <tbody>{r.placements.map(({ p: x, site, siteCode }) => <tr key={x.id}><td>{site} ({siteCode})</td><td>{x.designation}</td><td>{dmy(x.dateOfJoining)}</td><td>{dmy(x.dateOfExit)}</td>
                <td className="num">{inr(x.wageType === "Daily" ? x.dailyRate * 26 : x.basic + x.da + x.hra + x.conveyance + x.special, 0)}</td><td><Badge>{x.status}</Badge></td></tr>)}</tbody></table>
          </div>
          <div className="card"><h3>Salary revisions</h3>
            {r.revisions.length ? <table className="data"><thead><tr><th>From</th><th className="num">New basic</th><th className="num">New DA</th><th>Reason</th></tr></thead>
              <tbody>{r.revisions.map((x) => <tr key={x.id}><td>{dmy(x.effectiveFrom)}</td><td className="num">{inr(x.newBasic)}</td><td className="num">{inr(x.newDa)}</td><td>{x.reason}</td></tr>)}</tbody></table>
              : <p className="small muted">No salary revisions.</p>}
          </div>
        </>
      ) : null}

      {tab === "attendance" && cal ? (() => {
        const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
        const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
        const byDay = new Map(cal.days.map((d) => [Number(d.day.slice(8, 10)), d]));
        const count = (codes: string[]) => cal.days.filter((d) => codes.includes(d.code)).length;
        const half = count(["HD"]);
        return (
          <>
            <div className="toolbar">
              <div className="chips"><Link className="chip" href={`${base}?tab=attendance&m=${prev}`}>‹ {monthLabel(Number(prev.slice(0, 4)), Number(prev.slice(5)), true)}</Link>
                <span className="chip on">{monthLabel(y, m)}</span>
                <Link className="chip" href={`${base}?tab=attendance&m=${next}`}>{monthLabel(Number(next.slice(0, 4)), Number(next.slice(5)), true)} ›</Link></div>
              <span className="small muted">{cal.source === "daily" ? "From daily attendance" : cal.source === "upload" ? "From the uploaded muster" : cal.source === "totals" ? "Entered as month totals, not day by day" : "No attendance for this month"}</span>
            </div>
            <div className="stats">
              <Kpi label="Present" value={cal.totals?.present ?? count(["P"]) + half / 2} tone={3} /><Kpi label="Loss of pay" value={cal.totals?.lop ?? count(["A", "LOP"]) + half / 2} tone={5} />
              <Kpi label="Leave" value={cal.totals?.leave ?? cal.days.filter((d) => !["P", "A", "LOP", "WO", "PH", "HD"].includes(d.code)).length} tone={4} /><Kpi label="Weekly off / holiday" value={cal.totals?.off ?? count(["WO", "PH"])} tone={2} />
            </div>
            <div className="card">
              <div className="cal">
                {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => <div key={d} className="cal-dow">{d}</div>)}
                {Array.from({ length: first }, (_, i) => <div key={`b${i}`} className="cal-day blank" />)}
                {Array.from({ length: days }, (_, i) => {
                  const d = byDay.get(i + 1);
                  return <div key={i} className={`cal-day ${d ? CODE_CLASS[d.code] ?? "lv" : "none"}`}><span>{i + 1}</span><b>{d?.code ?? ""}</b>{d?.ot ? <small>OT {d.ot}h</small> : null}</div>;
                })}
              </div>
              <p className="small muted" style={{ marginTop: 10 }}>P present · A absent (loss of pay) · HD half day · WO weekly off · PH holiday · CL / SL / EL and other codes are leave.</p>
            </div>
          </>
        );
      })() : null}

      {tab === "leave" && (e.gender === "Female" || r.maternity.length) ? (
        <div className="card"><h3>Maternity benefit</h3>
          {r.maternity.length ? (
            <table className="data"><thead><tr><th>Event</th><th>Leave</th><th className="num">Days</th><th className="num">Taken</th><th className="num">Left</th><th>Paid by</th><th></th></tr></thead>
              <tbody>{r.maternity.map((x) => {
                const from = x.leaveFrom ?? "", days = maternityOverlap(x, from, maternityEnd(x) ?? from), taken = from ? maternityOverlap(x, from, localToday()) : 0;
                return <tr key={x.id}><td>{x.eventType}{x.eventDate ? ` on ${dmy(x.eventDate)}` : ""}</td><td>{dmy(x.leaveFrom)} to {dmy(maternityEnd(x))}</td><td className="num">{days}</td><td className="num">{taken}</td><td className="num"><b>{days - taken}</b></td>
                  <td>{x.paidBy === "Automatic" ? "ESI if covered, else the company" : x.paidBy}</td><td><Link href={`/r/maternity/${x.id}`}>Open</Link></td></tr>;
              })}</tbody></table>
          ) : <p className="small muted">No maternity leave recorded.</p>}
          {r.matPay.length ? <p className="small">In payroll: {r.matPay.map((x) => `${monthLabel(x.y, x.m, true)} ${x.days} days, ${x.pay ? `Rs ${inr(x.pay, 0)} from the company` : "paid by ESI"}`).join("; ")}.</p> : null}
          <div className="btnrow"><Link className="btn secondary small" href="/r/maternity/new">Record maternity leave</Link></div>
        </div>
      ) : null}
      {tab === "leave" ? (
        <div className="grid g2">
          <div className="card"><h3>Leave balances</h3>
            {r.balances.length ? <table className="data"><thead><tr><th>Year</th><th>Type</th><th className="num">Opening</th><th className="num">Earned</th><th className="num">Taken</th><th className="num">Left</th></tr></thead>
              <tbody>{r.balances.map((b) => <tr key={b.id}><td>{b.year}</td><td>{b.leaveType}</td><td className="num">{b.opening}</td><td className="num">{b.accrued}</td><td className="num">{b.taken}</td><td className="num"><b>{b.closing}</b></td></tr>)}</tbody></table>
              : <p className="small muted">No leave balances yet.</p>}
            <div className="btnrow"><Link className="btn secondary small" href="/r/leave-balances">Adjust balances</Link><Link className="btn secondary small" href={`/leave?employee=${e.id}`}>Enter leave</Link></div>
          </div>
          <div className="card"><h3>Leave requests</h3>
            {r.leaveRequests.length ? <table className="data"><thead><tr><th>Type</th><th>From</th><th>To</th><th className="num">Days</th><th>Status</th></tr></thead>
              <tbody>{r.leaveRequests.map((l) => <tr key={l.id}><td>{l.leaveType}</td><td>{dmy(l.fromDate)}</td><td>{dmy(l.toDate)}</td><td className="num">{l.days}</td><td><Badge>{l.status}</Badge></td></tr>)}</tbody></table>
              : <p className="small muted">No leave requests.</p>}
          </div>
        </div>
      ) : null}

      {tab === "history" ? (
        <div className="card"><h3>Employee lifecycle</h3>
          <ol className="timeline">
            {r.candidate ? <li><b>Recruited</b> · {r.candidate.source ? `source ${r.candidate.source}, ` : ""}offered Rs {inr(offerTotal(r.candidate.offer), 0)} a month{r.candidate.offerAcceptedAt ? `, accepted ${dmy(r.candidate.offerAcceptedAt.toISOString().slice(0, 10))}` : ""}<div className="small muted">{OFFER_PARTS.filter((x) => r.candidate!.offer[x.key]).map((x) => `${x.label} ${inr(r.candidate!.offer[x.key], 0)}`).join(" · ")}</div></li> : null}
            {r.candidate ? <li><b>Onboarded</b> · policies {r.candidate.policiesAcceptedAt ? "accepted" : "not recorded"}, NDA {r.candidate.ndaAcceptedAt ? "signed" : "not recorded"}</li> : null}
            {[...r.placements].reverse().map(({ p: x, site }) => <li key={`p${x.id}`}><b>{dmy(x.dateOfJoining)}</b> · joined {site} as {x.designation}{x.dateOfExit ? `, until ${dmy(x.dateOfExit)}` : ""}</li>)}
            {r.revisions.map((x) => <li key={`r${x.id}`}><b>{dmy(x.effectiveFrom)}</b> · salary revised: {x.reason}</li>)}
            {r.transfers.map((x) => <li key={`t${x.id}`}><b>{dmy(x.effectiveDate)}</b> · transfer {x.status.toLowerCase()}: {x.reason}</li>)}
            {r.exits.map((x) => <li key={`x${x.id}`}><b>{dmy(x.exitDate)}</b> · exit{["Initiated", "Approved"].includes(x.status) ? ` ${x.status.toLowerCase()}` : ""} ({x.exitReason}), net settlement Rs {inr(x.netSettlement, 0)} · <Link href={`/exits/${x.id}`}>F&amp;F</Link></li>)}
          </ol>
        </div>
      ) : null}

      {tab === "documents" ? (
        <>
        {hrDocs ? <EmployeeFiles owner={{ kind: "employee", id: e.id }} files={hrDocs[0]} canWrite={u.licence.canWrite} /> : null}
        {hrDocs ? <div className="card"><h3>Letters</h3><LetterLinks templates={hrDocs[1].filter((t) => t.kind !== "experience" || r.exits.some(lettersAllowed))} who={`employee=${e.id}`} /></div> : null}
        <div className="card"><h3>Joining documents</h3>
          {r.joining ? (
            <>
              <ul className="checklist">{JOINING_CHECKLIST.map((x) => <li key={x.key} className={r.joining!.checklist?.[x.key] ? "ok" : ""}>{r.joining!.checklist?.[x.key] ? "✓" : "○"} {x.label}</li>)}</ul>
              <div className="btnrow"><Link className="btn secondary small" href={`/joining/${r.joining.id}`}>Open the joining file (letters and forms)</Link></div>
            </>
          ) : <p className="small muted">No joining file for this employee.</p>}
          <h3 style={{ marginTop: 14 }}>Documents for this employee</h3>
          <table className="data"><tbody>
            <tr><td>Employment card <span className="small muted">Form XIV</span></td>
              <td className="nowrap small"><Link href={`/reports/print/employment-card?employee=${e.id}`}>View</Link> · <a href={`/api/docs/employment-card?employee=${e.id}&format=pdf`}>PDF</a> · <a href={`/api/docs/employment-card?employee=${e.id}&format=xlsx`}>Excel</a></td></tr>
          </tbody></table>
        </div>
        </>
      ) : null}
    </>
  );
}
