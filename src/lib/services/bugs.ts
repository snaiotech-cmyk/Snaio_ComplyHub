/**
 * Bug reports between a company and the Developer Admin team: High / Medium / Low priority, replies both ways,
 * and notifications (new bug and company replies to the developers; developer replies and closing to the
 * company's Super Admins).
 */
import { and, asc, desc, eq, sql } from "drizzle-orm";
import type { DB } from "../db";
import { bugMessages, bugReports, tenants } from "../db/schema";
import { UserError } from "./monthly";
import { notifyCompany, notifyDevelopers } from "./notify";

export const BUG_PRIORITIES = ["High", "Medium", "Low"] as const;
export const BUG_STATUSES = ["Open", "In Progress", "Fixed", "Retest Passed", "Rejected", "Closed"] as const;
/** Statuses that end a bug: the company's Super Admins hear about them. */
export const BUG_DONE = ["Fixed", "Rejected", "Closed"];

const clip = (s: string, n = 4000) => s.trim().slice(0, n);

export interface NewBug { screen: string; steps: string; expected?: string; actual: string; priority: string; testCaseId?: string; screenshotLink?: string }

export async function createBug(db: DB, tenantId: number, userId: number, b: NewBug) {
  if (!clip(b.screen) || !clip(b.steps) || !clip(b.actual)) throw new UserError("Fill screen, steps and what happened.");
  const priority = (BUG_PRIORITIES as readonly string[]).includes(b.priority) ? b.priority : "Medium";
  const [row] = await db.insert(bugReports).values({
    tenantId, reportedBy: userId, screen: clip(b.screen, 200), steps: clip(b.steps), expected: clip(b.expected ?? "") || null, actual: clip(b.actual),
    severity: priority, testCaseId: clip(b.testCaseId ?? "", 100) || null, screenshotLink: clip(b.screenshotLink ?? "", 500) || null,
  }).returning();
  const [t] = await db.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, tenantId));
  await notifyDevelopers(db, { kind: "bug", title: `New ${priority} bug #${row.id} from ${t?.name ?? "a company"}: ${row.screen}`, body: row.actual, link: `/admin/bugs/${row.id}` }, { tenantId });
  return row;
}

/** A company's bugs (tenantId) or every company's (null), with reply counts. */
export async function listBugs(db: DB, tenantId: number | null, opts: { status?: string; priority?: string } = {}) {
  return db.select({
    b: bugReports, company: tenants.name,
    replies: sql<number>`(select count(*) from ${bugMessages} m where m.bug_id = ${bugReports.id})::int`,
  }).from(bugReports).leftJoin(tenants, eq(tenants.id, bugReports.tenantId))
    .where(and(tenantId == null ? undefined : eq(bugReports.tenantId, tenantId), opts.status ? eq(bugReports.status, opts.status) : undefined,
      opts.priority ? eq(bugReports.severity, opts.priority) : undefined))
    .orderBy(sql`case ${bugReports.severity} when 'High' then 0 when 'Medium' then 1 else 2 end`, desc(bugReports.id)).limit(300);
}

/** One bug with its replies. tenantId set = only if the bug is that company's. */
export async function getBug(db: DB, id: number, tenantId: number | null) {
  const [r] = await db.select({ b: bugReports, company: tenants.name }).from(bugReports).leftJoin(tenants, eq(tenants.id, bugReports.tenantId))
    .where(and(eq(bugReports.id, id), tenantId == null ? undefined : eq(bugReports.tenantId, tenantId)));
  if (!r) return null;
  const messages = await db.select().from(bugMessages).where(eq(bugMessages.bugId, id)).orderBy(asc(bugMessages.id));
  return { ...r, messages };
}

/** A reply on a bug. The other side is told. A company reply on a finished bug opens it again. */
export async function replyBug(db: DB, id: number, side: "company" | "developer", userId: number, body: string, tenantId: number | null) {
  const text = clip(body);
  if (!text) throw new UserError("Write a reply.");
  const bug = await getBug(db, id, side === "company" ? tenantId : null);
  if (!bug) throw new UserError("Bug not found.");
  await db.insert(bugMessages).values({ bugId: id, side, userId, body: text });
  if (side === "company") {
    if (BUG_DONE.includes(bug.b.status)) await db.update(bugReports).set({ status: "Open", closedAt: null, updatedAt: new Date() }).where(eq(bugReports.id, id));
    await notifyDevelopers(db, { kind: "bug", title: `Reply on bug #${id} from ${bug.company ?? "a company"}`, body: text, link: `/admin/bugs/${id}` }, { tenantId: bug.b.tenantId });
  } else {
    await db.update(bugReports).set({ updatedAt: new Date() }).where(eq(bugReports.id, id));
    if (bug.b.tenantId) await notifyCompany(db, bug.b.tenantId, { kind: "bug", title: `Reply on your bug #${id}: ${bug.b.screen}`, body: text, link: `/bugs/${id}` });
  }
}

/** Developer Admin: status, priority, build and notes. Finishing a bug tells the company's Super Admins. */
export async function updateBug(db: DB, id: number, s: { status: string; priority?: string; fixedInBuild?: string; developerNotes?: string }) {
  if (!(BUG_STATUSES as readonly string[]).includes(s.status)) throw new UserError("Pick a status.");
  const bug = await getBug(db, id, null);
  if (!bug) throw new UserError("Bug not found.");
  const done = BUG_DONE.includes(s.status);
  await db.update(bugReports).set({
    status: s.status, severity: s.priority && (BUG_PRIORITIES as readonly string[]).includes(s.priority) ? s.priority : bug.b.severity,
    fixedInBuild: clip(s.fixedInBuild ?? "", 100) || null, developerNotes: clip(s.developerNotes ?? "") || null, updatedAt: new Date(),
    closedAt: done ? bug.b.closedAt ?? new Date() : null,
  }).where(eq(bugReports.id, id));
  if (done && !BUG_DONE.includes(bug.b.status) && bug.b.tenantId) {
    const word = s.status === "Rejected" ? "was not accepted" : s.status === "Fixed" ? "is fixed" : "is closed";
    await notifyCompany(db, bug.b.tenantId, {
      kind: "bug", title: `Your bug #${id} ${word}: ${bug.b.screen}`,
      body: [s.developerNotes, s.fixedInBuild ? `Fixed in ${s.fixedInBuild}.` : ""].filter(Boolean).join("\n") || "Open it to see the details or reply.", link: `/bugs/${id}`,
    });
  }
}

/** Counts for the Developer Admin dashboard. */
export async function bugCounts(db: DB) {
  const rows = await db.select({ status: bugReports.status, priority: bugReports.severity, n: sql<number>`count(*)::int` }).from(bugReports).groupBy(bugReports.status, bugReports.severity);
  const open = rows.filter((r) => !BUG_DONE.includes(r.status) && r.status !== "Retest Passed");
  return {
    open: open.reduce((s, r) => s + r.n, 0),
    byPriority: Object.fromEntries(BUG_PRIORITIES.map((p) => [p, open.filter((r) => r.priority === p).reduce((s, r) => s + r.n, 0)])) as Record<string, number>,
    byStatus: Object.fromEntries(BUG_STATUSES.map((st) => [st, rows.filter((r) => r.status === st).reduce((s, r) => s + r.n, 0)])) as Record<string, number>,
  };
}
