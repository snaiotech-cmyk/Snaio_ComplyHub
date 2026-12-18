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
import { Icon } from "@/components/icons";
import { lettersAllowed } from "@/lib/leave-exit";
import { hasFeature } from "@/lib/auth";
import { listTemplates } from "@/lib/services/letters";
import { exitStepAction } from "../actions";

const STEPS = [["Initiated", "Started"], ["Approved", "Approved"], ["Exited", "Marked as exited"], ["Paid", "Settlement paid"]] as const;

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
  const at = STEPS.findIndex(([k]) => k === x.status);
  const on = (d: Date | null, by: string | null) => [d ? dmy(d.toISOString().slice(0, 10)) : "", by].filter(Boolean).join(", ");
  const done = [on(x.createdAt, x.initiatedBy), on(x.approvedAt, x.approvedBy), on(x.exitedAt, x.exitedBy), ""];
  const letters = lettersAllowed(x) && hasFeature(u, "joining") ? (await listTemplates(db, u.tenantId)).filter((l) => l.kind === "experience") : [];
  const lines: [string, number, string][] = [
    ["Leave encashment", x.leaveEncashment, `${x.elBalance} EL days x Rs ${inr(x.monthlyBasicDa)} / 26`],
    ["Gratuity", x.gratuity, x.gratuity ? `15/26 x Rs ${inr(x.monthlyBasicDa)} x ${x.fullYears} years` : "Less than 5 years of service"],
    ["Bonus due (pro rata)", x.bonusDue, "On min(wage, Rs 7,000) per month this financial year, for wages up to Rs 21,000"],
    ["Less: advance / loan to recover", x.pendingAdvance ? -x.pendingAdvance : 0, ""],
    ["Less: notice pay recovery", x.noticeRecovery ? -x.noticeRecovery : 0, `${x.noticeDaysShort} days`],
  ];
  return (
    <div className="doc">
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="no-print btnrow" style={{ marginBottom: 12 }}>
        <PrintButton />
        <Link className="btn secondary" href="/exits">All exits</Link>
      </div>
      <div className="card no-print">
        <div className="flow-steps">
          {STEPS.map(([key, label], i) => (
            <div key={key} className={`flow-step${i === at + 1 ? " on" : ""}`} style={i <= at ? { opacity: 0.6 } : undefined}>
              <span className="flow-num">{i <= at ? <Icon name="check" size={15} /> : i + 1}</span><span><b>{label}</b><small>{done[i] || (i === at + 1 ? "next" : "")}</small></span>
            </div>
          ))}
        </div>
        {u.licence.canWrite && x.status !== "Paid" ? (
          <div className="btnrow">
            {x.status === "Initiated" ? <form action={exitStepAction.bind(null, x.id, "approve")}><button className="btn">Approve the exit</button></form> : null}
            {x.status === "Approved" ? <form action={exitStepAction.bind(null, x.id, "complete")}><button className="btn">Mark as exited</button></form> : null}
            {x.status === "Exited" ? <form action={exitStepAction.bind(null, x.id, "paid")}><button className="btn">Settlement paid</button></form> : null}
            {x.status === "Initiated" || x.status === "Approved" ? <form action={exitStepAction.bind(null, x.id, "cancel")}><button className="btn danger small">Cancel this exit</button></form> : null}
          </div>
        ) : null}
        {lettersAllowed(x) ? (
          <div className="btnrow">
            <Link className="btn secondary" href={`/reports/print/service-certificate?exit=${x.id}`}>Service certificate (Form XV)</Link>
            {letters.map((l) => <Link key={l.id} className="btn secondary" target="_blank" href={`/hr/letter/${l.id}?employee=${e.id}`}>{l.name}</Link>)}
          </div>
        ) : <p className="small muted">{x.exitReason === "Absconding" ? "No service certificate or experience letter is given for absconding." : "The service certificate and the experience letter open after the worker is marked as exited."}</p>}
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
