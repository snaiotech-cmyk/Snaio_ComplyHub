import Link from "next/link";
import { Badge, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { monthLabel } from "@/lib/format";
import { latestPeriods } from "@/lib/services/monthly";
import { selectedPeriods } from "@/lib/services/selection";
import { DOCS, FILES } from "@/lib/docs";

export const metadata = { title: "Registers and files" };

export default async function ReportsPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser();
  const db = getDb();
  const periodsQs = one(sp.periods);
  const chosen = await selectedPeriods(db, u.tenantId, periodsQs);
  const all = await latestPeriods(db, u.tenantId, 300);
  return (
    <>
      <PageHead title="Registers and files" sub="Pick the site-months, then open a register (print or save as PDF) or download a file." />
      <form className="card no-print" action="/reports/select" method="get">
        <h3>Months</h3>
        <div style={{ maxHeight: 220, overflowY: "auto", columns: 2 }}>
          {all.map((x) => (
            <label key={x.p.id} style={{ display: "block", fontSize: 13 }}>
              <input type="checkbox" name="pid" value={x.p.id} defaultChecked={chosen.some((c) => c.p.id === x.p.id)} /> {monthLabel(x.p.year, x.p.month, true)} · {x.siteName} <Badge>{x.p.status}</Badge>
            </label>
          ))}
        </div>
        <div className="btnrow"><button className="btn secondary">Use these months</button></div>
      </form>
      {chosen.length === 0 ? <div className="alert info">Choose one or more months above (or open Registers and files from a month on the Monthly run page).</div> : (
        <>
          <div className="alert info">Selected: {chosen.map((c) => `${monthLabel(c.p.year, c.p.month, true)} ${c.s.siteCode}`).join(", ")}</div>
          <div className="grid g2">
            <div className="card">
              <h3>Registers (print or save as PDF)</h3>
              <table className="data"><tbody>
                {DOCS.map((d) => (
                  <tr key={d.key}><td><Link href={`/reports/print/${d.key}?periods=${periodsQs}`}>{d.name}</Link><div className="small muted">{d.form} · {d.who}</div></td></tr>
                ))}
              </tbody></table>
            </div>
            <div className="card">
              <h3>Files to upload or send</h3>
              <table className="data"><tbody>
                {FILES.map((f) => (
                  <tr key={f.key}><td><a href={`/api/files/${f.key}?periods=${periodsQs}`}>{f.name}</a>{["bank", "ecr", "esi"].includes(f.key) ? <> · <a className="small" href={`/api/files/${f.key}?periods=${periodsQs}&problems=1`}>who was left out</a></> : null}<div className="small muted">{f.note}</div></td></tr>
                ))}
              </tbody></table>
            </div>
          </div>
        </>
      )}
    </>
  );
}

