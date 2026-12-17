import { and, eq, inArray } from "drizzle-orm";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { audit, requireUser, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { employees, placements, sites } from "@/lib/db/schema";
import { dmy } from "@/lib/format";
import { decideTransfer, listTransfers, mayDecide, requestTransfer } from "@/lib/services/transfers";
import { localToday } from "@/lib/services/daily";

export const metadata = { title: "Transfers" };
const back = (k: "ok" | "err", m: string) => redirect(`/transfers?${k}=${encodeURIComponent(m)}`);
const errOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function requestAction(fd: FormData) {
  "use server";
  const u = await requireWriter("exits");
  let msg = "";
  try {
    const t = await requestTransfer(getDb(), u.tenantId, { id: u.id, role: u.role, allowedSiteIds: u.allowedSiteIds }, {
      placementId: Number(fd.get("placement")), toSiteId: Number(fd.get("toSite")), effectiveDate: String(fd.get("date") ?? ""),
      reason: String(fd.get("reason") ?? ""), designation: String(fd.get("designation") ?? ""),
    });
    await audit(u, "transfer-request", "transfers", t.id, `placement ${t.placementId} to site ${t.toSiteId} from ${t.effectiveDate}`);
    msg = "Transfer asked for. It waits for approval by your Super Admin, head office HR or Division Manager.";
  } catch (e) { back("err", errOf(e)); return; }
  revalidatePath("/transfers");
  back("ok", msg);
}

async function decideAction(id: number, approve: boolean, fd: FormData) {
  "use server";
  const u = await requireWriter("exits");
  let msg = "";
  try {
    const r = await decideTransfer(getDb(), u.tenantId, { id: u.id, role: u.role, allowedSiteIds: u.allowedSiteIds }, id, approve, String(fd.get("note") ?? ""));
    await audit(u, approve ? "transfer-approve" : "transfer-reject", "transfers", id);
    msg = r.status === "Approved" ? "Transfer approved. The worker now works at the new site from the transfer date, with the same pay." : "Transfer rejected.";
  } catch (e) { back("err", errOf(e)); return; }
  revalidatePath("/transfers");
  back("ok", msg);
}

export default async function TransfersPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser("exits");
  const db = getDb();
  const actor = { id: u.id, role: u.role, allowedSiteIds: u.allowedSiteIds };
  const scope = u.allowedSiteIds;
  const workers = await db.select({ id: placements.id, code: employees.employeeCode, name: employees.name, site: sites.siteCode })
    .from(placements).innerJoin(employees, eq(employees.id, placements.employeeId)).innerJoin(sites, eq(sites.id, placements.siteId))
    .where(and(eq(placements.tenantId, u.tenantId), eq(placements.status, "Active"), scope ? inArray(placements.siteId, scope.length ? scope : [0]) : undefined))
    .orderBy(employees.employeeCode);
  // any active site of the company can receive a worker
  const toSites = await db.select({ id: sites.id, code: sites.siteCode, name: sites.siteName }).from(sites)
    .where(and(eq(sites.tenantId, u.tenantId), eq(sites.status, "Active"))).orderBy(sites.siteCode);
  const list = await listTransfers(db, u.tenantId, scope);
  const canWrite = u.role !== "viewer" && u.licence.canWrite;
  return (
    <>
      <PageHead title="Transfers" sub="Move a worker to another site. The old site's placement ends the day before; the new one starts on the transfer date with the same pay." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {canWrite ? (
        <div className="card"><h3>Ask for a transfer</h3>
          <form action={requestAction}><div className="fields">
            <div className="field"><label>Worker</label><select name="placement" required defaultValue="">
              <option value="" disabled>Pick a worker</option>{workers.map((w) => <option key={w.id} value={w.id}>{w.code} {w.name} ({w.site})</option>)}</select></div>
            <div className="field"><label>Move to site</label><select name="toSite" required defaultValue="">
              <option value="" disabled>Pick a site</option>{toSites.map((s) => <option key={s.id} value={s.id}>{s.code} {s.name}</option>)}</select></div>
            <div className="field"><label>Starts at the new site on</label><input type="date" name="date" required defaultValue={localToday()} /></div>
            <div className="field"><label>New designation (leave blank to keep)</label><input type="text" name="designation" /></div>
            <div className="field" style={{ gridColumn: "1 / -1" }}><label>Reason</label><input type="text" name="reason" required placeholder="e.g. client asked for more guards at Pune" /></div>
          </div><div className="btnrow"><button className="btn">Ask for approval</button></div></form>
        </div>
      ) : null}
      <div className="table-wrap" style={{ marginTop: 14 }}><table className="data">
        <thead><tr><th>Worker</th><th>From</th><th>To</th><th>From date</th><th>Reason</th><th>Status</th><th></th></tr></thead>
        <tbody>{list.map(({ t, code, name, fromCode, toCode }) => (
          <tr key={t.id}>
            <td className="nowrap"><b>{code}</b> {name}</td><td>{fromCode}</td><td>{toCode}</td><td>{dmy(t.effectiveDate)}</td>
            <td>{t.reason}{t.designation ? <div className="small muted">New designation: {t.designation}</div> : null}{t.decisionNote ? <div className="small muted">Note: {t.decisionNote}</div> : null}</td>
            <td><Badge>{t.status}</Badge></td>
            <td>{t.status === "Pending" && canWrite && mayDecide(actor, t) ? (
              <div className="btnrow" style={{ marginTop: 0 }}>
                <form action={decideAction.bind(null, t.id, true)}><button className="btn small ok">Approve</button></form>
                <form action={decideAction.bind(null, t.id, false)} className="btnrow" style={{ marginTop: 0 }}><input type="text" name="note" placeholder="Why not" style={{ maxWidth: 130 }} /><button className="btn small danger">Reject</button></form>
              </div>
            ) : t.status === "Pending" ? <span className="small muted">Waiting for approval</span> : null}</td>
          </tr>
        ))}</tbody>
      </table></div>
      {!list.length ? <p className="muted">No transfers yet.</p> : null}
    </>
  );
}
