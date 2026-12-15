import { desc, eq } from "drizzle-orm";
import { PageHead } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { auditLog, users } from "@/lib/db/schema";

export const metadata = { title: "Activity log" };

export default async function AuditPage() {
  const u = await requireUser("audit-log");
  const rows = await getDb().select({ a: auditLog, name: users.name }).from(auditLog).leftJoin(users, eq(users.id, auditLog.userId))
    .where(eq(auditLog.tenantId, u.tenantId)).orderBy(desc(auditLog.id)).limit(300);
  return (
    <>
      <PageHead title="Activity log" sub="Who did what, latest first (last 300 actions)." />
      <div className="table-wrap"><table className="data">
        <thead><tr><th>When (UTC)</th><th>User</th><th>Action</th><th>Record</th><th>Detail</th></tr></thead>
        <tbody>{rows.map(({ a, name }) => (
          <tr key={a.id}><td className="nowrap">{a.at.toISOString().slice(0, 16).replace("T", " ")}</td><td>{name}</td><td>{a.action}</td><td>{a.entity}{a.entityId ? ` #${a.entityId}` : ""}</td><td className="small">{a.detail}</td></tr>
        ))}</tbody>
      </table></div>
    </>
  );
}
