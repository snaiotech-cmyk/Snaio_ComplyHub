import Link from "next/link";
import { Badge, Flash, Kpi, one, type SP } from "@/components/ui";
import { redirect } from "next/navigation";
import { hasFeature, requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { dmy, inr, int, monthLabel } from "@/lib/format";
import { dashboard } from "@/lib/services/dashboard";
import { dailyTasks, setupState } from "@/lib/services/guide";
import { isScopedRole } from "@/lib/roles";

export const metadata = { title: "Dashboard" };

function HBars({ data }: { data: { k: string; v: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.v));
  if (!data.length) return <p className="muted small">No data yet.</p>;
  return <>{data.map((d) => (
    <div className="hbar" key={d.k}><span>{d.k}</span><div className="track"><span style={{ width: `${(d.v / max) * 100}%` }} /></div><span className="right">{int(d.v)}</span></div>
  ))}</>;
}

export default async function Dashboard({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser();
  // Basic plan: no stored payroll data, so Quick Generate is the home page
  if (!hasFeature(u, "masters")) redirect(hasFeature(u, "quick") ? "/quick" : "/settings/licence");
  const db = getDb();
  const d = await dashboard(db, u.tenantId, u.siteIds);
  // filing tasks and setup are company-wide: the Super Admin's and head office's
  const companyView = !isScopedRole(u.role);
  const tasks = companyView ? await dailyTasks(db, u.tenantId) : [];
  const setup = companyView ? await setupState(db, u.tenantId) : null;
  const { c } = d;
  const today = new Date().toISOString().slice(0, 10);
  const lateDay = Number(today.slice(8, 10)) > 7;
  const siteIssues = (s: (typeof d.sites)[number]) => s.below + s.no_uan + s.no_esi + s.no_bank + (lateDay && s.heads && !["Approved", "Locked"].includes(s.status ?? "") ? 1 : 0);
  const licenceSoon = d.licenceTill && d.licenceTill <= new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const last = d.trend[d.trend.length - 1];
  const maxGross = Math.max(1, ...d.trend.map((t) => t.gross));
  const setupNeeded = companyView && (c.sites === 0 || c.employees === 0);
  const health = c.no_uan + c.no_esi + c.no_bank + c.no_aadhaar;
  return (
    <>
      <div className="hero">
        <h1>Welcome, {u.name.split(" ")[0]}</h1>
        <div>{u.tenantName} · {u.licence.label}</div>
        {setupNeeded ? <p>New here? The <Link href="/setup">setup wizard</Link> takes you through company profile, clients, sites, rules, employees and placements, then the monthly run.</p> : null}
      </div>
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {setup && !setup.completedAt && setup.progress.requiredLeft > 0 ? (
        <div className="alert warn">Finish setting up: {setup.progress.requiredLeft} step(s) left{setup.progress.next ? `, next: ${setup.progress.next.title}` : ""}. <Link href="/setup">Open the setup wizard</Link></div>
      ) : null}
      <div className="grid g2">
        <div className="card">
          <h3>Today&apos;s tasks {tasks.filter((t) => t.step.state === "overdue").length ? <span className="nav-badge">{tasks.filter((t) => t.step.state === "overdue").length}</span> : null}</h3>
          {tasks.length || licenceSoon || c.below_min ? (
            <table className="data"><tbody>
              {tasks.slice(0, 10).map((t) => (
                <tr key={`${t.year}-${t.month}-${t.step.key}`}>
                  <td><Link href={`/guide?ym=${t.year}-${String(t.month).padStart(2, "0")}`}>{t.step.title}</Link><div className="small muted">{monthLabel(t.year, t.month, true)} wages</div></td>
                  <td className="nowrap">{t.step.state === "overdue" ? <span className="badge bad">Overdue {dmy(t.step.due)}</span> : <span className="badge warn">Due {dmy(t.step.due)}</span>}</td>
                </tr>
              ))}
              {c.below_min ? <tr><td><Link href="/r/placements">Fix workers paid below minimum wage</Link></td><td><span className="badge bad">{c.below_min}</span></td></tr> : null}
              {licenceSoon ? <tr><td><Link href="/settings/company">Renew the CLRA contractor licence</Link></td><td><span className="badge bad">Valid till {dmy(d.licenceTill)}</span></td></tr> : null}
            </tbody></table>
          ) : <p className="muted small">Nothing due in the next 7 days.</p>}
          <div className="btnrow"><Link className="btn small" href="/guide">Open the guide map</Link></div>
        </div>
        <div className="card">
          <h3>Site-wise headcount</h3>
          {d.sites.length ? (
            <div className="table-wrap" style={{ maxHeight: 320, overflowY: "auto" }}><table className="data">
              <thead><tr><th>Site</th><th className="num">Workers</th><th className="num">M / F</th><th>{monthLabel(d.lastMonth.y, d.lastMonth.m, true)}</th><th>Issues</th></tr></thead>
              <tbody>{d.sites.map((s) => {
                const n = siteIssues(s);
                const why = [s.below ? `${s.below} below min. wage` : "", s.no_uan ? `${s.no_uan} no UAN` : "", s.no_esi ? `${s.no_esi} no ESI` : "", s.no_bank ? `${s.no_bank} no bank` : "",
                  lateDay && s.heads && !["Approved", "Locked"].includes(s.status ?? "") ? "last month not approved" : ""].filter(Boolean).join(", ");
                return (
                  <tr key={s.id}>
                    <td><Link href={`/r/placements?f_siteId=${s.id}`}>{s.name}</Link><div className="small muted">{s.code} · {s.state} · {s.client}</div></td>
                    <td className="num">{int(s.heads)}</td><td className="num">{s.men} / {s.women}</td>
                    <td>{s.period_id ? <Link href={`/monthly/${s.period_id}`}><Badge>{s.status ?? ""}</Badge></Link> : <span className="small muted">not opened</span>}</td>
                    <td>{n ? <span className="badge bad" title={why}>{n}</span> : <span className="badge ok">OK</span>}{n ? <div className="small muted">{why}</div> : null}</td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          ) : <p className="muted small">Add sites to see headcount per site.</p>}
        </div>
      </div>
      <div className="grid g4">
        <Kpi label="Active employees" value={int(c.employees)} sub={`${int(c.joiners)} joined, ${int(c.exits)} left this month`} />
        <Kpi label="Active placements" value={int(c.placements)} sub={`${int(c.sites)} sites, ${int(c.clients)} clients`} />
        <Kpi label={last ? `Gross ${monthLabel(last.y, last.m, true)}` : "Gross (last payroll)"} value={last ? inr(last.gross, 0) : "-"} sub={last ? `Net ${inr(last.net, 0)} · ${int(last.heads)} paid` : "Run your first payroll"} />
        <Kpi label="Statutory dues (last month)" value={last ? inr(last.pf + last.esi + last.pt + last.lwf + last.tds, 0) : "-"} sub={last ? `PF ${inr(last.pf, 0)} · ESI ${inr(last.esi, 0)}` : ""} />
      </div>
      <div className="grid g3" style={{ marginTop: 14 }}>
        <div className="card">
          <h3>Payroll trend (gross)</h3>
          {d.trend.length ? (
            <div className="bars">{d.trend.map((t) => (
              <div className="bar" key={`${t.y}-${t.m}`} title={`${inr(t.gross)} · ${t.heads} workers`}>
                <span className="fill" style={{ height: `${(t.gross / maxGross) * 100}%` }} />
                <span>{monthLabel(t.y, t.m, true).replace(" 20", " '")}</span>
              </div>
            ))}</div>
          ) : <p className="muted small">Appears after the first payroll run.</p>}
        </div>
        <div className="card"><h3>Workers by state</h3><HBars data={d.states} /></div>
        <div className="card"><h3>Workers by skill</h3><HBars data={d.skills} /><h3>Gender</h3><HBars data={d.gender} /></div>
      </div>
      <div className="grid g3">
        <div className="card">
          <h3>Needs attention</h3>
          <table className="data"><tbody>
            <tr><td><Link href="/r/placements">Paid below minimum wage</Link></td><td className="num">{c.below_min ? <Badge>{`BELOW ${c.below_min}`}</Badge> : "0"}</td></tr>
            <tr><td><Link href="/r/minimum-wages">Placements with no minimum wage row</Link></td><td className="num">{int(c.min_unchecked)}</td></tr>
            <tr><td><Link href="/data-health">Workers with missing UAN / ESI / bank / Aadhaar</Link></td><td className="num">{int(health)}</td></tr>
            <tr><td><Link href="/r/statutory">Statutory rules not verified by expert</Link></td><td className="num">{int(c.unverified_rules)}</td></tr>
            <tr><td><Link href="/bugs">Open bug reports</Link></td><td className="num">{int(c.open_bugs)}</td></tr>
          </tbody></table>
          {d.contracts.length ? <><h3>Client contracts ending in 60 days</h3><ul className="small">{d.contracts.map((x) => <li key={x.name}>{x.name}: {x.end}</li>)}</ul></> : null}
        </div>
        <div className="card">
          <h3>Months not yet locked</h3>
          {d.pending.length ? (
            <table className="data"><tbody>{d.pending.map((p) => (
              <tr key={p.id}><td><Link href={`/monthly/${p.id}`}>{monthLabel(p.y, p.m, true)} · {p.site}</Link></td><td><Badge>{p.status}</Badge></td></tr>
            ))}</tbody></table>
          ) : <p className="muted small">All months are locked.</p>}
          <div className="btnrow"><Link className="btn small" href="/monthly">Go to monthly run</Link></div>
        </div>
        <div className="card">
          <h3>Due dates this month</h3>
          <table className="data"><tbody>
            <tr><td>TDS deposit</td><td>7th</td></tr>
            <tr><td>Salary payment (wages up to 1,000 workers)</td><td>7th</td></tr>
            <tr><td>PF ECR and payment</td><td>15th</td></tr>
            <tr><td>ESI contribution</td><td>15th</td></tr>
            <tr><td>PT (monthly states)</td><td>As per state</td></tr>
          </tbody></table>
          <div className="btnrow"><Link className="btn secondary small" href="/compliance">Compliance calendar</Link></div>
        </div>
      </div>
    </>
  );
}
