import Link from "next/link";
import { and, desc, eq, inArray } from "drizzle-orm";
import { Badge, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { periods, sites } from "@/lib/db/schema";
import { monthLabel } from "@/lib/format";

export const metadata = { title: "Documents" };

/** The month's documents in plain words; the legal form number is shown small underneath. */
const DOCS: [string, string, string][] = [
  ["wage-slips", "Wage slips", "one for every worker"],
  ["wage-register", "Wage register", "register of wages"],
  ["muster-roll", "Attendance register", "muster roll, day by day"],
  ["overtime-register", "Overtime register", ""],
  ["deductions-register", "Deductions, fines and advances", ""],
  ["employment-register", "Register of workers", "workmen employed"],
];

export default async function DocumentsPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser("payroll");
  const db = getDb();
  const mine = await db.select({ id: sites.id }).from(sites)
    .where(and(eq(sites.tenantId, u.tenantId), u.allowedSiteIds ? inArray(sites.id, u.allowedSiteIds.length ? u.allowedSiteIds : [0]) : undefined));
  const ids = mine.map((s) => s.id);
  const pers = ids.length ? await db.select({ p: periods, site: sites.siteName, code: sites.siteCode }).from(periods).innerJoin(sites, eq(sites.id, periods.siteId))
    .where(and(eq(periods.tenantId, u.tenantId), inArray(periods.siteId, ids), inArray(periods.status, ["Payroll Processed", "Approved", "Locked"])))
    .orderBy(desc(periods.year), desc(periods.month), sites.siteCode).limit(120) : [];
  const months = [...new Set(pers.map((x) => `${x.p.year}-${String(x.p.month).padStart(2, "0")}`))];
  const ym = months.includes(one(sp.ym)) ? one(sp.ym) : months[0];
  const rows = pers.filter((x) => `${x.p.year}-${String(x.p.month).padStart(2, "0")}` === ym);
  const all = rows.map((x) => x.p.id).join(",");
  return (
    <>
      <PageHead title="Documents" sub="This month's registers and wage slips for your sites. Pick an earlier month below." />
      {!months.length ? <div className="card muted">No documents yet. They appear after payroll is run for a month (Run month).</div> : (
        <>
          <div className="btnrow">{months.slice(0, 12).map((k) => (
            <Link key={k} className={`btn small ${k === ym ? "" : "secondary"}`} href={`/documents?ym=${k}`}>{monthLabel(Number(k.slice(0, 4)), Number(k.slice(5, 7)), true)}</Link>
          ))}</div>
          <div className="card" style={{ marginTop: 12 }}>
            <h3>{monthLabel(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)))}: {rows.map((x) => <span key={x.p.id} style={{ marginRight: 8 }}>{x.site} <Badge>{x.p.status}</Badge></span>)}</h3>
            {rows.some((x) => x.p.status === "Payroll Processed") ? <p className="small muted">Not approved yet: the figures may still change.</p> : null}
            <table className="data"><tbody>{DOCS.map(([k, label, note]) => (
              <tr key={k}><td><b>{label}</b>{note ? <div className="small muted">{note}</div> : null}</td>
                <td className="nowrap"><Link className="btn small secondary" href={`/reports/print/${k}?periods=${all}`}>View / print</Link> <a className="btn small" href={`/api/docs/${k}?periods=${all}&format=pdf`}>PDF</a> <a className="btn small secondary" href={`/api/docs/${k}?periods=${all}&format=xlsx`}>Excel</a></td></tr>
            ))}</tbody></table>
            <div className="btnrow"><Link className="btn small secondary" href="/statutory">All acts and documents</Link><Link className="btn small secondary" href={`/reports?periods=${all}`}>Every register and file</Link></div>
          </div>
        </>
      )}
    </>
  );
}
