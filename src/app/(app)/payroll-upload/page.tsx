import Link from "next/link";
import { and, asc, eq, inArray } from "drizzle-orm";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { sites } from "@/lib/db/schema";
import { inr, monthLabel } from "@/lib/format";
import { FIGURE_COLUMNS, uploadedMonths } from "@/lib/services/payroll-import";
import { uploadFiguresAction, uploadSalariesAction } from "./actions";

export const metadata = { title: "Payroll" };

function lastMonth() {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Standard plan: the month's payroll figures from the company's own payroll, uploaded to make the documents. */
export default async function PayrollUpload({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser("payroll-import");
  const db = getDb();
  const list = await db.select().from(sites).where(and(eq(sites.tenantId, u.tenantId), eq(sites.status, "Active"), u.siteIds ? inArray(sites.id, u.siteIds.length ? u.siteIds : [-1]) : undefined)).orderBy(asc(sites.siteCode));
  const months = await uploadedMonths(db, u.tenantId, u.siteIds ?? undefined);
  const ym = /^\d{4}-\d{2}$/.test(one(sp.m)) ? one(sp.m) : lastMonth();
  return (
    <>
      <PageHead title="Payroll" sub="Two ways, pick the one that suits you each month: run the payroll here, or upload the figures from the payroll you already ran elsewhere. Either way every register, return and file is made from it." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {list.length ? (
        <div className="card">
          <h3>Option A: run the payroll here</h3>
          <ol className="small" style={{ lineHeight: 1.9 }}>
            <li><b>Salaries</b> (once, and when they change): download the salary sheet, fill designation, joining date and pay, upload it. Or open an employee and edit their salary.
              <form action={uploadSalariesAction} className="btnrow" style={{ marginTop: 4 }}>
                <a className="btn secondary small" href={`/api/payroll-template?site=${list[0].id}&kind=salary`}>Salary sheet</a>
                <input type="hidden" name="siteId" value={list[0].id} />
                <input type="file" name="file" accept=".xlsx,.csv" required style={{ maxWidth: 260 }} /><button className="btn small">Upload salaries</button>
              </form></li>
            <li><b>Attendance and LOP</b> for the month: <Link href="/attendance">Attendance</Link> (download the month&apos;s sheet with your employees, fill days and LOP, upload). Extra earnings or deductions: <Link href="/r/monthly-inputs">Monthly inputs</Link> and <Link href="/r/advances">Advances and fines</Link>.</li>
            <li><b>Check and approve the attendance register</b>, then <b>run payroll</b>, check it and give the final approval: <Link href="/monthly">Monthly run</Link>.</li>
            <li><b>Documents</b>: <Link href={`/statutory?step=generate&m=${ym}`}>Statutory › Generate</Link>.</li>
          </ol>
        </div>
      ) : null}
      {list.length ? <h3 style={{ margin: "16px 0 8px" }}>Option B: upload figures from your own payroll</h3> : null}
      {!list.length ? <div className="alert info">Add your site first: <Link href="/r/sites/new">Add a site</Link>. Then add your employees under <Link href="/r/employees">Employees</Link> (one by one or with the import sheet).</div> : (
        <div className="grid g2">
          <div className="card">
            <h3>1. Download the sheet</h3>
            <p className="small">Your employees are filled in. Enter the month&apos;s figures: paid days, earnings, deductions and net pay. Leave Gross, Total deductions and Net pay blank to have them added up.</p>
            <div className="btnrow">{list.map((s) => <a key={s.id} className="btn secondary" href={`/api/payroll-template?site=${s.id}`}>Sheet for {s.siteName}</a>)}</div>
            <details style={{ marginTop: 8 }}><summary className="small">The {FIGURE_COLUMNS.length} columns</summary><p className="small muted">{FIGURE_COLUMNS.map((c) => c.label).join(" · ")}</p></details>
          </div>
          <form className="card" action={uploadFiguresAction}>
            <h3>2. Upload the filled sheet</h3>
            <div className="fields">
              <div className="field"><label>Site</label><select name="siteId" defaultValue={list[0].id}>{list.map((s) => <option key={s.id} value={s.id}>{s.siteCode} · {s.siteName}</option>)}</select></div>
              <div className="field"><label>Wage month</label><input type="month" name="month" defaultValue={ym} required /></div>
              <div className="field" style={{ gridColumn: "1 / -1" }}><label>Sheet (Excel or CSV)</label><input type="file" name="file" accept=".xlsx,.csv" required /></div>
            </div>
            <p className="small muted">Uploading the same month again replaces its figures.</p>
            <div className="btnrow"><button className="btn">Upload figures</button></div>
          </form>
        </div>
      )}
      <div className="card">
        <h3>Months uploaded</h3>
        {months.length ? (
          <table className="data">
            <thead><tr><th>Month</th><th>Site</th><th className="num">Employees</th><th className="num">Gross</th><th className="num">Net pay</th><th>Status</th><th /></tr></thead>
            <tbody>{months.map((x) => {
              const key = `${x.p.year}-${String(x.p.month).padStart(2, "0")}`;
              return (
                <tr key={x.p.id}>
                  <td>{monthLabel(x.p.year, x.p.month)}</td><td>{x.site}</td><td className="num">{x.workers}</td><td className="num">{inr(x.gross)}</td><td className="num">{inr(x.net)}</td>
                  <td><Badge tone={x.workers ? "ok" : "grey"}>{x.workers ? "figures in" : "empty"}</Badge></td>
                  <td className="nowrap small"><Link href={`/statutory?step=generate&m=${key}`}>Make documents</Link> · <Link href={`/statutory?step=archive&m=${key}`}>Archive</Link></td>
                </tr>
              );
            })}</tbody>
          </table>
        ) : <p className="small muted">No month uploaded yet.</p>}
      </div>
    </>
  );
}
