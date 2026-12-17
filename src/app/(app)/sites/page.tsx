import Link from "next/link";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { clients, placements, sites } from "@/lib/db/schema";
import { canColourSites, roleAllowsResource } from "@/lib/roles";
import { tenantAccess, usage } from "@/lib/services/plans";
import { SITE_COLOR_NAMES, siteColor } from "@/lib/site-colors";
import { enterSiteAction, leaveSiteAction, siteColourAction } from "./actions";

export const metadata = { title: "Sites" };

export default async function SitesPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser("masters");
  const db = getDb();
  const mine = u.allowedSiteIds;
  const rows = mine && !mine.length ? [] : await db
    .select({
      id: sites.id, siteCode: sites.siteCode, siteName: sites.siteName, stateName: sites.stateName, location: sites.location, color: sites.color, status: sites.status,
      clientName: clients.clientName,
      workers: sql<number>`(select count(*)::int from ${placements} where ${placements.tenantId} = ${sites.tenantId} and ${placements.siteId} = ${sites.id} and ${placements.status} = 'Active')`,
    })
    .from(sites).innerJoin(clients, eq(clients.id, sites.clientId))
    .where(and(eq(sites.tenantId, u.tenantId), mine ? inArray(sites.id, mine) : undefined))
    .orderBy(asc(sites.status), asc(sites.siteCode));
  const colour = canColourSites(u.role) && u.licence.canWrite;
  // add a site from here (Super Admin; a Division Manager's new site waits for approval) while the plan allows more
  const canAdd = u.licence.canWrite && roleAllowsResource(u.role, "sites") && u.role !== "sitehr";
  const [access, used] = await Promise.all([tenantAccess(db, u.tenantId), usage(db, u.tenantId)]);
  const max = access.limits.sites ?? null;
  const full = max != null && used.sites >= max;

  return (
    <>
      <PageHead title={mine ? "Your sites" : "Choose a site"} sub="Open a site to see only that site's employees, attendance, payroll and documents. The overall view shows every site together."
        actions={<>
          {canAdd ? (full ? <span className="small muted">{used.sites} of {max} sites used: your plan is full</span>
            : <><span className="small muted">{used.sites}{max != null ? ` of ${max}` : ""} sites</span> <Link className="btn" href="/r/sites/new">Add a site</Link></>) : null}
          {u.currentSiteId && (!mine || mine.length > 1) ? <form action={leaveSiteAction}><button className="btn secondary">Overall view ({mine ? "your sites" : "all sites"})</button></form> : null}
        </>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {!rows.length ? <div className="alert info">{mine ? "No site is assigned to you yet." : <>No sites yet. <Link href="/r/sites/new">Add a site</Link>.</>}</div> : null}
      <div className="site-grid">
        {rows.map((s) => {
          const c = siteColor(s);
          return (
            <div key={s.id}>
              <form action={enterSiteAction.bind(null, s.id)}>
                <button className={`site-card${u.currentSiteId === s.id ? " here" : ""}`} style={{ background: c.bg, borderColor: c.border, color: c.ink }}>
                  <span className="site-code">{s.siteCode}{s.status !== "Active" ? ` · ${s.status}` : ""}</span>
                  <span className="site-name">{s.siteName}</span>
                  <span className="site-meta">{s.clientName} · {[s.location, s.stateName].filter(Boolean).join(", ")}</span>
                  <span className="site-count"><b>{s.workers}</b> active workers</span>
                </button>
              </form>
              {colour ? (
                <form action={siteColourAction.bind(null, s.id)} className="btnrow" style={{ marginTop: 6 }}>
                  <select name="color" defaultValue={s.color ?? ""} aria-label={`Colour for ${s.siteName}`} style={{ maxWidth: 140 }}>
                    <option value="">Automatic ({c.name})</option>
                    {SITE_COLOR_NAMES.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                  <button className="btn secondary small">Save colour</button>
                </form>
              ) : null}
            </div>
          );
        })}
      </div>
    </>
  );
}
