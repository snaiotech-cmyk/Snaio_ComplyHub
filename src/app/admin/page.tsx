import Link from "next/link";
import { HBarList, MonthBars, Pie } from "@/components/charts";
import { Kpi, PageHead } from "@/components/ui";
import { getDb } from "@/lib/db";
import { dmy, inr, int } from "@/lib/format";
import { bugCounts } from "@/lib/services/bugs";
import { chatUnread } from "@/lib/services/chat";
import { mailConfigured } from "@/lib/services/mail";
import { unreadCount } from "@/lib/services/notify";
import { ensurePackages, ensurePlans } from "@/lib/services/plans";
import { listPayments, platformStats, renewalReminders } from "@/lib/services/platform";

export const metadata = { title: "Developer Admin" };

const rs = (n: number) => `Rs ${inr(n, 0)}`;
const mon = (ym: string) => new Date(`${ym}-01T00:00:00Z`).toLocaleString("en-IN", { month: "short", timeZone: "UTC" }) + " '" + ym.slice(2, 4);

export default async function AdminDashboard() {
  const db = getDb();
  const mailOn = await mailConfigured(db);
  await ensurePlans(db);
  await ensurePackages(db);
  await renewalReminders(db);
  const [s, bugs, chats, notes, pays] = await Promise.all([platformStats(db), bugCounts(db), chatUnread(db, "developer", null), unreadCount(db, null), listPayments(db)]);
  const c = s.counts;
  return (
    <>
      <PageHead title="Developer Admin dashboard" sub="Every client company at a glance: licences, usage, renewals, revenue, bugs and messages." />
      {!mailOn ? <div className="alert warn">Email is not set up. Nothing is emailed; <Link href="/admin/email">set up email</Link>, and see <Link href="/admin/outbox">Email outbox</Link> for what would have gone.</div> : null}
      <div className="grid g4">
        <Kpi tone={1} label="Client companies" value={int(c.total)} sub={`${c.active} paid · ${c.trial} on free month`} />
        <Kpi tone={2} label="Revenue this year" value={rs(s.revenue.year)} sub={`${rs(s.revenue.month)} this month · ${rs(s.revenue.all)} in all`} />
        <Kpi tone={3} label="Recurring value (paid, per year)" value={rs(s.revenue.recurring)} sub="List or agreed price of active licences" />
        <Kpi tone={4} label="Unused" value={int(c.unused)} sub={`No sign-in for 30 days · ${c.expired} expired · ${c.suspended} suspended`} />
      </div>
      <div className="grid g4" style={{ marginTop: 14 }}>
        <Kpi tone={5} label="Open bugs" value={<Link href="/admin/bugs">{int(bugs.open)}</Link>} sub={`High ${bugs.byPriority.High} · Medium ${bugs.byPriority.Medium} · Low ${bugs.byPriority.Low}`} />
        <Kpi tone={6} label="Unread chat" value={<Link href="/admin/chat">{int(chats)}</Link>} sub={`${notes} unread notifications`} />
        <Kpi tone={2} label="Usage" value={int(s.usage.employees)} sub={`active employees · ${int(s.usage.sites)} sites · ${int(s.usage.users)} logins`} />
        <Kpi tone={3} label="To renew (30 days)" value={int(s.renewalsDue.length + s.trialsEnding.length)} sub={`${s.trialsEnding.length} free months end this week`} />
      </div>
      <div className="grid g3" style={{ marginTop: 14 }}>
        <div className="card"><h3>Licences by plan</h3><Pie data={s.byPlan.map((p) => ({ label: p.name, value: p.total }))} /></div>
        <div className="card"><h3>Licence status</h3>
          <Pie data={[{ label: "Paid, active", value: c.active, color: "#10b981" }, { label: "Free month", value: c.trial, color: "#0ea5e9" }, { label: "Expired", value: c.expired, color: "#f59e0b" }, { label: "Suspended", value: c.suspended, color: "#ef4444" }]} />
        </div>
        <div className="card"><h3>Payments received</h3><MonthBars data={s.revenue.byMonth.map((m) => ({ label: mon(m.ym), value: m.amount }))} format={rs} /></div>
      </div>
      <div className="grid g3">
        <div className="card"><h3>Paid and trial by plan</h3>
          <table className="data"><thead><tr><th>Plan</th><th className="num">Companies</th><th className="num">Paid</th><th className="num">Free month</th></tr></thead><tbody>
            {s.byPlan.map((p) => <tr key={p.code}><td>{p.name}</td><td className="num">{p.total}</td><td className="num">{p.active}</td><td className="num">{p.trial}</td></tr>)}
          </tbody></table></div>
        <div className="card"><h3>Biggest companies (employees)</h3>
          <HBarList data={[...s.companies].sort((a, b) => b.employees - a.employees).slice(0, 8).map((x) => ({ label: x.name.slice(0, 22), value: x.employees }))} /></div>
        <div className="card"><h3>Bugs by status</h3>
          <HBarList data={Object.entries(bugs.byStatus).map(([label, value]) => ({ label, value }))} /></div>
      </div>
      <div className="grid g2">
        <div className="card"><h3>Renewals and free months ending</h3>
          {s.trialsEnding.length + s.renewalsDue.length ? <table className="data"><thead><tr><th>Company</th><th>Plan</th><th>Ends</th><th className="num">Days</th><th className="num">Price</th></tr></thead><tbody>
            {[...s.trialsEnding, ...s.renewalsDue].sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0)).map((x) => (
              <tr key={x.id}><td><Link href={`/admin/tenants/${x.id}`}>{x.name}</Link></td><td>{s.planName.get(x.planCode) ?? x.planCode}</td>
                <td>{x.status === "trial" ? "Free month " : "Licence "}{dmy(x.status === "trial" ? x.trialEndsAt : x.validTill)}</td><td className="num">{x.daysLeft}</td><td className="num">{x.price == null ? "" : rs(x.price)}</td></tr>
            ))}</tbody></table> : <p className="small muted">Nothing ends in the next 30 days.</p>}
          <p className="small muted">Companies get a reminder 7 days and 1 day before the end, in the app and by email.</p>
        </div>
        <div className="card"><h3>Unused companies</h3>
          {s.companies.filter((x) => x.unused).length ? <table className="data"><tbody>
            {s.companies.filter((x) => x.unused).slice(0, 12).map((x) => <tr key={x.id}><td><Link href={`/admin/tenants/${x.id}`}>{x.name}</Link></td><td className="small">{x.lastLogin ? `last sign-in ${dmy(x.lastLogin.toISOString())}` : "never signed in"}</td><td><Link href={`/admin/chat/${x.id}`}>Chat</Link></td></tr>)}
          </tbody></table> : <p className="small muted">Every company signed in within 30 days.</p>}
        </div>
      </div>
      <div className="card"><h3>Latest payments</h3>
        {pays.length ? <table className="data"><thead><tr><th>Date</th><th>Company</th><th className="num">Amount</th><th>Plan</th><th>Valid till</th><th>Reference</th></tr></thead><tbody>
          {pays.slice(0, 15).map(({ p, company }) => <tr key={p.id}><td>{dmy(p.createdAt.toISOString())}</td><td><Link href={`/admin/tenants/${p.tenantId}`}>{company}</Link></td><td className="num">{rs(p.amount)}</td><td>{p.planCode} {p.cycle}</td><td>{dmy(p.validTill)}</td><td className="small">{p.reference}</td></tr>)}
        </tbody></table> : <p className="small muted">No payments yet. Record one on a company&apos;s page.</p>}
      </div>
    </>
  );
}
