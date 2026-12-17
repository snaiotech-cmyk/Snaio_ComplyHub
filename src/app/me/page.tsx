import Link from "next/link";
import { Flash, Kpi, one, type SP } from "@/components/ui";
import { requireEmployee } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { dmy, inr, monthLabel } from "@/lib/format";
import { portalHome } from "@/lib/services/portal";
import { checkAction } from "./actions";
import { CheckForm } from "./check-form";

export const metadata = { title: "My portal" };

const time = (d: Date) => d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** Employee dashboard: check-in, this month's attendance, last pay and leave left. */
export default async function PortalHome({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireEmployee();
  const h = await portalHome(getDb(), u.tenantId, u.employeeId);
  const last = h.slips[0];
  const leaveLeft = h.leave.reduce((s, l) => s + Math.max(l.closing, 0), 0);
  const checkinOn = u.features.includes("mobile-checkin");
  return (
    <>
      <div className="hero"><h1>Hello, {h.e.name.split(" ")[0]}</h1>
        <div>{h.e.employeeCode}{h.cur ? ` · ${h.cur.p.designation} at ${h.cur.site} (${h.cur.client})` : " · not placed at a site now"}</div></div>
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {checkinOn ? (
        <div className="card" style={{ textAlign: "center" }}>
          <h3>Today, {dmy(h.today)}</h3>
          {h.todays.length ? <p className="small">{h.todays.map((c) => `${c.kind === "in" ? "In" : "Out"} ${time(c.at)}`).join(" · ")}</p> : <p className="small muted">Not checked in yet.</p>}
          {u.viewAs ? <p className="small muted">Check-in buttons are for the employee; you are only viewing.</p> : h.cur ? (h.checkedIn
            ? <CheckForm key={`out-${h.todays.length}`} action={checkAction.bind(null, "out")} label="Check out" tone="danger" />
            : <CheckForm key={`in-${h.todays.length}`} action={checkAction.bind(null, "in")} label="Check in" tone="ok" />)
            : <p className="muted">Ask your HR to place you at a site before checking in.</p>}
        </div>
      ) : null}
      <div className="grid g4" style={{ marginTop: 14 }}>
        <Kpi tone={1} label="Present this month" value={h.month.present} sub={`${h.month.marked} day(s) marked`} />
        <Kpi tone={2} label="Leave taken this month" value={h.month.leave} sub={`${h.month.absent} absent`} />
        <Kpi tone={3} label="Leave left this year" value={leaveLeft} sub={h.leave.map((l) => `${l.leaveType} ${l.closing}`).join(" · ") || "No balance yet"} />
        <Kpi tone={4} label="Last net pay" value={last ? inr(last.net, 0) : "–"} sub={last ? monthLabel(last.year, last.month, true) : "No payslip yet"} />
      </div>
      <div className="grid g2" style={{ marginTop: 14 }}>
        <div className="card"><h3>Recent payslips</h3>
          {h.slips.length ? <table className="data"><tbody>{h.slips.slice(0, 6).map((s) => (
            <tr key={s.id}><td>{monthLabel(s.year, s.month)}</td><td className="num">{inr(s.net)}</td><td><Link href={`/me/payslips/${s.id}`}>View</Link></td></tr>
          ))}</tbody></table> : <p className="muted small">Payslips appear here after your company approves the month.</p>}
        </div>
        <div className="card"><h3>Leave balance {h.today.slice(0, 4)}</h3>
          {h.leave.length ? <table className="data"><thead><tr><th>Type</th><th className="num">Earned</th><th className="num">Taken</th><th className="num">Left</th></tr></thead>
            <tbody>{h.leave.map((l) => <tr key={l.id}><td>{l.leaveType}</td><td className="num">{l.opening + l.accrued}</td><td className="num">{l.taken}</td><td className="num"><b>{l.closing}</b></td></tr>)}</tbody></table>
            : <p className="muted small">No leave balance yet.</p>}
        </div>
      </div>
    </>
  );
}
