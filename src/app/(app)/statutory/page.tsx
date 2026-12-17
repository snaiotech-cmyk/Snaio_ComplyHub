import Link from "next/link";
import { Pie } from "@/components/charts";
import { KIND_SHORT, VerifiedBadge } from "@/components/statutory";
import { Badge, Flash, Kpi, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { canManageMasters, isCompanyAdmin } from "@/lib/roles";
import { centralOffers, ensureCompanyActs, listActs, listGenerated, statutoryCounts } from "@/lib/services/statutory";
import { chooseActAction } from "./actions";

export const metadata = { title: "Statutory" };

export default async function Statutory({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser();
  const db = getDb();
  await ensureCompanyActs(db, u.tenantId);
  const [list, counts, offers, recent] = await Promise.all([
    listActs(db, u.tenantId), statutoryCounts(db, u.tenantId, u.siteIds, u.id), centralOffers(db, u.tenantId),
    listGenerated(db, u.tenantId, { scopeSites: u.siteIds, userId: u.id, limit: 8 }),
  ]);
  const manage = canManageMasters(u.role);
  const owner = isCompanyAdmin(u.role);
  const states = [...new Set(list.map((x) => x.act.stateName))];
  return (
    <>
      <PageHead title="Statutory" sub="The acts your company follows, the documents under each act, and every document generated. Open an act to see what it covers and download its documents."
        actions={<>{manage ? <Link className="btn" href="/statutory/acts/new">Add an act</Link> : null} <Link className="btn secondary" href="/statutory/history">Generated documents</Link></>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="grid g4">
        <Kpi tone={1} label="Acts in use" value={counts.acts} sub={states.join(", ") || "none"} />
        <Kpi tone={2} label="Documents" value={counts.docs} sub={`${counts.byKind.builtin + counts.byKind.template} generated here`} />
        <Kpi tone={3} label="Generated this month" value={counts.generated} sub={<Link href="/statutory/history">see history</Link>} />
        <Kpi tone={counts.notVerified ? 5 : 3} label="Not verified yet" value={counts.notVerified} sub="acts and documents to be checked by the expert" />
      </div>

      {offers.offered.length ? (
        <div className="card" id="offers" style={{ marginTop: 14, borderColor: "#f59e0b" }}>
          <h3>New acts from the ComplyHub team</h3>
          <p className="small muted">{owner ? "Add an act if it applies to your company; it brings its documents with it. \"Not now\" hides it here; you can add it later." : "Your admin decides whether to add these."}</p>
          <table className="data"><tbody>{offers.offered.map((o) => (
            <tr key={o.act.id}>
              <td><b>{o.act.shortName || o.act.name}</b> <span className="small muted">({o.act.stateName}, {o.docs} documents)</span><div className="small">{o.act.name}</div><div className="small muted">{o.act.covers}</div></td>
              <td className="nowrap">{owner ? <>
                <form action={chooseActAction.bind(null, o.act.id, "added")} style={{ display: "inline" }}><button className="btn">Add</button></form>{" "}
                <form action={chooseActAction.bind(null, o.act.id, "declined")} style={{ display: "inline" }}><button className="btn secondary">Not now</button></form>
              </> : null}</td>
            </tr>
          ))}</tbody></table>
        </div>
      ) : null}

      <div className="grid g3" style={{ marginTop: 14 }}>
        <div className="card" style={{ gridColumn: "span 2" }}>
          <h3>Acts</h3>
          {states.map((st) => (
            <div key={st}>
              <div className="small muted" style={{ marginTop: 8 }}><b>{st}</b></div>
              <table className="data"><tbody>{list.filter((x) => x.act.stateName === st).map(({ act, docs }) => {
                const freq = [...new Set(docs.map((d) => d.frequency))];
                return (
                  <tr key={act.id}>
                    <td><Link href={`/statutory/acts/${act.id}`}><b>{act.shortName || act.name}</b></Link><div className="small muted">{act.name}</div></td>
                    <td className="small">{act.level}</td>
                    <td className="num nowrap">{docs.length} docs</td>
                    <td className="small">{freq.join(", ")}</td>
                    <td className="nowrap"><VerifiedBadge ok={act.verified} /></td>
                  </tr>
                );
              })}</tbody></table>
            </div>
          ))}
          {!list.length ? <p className="muted">No acts yet.{manage ? <> <Link href="/statutory/acts/new">Add the first one</Link>.</> : null}</p> : null}
        </div>
        <div className="card">
          <h3>Documents by kind</h3>
          <Pie center={counts.docs} data={Object.entries(counts.byKind).map(([k, v]) => ({ label: KIND_SHORT[k], value: v }))} />
          <p className="small muted">Generated: built-in formats and templates, with PDF and Excel. Upload files: PF ECR, ESI. Kept outside: forms filed on a portal or signed by the worker.</p>
        </div>
      </div>

      <div className="card">
        <h3>Recently generated</h3>
        {recent.length ? <table className="data"><tbody>{recent.map((g) => (
          <tr key={g.id}><td className="nowrap small">{g.createdAt.toISOString().slice(0, 16).replace("T", " ")}</td><td>{g.title} <span className="small muted">{g.formNo}</span></td><td className="small">{g.label}</td><td><Badge tone="grey">{g.format}</Badge></td><td className="small">{g.userName}</td></tr>
        ))}</tbody></table> : <p className="small muted">Nothing generated yet. Open an act, pick a document and the months.</p>}
      </div>

      {offers.declined.length && owner ? (
        <details className="card"><summary>Acts you did not add ({offers.declined.length})</summary>
          <table className="data"><tbody>{offers.declined.map((o) => (
            <tr key={o.act.id}><td>{o.act.shortName || o.act.name} <span className="small muted">({o.act.stateName})</span></td>
              <td><form action={chooseActAction.bind(null, o.act.id, "added")}><button className="btn secondary">Add</button></form></td></tr>
          ))}</tbody></table>
        </details>
      ) : null}
    </>
  );
}
