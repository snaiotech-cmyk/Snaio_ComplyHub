import Link from "next/link";
import { and, asc, eq, sql } from "drizzle-orm";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { clients, placements, sites } from "@/lib/db/schema";
import { currentSite } from "@/lib/site-context";
import { siteColor } from "@/lib/site-colors";
import { enterSiteAction, leaveSiteAction } from "./actions";

export const metadata = { title: "Sites" };

export default async function SitesPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser("masters");
  const db = getDb();
  const here = await currentSite(db, u.tenantId);
  const rows = await db
    .select({
      id: sites.id, siteCode: sites.siteCode, siteName: sites.siteName, stateName: sites.stateName, location: sites.location, color: sites.color, status: sites.status,
      clientName: clients.clientName,
      workers: sql<number>`(select count(*)::int from ${placements} where ${placements.tenantId} = ${sites.tenantId} and ${placements.siteId} = ${sites.id} and ${placements.status} = 'Active')`,
    })
    .from(sites).innerJoin(clients, eq(clients.id, sites.clientId))
    .where(and(eq(sites.tenantId, u.tenantId)))
    .orderBy(asc(sites.status), asc(sites.siteCode));

  return (
    <>
      <PageHead title="Choose a site" sub="Open a site to see only that site's employees, attendance, payroll and documents. The overall view shows every site together."
        actions={here ? <form action={leaveSiteAction}><button className="btn secondary">Overall view (all sites)</button></form> : null} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {!rows.length ? <div className="alert info">No sites yet. <Link href="/r/sites/new">Add a site</Link>.</div> : null}
      <div className="site-grid">
        {rows.map((s) => {
          const c = siteColor(s);
          return (
            <form key={s.id} action={enterSiteAction.bind(null, s.id)}>
              <button className={`site-card${here?.id === s.id ? " here" : ""}`} style={{ background: c.bg, borderColor: c.border, color: c.ink }}>
                <span className="site-code">{s.siteCode}{s.status !== "Active" ? ` · ${s.status}` : ""}</span>
                <span className="site-name">{s.siteName}</span>
                <span className="site-meta">{s.clientName} · {[s.location, s.stateName].filter(Boolean).join(", ")}</span>
                <span className="site-count"><b>{s.workers}</b> active workers</span>
              </button>
            </form>
          );
        })}
      </div>
    </>
  );
}
