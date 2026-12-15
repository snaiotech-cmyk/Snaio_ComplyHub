import Link from "next/link";
import { RecordForm } from "@/components/record-form";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { dmy } from "@/lib/format";
import { getResource } from "@/lib/resources";
import { checklistLeft, joiningFields, listJoinings, nextEmployeeCode } from "@/lib/services/joining";
import { loadRefsFor } from "@/lib/services/records";
import { createJoiningAction } from "./actions";

export const metadata = { title: "New joining" };

export default async function Joining({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser("joining");
  const db = getDb();
  const fields = joiningFields();
  const [list, code, refs] = await Promise.all([
    listJoinings(db, u.tenantId, u.siteIds),
    nextEmployeeCode(db, u.tenantId),
    loadRefsFor(db, u.tenantId, { ...getResource("placements")!, fields }, [], u.siteIds),
  ]);
  const canWrite = u.role !== "viewer" && u.licence.canWrite;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <PageHead title="New joining" sub="One form adds the worker and the placement, checks the minimum wage and age, and keeps a document checklist until the joining file is complete." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="card">
        <h3>Joinings</h3>
        {list.length === 0 ? <p className="muted small">No joinings yet.</p> : (
          <table className="tbl">
            <thead><tr><th>Employee ID</th><th>Name</th><th>Site</th><th>Designation</th><th>Joined</th><th>Documents</th><th /></tr></thead>
            <tbody>
              {list.map((r) => {
                const left = checklistLeft(r.j.checklist ?? {}).length;
                return (
                  <tr key={r.j.id}>
                    <td>{r.code}</td><td>{r.name}</td><td>{r.site}</td><td>{r.designation}</td><td>{r.doj ? dmy(r.doj) : ""}</td>
                    <td>{r.j.status === "Completed" ? <Badge tone="ok">Complete</Badge> : <Badge tone="warn">{`${left} pending`}</Badge>}</td>
                    <td><Link href={`/joining/${r.j.id}`}>Open</Link></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      {canWrite ? (
        <div className="card">
          <h3>Add a joining</h3>
          <p className="small muted">Employee ID is filled with the next free number ({code}); change it if you use a different series.</p>
          <RecordForm fields={fields} values={{ employeeCode: code, dateOfJoining: today }} refs={refs} action={createJoiningAction} submitLabel="Save joining" />
        </div>
      ) : null}
    </>
  );
}
