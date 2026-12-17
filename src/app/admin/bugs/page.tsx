import Link from "next/link";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { getDb } from "@/lib/db";
import { dmy } from "@/lib/format";
import { BUG_PRIORITIES, BUG_STATUSES, listBugs } from "@/lib/services/bugs";

export const metadata = { title: "Bug reports" };

const tone = (p: string) => (p === "High" ? "bad" : p === "Medium" ? "warn" : "grey");

export default async function AdminBugs({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const status = one(sp.status) ?? "";
  const priority = one(sp.priority) ?? "";
  const rows = await listBugs(getDb(), null, { status: status || undefined, priority: priority || undefined });
  return (
    <>
      <PageHead title="Bug reports from all companies" sub="Highest priority first. Open one to reply, change its status or close it; the company's Owner or Admins is told." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <form className="btnrow" style={{ marginBottom: 12 }}>
        <select name="status" defaultValue={status} style={{ width: 170 }}><option value="">Every status</option>{BUG_STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        <select name="priority" defaultValue={priority} style={{ width: 150 }}><option value="">Every priority</option>{BUG_PRIORITIES.map((s) => <option key={s}>{s}</option>)}</select>
        <button className="btn secondary small">Show</button>
      </form>
      <div className="table-wrap"><table className="data">
        <thead><tr><th>#</th><th>Date</th><th>Company</th><th>Screen</th><th>Priority</th><th>Status</th><th>What happened</th><th className="num">Replies</th></tr></thead>
        <tbody>{rows.map(({ b, company, replies }) => (
          <tr key={b.id}><td><Link href={`/admin/bugs/${b.id}`}>#{b.id}</Link></td><td className="nowrap">{dmy(b.createdAt.toISOString())}</td><td>{company}</td>
            <td><Link href={`/admin/bugs/${b.id}`}>{b.screen}</Link></td><td><Badge tone={tone(b.severity)}>{b.severity}</Badge></td><td><Badge>{b.status}</Badge></td>
            <td className="small">{b.actual.slice(0, 120)}</td><td className="num">{replies}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
