import Link from "next/link";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { FILING_KINDS, filingsComplete } from "@/lib/filings";
import { dmy, inr, monthLabel } from "@/lib/format";
import { listFilings } from "@/lib/services/filings";
import { guideMonths, monthFacts } from "@/lib/services/guide";
import { addFilingAction, removeFilingAction } from "./actions";

export const metadata = { title: "PF and ESI papers" };

export default async function Filings({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser("statutory-files");
  const db = getDb();
  const raw = one(sp.ym), ok = /^\d{4}-(0[1-9]|1[0-2])$/.test(raw);
  const m = ok ? { year: Number(raw.slice(0, 4)), month: Number(raw.slice(5)) } : (await guideMonths(db, u.tenantId))[0];
  const ym = `${m.year}-${String(m.month).padStart(2, "0")}`;
  const [files, facts] = await Promise.all([listFilings(db, u.tenantId, m.year, m.month), monthFacts(db, u.tenantId, m.year, m.month)]);
  const canWrite = u.licence.canWrite;
  return (
    <>
      <PageHead title="PF and ESI papers" sub="After filing on the EPFO and ESIC portals, keep the challan, the ECR copy and the payment confirmation here, month by month." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <form method="get" className="card btnrow" style={{ alignItems: "center" }}>
        <label>Wage month <input type="month" name="ym" defaultValue={ym} /></label><button className="btn secondary">Show</button>
        {facts.periodIds.length ? <span className="small">Files to upload on the portals: <a href={`/api/files/ecr?periods=${facts.periodIds.join(",")}`}>PF ECR file</a> · <a href={`/api/files/esi?periods=${facts.periodIds.join(",")}`}>ESI contribution file</a></span>
          : <span className="small muted">No site has this month open yet.</span>}
      </form>
      {(["PF", "ESI"] as const).map((g) => {
        const due = g === "PF" ? facts.totals.pf : facts.totals.esi;
        return (
          <div className="card" key={g}>
            <h3>{g} for {monthLabel(m.year, m.month)} {filingsComplete(g, files.map((f) => f.kind)) ? <Badge tone="ok">Complete</Badge> : due ? <Badge tone="warn">Papers missing</Badge> : null}</h3>
            <p className="small muted">{due ? `Payroll: Rs ${inr(due, 0)}, worker and employer share${g === "PF" ? " (the challan also has the EPFO administration charges)" : ""}.` : `No ${g} in this month's payroll.`}</p>
            <div className="table-wrap"><table className="data">
              <thead><tr><th>Paper</th><th>Uploaded</th>{canWrite ? <th>Add</th> : null}</tr></thead>
              <tbody>{FILING_KINDS.filter((k) => k.group === g).map((k) => (
                <tr key={k.key}>
                  <td><b>{k.label}</b>{k.required ? "" : <span className="small muted"> (optional)</span>}<div className="small muted">{k.help}</div></td>
                  <td>{files.filter((f) => f.kind === k.key).map((f) => (
                    <div key={f.id} className="small" style={{ marginBottom: 6 }}>
                      <a href={`/api/filing/${f.id}`} target="_blank" rel="noreferrer">{f.name}</a>
                      <div className="muted">{[f.amount ? `Rs ${inr(f.amount, 0)}` : "", f.refNo, f.paidOn ? `paid ${dmy(f.paidOn)}` : "", `by ${f.uploadedBy ?? ""}`].filter(Boolean).join(" · ")}</div>
                      {canWrite ? <form action={removeFilingAction.bind(null, ym, f.id)}><button className="btn danger small">Remove</button></form> : null}
                    </div>
                  ))}{files.some((f) => f.kind === k.key) ? null : <span className="small muted">Not yet</span>}</td>
                  {canWrite ? (
                    <td><form action={addFilingAction.bind(null, ym, k.key)} className="filing-add">
                      <input type="file" name="file" required aria-label={`${k.label} file`} accept=".pdf,.png,.jpg,.jpeg,.xlsx,.csv,.txt" />
                      {k.key.endsWith("challan") || k.key.endsWith("payment") ? <>
                        <input type="text" name="refNo" placeholder="Challan / reference no" aria-label="Challan or reference number" maxLength={100} />
                        <input type="number" name="amount" placeholder="Amount (Rs)" aria-label="Amount" min={0} step="0.01" />
                        <input type="date" name="paidOn" aria-label="Paid on" /></> : null}
                      <button className="btn secondary small">Upload</button>
                    </form></td>
                  ) : null}
                </tr>
              ))}</tbody>
            </table></div>
          </div>
        );
      })}
      <p className="small"><Link href={`/guide?ym=${ym}`}>Back to the guide map</Link></p>
    </>
  );
}
