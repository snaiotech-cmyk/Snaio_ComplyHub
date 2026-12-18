import Link from "next/link";
import type { MasterHelp } from "@/lib/masters-guide";

/** Every master with what it is for, where it is and how to fill it. */
export function MastersGuide({ list, open }: { list: (MasterHelp & { count: number | null })[]; open?: boolean }) {
  return (
    <details className="card" open={open}>
      <summary><b>Masters: what to set up, where and how</b> <span className="small muted">{list.length} lists used by payroll, letters and registers</span></summary>
      <div className="table-wrap" style={{ marginTop: 10 }}><table className="data">
        <thead><tr><th>Master</th><th>Where</th><th>How</th><th className="num">Entries</th><th /></tr></thead>
        <tbody>{list.map((m) => (
          <tr key={m.key}><td><b>{m.title}</b><div className="small muted">{m.what}</div></td><td className="small">{m.where}</td><td className="small">{m.how}</td>
            <td className="num">{m.count === 0 ? <span className="badge warn">none yet</span> : m.count ?? ""}</td>
            <td className="nowrap small"><Link href={m.href}>Open</Link>{m.add ? <> · <Link href={m.add}>Add</Link></> : null}</td></tr>
        ))}</tbody>
      </table></div>
    </details>
  );
}
