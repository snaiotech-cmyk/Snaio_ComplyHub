import { Badge } from "@/components/ui";
import { addFileAction, fileAction } from "@/app/(app)/hr/file-actions";
import { dmy } from "@/lib/format";
import { FILE_KINDS, type EmployeeFile, type FileOwner } from "@/lib/services/employee-files";

const size = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** Upload, open, check and remove the documents of a candidate or an employee. */
export function EmployeeFiles({ owner, files, canWrite, joiningId = null }: { owner: FileOwner; files: EmployeeFile[]; canWrite: boolean; joiningId?: number | null }) {
  return (
    <div className="card">
      <h3>Uploaded documents</h3>
      {files.length ? (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>Document</th><th>File</th><th>Uploaded</th><th>Check</th><th /></tr></thead>
          <tbody>{files.map((f) => (
            <tr key={f.id}>
              <td>{f.label}</td>
              <td className="small"><a href={`/api/employee-file/${f.id}`} target="_blank" rel="noreferrer">View</a> · <a href={`/api/employee-file/${f.id}?download=1`}>Download</a> <span className="muted">{f.name} ({size(f.size)})</span></td>
              <td className="nowrap small">{dmy(f.createdAt.toISOString().slice(0, 10))}</td>
              <td className="small">{f.verifiedAt ? <><Badge tone="ok">Verified</Badge> <span className="muted">{f.verifiedBy}</span></> : <Badge tone="warn">To verify</Badge>}</td>
              <td className="nowrap">{canWrite ? (
                <div style={{ display: "flex", gap: 6 }}>
                  <form action={fileAction.bind(null, owner, joiningId, f.id, f.verifiedAt ? "unverify" : "verify")}><button className="btn secondary small">{f.verifiedAt ? "Undo" : "Mark verified"}</button></form>
                  <form action={fileAction.bind(null, owner, joiningId, f.id, "remove")}><button className="btn danger small">Remove</button></form>
                </div>
              ) : null}</td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <p className="small muted">Nothing uploaded yet.</p>}
      {canWrite ? (
        <form action={addFileAction.bind(null, owner, joiningId)} style={{ marginTop: 12 }}>
          <div className="fields">
            <div className="field"><label htmlFor="docKey">Document</label><select id="docKey" name="docKey" required defaultValue=""><option value="" disabled>Choose...</option>{FILE_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}</select></div>
            <div className="field"><label htmlFor="docLabel">Name (for &quot;Other document&quot;)</label><input id="docLabel" type="text" name="label" maxLength={100} /></div>
            <div className="field"><label htmlFor="docFile">File (PDF, JPG or PNG, up to 5 MB)</label><input id="docFile" type="file" name="file" accept=".pdf,.png,.jpg,.jpeg" required /></div>
          </div>
          <div className="btnrow"><button className="btn secondary">Upload document</button><span className="small muted">Uploading ticks the document on the checklist.</span></div>
        </form>
      ) : null}
    </div>
  );
}
