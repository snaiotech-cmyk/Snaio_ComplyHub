/** Dashboard tabs: HRMS strategy, employees, statutory, licence, alerts, site comparison, and the Site HR home. */
import Link from "next/link";
import { Icon } from "@/components/icons";
import { HBarList, Lines, PairBars, Pie, UsageBar } from "@/components/charts";
import { Badge, Kpi } from "@/components/ui";
import { dmy, inr, int, monthLabel } from "@/lib/format";
import type { Alert } from "@/lib/insights";
import type { dashboard } from "@/lib/services/dashboard";
import type { licenceDash, people, statutoryDash, strategy } from "@/lib/services/insights";

type Strategy = Awaited<ReturnType<typeof strategy>>;
type People = Awaited<ReturnType<typeof people>>;
type Stat = Awaited<ReturnType<typeof statutoryDash>>;
type Lic = Awaited<ReturnType<typeof licenceDash>>;
type Dash = Awaited<ReturnType<typeof dashboard>>;

const lakh = (n: number) => (n >= 100000 ? `${(n / 100000).toFixed(n >= 1000000 ? 1 : 2)} L` : int(Math.round(n)));
const rs = (n: number) => `Rs ${lakh(n)}`;

export function StrategyPanel({ s }: { s: Strategy }) {
  const labels = s.series.map((x) => x.label);
  const prev = s.series.filter((x) => x.heads).slice(-2);
  const change = prev.length === 2 ? prev[1].heads - prev[0].heads : 0;
  return (
    <>
      <div className="grid g4">
        <Kpi tone={1} label="Paid headcount" value={s.last ? int(s.last.heads) : "-"} sub={s.last ? `${s.last.label} · ${change >= 0 ? "+" : ""}${change} on the month before` : "after the first payroll"} />
        <Kpi tone={2} label="Joiners / leavers (12 months)" value={`${s.joiners} / ${s.leavers}`} sub={`average ${int(s.avgHeads)} paid a month`} />
        <Kpi tone={s.attrition > 30 ? 5 : 4} label="Attrition (12 months)" value={`${s.attrition}%`} sub="leavers ÷ average headcount" />
        <Kpi tone={3} label="Employer cost (last month)" value={s.last ? rs(s.last.cost) : "-"} sub={s.last ? `gross ${rs(s.last.gross)} + employer PF, ESI, LWF` : ""} />
      </div>
      <div className="grid g2" style={{ marginTop: 14 }}>
        <div className="card"><h3>Headcount trend</h3><Lines labels={labels} series={[{ label: "Paid workers", values: s.series.map((x) => x.heads) }]} /></div>
        <div className="card"><h3>Joiners and leavers</h3><PairBars labels={labels} a={{ label: "Joined", values: s.series.map((x) => x.joined) }} b={{ label: "Left", values: s.series.map((x) => x.left) }} /></div>
        <div className="card"><h3>Payroll trend</h3><Lines labels={labels} format={rs} series={[{ label: "Employer cost", values: s.series.map((x) => x.cost) }, { label: "Gross", values: s.series.map((x) => x.gross) }, { label: "Net paid", values: s.series.map((x) => x.net) }]} /></div>
        <div className="card"><h3>Cost to company split {s.last ? <span className="small muted">({s.last.label})</span> : null}</h3>
          {s.ctc.length ? <Pie data={s.ctc} center={rs(s.ctc.reduce((t, x) => t + x.value, 0))} /> : <p className="small muted">After the first payroll.</p>}</div>
      </div>
      <div className="card">
        <h3>Cost per site {s.last ? <span className="small muted">({s.last.label})</span> : null}</h3>
        {s.bySite.length ? <div className="table-wrap"><table className="data">
          <thead><tr><th>Site</th><th className="num">Workers paid</th><th className="num">Gross</th><th className="num">Employer cost</th><th className="num">Cost per worker</th><th style={{ width: "30%" }}></th></tr></thead>
          <tbody>{s.bySite.map((x) => {
            const max = Math.max(...s.bySite.map((y) => y.cost));
            return <tr key={x.site}><td>{x.site}</td><td className="num">{x.heads}</td><td className="num">{inr(x.gross, 0)}</td><td className="num">{inr(x.cost, 0)}</td><td className="num">{inr(x.perHead, 0)}</td>
              <td><div className="track" style={{ height: 8, background: "#eef0f6", borderRadius: 4 }}><span style={{ display: "block", height: 8, borderRadius: 4, width: `${(x.cost / max) * 100}%`, background: "var(--grad)" }} /></div></td></tr>;
          })}</tbody>
        </table></div> : <p className="small muted">After the first payroll.</p>}
      </div>
    </>
  );
}

export function PeoplePanel({ p }: { p: People }) {
  const missing = p.kyc.reduce((t, k) => t + k.value, 0);
  return (
    <>
      <div className="grid g4">
        <Kpi tone={1} label="Active employees" value={int(p.total)} sub={`${p.bySite.length} sites, ${p.byState.length} states`} />
        <Kpi tone={2} label="Women" value={int(p.gender.find((g) => g.label === "Female")?.value ?? 0)} sub={`${p.total ? Math.round(((p.gender.find((g) => g.label === "Female")?.value ?? 0) / p.total) * 100) : 0}% of the workforce`} />
        <Kpi tone={p.kycComplete === p.total ? 3 : 4} label="KYC complete" value={`${p.total ? Math.round((p.kycComplete / p.total) * 100) : 0}%`} sub={`${int(p.kycComplete)} with UAN, ESI, bank and Aadhaar`} />
        <Kpi tone={p.contractsEnding.length ? 5 : 3} label="Client contracts ending" value={p.contractsEnding.length} sub="in the next 90 days" />
      </div>
      <div className="grid g3" style={{ marginTop: 14 }}>
        <div className="card"><h3>By site</h3><HBarList data={p.bySite.slice(0, 12)} /></div>
        <div className="card"><h3>By state</h3><Pie data={p.byState} /></div>
        <div className="card"><h3>By skill</h3><Pie data={p.bySkill} /></div>
        <div className="card"><h3>Gender</h3><Pie data={p.gender} /></div>
        <div className="card"><h3>Age</h3><HBarList data={p.ages} /></div>
        <div className="card"><h3>Missing details <span className="small muted">({int(missing)})</span></h3><HBarList data={p.kyc} />
          <div className="btnrow"><Link className="btn small secondary" href="/data-health">Fix in Data health</Link></div></div>
      </div>
      {p.contractsEnding.length ? (
        <div className="card"><h3>Client contracts ending in 90 days</h3>
          <table className="data"><tbody>{p.contractsEnding.map((c) => <tr key={c.name}><td>{c.name}</td><td className="nowrap">{dmy(c.end)}</td></tr>)}</tbody></table></div>
      ) : null}
    </>
  );
}

const stepTone = (s: string) => (s === "done" ? "ok" : s === "overdue" ? "bad" : "warn") as "ok" | "bad" | "warn";

export function StatutoryPanel({ s, companyView }: { s: Stat; companyView: boolean }) {
  const dues = s.dues.reduce((t, d) => t + d.value, 0);
  return (
    <>
      <div className="grid g4">
        <Kpi tone={1} label={`Dues for ${s.month.label} wages`} value={rs(dues)} sub="PF, ESI, PT, LWF and TDS" />
        {companyView ? <Kpi tone={s.overdue ? 5 : 3} label="Filings done" value={`${s.filed} / ${s.filings.length}`} sub={s.overdue ? `${s.overdue} overdue` : "none overdue"} /> : null}
        <Kpi tone={2} label="Documents generated" value={s.generatedTotal} sub="this month" />
        <Kpi tone={s.acts.unverified ? 4 : 3} label="Acts in use" value={s.acts.acts} sub={`${s.acts.docs} documents · ${s.acts.unverified} not verified`} />
      </div>
      <div className="grid g3" style={{ marginTop: 14 }}>
        <div className="card"><h3>Dues by type</h3><Pie data={s.dues.filter((d) => d.value > 0)} center={rs(dues)} /></div>
        {companyView ? (
          <div className="card"><h3>Filed and pending ({s.month.label} wages)</h3>
            {s.filings.length ? <table className="data"><tbody>{s.filings.map((f) => (
              <tr key={f.key}><td><Link href={f.href.includes("{") ? "/guide" : f.href}>{f.title}</Link></td><td className="nowrap"><Badge tone={stepTone(f.state)}>{f.state === "done" ? "Done" : f.state === "overdue" ? `Overdue ${dmy(f.due)}` : `Due ${dmy(f.due)}`}</Badge></td></tr>
            ))}</tbody></table> : <p className="small muted">Run the month&apos;s payroll first.</p>}
            <div className="btnrow"><Link className="btn small secondary" href="/guide">Guide map</Link></div></div>
        ) : null}
        <div className="card"><h3>Generated this month</h3><HBarList data={s.generated} />
          <div className="btnrow"><Link className="btn small secondary" href="/statutory">Acts and documents</Link> <Link className="btn small secondary" href="/statutory/history">History</Link></div></div>
      </div>
    </>
  );
}

export function LicencePanel({ l }: { l: Lic }) {
  const end = l.status === "trial" ? l.trialEndsAt : l.validTill;
  return (
    <>
      <div className="grid g4">
        <Kpi tone={1} label="Plan" value={l.plan} sub={`${l.quantity} licence${l.quantity === 1 ? "" : "s"} · ${l.cycle}`} />
        <Kpi tone={2} label={l.status === "trial" ? "Free month ends" : "Renewal date"} value={end ? dmy(end) : "-"} sub={l.status} />
        <Kpi tone={3} label="Price" value={l.price.amount != null ? inr(l.price.amount, 0) : "-"} sub={`per ${l.cycle === "monthly" ? "month" : "year"}${l.price.agreed ? " (agreed)" : ""}`} />
        <Kpi tone={4} label="Features on" value={l.features} sub={`${l.addons.length} add-ons · ${l.packages.length} packages`} />
      </div>
      <div className="grid g2" style={{ marginTop: 14 }}>
        <div className="card"><h3>Limits used</h3>{l.limits.map((x) => <UsageBar key={x.key} label={x.label} used={x.used} max={x.max} />)}</div>
        <div className="card"><h3>Add-ons</h3>
          {l.addons.length ? <table className="data"><tbody>{l.addons.map((a) => <tr key={a.label}><td>{a.label}</td><td className="num">+{a.value}</td></tr>)}</tbody></table> : <p className="small muted">No add-ons.</p>}
          <div className="btnrow"><Link className="btn small secondary" href="/settings/licence">Licence details</Link> <Link className="btn small secondary" href="/chat">Ask to renew or upgrade</Link></div></div>
      </div>
    </>
  );
}

const ALERT_TONE = { bad: "bad", warn: "warn", info: "grey" } as const;

export function AlertsPanel({ alerts, limit }: { alerts: Alert[]; limit?: number }) {
  const shown = limit ? alerts.slice(0, limit) : alerts;
  if (!alerts.length) return <p className="small muted">Nothing needs attention.</p>;
  const groups = [...new Set(alerts.map((a) => a.group))];
  return (
    <>
      {!limit ? <div className="grid g4" style={{ marginBottom: 14 }}>
        <Kpi tone={5} label="Urgent" value={alerts.filter((a) => a.level === "bad").length} />
        <Kpi tone={4} label="Soon" value={alerts.filter((a) => a.level === "warn").length} />
        <Kpi tone={2} label="To check" value={alerts.filter((a) => a.level === "info").length} />
        <Kpi tone={1} label="Areas" value={groups.length} sub={groups.join(", ")} />
      </div> : null}
      <table className="data"><tbody>{shown.map((a, i) => (
        <tr key={i}><td><Badge tone={ALERT_TONE[a.level]}>{a.group}</Badge></td><td><Link href={a.href}>{a.text}</Link></td><td className="num">{a.count != null ? int(a.count) : ""}</td></tr>
      ))}</tbody></table>
      {limit && alerts.length > limit ? <p className="small"><Link href="/dashboard?tab=alerts">All {alerts.length} alerts</Link></p> : null}
    </>
  );
}

/** Division Manager: their sites side by side. */
export function SiteCompare({ d, s }: { d: Dash; s: Strategy }) {
  const cost = new Map(s.bySite.map((x) => [x.site, x]));
  return (
    <div className="card">
      <h3>Your sites side by side</h3>
      <div className="grid g2">
        <div><div className="small muted">Workers</div><HBarList data={d.sites.map((x) => ({ label: x.name, value: x.heads }))} /></div>
        <div><div className="small muted">Employer cost {s.last ? `(${s.last.label})` : ""}</div><HBarList format={rs} data={s.bySite.map((x) => ({ label: x.site, value: x.cost }))} /></div>
      </div>
      <div className="table-wrap"><table className="data">
        <thead><tr><th>Site</th><th className="num">Workers</th><th className="num">Women</th><th className="num">Cost per worker</th><th>{monthLabel(d.lastMonth.y, d.lastMonth.m, true)}</th><th className="num">Below min. wage</th><th className="num">Missing KYC</th></tr></thead>
        <tbody>{d.sites.map((x) => (
          <tr key={x.id}><td>{x.name}<div className="small muted">{x.code} · {x.state}</div></td><td className="num">{x.heads}</td><td className="num">{x.women}</td>
            <td className="num">{cost.get(x.name) ? inr(cost.get(x.name)!.perHead, 0) : "-"}</td>
            <td>{x.period_id ? <Link href={`/monthly/${x.period_id}`}><Badge>{x.status ?? ""}</Badge></Link> : <span className="small muted">not opened</span>}</td>
            <td className="num">{x.below ? <Badge tone="bad">{String(x.below)}</Badge> : 0}</td><td className="num">{x.no_uan + x.no_esi + x.no_bank}</td></tr>
        ))}</tbody>
      </table></div>
    </div>
  );
}

const MONTH_STEPS = ["Open", "Attendance Validated", "Payroll Processed", "Approved", "Locked"];
const STEP_LABEL: Record<string, string> = { Open: "Opened", "Attendance Validated": "Attendance in", "Payroll Processed": "Payroll run", Approved: "Approved", Locked: "Locked" };

/** Site HR: their sites only, kept simple. */
export function SiteHrHome({ d, p, alerts, docsBuilt = {} }: { d: Dash; p: People; alerts: Alert[]; docsBuilt?: Record<number, number> }) {
  const ym = monthLabel(d.lastMonth.y, d.lastMonth.m, true);
  const periods = d.sites.filter((x) => x.period_id).map((x) => x.period_id).join(",");
  return (
    <>
      <div className="bigbtns no-print">
        <Link className="bigbtn" href="/dashboard"><span className="ico"><Icon name="home" size={24} /></span>Home<span className="hint">What to do today</span></Link>
        <Link className="bigbtn" href="/r/employees"><span className="ico"><Icon name="users" size={24} /></span>Employees<span className="hint">View and add workers</span></Link>
        <Link className="bigbtn" href="/attendance"><span className="ico"><Icon name="calendar" size={24} /></span>Attendance<span className="hint">Mark today</span></Link>
        <Link className="bigbtn" href="/run-month"><span className="ico"><Icon name="play" size={24} /></span>Run month<span className="hint">One button at month end</span></Link>
        <Link className="bigbtn" href="/documents"><span className="ico"><Icon name="file" size={24} /></span>Documents<span className="hint">Registers and slips</span></Link>
      </div>
      <div className="grid g4">
        <Kpi tone={1} label="Workers at your sites" value={int(p.total)} sub={`${d.sites.length} site${d.sites.length === 1 ? "" : "s"}`} />
        <Kpi tone={2} label="Joined this month" value={int(d.c.joiners)} sub={`${int(d.c.exits)} left`} />
        <Kpi tone={p.kycComplete === p.total ? 3 : 4} label="KYC complete" value={`${p.total ? Math.round((p.kycComplete / p.total) * 100) : 0}%`} />
        <Kpi tone={alerts.some((a) => a.level === "bad") ? 5 : 3} label="Alerts" value={alerts.length} />
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h3>Site overview</h3>
        <div className="table-wrap" style={{ boxShadow: "none" }}><table className="data">
          <thead><tr><th>Site</th><th>Client</th><th>State</th><th className="num">Employees</th><th className="num">Documents built this month</th><th>{ym} tasks done</th></tr></thead>
          <tbody>{d.sites.map((x) => {
            const at = x.status ? MONTH_STEPS.indexOf(x.status) : -1;
            const pct = Math.round(((at + 1) / MONTH_STEPS.length) * 100);
            return (
              <tr key={x.id}><td><b>{x.name}</b><div className="small muted">{x.code}</div></td><td>{x.client}</td><td>{x.state}</td>
                <td className="num">{int(x.heads)}</td><td className="num">{docsBuilt[x.id] ?? 0}</td>
                <td><div className="pct"><span style={{ width: `${pct}%` }} /></div><span className="small">{pct}% · {at + 1} of {MONTH_STEPS.length} steps</span></td></tr>
            );
          })}</tbody>
        </table></div>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h3>{ym} progress</h3>
        <table className="data"><tbody>{d.sites.map((x) => {
          const at = x.status ? MONTH_STEPS.indexOf(x.status) : -1;
          return (
            <tr key={x.id}><td><b>{x.name}</b><div className="small muted">{x.code}</div></td>
              <td><div className="steps">{MONTH_STEPS.map((st, i) => <span key={st} className={`step ${i <= at ? "done" : i === at + 1 ? "next" : ""}`}>{STEP_LABEL[st]}</span>)}</div></td>
              <td className="nowrap">{x.period_id ? <Link className="btn small" href={`/monthly/${x.period_id}`}>Open month</Link> : <Link className="btn small" href="/monthly">Start month</Link>}</td></tr>
          );
        })}</tbody></table>
      </div>
      <div className="grid g2">
        <div className="card"><h3>Documents to download ({ym})</h3>
          {periods ? <table className="data"><tbody>
            {[["wage-register", "Register of wages"], ["wage-slips", "Wage slips"], ["muster-roll", "Muster roll"], ["employment-register", "Register of workmen"]].map(([k, l]) => (
              <tr key={k}><td>{l}</td><td className="nowrap small"><Link href={`/reports/print/${k}?periods=${periods}`}>View</Link> · <a href={`/api/docs/${k}?periods=${periods}&format=pdf`}>PDF</a></td></tr>
            ))}
          </tbody></table> : <p className="small muted">The month is not opened yet.</p>}
          <div className="btnrow"><Link className="btn small secondary" href="/statutory">All acts and documents</Link></div></div>
        <div className="card"><h3>Needs attention</h3><AlertsPanel alerts={alerts} limit={8} /></div>
      </div>
      <div className="grid g3">
        <div className="card"><h3>By skill</h3><Pie data={p.bySkill} /></div>
        <div className="card"><h3>Gender</h3><Pie data={p.gender} /></div>
        <div className="card"><h3>Missing details</h3><HBarList data={p.kyc} /></div>
      </div>
    </>
  );
}
