import Link from "next/link";
import { dmy, inr } from "@/lib/format";
import { SKILLS } from "@/lib/seeds";
import type { WageGroup } from "@/lib/services/wage-grid";

/** The minimum wages list: one line per state, schedule, zone and date, with every skill level side by side. */
export function WageBoard({ groups, base, edit }: { groups: WageGroup[]; base: string; edit: boolean }) {
  return (
    <div className="table-wrap"><table className="data">
      <thead><tr><th>State</th><th>Schedule of employment</th><th>Zone</th><th>From</th>{SKILLS.map((s) => <th key={s} className="num">{s}</th>)}<th /></tr></thead>
      <tbody>
        {groups.length ? null : <tr><td colSpan={9} className="muted">Nothing here yet.</td></tr>}
        {groups.map((g) => {
          const id = Object.values(g.cells)[0]?.id;
          return (
            <tr key={[g.stateName, g.zone, g.schedule, g.effectiveFrom].join("|")} className={g.active ? undefined : "muted"}>
              <td>{g.stateName}</td><td>{g.schedule}</td><td>{g.zone}</td><td className="nowrap">{dmy(g.effectiveFrom)}{g.active ? "" : " (not in use)"}</td>
              {SKILLS.map((s) => <td key={s} className="num">{g.cells[s] ? <span title={`Basic ${inr(g.cells[s].basic)} + VDA ${inr(g.cells[s].vda)}`}>{inr(g.cells[s].basic + g.cells[s].vda, 0)}</span> : "—"}</td>)}
              <td>{id ? <Link href={`${base}/${id}`}>{edit ? "Edit" : "View"}</Link> : null}</td>
            </tr>
          );
        })}
      </tbody>
    </table></div>
  );
}
