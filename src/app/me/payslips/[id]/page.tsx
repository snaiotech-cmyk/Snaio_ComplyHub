import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { PrintButton } from "@/components/print-button";
import { requireEmployee } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { companyProfile, employees } from "@/lib/db/schema";
import { inr, monthLabel } from "@/lib/format";
import { myPayslip } from "@/lib/services/portal";

export const metadata = { title: "Payslip" };

export default async function MyPayslip({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await requireEmployee();
  const db = getDb();
  const r = await myPayslip(db, u.tenantId, u.employeeId, Number(id));
  if (!r) notFound();
  const [co] = await db.select().from(companyProfile).where(eq(companyProfile.tenantId, u.tenantId));
  const [e] = await db.select().from(employees).where(eq(employees.id, u.employeeId));
  const p = r.pr;
  const earn: [string, number][] = ([["Basic", p.basic], ["DA", p.da], ["HRA", p.hra], ["Conveyance", p.conveyance], ["Special allowance", p.special], ["Overtime", p.otWages], ["Other earnings", p.otherEarnings]] as [string, number][]).filter(([, v]) => v);
  const ded: [string, number][] = ([["PF", p.epfEmployee], ["ESI", p.esiEmployee], ["Professional tax", p.pt], ["LWF", p.lwfEmployee], ["TDS", p.tds], ["Advance", p.advanceDeduction], ["Fines", p.fineDeduction], ["Other", p.otherDeductions]] as [string, number][]).filter(([, v]) => v);
  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div><h2 style={{ margin: 0 }}>{co?.companyName}</h2><div className="small muted">{co?.companyAddress}</div></div>
        <PrintButton />
      </div>
      <h3>Payslip for {monthLabel(r.per.year, r.per.month)}</h3>
      <table className="data"><tbody>
        <tr><td>Name</td><td><b>{e?.name}</b> ({e?.employeeCode})</td><td>Site</td><td>{r.site} ({r.siteCode})</td></tr>
        <tr><td>Designation</td><td>{r.designation}</td><td>Paid days</td><td>{p.paidDays}{p.otHours ? ` · OT ${p.otHours} h` : ""}</td></tr>
        <tr><td>UAN</td><td>{e?.uan || "–"}</td><td>ESI No</td><td>{e?.esiNo || "–"}</td></tr>
      </tbody></table>
      <div className="grid g2" style={{ marginTop: 12 }}>
        <table className="data"><thead><tr><th>Earnings</th><th className="num">Rs</th></tr></thead>
          <tbody>{earn.map(([k, v]) => <tr key={k}><td>{k}</td><td className="num">{inr(v)}</td></tr>)}<tr><td><b>Gross</b></td><td className="num"><b>{inr(p.gross)}</b></td></tr></tbody></table>
        <table className="data"><thead><tr><th>Deductions</th><th className="num">Rs</th></tr></thead>
          <tbody>{ded.map(([k, v]) => <tr key={k}><td>{k}</td><td className="num">{inr(v)}</td></tr>)}<tr><td><b>Total deductions</b></td><td className="num"><b>{inr(p.totalDeductions)}</b></td></tr></tbody></table>
      </div>
      <div className="alert ok" style={{ marginTop: 12, fontSize: 18 }}>Net pay: <b>Rs {inr(p.netPay)}</b>{p.paymentDate ? ` · paid on ${p.paymentDate}` : ""}</div>
      <p className="small muted">This is a computer-generated payslip. Your official wage slip (statutory form) is issued by your employer.</p>
    </div>
  );
}
