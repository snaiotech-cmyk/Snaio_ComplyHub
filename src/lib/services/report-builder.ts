/**
 * Custom report builder: pick a dataset, the columns and the filters; see the rows, download them, save the report.
 * Every query is limited to the person's sites. Column keys are a fixed list (never user text in SQL).
 */
import { sql, type SQL } from "drizzle-orm";
import type { DB } from "../db";

export interface ColumnDef { key: string; label: string; sql: SQL; num?: boolean }
export interface Dataset { key: string; label: string; months: boolean; columns: ColumnDef[]; from: SQL; siteCol: SQL; monthCol?: SQL; order: SQL }

const c = (key: string, label: string, s: SQL, num = false): ColumnDef => ({ key, label, sql: s, num });

export const DATASETS: Dataset[] = [
  {
    key: "employees", label: "Employees", months: false,
    from: sql`employees e join placements p on p.employee_id = e.id and p.id = (select max(p2.id) from placements p2 where p2.employee_id = e.id) join sites s on s.id = p.site_id left join departments d on d.id = e.department_id`,
    siteCol: sql`s.id`, order: sql`e.employee_code`,
    columns: [
      c("code", "Employee ID", sql`e.employee_code`), c("name", "Name", sql`e.name`), c("gender", "Gender", sql`e.gender`), c("dob", "Date of birth", sql`e.date_of_birth`),
      c("department", "Department", sql`d.name`), c("site", "Site", sql`s.site_name`), c("siteCode", "Site code", sql`s.site_code`), c("state", "State", sql`s.state_name`),
      c("designation", "Designation", sql`p.designation`), c("skill", "Skill", sql`p.skill`), c("doj", "Date of joining", sql`p.date_of_joining`), c("doe", "Date of exit", sql`p.date_of_exit`),
      c("status", "Status", sql`e.status`), c("uan", "UAN", sql`e.uan`), c("esi", "ESI number", sql`e.esi_no`), c("mobile", "Mobile", sql`e.contact_no`),
      c("gross", "Gross per month", sql`(p.basic + p.da + p.hra + p.conveyance + p.special)`, true),
    ],
  },
  {
    key: "payroll", label: "Payroll", months: true,
    from: sql`payroll_records r join periods pe on pe.id = r.period_id join sites s on s.id = pe.site_id join employees e on e.id = r.employee_id`,
    siteCol: sql`s.id`, monthCol: sql`(pe.year * 100 + pe.month)`, order: sql`pe.year, pe.month, s.site_code, e.employee_code`,
    columns: [
      c("month", "Month", sql`(pe.year || '-' || lpad(pe.month::text, 2, '0'))`), c("site", "Site", sql`s.site_name`), c("code", "Employee ID", sql`e.employee_code`), c("name", "Name", sql`e.name`),
      c("paidDays", "Paid days", sql`r.paid_days`, true), c("gross", "Gross", sql`r.gross`, true), c("epf", "PF (employee)", sql`r.epf_employee`, true), c("esi", "ESI (employee)", sql`r.esi_employee`, true),
      c("pt", "Professional tax", sql`r.pt`, true), c("lwf", "LWF", sql`r.lwf_employee`, true), c("tds", "TDS", sql`r.tds`, true), c("deductions", "Total deductions", sql`r.total_deductions`, true),
      c("net", "Net pay", sql`r.net_pay`, true), c("ctc", "Cost to company", sql`r.ctc`, true), c("status", "Month status", sql`pe.status`),
    ],
  },
  {
    key: "attendance", label: "Attendance", months: true,
    from: sql`attendance a join periods pe on pe.id = a.period_id join sites s on s.id = pe.site_id join placements p on p.id = a.placement_id join employees e on e.id = p.employee_id`,
    siteCol: sql`s.id`, monthCol: sql`(pe.year * 100 + pe.month)`, order: sql`pe.year, pe.month, s.site_code, e.employee_code`,
    columns: [
      c("month", "Month", sql`(pe.year || '-' || lpad(pe.month::text, 2, '0'))`), c("site", "Site", sql`s.site_name`), c("code", "Employee ID", sql`e.employee_code`), c("name", "Name", sql`e.name`),
      c("worked", "Days worked", sql`a.worked`, true), c("wo", "Weekly offs", sql`a.weekly_offs`, true), c("ph", "Holidays", sql`a.holidays`, true), c("cl", "CL", sql`a.cl`, true),
      c("sl", "SL", sql`a.sl`, true), c("el", "EL", sql`a.el`, true), c("lop", "Loss of pay", sql`a.lop`, true), c("paid", "Paid days", sql`a.paid_days`, true), c("ot", "OT hours", sql`a.ot_hours`, true),
    ],
  },
  {
    key: "maternity", label: "Maternity benefit", months: false,
    from: sql`maternity_records m join placements p on p.id = m.placement_id join employees e on e.id = p.employee_id join sites s on s.id = p.site_id left join (select placement_id, sum(maternity_days) d, sum(maternity_pay) a from payroll_records group by placement_id) pr on pr.placement_id = p.id`,
    siteCol: sql`s.id`, order: sql`m.leave_from desc, e.employee_code`,
    columns: [
      c("code", "Employee ID", sql`e.employee_code`), c("name", "Name", sql`e.name`), c("site", "Site", sql`s.site_name`), c("event", "Event", sql`m.event_type`),
      c("from", "Leave from", sql`m.leave_from`), c("to", "Leave to", sql`m.leave_to`), c("paidBy", "Benefit paid by", sql`m.paid_by`), c("eventDate", "Date of event", sql`m.event_date`),
      c("days", "Days in payroll", sql`coalesce(pr.d, 0)`, true), c("pay", "Salary paid by the company", sql`coalesce(pr.a, 0)`, true), c("advance", "Advance benefit", sql`m.advance_amount`, true),
      c("balance", "Balance benefit", sql`m.balance_amount`, true), c("bonus", "Medical bonus", sql`m.medical_bonus_amount`, true), c("notice", "Notice date", sql`m.notice_date`), c("designation", "Designation", sql`p.designation`),
    ],
  },
];

export const getDataset = (key: string) => DATASETS.find((d) => d.key === key) ?? DATASETS[0];
const ym = (v: string) => (/^\d{4}-\d{2}$/.test(v) ? Number(v.slice(0, 4)) * 100 + Number(v.slice(5, 7)) : null);

export async function runReport(db: DB, tenantId: number, siteIds: number[] | null, datasetKey: string, columns: string[], filters: { site?: string; from?: string; to?: string; status?: string }, limit = 2000) {
  const ds = getDataset(datasetKey);
  const cols = ds.columns.filter((x) => columns.includes(x.key));
  const use = cols.length ? cols : ds.columns.slice(0, 6);
  const where: SQL[] = [sql`e.tenant_id = ${tenantId}`];
  if (siteIds) where.push(siteIds.length ? sql`${ds.siteCol} in (${sql.join(siteIds.map((i) => sql`${i}`), sql`, `)})` : sql`false`);
  const site = Number(filters.site);
  if (site) where.push(sql`${ds.siteCol} = ${site}`);
  if (ds.monthCol) {
    const f = ym(filters.from ?? ""), t = ym(filters.to ?? "");
    if (f) where.push(sql`${ds.monthCol} >= ${f}`);
    if (t) where.push(sql`${ds.monthCol} <= ${t}`);
  }
  if (ds.key === "employees" && filters.status) where.push(sql`e.status = ${filters.status}`);
  const select = sql.join(use.map((x) => sql`${x.sql} as ${sql.identifier(x.key)}`), sql`, `);
  const rows = (await db.execute(sql`select ${select} from ${ds.from} where ${sql.join(where, sql` and `)} order by ${ds.order} limit ${limit}`)) as unknown as Record<string, unknown>[];
  const totals: Record<string, number> = {};
  for (const x of use) if (x.num) totals[x.key] = rows.reduce((s, r) => s + (Number(r[x.key]) || 0), 0);
  return { dataset: ds, columns: use, rows, totals, capped: rows.length >= limit };
}

export function toCsv(columns: ColumnDef[], rows: Record<string, unknown>[]) {
  const esc = (v: unknown) => { const t = v == null ? "" : String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  return [columns.map((x) => esc(x.label)).join(","), ...rows.map((r) => columns.map((x) => esc(r[x.key])).join(","))].join("\n") + "\n";
}
