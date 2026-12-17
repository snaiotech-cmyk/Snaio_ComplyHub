import Link from "next/link";
import { and, eq, inArray } from "drizzle-orm";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { Icon } from "@/components/icons";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { departments, sites } from "@/lib/db/schema";
import { dmy, inr } from "@/lib/format";
import { listCandidates, OFFER_PARTS, offerTotal } from "@/lib/services/lifecycle";
import { addCandidateAction } from "./actions";

export const metadata = { title: "Employee lifecycle" };

const STAGE_TABS = [
  { key: "Recruitment", label: "Recruitment", icon: "userPlus" }, { key: "Onboarding", label: "Onboarding", icon: "briefcase" },
  { key: "Converted", label: "Became employees", icon: "check" }, { key: "Dropped", label: "Dropped", icon: "archive" },
];
const OFFER_TONE: Record<string, "ok" | "warn" | "bad" | "grey"> = { Draft: "grey", Released: "warn", Accepted: "ok", Declined: "bad" };

export default async function Lifecycle({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser("joining");
  const db = getDb();
  const stage = STAGE_TABS.some((t) => t.key === one(sp.stage)) ? one(sp.stage) : "Recruitment";
  const all = await listCandidates(db, u.tenantId, u.siteIds);
  const rows = all.filter((r) => r.c.stage === stage);
  const [siteList, depts] = await Promise.all([
    db.select({ id: sites.id, name: sites.siteName, code: sites.siteCode }).from(sites).where(and(eq(sites.tenantId, u.tenantId), u.siteIds ? inArray(sites.id, u.siteIds.length ? u.siteIds : [-1]) : undefined)).orderBy(sites.siteCode),
    db.select({ id: departments.id, name: departments.name }).from(departments).where(and(eq(departments.tenantId, u.tenantId), eq(departments.active, true))).orderBy(departments.name),
  ]);
  const canWrite = u.licence.canWrite;
  return (
    <>
      <PageHead title="Employee lifecycle" sub="Recruitment, then onboarding, then employee: convert a candidate to the next stage when each step is done." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="flow-steps">
        {STAGE_TABS.slice(0, 3).map((t, i) => (
          <Link key={t.key} href={`/hr?stage=${t.key}`} className={`flow-step${stage === t.key ? " on" : ""}`}>
            <span className="flow-num">{i + 1}</span><span><b>{t.label}</b><small>{all.filter((r) => r.c.stage === t.key).length} {t.key === "Converted" ? "people" : "candidates"}</small></span>
            {i < 2 ? <Icon name="chevron" size={16} className="flow-arrow" /> : null}
          </Link>
        ))}
        <Link href="/hr?stage=Dropped" className={`flow-step small-step${stage === "Dropped" ? " on" : ""}`}><span><b>Dropped</b><small>{all.filter((r) => r.c.stage === "Dropped").length}</small></span></Link>
      </div>
      <div className="table-wrap"><table className="data">
        <thead><tr><th>Candidate</th><th>Position</th><th>Site</th><th className="num">Offered per month</th><th>Offer</th><th>{stage === "Converted" ? "Employee ID" : "Expected joining"}</th><th /></tr></thead>
        <tbody>{rows.length ? rows.map(({ c, site, siteCode, empCode }) => (
          <tr key={c.id}><td><b>{c.name}</b><div className="small muted">{c.email ?? c.contactNo ?? ""}{c.source ? ` · ${c.source}` : ""}</div></td>
            <td>{c.position}</td><td>{site ? `${site} (${siteCode})` : <span className="muted">not set</span>}</td><td className="num">{offerTotal(c.offer) ? `Rs ${inr(offerTotal(c.offer), 0)}` : ""}</td>
            <td><Badge tone={OFFER_TONE[c.offerStatus]}>{c.offerStatus}</Badge></td>
            <td>{stage === "Converted" ? empCode : dmy(c.expectedJoining)}</td>
            <td className="right"><Link className="btn secondary small" href={c.employeeId ? `/employees/${c.employeeId}` : `/hr/${c.id}`}>{c.employeeId ? "Employee record" : "Open"}</Link></td></tr>
        )) : <tr><td colSpan={7} className="muted small">No candidates at this stage.</td></tr>}</tbody>
      </table></div>
      {canWrite && stage === "Recruitment" ? (
        <div className="card" style={{ marginTop: 16 }}>
          <h3>Add a candidate</h3>
          <form action={addCandidateAction}>
            <div className="fields">
              <div className="field"><label>Name *</label><input type="text" name="name" required /></div>
              <div className="field"><label>Email</label><input type="email" name="email" /><div className="help">The offer letter is emailed here.</div></div>
              <div className="field"><label>Mobile</label><input type="text" name="contactNo" /></div>
              <div className="field"><label>Source</label><input type="text" name="source" placeholder="Referral, job portal, walk-in…" /></div>
              <div className="field"><label>Position *</label><input type="text" name="position" required placeholder="Security guard" /></div>
              <div className="field"><label>Department</label><select name="departmentId" defaultValue=""><option value="">(none)</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></div>
              <div className="field"><label>Site{u.siteIds ? " *" : ""}</label><select name="siteId" defaultValue={siteList.length === 1 ? String(siteList[0].id) : ""} required={!!u.siteIds}><option value="">(pick later)</option>{siteList.map((s) => <option key={s.id} value={s.id}>{s.code} · {s.name}</option>)}</select></div>
              <div className="field"><label>Expected joining</label><input type="date" name="expectedJoining" /></div>
              <div className="section-title">Offered monthly pay</div>
              {OFFER_PARTS.map((p) => <div className="field" key={p.key}><label>{p.label}</label><input type="number" min={0} name={`offer_${p.key}`} /></div>)}
            </div>
            <div className="btnrow"><button className="btn"><Icon name="plus" size={16} />Add to recruitment</button></div>
          </form>
        </div>
      ) : null}
    </>
  );
}
