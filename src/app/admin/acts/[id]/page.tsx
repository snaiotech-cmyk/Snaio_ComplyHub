import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "drizzle-orm";
import { ActForm, DocForm, DocsTable, VerifiedBadge } from "@/components/statutory";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { requireSuperAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { acts, tenants } from "@/lib/db/schema";
import { ensureLibrary, getAct } from "@/lib/services/statutory";
import { assignActAction, offerActAction, removeCentralActAction, saveCentralActAction, saveCentralDocAction } from "../actions";

export const metadata = { title: "Central act" };

export default async function CentralAct({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  await requireSuperAdmin();
  if (!/^\d+$/.test(id)) notFound();
  const db = getDb();
  const platformId = await ensureLibrary(db);
  const r = await getAct(db, platformId, Number(id));
  if (!r) notFound();
  const { act, docs } = r;
  const cos = await db.select({ id: tenants.id, name: tenants.name, has: sql<boolean>`exists (select 1 from ${acts} a where a.tenant_id = ${tenants.id} and a.central_id = ${act.id} and a.active)` })
    .from(tenants).where(sql`${tenants.status} <> 'platform' and ${tenants.archivedAt} is null`).orderBy(tenants.name);
  const picker = (
    <div className="checks">{cos.map((c) => <label key={c.id} className="check"><input type="checkbox" name="tenant" value={c.id} disabled={c.has} /> {c.name}{c.has ? <span className="small muted"> (has it)</span> : null}</label>)}</div>
  );
  return (
    <>
      <PageHead title={act.shortName || act.name} sub={act.name} actions={<Link className="btn secondary" href="/admin/acts">Acts library</Link>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="card">
        <p>{act.stateName} · {act.level} <VerifiedBadge ok={act.verified} /> · used by {cos.filter((c) => c.has).length} of {cos.length} companies</p>
        <DocsTable docs={docs} href={(d) => `/admin/acts/${act.id}/documents/${d.id}`} />
      </div>
      <div className="grid g2">
        <div className="card">
          <h3>Offer to companies</h3>
          <p className="small muted">Their Super Admins get a notification and an email, and choose Add or Not now on their Statutory page.</p>
          <form action={offerActAction.bind(null, act.id)}>
            <p><label><input type="radio" name="to" value="all" defaultChecked /> Every company</label>{" "}
              <label style={{ marginLeft: 16 }}><input type="radio" name="to" value="chosen" /> Only the ticked companies</label></p>
            {picker}
            <div className="btnrow"><button className="btn">Offer</button></div>
          </form>
        </div>
        <div className="card">
          <h3>Add it for companies</h3>
          <p className="small muted">Adds the act and its documents straight away to the ticked companies, and tells their Super Admins.</p>
          <form action={assignActAction.bind(null, act.id)}>{picker}<div className="btnrow"><button className="btn secondary">Add to ticked companies</button></div></form>
        </div>
      </div>
      <details className="card"><summary><b>Add a document</b></summary><DocForm action={saveCentralDocAction.bind(null, act.id, null)} submit="Add document" /></details>
      <details className="card"><summary><b>Change this act</b></summary>
        <ActForm act={act} action={saveCentralActAction.bind(null, act.id)} submit="Save act" />
        <form action={removeCentralActAction.bind(null, act.id)}><button className="btn secondary">Take off the library</button></form>
      </details>
    </>
  );
}
