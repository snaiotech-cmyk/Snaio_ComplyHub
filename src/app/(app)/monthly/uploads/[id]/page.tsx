import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { PageHead } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { attendanceUploads } from "@/lib/db/schema";

export default async function UploadResult({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = await requireUser("payroll");
  if (!/^\d+$/.test(id)) notFound();
  const [up] = await getDb().select().from(attendanceUploads).where(and(eq(attendanceUploads.tenantId, u.tenantId), eq(attendanceUploads.id, Number(id))));
  if (!up || (u.allowedSiteIds && up.uploadedBy !== u.id)) notFound();
  const errors = up.errors as { line: number; employeeCode: string; siteCode: string; message: string }[];
  return (
    <>
      <PageHead title="Attendance upload result" sub={`${up.fileName} · ${up.format} file`} actions={<Link className="btn secondary" href="/monthly">Back to monthly run</Link>} />
      <div className={`alert ${errors.length ? "warn" : "ok"}`}>
        {up.rowsOk} row(s) saved. {errors.length ? `${errors.length} row(s) were not saved. Fix them in the file and upload it again (saved rows are simply updated).` : "Every row was accepted. Leave balances were updated."}
      </div>
      {errors.length ? (
        <div className="table-wrap"><table className="data">
          <thead><tr><th>Line</th><th>Site</th><th>Employee</th><th>Problem</th></tr></thead>
          <tbody>{errors.map((e, i) => <tr key={i}><td>{e.line}</td><td>{e.siteCode}</td><td>{e.employeeCode}</td><td>{e.message}</td></tr>)}</tbody>
        </table></div>
      ) : null}
    </>
  );
}
