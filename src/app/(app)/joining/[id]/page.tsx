import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { EmployeeFiles } from "@/components/employee-files";
import { LetterLinks } from "@/components/letter-links";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { dmy } from "@/lib/format";
import { checklistLeft, getJoining, JOINING_CHECKLIST, JOINING_FIELDS } from "@/lib/services/joining";
import { listFiles } from "@/lib/services/employee-files";
import { listTemplates } from "@/lib/services/letters";
import { checklistAction, completeAction } from "../actions";

export const metadata = { title: "Joining" };

export default async function JoiningFile({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { id } = await params;
  const sp = await searchParams;
  const u = await requireUser("joining");
  const row = await getJoining(getDb(), u.tenantId, Number(id) || -1, u.siteIds);
  if (!row || !row.e) notFound();
  const { j, e, p, s } = row;
  const [files, templates] = await Promise.all([listFiles(getDb(), u.tenantId, { kind: "employee", id: e.id }, u.siteIds), listTemplates(getDb(), u.tenantId)]);
  const c = j.checklist ?? {};
  const left = checklistLeft(c);
  const done = j.status === "Completed";
  const canWrite = u.licence.canWrite;
  return (
    <>
      <PageHead title={`${e.employeeCode} · ${e.name}`} sub={<>Joined {p ? dmy(p.dateOfJoining) : ""} at {s?.siteCode ?? ""} {s?.siteName ?? ""} as {p?.designation ?? ""}</>}
        actions={<Link className="btn secondary" href="/joining">All joinings</Link>} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="grid g2">
        <div className="card">
          <h3>Documents {done ? <Badge tone="ok">Complete</Badge> : <Badge tone="warn">{`${left.length} required pending`}</Badge>}</h3>
          <form action={checklistAction.bind(null, j.id)}>
            {JOINING_CHECKLIST.map((x) => (
              <label key={x.key} className="check" style={{ display: "block", margin: "4px 0" }}>
                <input type="checkbox" name="doc" value={x.key} defaultChecked={!!c[x.key]} disabled={!canWrite || done} /> {x.label}{x.required ? "" : " (optional)"}
              </label>
            ))}
            {canWrite && !done ? <div className="btnrow"><button className="btn secondary">Save checklist</button></div> : null}
          </form>
          {canWrite && !done ? (
            <form action={completeAction.bind(null, j.id)} style={{ marginTop: 8 }}>
              <button className="btn" disabled={left.length > 0}>Mark joining file complete</button>
              {left.length ? <p className="small muted">Still needed: {left.map((x) => x.label).join(", ")}.</p> : null}
            </form>
          ) : null}
          {done && j.completedAt ? <p className="small muted">Completed on {dmy(j.completedAt.toISOString().slice(0, 10))}.</p> : null}
        </div>
        <div className="card">
          <h3>Print</h3>
          <ul>
            <li><Link href={`/reports/print/employment-form?joining=${j.id}`}>Employment form (to sign)</Link></li>
            <li><Link href={`/reports/print/appointment-letter?joining=${j.id}`}>Appointment letter</Link></li>
            <li><Link href={`/reports/print/epf-form-11?joining=${j.id}`}>EPF Form 11 (declaration)</Link></li>
            <li><Link href={`/reports/print/employment-card?employee=${e.id}`}>Employment card</Link></li>
          </ul>
          <h3>Letters from your templates</h3>
          <LetterLinks templates={templates} who={`employee=${e.id}`} />
          <h3>Nominee and previous PF</h3>
          <table className="tbl"><tbody>
            {JOINING_FIELDS.map((f) => <tr key={f.name}><th>{f.label}</th><td>{j.details?.[f.name] ?? ""}</td></tr>)}
          </tbody></table>
          <p className="small"><Link href={`/r/employees/${e.id}`}>Edit worker</Link>{p ? <> · <Link href={`/r/placements/${p.id}`}>Edit placement</Link></> : null}</p>
        </div>
      </div>
      <EmployeeFiles owner={{ kind: "employee", id: e.id }} files={files} canWrite={canWrite} joiningId={j.id} />
    </>
  );
}
