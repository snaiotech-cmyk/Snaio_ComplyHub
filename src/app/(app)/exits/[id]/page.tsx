import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { Badge, Flash, one, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { employees, exits, placements, sites } from "@/lib/db/schema";
import { dmy, inr } from "@/lib/format";
import { company } from "@/lib/services/outputs";
import { exitStatusAction } from "../actions";

export default async function ExitStatement({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^\d+$/.test(id)) notFound();
  const u = await requireUser("exits");
  const db = getDb();
  const [row] = await db.select({ x: exits, p: placements, e: employees, s: sites }).from(exits)
    .innerJoin(placements, eq(placements.id, exits.placementId)).innerJoin(employees, eq(employees.id, placements.employeeId)).innerJoin(sites, eq(sites.id, placements.siteId))
    .where(and(eq(exits.tenantId, u.tenantId), eq(exits.id, Number(id))));
  if (!row || (u.siteIds && !u.siteIds.includes(row.p.siteId))) notFound();
  const { x, p, e, s } = row;
  const c = await company(db, u.tenantId);
  const lines: [string, number, string][] = [
    ["Leave encashment", x.leaveEncashment, `${x.elBalance} EL days x Rs ${inr(x.monthlyBasicDa)} / 26`],
    ["Gratuity", x.gratuity, x.gratuity ? `15/26 x Rs ${inr(x.monthlyBasicDa)} x ${x.fullYears} years` : "Less than 5 years of service"],
    ["Bonus due (pro rata)", x.bonusDue, "8.33% of min(wage, Rs 7,000) per month this financial year, for wages up to Rs 21,000"],
    ["Less: advance / loan to recover", x.pendingAdvance ? -x.pendingAdvance : 0, ""],
    ["Less: notice pay recovery", x.noticeRecovery ? -x.noticeRecovery : 0, `${x.noticeDaysShort} days`],
  ];
  return (
    <div className="doc">
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="no-print btnrow" style={{ marginBottom: 12 }}>
        <PrintButton />
        <Link className="btn secondary" href={`/reports/print/service-certificate?exit=${x.id}`}>Service certificate (Form XV)</Link>
        <Link className="btn secondary" href="/exits">All exits</Link>
        {u.role !== "viewer" ? (
          <form action={exitStatusAction.bind(null, x.id)} className="btnrow" style={{ marginTop: 0 }}>
            <select name="status" defaultValue={x.status} style={{ width: 150 }}><option>Calculated</option><option>Approved</option><option>Paid</option></select>
            <button className="btn secondary small">Update status</button>
          </form>
        ) : null}
      </div>
      <h1>Full and Final Settlement</h1>
      <div className="meta">
        <div>{c?.companyName}</div><div>Status: <Badge>{x.status}</Badge></div>
        <div>Employee: <b>{e.name}</b> ({e.employeeCode})</div><div>Site: {s.siteName}</div>
        <div>Designation: {p.designation}</div><div>UAN {e.uan ?? "-"} · ESI {e.esiNo ?? "-"}</div>
        <div>Date of joining: {dmy(p.dateOfJoining)}</div><div>Last working date: {dmy(x.exitDate)} ({x.exitReason})</div>
        <div>Service: {x.serviceYears} years ({x.fullYears} completed for gratuity)</div><div>Last Basic + DA: Rs {inr(x.monthlyBasicDa)}</div>
      </div>
      <table>
        <thead><tr><th>Item</th><th>How</th><th>Amount (Rs)</th></tr></thead>
        <tbody>{lines.map(([k, v, how]) => <tr key={k}><td>{k}</td><td className="small">{how}</td><td className="num">{inr(v)}</td></tr>)}</tbody>
        <tfoot><tr><td colSpan={2}><b>Net settlement</b></td><td className="num"><b>{inr(x.netSettlement)}</b></td></tr></tfoot>
      </table>
      <p className="small">Salary for the last month is paid through the normal monthly payroll. {x.remarks}</p>
      <div className="sign"><span>Received the above amount in full and final settlement.<br /><br />Signature of employee</span><span>For {c?.companyName}<br /><br />Authorised signatory</span></div>
    </div>
  );
}
