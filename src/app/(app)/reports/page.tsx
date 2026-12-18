import Link from "next/link";
import { Badge, one, PageHead, type SP } from "@/components/ui";
import { hasFeature, requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { DOC_DEFS, FILES, YEAR_DOCS } from "@/lib/docs";
import { monthLabel } from "@/lib/format";
import { formResolver } from "@/lib/registers/load";
import { bankTemplateList } from "@/lib/services/bank-templates";
import { latestPeriods } from "@/lib/services/monthly";
import { selectedPeriods } from "@/lib/services/selection";

export const metadata = { title: "Registers and files" };

const fileHref = (key: string, periods: string) => (key === "clm" ? `/api/clm?periods=${periods}` : `/api/files/${key}?periods=${periods}`);

export default async function ReportsPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser("registers");
  const db = getDb();
  const periodsQs = one(sp.periods) ?? "";
  const chosen = await selectedPeriods(db, u.tenantId, periodsQs, u.siteIds);
  const all = await latestPeriods(db, u.tenantId, 300, u.siteIds);
  const bankTpls = await bankTemplateList(db, u.tenantId);
  const forms = await formResolver(db, u.tenantId);
  const states = [...new Set(chosen.map((c) => c.s.stateName))];
  const years = [...new Set(all.map((x) => x.p.year))].sort((a, b) => b - a);
  if (!years.length) years.push(new Date().getFullYear());
  const now = new Date();
  const fyNow = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const xl = hasFeature(u, "excel");

  /** form numbers for the selected states */
  const formLabel = (key: string, list: string[]) => {
    const fs = (list.length ? list : [undefined]).map((st) => ({ st, f: forms(key, st) }));
    const uniq = [...new Map(fs.map((x) => [x.f.formNo, x])).values()];
    return (
      <>
        {uniq.map((x, i) => <span key={i}>{i ? " / " : ""}{x.f.formNo}{uniq.length > 1 && x.st ? ` (${x.st})` : ""}</span>)}
      </>
    );
  };

  return (
    <>
      <PageHead title="Registers and files" sub="Pick the site-months, then view, print or download a register as PDF or Excel, or download a file." />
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
              <h3>Registers</h3>
              <div className="btnrow" style={{ marginBottom: 8 }}>
                <a className="btn" href={`/api/docs/pack?periods=${periodsQs}&format=pdf`}>All registers (ZIP of PDFs)</a>
                {xl ? <a className="btn secondary" href={`/api/docs/pack?periods=${periodsQs}&format=xlsx`}>All registers (ZIP of Excel)</a> : null}
              </div>
              <table className="data"><tbody>
                {DOC_DEFS.filter((d) => d.scope === "period").map((d) => (
                  <tr key={d.key}>
                    <td>
                      <Link href={`/reports/print/${d.key}?periods=${periodsQs}`}>{d.name}</Link>
                      <div className="small muted">{formLabel(d.key, d.perSite ? states : [])} · {d.who}</div>
                    </td>
                    <td className="nowrap small">
                      <a href={`/api/docs/${d.key}?periods=${periodsQs}&format=pdf`}>PDF</a>{xl ? <> · <a href={`/api/docs/${d.key}?periods=${periodsQs}&format=xlsx`}>Excel</a></> : null}
                    </td>
                  </tr>
                ))}
              </tbody></table>
            </div>
            <div className="card">
              <h3>Files to upload or send</h3>
              <table className="data"><tbody>
                {FILES.filter((f) => (f.key === "clm" ? hasFeature(u, "clm") : hasFeature(u, "statutory-files"))).map((f) => (
                  <tr key={f.key}><td>
                    <a href={fileHref(f.key, periodsQs)}>{f.name}</a>
                    {["esi", "payroll", "pt"].includes(f.key) ? <> · <a className="small" href={`/api/files/${f.key}?periods=${periodsQs}&format=csv`}>CSV</a></> : null}
                    {["bank", "ecr", "esi"].includes(f.key) ? <> · <a className="small" href={`/api/files/${f.key}?periods=${periodsQs}&problems=1`}>who was left out</a></> : null}
                    <div className="small muted">{f.note}</div>
                    {f.key === "bank" ? <div className="small">In your bank&apos;s own template: {bankTpls.length ? bankTpls.map((b, i) => <span key={b.id}>{i ? " · " : ""}<a href={`/api/files/bank?periods=${periodsQs}&template=${b.id}`}>{b.bankName}</a></span>) : <Link href="/settings/bank-templates">upload the template</Link>}
                      <br />For the branch, signed on letterhead: <Link href={`/reports/print/bank-sheet?periods=${periodsQs}`}>Bank salary sheet</Link></div> : null}
                  </td></tr>
                ))}
              </tbody></table>
            </div>
          </div>
        </>
      )}
      {hasFeature(u, "returns") ? <div className="card">
        <h3>Half-yearly and yearly returns</h3>
        <p className="small muted">These cover all sites for the chosen half-year or year. Form XXIV prints one return per site, with that state&apos;s form number.</p>
        <table className="data"><tbody>
          {YEAR_DOCS.map((d) => {
            const field = d.scope === "half" ? "half" : d.scope === "fy" ? "fy" : "year";
            const options = d.scope === "half"
              ? years.flatMap((y) => [{ v: `${y}-2`, l: `Jul-Dec ${y}` }, { v: `${y}-1`, l: `Jan-Jun ${y}` }])
              : d.scope === "fy" ? [...new Set([fyNow, ...years, ...years.map((y) => y - 1)])].sort((a, b) => b - a).map((y) => ({ v: String(y), l: `FY ${y}-${String((y + 1) % 100).padStart(2, "0")}` }))
                : years.map((y) => ({ v: String(y), l: String(y) }));
            return (
              <tr key={d.key}>
                <td>{d.name}<div className="small muted">{formLabel(d.key, d.key === "lwf-form-d" ? [...new Set(all.map((x) => x.state).filter(Boolean))] : [])} · {d.act} · {d.who}</div></td>
                <td>
                  <form action={`/reports/print/${d.key}`} method="get" className="btnrow" style={{ margin: 0 }}>
                    <select name={field} defaultValue={options[0]?.v}>{options.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}</select>
                    <button className="btn secondary">Open</button>
                  </form>
                </td>
              </tr>
            );
          })}
        </tbody></table>
      </div> : null}
    </>
  );
}
