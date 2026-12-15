/**
 * Data for the role dashboards: HRMS strategy (headcount, joiners and leavers, attrition, payroll and cost),
 * employees (by site, state, skill, gender, age; KYC gaps), statutory (dues, filings, documents generated),
 * licence use, and the alert list. With siteIds, only those sites (Site HR, Division Manager, or a site opened).
 */
import { sql } from "drizzle-orm";
import type { DB } from "../db";
import { AGE_BANDS, ageBand, attritionPct, monthsEnding, wageMonth, type YM } from "../insights";
import { monthLabel } from "../format";
import { LIMIT_KEYS, LIMIT_LABELS, type LimitKey } from "../plans";
import { monthGuideFor, todayIso } from "./guide";
import { tenantAccess, usage } from "./plans";

const q = async <T>(db: DB, s: ReturnType<typeof sql>) => (await db.execute(s)) as unknown as T[];
const scope = (siteIds: number[] | null | undefined, col: string) =>
  siteIds ? (siteIds.length ? sql`and ${sql.raw(col)} in (${sql.join(siteIds.map((i) => sql`${i}`), sql`, `)})` : sql`and false`) : sql``;
/** Latest wage month with payroll for these sites (or last month), see wageMonth. */
export async function currentWageMonth(db: DB, tenantId: number, siteIds?: number[] | null, today = todayIso()): Promise<YM> {
  const [r] = await q<{ ym: number | null }>(db, sql`select max(pe.year * 100 + pe.month)::int as ym from periods pe
    where pe.tenant_id = ${tenantId} and exists (select 1 from payroll_records r where r.period_id = pe.id) ${scope(siteIds, "pe.site_id")}`);
  return wageMonth(today, r?.ym ? { y: Math.floor(r.ym / 100), m: r.ym % 100 } : null);
}

const label = (x: YM) => monthLabel(x.y, x.m, true).replace(" 20", " '");

export async function strategy(db: DB, tenantId: number, siteIds?: number[] | null, today = todayIso()) {
  const months = monthsEnding(await currentWageMonth(db, tenantId, siteIds, today), 12);
  const from = `${months[0].y}-${String(months[0].m).padStart(2, "0")}-01`;
  const pay = await q<{ y: number; m: number; heads: number; gross: number; net: number; cost: number; pf: number; esi: number; pt: number; lwf: number; tds: number }>(db, sql`
    select pe.year as y, pe.month as m, count(*)::int as heads, sum(r.gross)::float as gross, sum(r.net_pay)::float as net,
      sum(r.gross + r.epf_employer + r.esi_employer + r.lwf_employer)::float as cost,
      sum(r.epf_employee + r.epf_employer)::float as pf, sum(r.esi_employee + r.esi_employer)::float as esi, sum(r.pt)::float as pt,
      sum(r.lwf_employee + r.lwf_employer)::float as lwf, sum(r.tds)::float as tds
    from payroll_records r join periods pe on pe.id = r.period_id
    where r.tenant_id = ${tenantId} and (pe.year * 100 + pe.month) between ${months[0].y * 100 + months[0].m} and ${months[11].y * 100 + months[11].m} ${scope(siteIds, "pe.site_id")}
    group by 1, 2 order by 1, 2`);
  const moves = await q<{ ym: string; joined: number; left: number }>(db, sql`
    select ym, sum(j)::int as joined, sum(l)::int as left from (
      select to_char(date_of_joining, 'YYYY-MM') as ym, 1 as j, 0 as l from placements where tenant_id = ${tenantId} and date_of_joining >= ${from}::date ${scope(siteIds, "site_id")}
      union all
      select to_char(date_of_exit, 'YYYY-MM'), 0, 1 from placements where tenant_id = ${tenantId} and date_of_exit >= ${from}::date ${scope(siteIds, "site_id")}
    ) x group by ym`);
  const key = (x: YM) => `${x.y}-${String(x.m).padStart(2, "0")}`;
  const series = months.map((x) => {
    const p = pay.find((r) => r.y === x.y && r.m === x.m);
    const mv = moves.find((r) => r.ym === key(x));
    return { ...x, label: label(x), heads: p?.heads ?? 0, gross: p?.gross ?? 0, net: p?.net ?? 0, cost: p?.cost ?? 0, joined: mv?.joined ?? 0, left: mv?.left ?? 0 };
  });
  const paid = series.filter((s) => s.heads > 0);
  const avgHeads = paid.length ? paid.reduce((t, s) => t + s.heads, 0) / paid.length : 0;
  const leavers = series.reduce((t, s) => t + s.left, 0);
  const last = [...pay].pop();
  const split = last ? (await q<Record<string, number>>(db, sql`
    select sum(r.basic)::float as basic, sum(r.da)::float as da, sum(r.hra)::float as hra, sum(r.conveyance + r.special + r.other_earnings)::float as allowances,
      sum(r.ot_wages)::float as ot, sum(r.epf_employer)::float as pf, sum(r.esi_employer)::float as esi, sum(r.lwf_employer)::float as lwf
    from payroll_records r join periods pe on pe.id = r.period_id
    where r.tenant_id = ${tenantId} and pe.year = ${last.y} and pe.month = ${last.m} ${scope(siteIds, "pe.site_id")}`))[0] : null;
  const bySite = last ? await q<{ site: string; heads: number; gross: number; cost: number }>(db, sql`
    select s.site_name as site, count(*)::int as heads, sum(r.gross)::float as gross, sum(r.gross + r.epf_employer + r.esi_employer + r.lwf_employer)::float as cost
    from payroll_records r join periods pe on pe.id = r.period_id join sites s on s.id = pe.site_id
    where r.tenant_id = ${tenantId} and pe.year = ${last.y} and pe.month = ${last.m} ${scope(siteIds, "pe.site_id")}
    group by s.site_name order by 4 desc`) : [];
  return {
    series, last: last ? { ...last, label: monthLabel(last.y, last.m, true) } : null,
    attrition: attritionPct(leavers, avgHeads), leavers, joiners: series.reduce((t, s) => t + s.joined, 0), avgHeads: Math.round(avgHeads),
    ctc: split ? [
      { label: "Basic", value: split.basic }, { label: "DA", value: split.da }, { label: "HRA", value: split.hra }, { label: "Allowances", value: split.allowances },
      { label: "Overtime", value: split.ot }, { label: "PF (employer)", value: split.pf }, { label: "ESI (employer)", value: split.esi }, { label: "LWF (employer)", value: split.lwf },
    ].map((x) => ({ ...x, value: Math.round(x.value ?? 0) })).filter((x) => x.value > 0) : [],
    bySite: bySite.map((s) => ({ ...s, perHead: s.heads ? Math.round(s.cost / s.heads) : 0 })),
  };
}

export async function people(db: DB, tenantId: number, siteIds?: number[] | null, today = todayIso()) {
  const rows = await q<{ dob: string | null; gender: string | null; uan: string | null; esi: string | null; bank: boolean; aadhaar: string | null; pan: string | null }>(db, sql`
    select e.date_of_birth::text as dob, e.gender, e.uan, e.esi_no as esi, (coalesce(e.account_number,'') <> '' and coalesce(e.ifsc,'') <> '') as bank, e.aadhaar, e.pan
    from employees e where e.tenant_id = ${tenantId} and e.status = 'Active'
      ${siteIds ? sql`and e.id in (select employee_id from placements where status = 'Active' ${scope(siteIds, "site_id")})` : sql``}`);
  const count = (f: (r: (typeof rows)[number]) => string) => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(f(r), (m.get(f(r)) ?? 0) + 1);
    return [...m].map(([k, v]) => ({ label: k, value: v })).sort((a, b) => b.value - a.value);
  };
  const ages = count((r) => ageBand(r.dob, today));
  const bySite = await q<{ label: string; value: number }>(db, sql`
    select s.site_name as label, count(*)::int as value from placements p join sites s on s.id = p.site_id
    where p.tenant_id = ${tenantId} and p.status = 'Active' ${scope(siteIds, "p.site_id")} group by 1 order by 2 desc`);
  const byState = await q<{ label: string; value: number }>(db, sql`
    select s.state_name as label, count(*)::int as value from placements p join sites s on s.id = p.site_id
    where p.tenant_id = ${tenantId} and p.status = 'Active' ${scope(siteIds, "p.site_id")} group by 1 order by 2 desc`);
  const bySkill = await q<{ label: string; value: number }>(db, sql`
    select coalesce(nullif(skill,''),'Not given') as label, count(*)::int as value from placements where tenant_id = ${tenantId} and status = 'Active' ${scope(siteIds, "site_id")} group by 1 order by 2 desc`);
  const ending = await q<{ name: string; end: string }>(db, sql`
    select client_name as name, contract_end::text as end from clients where tenant_id = ${tenantId} and status = 'Active' and contract_end is not null
      and contract_end <= (current_date + 90) ${siteIds ? sql`and id in (select client_id from sites where true ${scope(siteIds, "id")})` : sql``} order by contract_end limit 10`);
  const blank = (v: string | null) => !v || !v.trim();
  return {
    total: rows.length, bySite, byState, bySkill,
    gender: count((r) => (r.gender?.startsWith("F") ? "Female" : r.gender?.startsWith("M") ? "Male" : r.gender ? r.gender : "Not given")),
    ages: AGE_BANDS.map((b) => ({ label: b, value: ages.find((a) => a.label === b)?.value ?? 0 })).filter((a) => a.value > 0 || a.label !== "Not given"),
    kyc: [
      { label: "UAN", value: rows.filter((r) => blank(r.uan)).length }, { label: "ESI number", value: rows.filter((r) => blank(r.esi)).length },
      { label: "Bank account / IFSC", value: rows.filter((r) => !r.bank).length }, { label: "Aadhaar", value: rows.filter((r) => blank(r.aadhaar)).length },
      { label: "PAN", value: rows.filter((r) => blank(r.pan)).length },
    ],
    kycComplete: rows.filter((r) => !blank(r.uan) && !blank(r.esi) && r.bank && !blank(r.aadhaar)).length,
    contractsEnding: ending,
  };
}

const FILING_STEPS = ["bank-file", "tds-paid", "registers", "pf-ecr", "esi-file", "lwf-paid", "pt-paid", "auditor"];

/** Last wage month's dues and filings (company-wide), and documents generated this month. */
export async function statutoryDash(db: DB, tenantId: number, siteIds?: number[] | null, userId?: number, today = todayIso()) {
  const lastYm = await currentWageMonth(db, tenantId, null, today);
  const { steps, facts } = await monthGuideFor(db, tenantId, lastYm.y, lastYm.m, today);
  const filings = steps.filter((s) => FILING_STEPS.includes(s.key) && s.state !== "na");
  const visible = siteIds ? sql`and (g.user_id = ${userId ?? -1} or (jsonb_array_length(g.site_ids) > 0 and not exists (select 1 from jsonb_array_elements_text(g.site_ids) s where s::int <> all(${sql.raw(`ARRAY[${siteIds.length ? siteIds.map(Number).join(",") : "-1"}]::int[]`)}))))` : sql``;
  const generated = await q<{ label: string; value: number }>(db, sql`
    select g.title as label, count(*)::int as value from generated_docs g
    where g.tenant_id = ${tenantId} and g.created_at >= date_trunc('month', now()) ${visible} group by 1 order by 2 desc limit 10`);
  const [acts] = await q<{ acts: number; docs: number; unverified: number }>(db, sql`
    select (select count(*) from acts where tenant_id = ${tenantId} and active)::int as acts,
      (select count(*) from act_documents d join acts a on a.id = d.act_id where d.tenant_id = ${tenantId} and d.active and a.active)::int as docs,
      ((select count(*) from acts where tenant_id = ${tenantId} and active and not verified) + (select count(*) from act_documents where tenant_id = ${tenantId} and active and not verified))::int as unverified`);
  const t = facts.totals;
  return {
    month: { ...lastYm, label: monthLabel(lastYm.y, lastYm.m, true) },
    dues: [{ label: "PF", value: Math.round(t.pf) }, { label: "ESI", value: Math.round(t.esi) }, { label: "PT", value: Math.round(t.pt) }, { label: "LWF", value: Math.round(t.lwf) }, { label: "TDS", value: Math.round(t.tds) }],
    filings, filed: filings.filter((s) => s.state === "done").length, overdue: filings.filter((s) => s.state === "overdue").length,
    generated, generatedTotal: generated.reduce((s, g) => s + g.value, 0), acts: acts ?? { acts: 0, docs: 0, unverified: 0 },
  };
}

/** Plan, limits used vs allowed, add-ons and renewal. */
export async function licenceDash(db: DB, tenantId: number) {
  const [a, used] = await Promise.all([tenantAccess(db, tenantId), usage(db, tenantId)]);
  const limits = LIMIT_KEYS.filter((k) => a.limits[k] !== 0 || used[k] > 0).map((k: LimitKey) => ({ key: k, label: LIMIT_LABELS[k], used: used[k], max: a.limits[k] ?? null }));
  const t = a.tenant;
  return {
    plan: a.plan?.name ?? t.planCode, status: t.status, cycle: t.billingCycle, quantity: t.quantity, validTill: t.validTill, trialEndsAt: t.trialEndsAt,
    addons: LIMIT_KEYS.filter((k) => (a.settings.addons?.[k] ?? 0) > 0).map((k) => ({ label: LIMIT_LABELS[k], value: a.settings.addons![k]! })),
    packages: a.settings.packages ?? [], price: a.price, limits, features: a.features.length,
  };
}
