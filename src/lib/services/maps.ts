/**
 * Maps and progress for every role: where the person is, what is done, what is next, what is late.
 *  - Super Admin: the company's monthly compliance steps (guide map) month by month.
 *  - Division Manager / Site HR: their sites' months (opened, attendance, payroll, sent, division approval, final, locked).
 *  - 6-month and yearly maps: one row per month with its progress, plus the half-yearly and yearly returns.
 * The assistant reads the same numbers, so the chat and the map always agree.
 */
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import type { DB } from "../db";
import { generatedDocs, periods, sites } from "../db/schema";
import { guideMonths, monthGuideFor, todayIso } from "./guide";

export interface Who { tenantId: number; role: string; siteIds: number[] | null }
export interface MonthProgress { year: number; month: number; done: number; total: number; pct: number; next: { title: string; href: string } | null; overdue: number; label: string }

const SITE_STEPS = ["Opened", "Attendance in", "Payroll run", "Sent for approval", "Division approved", "Final approval", "Locked"] as const;

/** One site-month's position in the chain (0..7 steps done). */
function siteSteps(p: { status: string; submittedAt: Date | null; divisionApprovedAt: Date | null }, needsDivision: boolean) {
  const order = ["Open", "Attendance Validated", "Payroll Processed", "Approved", "Locked"];
  const at = order.indexOf(p.status);
  let done = at >= 0 ? at + 1 : 0; // Open=1, Attendance=2, Payroll=3, Approved=4, Locked=5 (before the chain is counted)
  // put the approval chain in: Opened, Attendance, Payroll, Sent, [Division], Final, Locked
  const steps = [at >= 0, at >= 1, at >= 2, at >= 3 || !!p.submittedAt, at >= 3 || !!p.divisionApprovedAt, at >= 3, at >= 4];
  if (!needsDivision) steps.splice(4, 1);
  done = steps.filter(Boolean).length;
  const labels = needsDivision ? [...SITE_STEPS] : SITE_STEPS.filter((s) => s !== "Division approved");
  return { done, total: steps.length, nextLabel: labels[steps.findIndex((x) => !x)] ?? null };
}

const NEXT_HREF: Record<string, string> = {
  Opened: "/monthly", "Attendance in": "/attendance", "Payroll run": "/run-month", "Sent for approval": "/monthly", "Division approved": "/approvals", "Final approval": "/approvals", Locked: "/monthly",
};

export async function monthProgress(db: DB, w: Who, year: number, month: number, today = todayIso()): Promise<MonthProgress> {
  const label = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-IN", { month: "short", year: "numeric" });
  if (w.role === "owner") {
    const { summary } = await monthGuideFor(db, w.tenantId, year, month, today);
    const ym = `${year}-${String(month).padStart(2, "0")}`;
    return { year, month, label, done: summary.done, total: summary.total, pct: summary.total ? Math.round((summary.done / summary.total) * 100) : 0, overdue: summary.overdue.length,
      next: summary.next ? { title: summary.next.title, href: summary.next.href.replace("{ym}", ym).replace("{periods}", "") } : null };
  }
  const siteRows = await db.select({ id: sites.id, name: sites.siteName }).from(sites)
    .where(and(eq(sites.tenantId, w.tenantId), eq(sites.status, "Active"), w.siteIds ? inArray(sites.id, w.siteIds.length ? w.siteIds : [-1]) : undefined));
  const pers = siteRows.length ? await db.select().from(periods).where(and(eq(periods.tenantId, w.tenantId), eq(periods.year, year), eq(periods.month, month), inArray(periods.siteId, siteRows.map((s) => s.id)))) : [];
  const needsDivision = true;
  let done = 0, total = 0;
  let next: MonthProgress["next"] = null;
  for (const s of siteRows) {
    const p = pers.find((x) => x.siteId === s.id);
    const st = p ? siteSteps(p, needsDivision) : { done: 0, total: needsDivision ? 7 : 6, nextLabel: "Opened" };
    done += st.done; total += st.total;
    if (!next && st.nextLabel) next = { title: `${s.name}: ${st.nextLabel === "Opened" ? "open the month" : st.nextLabel === "Attendance in" ? "mark or upload attendance" : st.nextLabel === "Payroll run" ? "run payroll" : st.nextLabel === "Sent for approval" ? "check the payroll and send it for approval" : st.nextLabel === "Division approved" ? "waiting for the Division Manager's approval" : st.nextLabel === "Final approval" ? "waiting for the Super Admin's final approval" : "lock the month"}`,
      href: p && (st.nextLabel === "Sent for approval" || st.nextLabel === "Locked") ? `/monthly/${p.id}` : NEXT_HREF[st.nextLabel] ?? "/monthly" };
  }
  // a month is late once the 10th of the next month has passed and it is not approved
  const lateAfter = new Date(Date.UTC(year, month, 10)).toISOString().slice(0, 10);
  const overdue = today > lateAfter ? siteRows.filter((s) => { const p = pers.find((x) => x.siteId === s.id); return !p || !["Approved", "Locked"].includes(p.status); }).length : 0;
  return { year, month, label, done, total, pct: total ? Math.round((done / total) * 100) : 0, next, overdue };
}

/** The company's first wage month (year*100+month), or null before any month was opened; earlier months are not counted. */
export async function firstMonth(db: DB, tenantId: number) {
  const [r] = await db.select({ ym: sql<number | null>`min(${periods.year} * 100 + ${periods.month})` }).from(periods).where(eq(periods.tenantId, tenantId));
  return r?.ym ?? null;
}

/** The wage month a person is working on now (last month), and the next few behind it. */
export async function currentMonth(db: DB, w: Who) {
  const ms = await guideMonths(db, w.tenantId, todayIso(), 1);
  return ms[0];
}

/** Months of the 6-month map (the calendar half the month is in) or the yearly map (the financial year, April to March). */
export function monthsFor(view: "half" | "year", year: number, month: number) {
  const out: { year: number; month: number }[] = [];
  if (view === "half") {
    const start = month <= 6 ? 1 : 7;
    for (let i = 0; i < 6; i++) out.push({ year, month: start + i });
  } else {
    const fyStart = month >= 4 ? year : year - 1;
    for (let i = 0; i < 12; i++) { const m = ((3 + i) % 12) + 1; out.push({ year: m >= 4 ? fyStart : fyStart + 1, month: m }); }
  }
  return out;
}

export interface PeriodicItem { key: string; title: string; form: string; period: string; due: string | null; done: boolean; href: string }

/** Half-yearly and yearly returns for the map: done once the document was generated for that period. */
export async function periodicItems(db: DB, w: Who, view: "half" | "year", year: number, month: number): Promise<PeriodicItem[]> {
  const items: PeriodicItem[] = [];
  const made = async (keys: string[], from: string, to: string) => {
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(generatedDocs)
      .where(and(eq(generatedDocs.tenantId, w.tenantId), inArray(generatedDocs.docKey, keys), gte(generatedDocs.createdAt, new Date(from)), lt(generatedDocs.createdAt, new Date(to))));
    return (r?.n ?? 0) > 0;
  };
  const halves = view === "half" ? [month <= 6 ? 1 : 2] : [1, 2];
  for (const h of halves) {
    const hy = view === "half" ? year : h === 1 ? (month >= 4 ? year + 1 : year) : month >= 4 ? year : year - 1;
    const end = h === 1 ? `${hy}-06-30` : `${hy}-12-31`;
    const due = new Date(new Date(end + "T00:00:00Z").getTime() + 30 * 86400000).toISOString().slice(0, 10);
    items.push({ key: `form-xxiv-${hy}-${h}`, title: "Half-yearly return by contractor", form: "Form XXIV (CLRA)", period: h === 1 ? `Jan–Jun ${hy}` : `Jul–Dec ${hy}`, due,
      done: await made(["form-xxiv"], end, `${hy + 1}-12-31`), href: "/reports" });
  }
  if (view === "year") {
    const fy = month >= 4 ? year : year - 1;
    const fyEnd = `${fy + 1}-03-31`;
    items.push({ key: `bonus-c-${fy}`, title: "Bonus paid register", form: "Form C (Bonus Act)", period: `FY ${fy}-${String(fy + 1).slice(2)}`, due: null, done: await made(["bonus-form-c"], `${fy}-04-01`, `${fy + 2}-03-31`), href: "/reports" });
    items.push({ key: `bonus-d-${fy}`, title: "Annual return of bonus", form: "Form D (Bonus Act)", period: `FY ${fy}-${String(fy + 1).slice(2)}`, due: null, done: await made(["bonus-form-d"], `${fy}-04-01`, `${fy + 2}-03-31`), href: "/reports" });
    items.push({ key: `lwf-${fy}`, title: "Labour welfare fund statement", form: "LWF (state)", period: `${fyEnd.slice(0, 4)}`, due: null, done: await made(["lwf-form-d"], `${fy}-04-01`, `${fy + 2}-03-31`), href: "/reports" });
  }
  return items;
}
