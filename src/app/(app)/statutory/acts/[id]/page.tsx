import Link from "next/link";
import { notFound } from "next/navigation";
import { ActForm, DocForm, DocsTable, VerifiedBadge } from "@/components/statutory";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { formResolver } from "@/lib/registers/load";
import { canManageMasters } from "@/lib/roles";
import { getAct } from "@/lib/services/statutory";
import { removeActAction, saveActAction, saveDocAction } from "../../actions";

export const metadata = { title: "Act" };

export default async function ActPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  const u = await requireUser();
  if (!/^\d+$/.test(id)) notFound();
  const db = getDb();
  const r = await getAct(db, u.tenantId, Number(id));
  if (!r) notFound();
  const { act, docs } = r;
  const manage = canManageMasters(u.role);
  const forms = await formResolver(db, u.tenantId);
  const state = act.stateName === "Central" ? undefined : act.stateName;
  const shown = manage ? docs : docs.filter((d) => d.active);
  return (
    <>
      <PageHead title={act.shortName || act.name} sub={act.name} actions={<Link className="btn secondary" href="/statutory">All acts</Link>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="card">
        <p><Badge tone="grey">{act.stateName}</Badge> {act.level ? <Badge tone="grey">{act.level}</Badge> : null} <VerifiedBadge ok={act.verified} />
          {act.centralId ? <span className="small muted"> · from the ComplyHub library{act.overridden ? ", changed by your company" : ""}</span> : <span className="small muted"> · added by your company</span>}
          {act.active ? null : <> <Badge tone="grey">switched off</Badge></>}</p>
        {act.covers ? <p><b>What it covers.</b> {act.covers}</p> : null}
        {act.appliesTo ? <p><b>Who it applies to.</b> {act.appliesTo}</p> : null}
      </div>
      <div className="card">
        <h3>Documents ({shown.length})</h3>
        <DocsTable docs={shown} href={(d) => `/statutory/documents/${d.id}`} formNo={(d) => (d.kind === "builtin" && d.builderKey ? forms(d.builderKey, state).formNo : d.formNo)} />
        <p className="small muted">Open a document to generate it for chosen months and sites, download it as PDF or Excel, and see when it was generated before.</p>
      </div>
      {manage ? (
        <>
          <details className="card"><summary><b>Add a document to this act</b></summary><DocForm action={saveDocAction.bind(null, act.id, null)} submit="Add document" /></details>
          <details className="card"><summary><b>Change this act</b></summary>
            <ActForm act={act} action={saveActAction.bind(null, act.id)} submit="Save act" lockCode={!!act.centralId} />
            {act.centralId ? <p className="small muted">Once you change an act from the ComplyHub library, later updates from the ComplyHub team no longer change it.</p> : null}
            <form action={removeActAction.bind(null, act.id)}><button className="btn secondary">{act.centralId ? "Switch this act off" : "Delete this act"}</button></form>
          </details>
        </>
      ) : null}
    </>
  );
}
