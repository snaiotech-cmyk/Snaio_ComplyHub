import Link from "next/link";
import { VerifiedBadge } from "@/components/statutory";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { requireSuperAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { centralUptake, listActs } from "@/lib/services/statutory";
import { publishActsAction } from "./actions";

export const metadata = { title: "Acts library" };

export default async function ActsLibrary({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  await requireSuperAdmin();
  const db = getDb();
  const up = await centralUptake(db);
  const list = await listActs(db, up.platformId, { includeInactive: true });
  return (
    <>
      <PageHead title="Acts library" sub="The central list of acts and their documents. New companies get the starting set; an act you add later is offered to companies and their Super Admin chooses to add it, or you add it for them."
        actions={<><Link className="btn" href="/admin/acts/new">Add an act</Link> <form action={publishActsAction} style={{ display: "inline" }}><button className="btn secondary">Publish changes to companies</button></form></>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="table-wrap"><table className="data">
        <thead><tr><th>Act</th><th>State</th><th className="num">Documents</th><th className="num">Companies using</th><th className="num">Said not now</th><th className="num">Not decided</th><th></th></tr></thead>
        <tbody>{list.map(({ act, docs }) => {
          const added = up.get(act.id, "added"), declined = up.get(act.id, "declined");
          return (
            <tr key={act.id} className={act.active ? undefined : "muted"}>
              <td><Link href={`/admin/acts/${act.id}`}><b>{act.shortName || act.name}</b></Link><div className="small muted">{act.name}</div></td>
              <td>{act.stateName}</td><td className="num">{docs.filter((d) => d.active).length}</td>
              <td className="num">{added}</td><td className="num">{declined}</td><td className="num">{Math.max(0, up.total - added - declined)}</td>
              <td className="nowrap"><VerifiedBadge ok={act.verified} />{act.active ? null : " off"}</td>
            </tr>
          );
        })}</tbody>
      </table></div>
      <p className="small muted">Publish changes: companies that have an act get your changes to it and its documents, and new documents; anything a company changed itself is left alone.</p>
    </>
  );
}
