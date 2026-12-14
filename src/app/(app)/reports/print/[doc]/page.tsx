import Link from "next/link";
import { and, eq, gte, inArray, lte, or, isNull } from "drizzle-orm";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { one, type SP } from "@/components/ui";
import { buildMuster, daysInMonth } from "@/lib/attendance";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { advanceRecoveries, advances, clients, employees, exits, holidays, placements, sites } from "@/lib/db/schema";
import { DOCS } from "@/lib/docs";
import { dmy, inr, monthLabel } from "@/lib/format";
import { WEEKDAYS } from "@/lib/seeds";
import { company, duesSummary, payrollRows } from "@/lib/services/outputs";
import { monthEnd, monthStart } from "@/lib/services/rules";
import { selectedPeriods } from "@/lib/services/selection";

type Rows = Awaited<ReturnType<typeof payrollRows>>;
type Company = Awaited<ReturnType<typeof company>>;

function Header({ title, form, c, site, period }: { title: string; form: string; c: Company; site?: { siteName: string; siteAddress: string | null; stateName: string; siteLicenceNo: string | null }; period?: string }) {
  return (
    <>
      <div className="formno">{form}</div>
      <h1>{title}</h1>
      <div className="meta">
        <div>Name and address of contractor: <b>{c?.companyName}</b>, {c?.companyAddress}</div>
        <div>Licence no: {c?.contractorLicenceNo}{site?.siteLicenceNo ? ` / ${site.siteLicenceNo}` : ""}</div>
        {site ? <div>Nature and location of work: {site.siteName}, {site.siteAddress ?? ""} ({site.stateName})</div> : null}
        {period ? <div>Wage period: {period}</div> : null}
        <div>PF code: {c?.pfCode} · ESI code: {c?.esiCode}</div>
      </div>
    </>
  );
}

function Sign({ c }: { c: Company }) {
  return <div className="sign"><span>Date: ____________</span><span>Signature of contractor / authorised signatory<br />{c?.authorisedSignatory} {c?.signatoryDesignation ? `(${c.signatoryDesignation})` : ""}</span></div>;
}

/** Splits payroll rows into one block per site-month. */
function bySiteMonth(rows: Rows) {
  const m = new Map<number, Rows>();
  for (const r of rows) {
    if (!m.has(r.per.id)) m.set(r.per.id, []);
    m.get(r.per.id)!.push(r);
  }
  return [...m.values()];
}

export default async function PrintDoc({ params, searchParams }: { params: Promise<{ doc: string }>; searchParams: SP }) {
  const { doc } = await params;
  const sp = await searchParams;
  const u = await requireUser();
  const db = getDb();
  const c = await company(db, u.tenantId);
  const meta = DOCS.find((d) => d.key === doc);
  const periodsQs = one(sp.periods);
  const sel = await selectedPeriods(db, u.tenantId, periodsQs);
  const ids = sel.map((x) => x.p.id);
  const rows = await payrollRows(db, u.tenantId, ids);
  const back = <div className="no-print btnrow" style={{ marginBottom: 12 }}><PrintButton /><Link className="btn secondary" href={`/reports?periods=${periodsQs}`}>Back</Link></div>;

  // ------------------------------------------------ single-worker documents
  if (doc === "employment-card") {
    const empId = Number(one(sp.employee));
    const pls = await db.select({ p: placements, e: employees, s: sites, cl: clients }).from(placements)
      .innerJoin(employees, eq(employees.id, placements.employeeId)).innerJoin(sites, eq(sites.id, placements.siteId)).innerJoin(clients, eq(clients.id, sites.clientId))
      .where(and(eq(placements.tenantId, u.tenantId), eq(placements.employeeId, empId)));
    if (!pls.length) notFound();
    return (
      <div className="doc">
        <div className="no-print btnrow" style={{ marginBottom: 12 }}><PrintButton /></div>
        {pls.map(({ p, e, s, cl }) => (
          <div key={p.id} className="slip">
            <div className="formno">FORM XIV</div><h1>Employment Card</h1>
            <table><tbody>
              <tr><td>Name and address of contractor</td><td>{c?.companyName}, {c?.companyAddress}</td></tr>
              <tr><td>Name and address of principal employer</td><td>{cl.clientName}, {cl.clientAddress}</td></tr>
              <tr><td>Nature and location of work</td><td>{s.natureOfWork ?? p.designation}, {s.siteName}, {s.location}</td></tr>
              <tr><td>Name of workman</td><td>{e.name}</td></tr><tr><td>Employee ID</td><td>{e.employeeCode}</td></tr>
              <tr><td>Wage rate (with particulars of unit in case of piece work)</td><td>{p.wageType === "Daily" ? `Rs ${inr(p.dailyRate)} per day` : `Rs ${inr(p.basic + p.da + p.hra + p.conveyance + p.special)} per month (Basic ${inr(p.basic)}, DA ${inr(p.da)})`}</td></tr>
              <tr><td>Wage period</td><td>Monthly</td></tr><tr><td>Tenure of employment</td><td>From {dmy(p.dateOfJoining)}{p.dateOfExit ? ` to ${dmy(p.dateOfExit)}` : ""}</td></tr>
              <tr><td>Remarks</td><td>{p.designation} ({p.skill})</td></tr>
            </tbody></table>
            <Sign c={c} />
          </div>
        ))}
      </div>
    );
  }
  if (doc === "service-certificate") {
    const exitId = Number(one(sp.exit));
    const [x] = await db.select({ x: exits, p: placements, e: employees, s: sites, cl: clients }).from(exits)
      .innerJoin(placements, eq(placements.id, exits.placementId)).innerJoin(employees, eq(employees.id, placements.employeeId))
      .innerJoin(sites, eq(sites.id, placements.siteId)).innerJoin(clients, eq(clients.id, sites.clientId))
      .where(and(eq(exits.tenantId, u.tenantId), eq(exits.id, exitId)));
    if (!x) notFound();
    return (
      <div className="doc">
        <div className="no-print btnrow" style={{ marginBottom: 12 }}><PrintButton /></div>
        <div className="formno">FORM XV</div><h1>Service Certificate</h1>
        <div className="meta">
          <div>Name and address of contractor: {c?.companyName}, {c?.companyAddress}</div>
          <div>Name and address of principal employer: {x.cl.clientName}, {x.cl.clientAddress}</div>
          <div>Nature and location of work: {x.s.siteName}, {x.s.location}</div>
          <div>Name of workman: <b>{x.e.name}</b> ({x.e.employeeCode}) · Father/spouse: {x.e.fatherSpouseName}</div>
          <div>Date of birth: {dmy(x.e.dateOfBirth)} · Identification marks: ________</div>
          <div>Permanent address: {x.e.permanentAddress}</div>
        </div>
        <table><thead><tr><th>S.No</th><th>From</th><th>To</th><th>Nature of work done</th><th>Rate of wages</th><th>Remarks</th></tr></thead>
          <tbody><tr><td>1</td><td>{dmy(x.p.dateOfJoining)}</td><td>{dmy(x.x.exitDate)}</td><td>{x.p.designation}</td>
            <td>{x.p.wageType === "Daily" ? `Rs ${inr(x.p.dailyRate)}/day` : `Rs ${inr(x.p.basic + x.p.da)}/month (Basic + DA)`}</td><td>{x.x.exitReason}</td></tr></tbody></table>
        <Sign c={c} />
      </div>
    );
  }

  if (!meta) notFound();
  if (!sel.length) return <div className="card">{back}Choose months on the Registers and files page first.</div>;

  // ------------------------------------------------ period registers
  if (doc === "wage-register") {
    return (
      <div className="doc">{back}
        {bySiteMonth(rows).map((block) => {
          const { s, per } = block[0];
          const t = duesSummary(block);
          return (
            <div key={per.id} className="page-break">
              <Header title="Register of Wages" form="FORM XXVII (Tamil Nadu CLRA Rules) / FORM XVII (Central Rules)" c={c} site={s} period={monthLabel(per.year, per.month)} />
              <table>
                <thead><tr><th>S.No</th><th>Emp ID</th><th>Name</th><th>Designation</th><th>Days worked</th><th>Paid days</th><th>Basic</th><th>DA</th><th>HRA</th><th>Other allow.</th><th>OT wages</th><th>Gross</th>
                  <th>PF</th><th>ESI</th><th>PT</th><th>LWF</th><th>TDS</th><th>Adv/fine</th><th>Other ded.</th><th>Total ded.</th><th>Net paid</th><th>Signature / bank ref</th></tr></thead>
                <tbody>{block.map(({ r, e, p, a }, i) => (
                  <tr key={r.id}><td>{i + 1}</td><td>{e.employeeCode}</td><td>{e.name}</td><td>{p.designation}</td><td className="num">{a?.worked ?? ""}</td><td className="num">{r.paidDays}</td>
                    <td className="num">{inr(r.basic)}</td><td className="num">{inr(r.da)}</td><td className="num">{inr(r.hra)}</td><td className="num">{inr(r.conveyance + r.special + r.otherEarnings)}</td>
                    <td className="num">{inr(r.otWages)}</td><td className="num">{inr(r.gross)}</td><td className="num">{inr(r.epfEmployee, 0)}</td><td className="num">{inr(r.esiEmployee, 0)}</td>
                    <td className="num">{inr(r.pt, 0)}</td><td className="num">{inr(r.lwfEmployee, 0)}</td><td className="num">{inr(r.tds, 0)}</td><td className="num">{inr(r.advanceDeduction + r.fineDeduction)}</td>
                    <td className="num">{inr(r.otherDeductions)}</td><td className="num">{inr(r.totalDeductions)}</td><td className="num"><b>{inr(r.netPay)}</b></td><td>{r.paymentRef ?? ""}</td></tr>
                ))}</tbody>
                <tfoot><tr><td colSpan={11}>Total</td><td className="num">{inr(t.gross)}</td><td colSpan={8}></td><td className="num">{inr(t.net)}</td><td></td></tr></tfoot>
              </table>
              <Sign c={c} />
            </div>
          );
        })}
      </div>
    );
  }

  if (doc === "wage-slips") {
    return (
      <div className="doc">{back}
        {rows.map(({ r, e, p, s, per, a }) => (
          <div key={r.id} className="slip">
            <div className="formno">FORM XXVIII / FORM XIX · Wage Slip</div>
            <div className="meta">
              <div><b>{c?.companyName}</b></div><div>Wage period: <b>{monthLabel(per.year, per.month)}</b></div>
              <div>Name: <b>{e.name}</b> ({e.employeeCode})</div><div>Designation: {p.designation}</div>
              <div>Site: {s.siteName}, {s.stateName}</div><div>UAN: {e.uan ?? "-"} · ESI: {e.esiNo ?? "-"}</div>
              <div>Days worked: {a?.worked ?? "-"} · Paid days: {r.paidDays} · LOP: {a?.lop ?? 0}</div><div>Bank: {e.bankName ?? "-"} {e.accountNumber ? `xxxx${e.accountNumber.slice(-4)}` : ""}</div>
            </div>
            <table><thead><tr><th>Earnings</th><th>Rs</th><th>Deductions</th><th>Rs</th></tr></thead>
              <tbody>
                <tr><td>Basic</td><td className="num">{inr(r.basic)}</td><td>Provident fund</td><td className="num">{inr(r.epfEmployee)}</td></tr>
                <tr><td>DA</td><td className="num">{inr(r.da)}</td><td>ESI</td><td className="num">{inr(r.esiEmployee)}</td></tr>
                <tr><td>HRA</td><td className="num">{inr(r.hra)}</td><td>Professional tax</td><td className="num">{inr(r.pt)}</td></tr>
                <tr><td>Conveyance</td><td className="num">{inr(r.conveyance)}</td><td>LWF</td><td className="num">{inr(r.lwfEmployee)}</td></tr>
                <tr><td>Special allowance</td><td className="num">{inr(r.special)}</td><td>TDS</td><td className="num">{inr(r.tds)}</td></tr>
                <tr><td>Overtime ({r.otHours} hrs)</td><td className="num">{inr(r.otWages)}</td><td>Advance / fine</td><td className="num">{inr(r.advanceDeduction + r.fineDeduction)}</td></tr>
                <tr><td>Other earnings</td><td className="num">{inr(r.otherEarnings)}</td><td>Other deductions</td><td className="num">{inr(r.otherDeductions)}</td></tr>
                <tr><td><b>Gross</b></td><td className="num"><b>{inr(r.gross)}</b></td><td><b>Total deductions</b></td><td className="num"><b>{inr(r.totalDeductions)}</b></td></tr>
                <tr><td colSpan={2}>{r.componentBreakup ? <span className="small">Components: {r.componentBreakup}</span> : null}</td><td><b>Net pay</b></td><td className="num"><b>{inr(r.netPay)}</b></td></tr>
              </tbody></table>
          </div>
        ))}
      </div>
    );
  }

  if (doc === "muster-roll") {
    const hol = await db.select().from(holidays).where(eq(holidays.tenantId, u.tenantId));
    return (
      <div className="doc">{back}
        {bySiteMonth(rows).map((block) => {
          const { s, per } = block[0];
          const days = daysInMonth(per.year, per.month);
          const hdays = hol.filter((h) => (h.stateName === "All States" || h.stateName === s.stateName) && h.holidayDate >= monthStart(per.year, per.month) && h.holidayDate <= monthEnd(per.year, per.month)).map((h) => Number(h.holidayDate.slice(8, 10)));
          const off = Math.max(0, WEEKDAYS.indexOf(s.weeklyOffDay as (typeof WEEKDAYS)[number]));
          return (
            <div key={per.id} className="page-break">
              <Header title="Muster Roll" form="FORM XVI" c={c} site={s} period={monthLabel(per.year, per.month)} />
              <table>
                <thead><tr><th>Emp ID</th><th>Name</th><th>Sex</th>{Array.from({ length: days }, (_, i) => <th key={i}>{i + 1}</th>)}<th>Paid days</th><th>Remarks</th></tr></thead>
                <tbody>{block.map(({ r, e, p, a }) => {
                  const ms = monthStart(per.year, per.month), me = monthEnd(per.year, per.month);
                  const codes = a ? buildMuster({
                    year: per.year, month: per.month, weeklyOffDay: off, holidays: hdays, worked: a.worked, weeklyOffs: a.weeklyOffs, paidHolidays: a.holidays,
                    cl: a.cl, sl: a.sl, el: a.el, paidLeave: a.paidLeave, lop: a.lop, explicit: a.musterCodes ?? undefined,
                    joinDay: p.dateOfJoining > ms ? Number(p.dateOfJoining.slice(8, 10)) : undefined,
                    exitDay: p.dateOfExit && p.dateOfExit < me ? Number(p.dateOfExit.slice(8, 10)) : undefined,
                  }) : [];
                  return <tr key={r.id}><td>{e.employeeCode}</td><td className="nowrap">{e.name}</td><td>{e.gender?.[0] ?? ""}</td>{codes.map((x, i) => <td key={i} style={{ textAlign: "center" }}>{x}</td>)}<td className="num">{r.paidDays}</td><td>{a?.remarks ?? ""}</td></tr>;
                })}</tbody>
              </table>
              <p className="small">P present · WO weekly off · PH paid holiday · CL/SL/EL leave · L paid leave · A absent (loss of pay) · - not employed</p>
              <Sign c={c} />
            </div>
          );
        })}
      </div>
    );
  }

  if (doc === "employment-register") {
    const siteIds = [...new Set(sel.map((x) => x.s.id))];
    const maxEnd = sel.reduce((m, x) => (monthEnd(x.p.year, x.p.month) > m ? monthEnd(x.p.year, x.p.month) : m), "0000");
    const minStart = sel.reduce((m, x) => (monthStart(x.p.year, x.p.month) < m ? monthStart(x.p.year, x.p.month) : m), "9999");
    const pls = await db.select({ p: placements, e: employees, s: sites }).from(placements)
      .innerJoin(employees, eq(employees.id, placements.employeeId)).innerJoin(sites, eq(sites.id, placements.siteId))
      .where(and(eq(placements.tenantId, u.tenantId), inArray(placements.siteId, siteIds), lte(placements.dateOfJoining, maxEnd), or(isNull(placements.dateOfExit), gte(placements.dateOfExit, minStart))))
      .orderBy(sites.siteCode, employees.employeeCode);
    return (
      <div className="doc">{back}
        {siteIds.map((sid) => {
          const list = pls.filter((x) => x.s.id === sid);
          const site = list[0]?.s ?? sel.find((x) => x.s.id === sid)!.s;
          return (
            <div key={sid} className="page-break">
              <Header title="Register of Workmen Employed by Contractor" form="FORM XXVI (Tamil Nadu CLRA Rules) / FORM XIII (Central Rules)" c={c} site={site} />
              <table>
                <thead><tr><th>S.No</th><th>Name and surname</th><th>Age and sex</th><th>Father&apos;s / husband&apos;s name</th><th>Nature of employment / designation</th><th>Permanent home address</th><th>Local address</th><th>Date of commencement</th><th>Date of termination</th><th>Reasons</th><th>UAN / ESI</th></tr></thead>
                <tbody>{list.map(({ p, e }, i) => {
                  const age = e.dateOfBirth ? Math.floor((Date.now() - Date.parse(e.dateOfBirth)) / 31557600000) : "";
                  return <tr key={p.id}><td>{i + 1}</td><td>{e.name} ({e.employeeCode})</td><td>{age} / {e.gender?.[0] ?? ""}</td><td>{e.fatherSpouseName}</td><td>{p.designation}</td><td>{e.permanentAddress}</td><td>{e.localAddress}</td><td>{dmy(p.dateOfJoining)}</td><td>{dmy(p.dateOfExit)}</td><td></td><td className="small">{e.uan} / {e.esiNo}</td></tr>;
                })}</tbody>
              </table>
              <Sign c={c} />
            </div>
          );
        })}
      </div>
    );
  }

  if (doc === "deductions-register") {
    const rec = ids.length ? await db.select({ r: advanceRecoveries, a: advances, e: employees, s: sites }).from(advanceRecoveries)
      .innerJoin(advances, eq(advances.id, advanceRecoveries.advanceId)).innerJoin(placements, eq(placements.id, advances.placementId))
      .innerJoin(employees, eq(employees.id, placements.employeeId)).innerJoin(sites, eq(sites.id, placements.siteId))
      .where(and(eq(advanceRecoveries.tenantId, u.tenantId), inArray(advanceRecoveries.periodId, ids))) : [];
    const other = rows.filter((x) => x.r.otherDeductions > 0);
    return (
      <div className="doc">{back}
        <Header title="Register of Deductions for Damage or Loss, Fines and Advances" form="FORM XXIX (Tamil Nadu CLRA Rules) / FORMS XX, XXI, XXII (Central Rules)" c={c} period={sel.map((x) => `${monthLabel(x.p.year, x.p.month, true)} ${x.s.siteCode}`).join(", ")} />
        <table>
          <thead><tr><th>S.No</th><th>Name</th><th>Site</th><th>Type</th><th>Date</th><th>Particulars</th><th>Show cause given</th><th>Total amount</th><th>Recovered this month</th><th>Balance</th></tr></thead>
          <tbody>
            {rec.map(({ r, a, e, s }, i) => <tr key={r.id}><td>{i + 1}</td><td>{e.name} ({e.employeeCode})</td><td>{s.siteCode}</td><td>{a.kind}</td><td>{dmy(a.entryDate)}</td><td>{a.reason}</td><td>{a.kind === "Fine" || a.kind === "Damage" ? (a.showCauseGiven ? "Yes" : "No") : "-"}</td><td className="num">{inr(a.totalAmount)}</td><td className="num">{inr(r.amount)}</td><td className="num">{inr(a.balance)}</td></tr>)}
            {other.map(({ r, e, s }, i) => <tr key={`o${r.id}`}><td>{rec.length + i + 1}</td><td>{e.name} ({e.employeeCode})</td><td>{s.siteCode}</td><td>Other deduction</td><td></td><td>{r.componentBreakup}</td><td>-</td><td className="num">{inr(r.otherDeductions)}</td><td className="num">{inr(r.otherDeductions)}</td><td className="num">0.00</td></tr>)}
            {rec.length + other.length === 0 ? <tr><td colSpan={10}>NIL</td></tr> : null}
          </tbody>
        </table>
        <Sign c={c} />
      </div>
    );
  }

  if (doc === "overtime-register") {
    const ot = rows.filter((x) => x.r.otHours > 0);
    return (
      <div className="doc">{back}
        <Header title="Register of Overtime" form="FORM XXIII" c={c} period={sel.map((x) => `${monthLabel(x.p.year, x.p.month, true)} ${x.s.siteCode}`).join(", ")} />
        <table>
          <thead><tr><th>S.No</th><th>Name</th><th>Site</th><th>Designation</th><th>Month</th><th>Total OT hours</th><th>Normal rate</th><th>OT rate</th><th>OT earnings</th><th>Date paid</th></tr></thead>
          <tbody>
            {ot.map(({ r, e, s, p, per }, i) => <tr key={r.id}><td>{i + 1}</td><td>{e.name} ({e.employeeCode})</td><td>{s.siteCode}</td><td>{p.designation}</td><td>{monthLabel(per.year, per.month, true)}</td><td className="num">{r.otHours}</td><td className="num">{r.otHours ? inr(r.otWages / r.otHours / 2) : ""}</td><td className="num">{r.otHours ? inr(r.otWages / r.otHours) : ""}</td><td className="num">{inr(r.otWages)}</td><td>{dmy(r.paymentDate)}</td></tr>)}
            {ot.length === 0 ? <tr><td colSpan={10}>NIL</td></tr> : null}
          </tbody>
        </table>
        <Sign c={c} />
      </div>
    );
  }

  if (doc === "statutory-dues" || doc === "clm-pack") {
    const blocks = bySiteMonth(rows);
    const total = duesSummary(rows);
    return (
      <div className="doc">{back}
        <h1>{doc === "clm-pack" ? "Client audit pack: compliance summary" : "Statutory dues summary"}</h1>
        <p className="small">{c?.companyName} · PF {c?.pfCode} · ESI {c?.esiCode}. PF and ESI are due by the 15th of the next month, TDS by the 7th, LWF and PT as per state rules.</p>
        <table>
          <thead><tr><th>Month</th><th>Site</th><th>State</th><th>Client</th><th>Workers</th><th>Gross</th><th>PF (EE+ER)</th><th>ESI (EE+ER)</th><th>PT</th><th>LWF (EE+ER)</th><th>TDS</th><th>Net pay</th>{doc === "clm-pack" ? <><th>Status</th><th>Missing UAN</th><th>Missing ESI</th><th>Below min wage</th></> : null}</tr></thead>
          <tbody>{blocks.map((b) => {
            const t = duesSummary(b);
            const { per, s, c: cl } = b[0];
            return (
              <tr key={per.id}><td>{monthLabel(per.year, per.month, true)}</td><td>{s.siteName}</td><td>{s.stateName}</td><td>{cl.clientName}</td><td className="num">{b.length}</td><td className="num">{inr(t.gross)}</td>
                <td className="num">{inr(t.pf)}</td><td className="num">{inr(t.esi)}</td><td className="num">{inr(t.pt)}</td><td className="num">{inr(t.lwf)}</td><td className="num">{inr(t.tds)}</td><td className="num">{inr(t.net)}</td>
                {doc === "clm-pack" ? <><td>{per.status}</td><td className="num">{b.filter((x) => x.r.epfEmployee > 0 && !x.e.uan).length}</td><td className="num">{b.filter((x) => x.r.esiWages > 0 && !x.e.esiNo).length}</td><td className="num">{b.filter((x) => x.p.minWageCheck?.startsWith("BELOW")).length}</td></> : null}
              </tr>
            );
          })}</tbody>
          <tfoot><tr><td colSpan={4}>Total</td><td className="num">{rows.length}</td><td className="num">{inr(total.gross)}</td><td className="num">{inr(total.pf)}</td><td className="num">{inr(total.esi)}</td><td className="num">{inr(total.pt)}</td><td className="num">{inr(total.lwf)}</td><td className="num">{inr(total.tds)}</td><td className="num">{inr(total.net)}</td>{doc === "clm-pack" ? <td colSpan={4}></td> : null}</tr></tfoot>
        </table>
        <Sign c={c} />
      </div>
    );
  }
  notFound();
}
