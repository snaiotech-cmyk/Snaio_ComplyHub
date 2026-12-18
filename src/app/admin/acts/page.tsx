import Link from "next/link";
import { SwitchForm } from "@/components/switch-form";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { requireSuperAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { centralUptake, listActs } from "@/lib/services/statutory";
import { isLabourCode, stateLabel } from "@/lib/statutory-library";
import { PublishActs } from "@/components/publish-acts";
import { setCentralActOnAction } from "./actions";

export const metadata = { title: "Statutory master" };

/**
 * The Developer Admin's statutory master: every act and its documents, by state. Add an act and its documents, change
 * them, switch them on or off; publishing sends it to every company on every plan.
 */
export default async function ActsLibrary({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  await requireSuperAdmin();
  const db = getDb();
  const up = await centralUptake(db);
  const list = await listActs(db, up.platformId, { includeInactive: true });
  const groups = [...new Set(list.map(({ act }) => (isLabourCode(act.level) ? "Labour Codes" : act.stateName)))];
  const pick = one(sp.state);
  const shown = pick ? list.filter(({ act }) => (isLabourCode(act.level) ? "Labour Codes" : act.stateName) === pick) : list;
  const back = `/admin/acts${pick ? `?state=${encodeURIComponent(pick)}` : ""}`;
  return (
    <>
      <PageHead title="Statutory master" sub="Every act and its documents, state by state. Add a new act and map its documents, change one, or switch an act or a document off: publishing sends it to every company on every plan."
        actions={<Link className="btn" href="/admin/acts/new">Add an act</Link>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <PublishActs back={back} />
      <div className="alert info"><b>How changes reach companies.</b> Add or edit acts and documents here, then press <b>Publish</b>. A new act goes to every company that works in its state, and an <b>All India</b> act to
        every company. The <b>switch</b> on an act or a document works at once, without Publish, and tells the companies. What a company edited or switched off itself is kept.</div>
      <div className="chips" style={{ margin: "10px 0" }}>
        <Link className={`chip${pick ? "" : " on"}`} href="/admin/acts">All ({list.length})</Link>
        {groups.map((g) => <Link key={g} className={`chip${pick === g ? " on" : ""}`} href={`/admin/acts?state=${encodeURIComponent(g)}`}>{stateLabel(g)} ({list.filter(({ act }) => (isLabourCode(act.level) ? "Labour Codes" : act.stateName) === g).length})</Link>)}
      </div>
      <div className="table-wrap"><table className="data">
        <thead><tr><th style={{ width: 50 }}>On</th><th>Act</th><th>State</th><th className="num">Documents</th><th className="num">Companies using</th><th className="num">Switched off by a company</th></tr></thead>
        <tbody>{shown.map(({ act, docs }) => (
          <tr key={act.id} className={act.active ? undefined : "muted"}>
            <td><SwitchForm action={setCentralActOnAction.bind(null, act.id)} on={act.active} back={back} label={`${act.active ? "Switch off" : "Switch on"} ${act.shortName}`} /></td>
            <td><Link href={`/admin/acts/${act.id}`}><b>{act.shortName || act.name}</b></Link><div className="small muted">{act.name}</div>{act.source ? <div className="small muted">Forms from: {act.source}</div> : null}</td>
            <td>{isLabourCode(act.level) ? "Labour Code" : stateLabel(act.stateName)}</td>
            <td className="num">{docs.filter((d) => d.active).length} of {docs.length}</td>
            <td className="num">{up.get(act.id, "added")}</td><td className="num">{up.get(act.id, "declined")}</td>
          </tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
