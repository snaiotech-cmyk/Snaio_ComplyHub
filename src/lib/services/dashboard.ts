import { sql } from "drizzle-orm";
import type { DB } from "../db";

const n = (v: unknown) => Number(v ?? 0);

export async function dashboard(db: DB, tenantId: number) {
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = today.slice(0, 8) + "01";
  const q = async <T extends Record<string, unknown>>(s: ReturnType<typeof sql>) => (await db.execute(s)) as unknown as T[];

  const [counts] = await q<Record<string, unknown>>(sql`
    select
      (select count(*) from employees where tenant_id = ${tenantId} and status = 'Active') as employees,
      (select count(*) from placements where tenant_id = ${tenantId} and status = 'Active') as placements,
      (select count(*) from sites where tenant_id = ${tenantId} and status = 'Active') as sites,
      (select count(*) from clients where tenant_id = ${tenantId} and status = 'Active') as clients,
      (select count(*) from placements where tenant_id = ${tenantId} and date_of_joining >= ${monthStart}) as joiners,
      (select count(*) from placements where tenant_id = ${tenantId} and date_of_exit >= ${monthStart}) as exits,
      (select count(*) from placements where tenant_id = ${tenantId} and status = 'Active' and min_wage_check like 'BELOW%') as below_min,
      (select count(*) from placements where tenant_id = ${tenantId} and status = 'Active' and min_wage_check like 'Not checked%') as min_unchecked,
      (select count(*) from employees where tenant_id = ${tenantId} and status = 'Active' and coalesce(uan,'') = '') as no_uan,
      (select count(*) from employees where tenant_id = ${tenantId} and status = 'Active' and coalesce(esi_no,'') = '') as no_esi,
      (select count(*) from employees where tenant_id = ${tenantId} and status = 'Active' and (coalesce(account_number,'') = '' or coalesce(ifsc,'') = '')) as no_bank,
      (select count(*) from employees where tenant_id = ${tenantId} and status = 'Active' and coalesce(aadhaar,'') = '') as no_aadhaar,
      (select count(*) from bug_reports where tenant_id = ${tenantId} and status in ('Open','In Progress')) as open_bugs,
      (select count(*) from minimum_wages where tenant_id = ${tenantId} and active) as min_wage_rows,
      (select count(*) from statutory_configs where tenant_id = ${tenantId} and active and not verified) as unverified_rules
  `);
  const gender = await q<{ k: string; v: number }>(sql`select coalesce(gender,'Not given') as k, count(*)::int as v from employees where tenant_id = ${tenantId} and status = 'Active' group by 1 order by 2 desc`);
  const states = await q<{ k: string; v: number }>(sql`select s.state_name as k, count(*)::int as v from placements p join sites s on s.id = p.site_id where p.tenant_id = ${tenantId} and p.status = 'Active' group by 1 order by 2 desc`);
  const skills = await q<{ k: string; v: number }>(sql`select skill as k, count(*)::int as v from placements where tenant_id = ${tenantId} and status = 'Active' group by 1 order by 2 desc`);
  const statuses = await q<{ k: string; v: number }>(sql`select status as k, count(*)::int as v from periods where tenant_id = ${tenantId} group by 1`);
  const trend = await q<{ y: number; m: number; heads: number; gross: number; net: number; pf: number; esi: number; pt: number; lwf: number; tds: number }>(sql`
    select pe.year as y, pe.month as m, count(*)::int as heads, sum(r.gross)::float as gross, sum(r.net_pay)::float as net,
      sum(r.epf_employee + r.epf_employer)::float as pf, sum(r.esi_employee + r.esi_employer)::float as esi, sum(r.pt)::float as pt,
      sum(r.lwf_employee + r.lwf_employer)::float as lwf, sum(r.tds)::float as tds
    from payroll_records r join periods pe on pe.id = r.period_id
    where r.tenant_id = ${tenantId} group by 1, 2 order by 1 desc, 2 desc limit 6`);
  const pending = await q<{ id: number; y: number; m: number; site: string; status: string }>(sql`
    select pe.id, pe.year as y, pe.month as m, s.site_code as site, pe.status from periods pe join sites s on s.id = pe.site_id
    where pe.tenant_id = ${tenantId} and pe.status <> 'Locked' order by pe.year, pe.month, s.site_code limit 12`);
  const contracts = await q<{ name: string; end: string }>(sql`
    select client_name as name, contract_end::text as end from clients where tenant_id = ${tenantId} and status = 'Active' and contract_end is not null and contract_end <= (current_date + 60) order by contract_end limit 5`);
  const lastY = Number(monthStart.slice(5, 7)) === 1 ? Number(monthStart.slice(0, 4)) - 1 : Number(monthStart.slice(0, 4));
  const lastM = Number(monthStart.slice(5, 7)) === 1 ? 12 : Number(monthStart.slice(5, 7)) - 1;
  const sites = await q<{ id: number; code: string; name: string; state: string; client: string; heads: number; men: number; women: number; below: number; no_uan: number; no_esi: number; no_bank: number; status: string | null; period_id: number | null }>(sql`
    select s.id, s.site_code as code, s.site_name as name, s.state_name as state, c.client_name as client,
      count(p.id)::int as heads,
      count(p.id) filter (where coalesce(e.gender, '') not like 'F%')::int as men,
      count(p.id) filter (where e.gender like 'F%')::int as women,
      count(p.id) filter (where p.min_wage_check like 'BELOW%')::int as below,
      count(p.id) filter (where coalesce(e.uan, '') = '')::int as no_uan,
      count(p.id) filter (where coalesce(e.esi_no, '') = '')::int as no_esi,
      count(p.id) filter (where coalesce(e.account_number, '') = '' or coalesce(e.ifsc, '') = '')::int as no_bank,
      (select pe.status from periods pe where pe.site_id = s.id and pe.year = ${lastY} and pe.month = ${lastM}) as status,
      (select pe.id from periods pe where pe.site_id = s.id and pe.year = ${lastY} and pe.month = ${lastM}) as period_id
    from sites s join clients c on c.id = s.client_id
    left join placements p on p.site_id = s.id and p.status = 'Active'
    left join employees e on e.id = p.employee_id
    where s.tenant_id = ${tenantId} and s.status = 'Active'
    group by s.id, c.client_name order by count(p.id) desc, s.site_code`);
  const c = Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, n(v)])) as Record<string, number>;
  const [lic] = await q<{ till: string | null }>(sql`select licence_valid_till::text as till from company_profile where tenant_id = ${tenantId}`);
  return { c, gender, states, skills, statuses, trend: trend.reverse(), pending, contracts, sites, lastMonth: { y: lastY, m: lastM }, licenceTill: lic?.till ?? null };
}
