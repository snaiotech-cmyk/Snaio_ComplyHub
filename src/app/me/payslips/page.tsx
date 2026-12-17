import Link from "next/link";
import { requireEmployee } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { inr, monthLabel } from "@/lib/format";
import { myPayslips } from "@/lib/services/portal";

export const metadata = { title: "My payslips" };

export default async function MyPayslips() {
  const u = await requireEmployee();
  const list = await myPayslips(getDb(), u.tenantId, u.employeeId);
  return (
    <div className="card"><h2>My payslips</h2>
      {list.length ? <table className="data"><thead><tr><th>Month</th><th>Site</th><th className="num">Paid days</th><th className="num">Gross</th><th className="num">Net pay</th><th></th></tr></thead>
        <tbody>{list.map((s) => (
          <tr key={s.id}><td>{monthLabel(s.year, s.month)}</td><td>{s.site}</td><td className="num">{s.paidDays}</td><td className="num">{inr(s.gross)}</td><td className="num"><b>{inr(s.net)}</b></td><td><Link href={`/me/payslips/${s.id}`}>View / print</Link></td></tr>
        ))}</tbody></table> : <p className="muted">No payslips yet. They appear after your company approves the month.</p>}
    </div>
  );
}
