import Link from "next/link";
import { notFound } from "next/navigation";
import { SwitchForm } from "@/components/switch-form";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { canManageActs } from "@/lib/roles";
import { siteSetup } from "@/lib/services/site-docs";
import { setSiteDocAction } from "../../actions";

export const metadata = { title: "Acts and documents of a site" };

export default async function SiteDocs({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  const u = await requireUser();
  if (!/^\d{1,9}$/.test(id) || (u.siteIds && !u.siteIds.includes(Number(id)))) notFound();
  let s;
  try { s = await siteSetup(getDb(), u.tenantId, Number(id)); } catch { notFound(); }
  const manage = canManageActs(u.role) && u.licence.canWrite;
  const back = `/statutory/sites/${id}`;
  const sw = (kind: "act" | "doc", ref: number, on: boolean, name: string, disabled = false) => manage
    ? <SwitchForm action={setSiteDocAction.bind(null, Number(id), kind, ref)} on={on} back={back} disabled={disabled} label={`${on ? "Switch off" : "Switch on"} ${name} for this site`} />
    : on ? <Badge tone="ok">on</Badge> : <Badge tone="grey">off</Badge>;
  return (
    <>
      <PageHead title={`Acts and documents: ${s.site.siteName}`} sub={`${s.site.siteCode}, ${s.site.stateName}. ${s.on} of ${s.total} documents on. Only these are made for this site.`}
        actions={<Link className="btn secondary" href="/statutory?step=setup">All sites and acts</Link>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {!s.list.length ? <div className="card empty">The company has no act switched on for {s.site.stateName}. Switch the acts on under <Link href="/statutory?step=setup">Setup</Link> first.</div> : null}
      {s.list.map(({ act, on, docs }) => (
        <div className="card" key={act.id}>
          <div style={{ display: "flex", gap: 12, alignItems: "center" }}>{sw("act", act.id, on, act.shortName || act.name)}<div><b>{act.shortName || act.name}</b><div className="small muted">{act.name}</div></div></div>
          {on ? (
            <table className="data" style={{ marginTop: 8 }}><tbody>{docs.map(({ doc, on: dOn }) => (
              <tr key={doc.id} className={dOn ? undefined : "muted"}><td style={{ width: 60 }}>{sw("doc", doc.id, dOn, doc.title)}</td>
                <td>{doc.title} {doc.formNo !== doc.title ? <span className="small muted">{doc.formNo}</span> : null}</td><td className="small">{doc.frequency}</td></tr>
            ))}</tbody></table>
          ) : <p className="small muted">Off for this site: its {docs.length} documents are not made here.</p>}
        </div>
      ))}
    </>
  );
}
