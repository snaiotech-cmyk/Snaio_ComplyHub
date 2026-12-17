import type { AnyPgColumn } from "drizzle-orm/pg-core";
import Link from "next/link";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { PageHead } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { employees, placements } from "@/lib/db/schema";

export const metadata = { title: "Data health" };

const empty = (c: AnyPgColumn) => sql`coalesce(${c}::text, '') = ''`;

export default async function DataHealth() {
  const u = await requireUser("payroll");
  const db = getDb();
  const inSites = u.siteIds ? (u.siteIds.length ? inArray(placements.siteId, u.siteIds) : sql`false`) : undefined;
  const empSites = u.siteIds
    ? sql`${employees.id} in (select ${placements.employeeId} from ${placements} where ${placements.tenantId} = ${u.tenantId} and ${u.siteIds.length ? inArray(placements.siteId, u.siteIds) : sql`false`})`
    : undefined;
  const rows = await db.select().from(employees).where(and(eq(employees.tenantId, u.tenantId), eq(employees.status, "Active"), empSites,
    or(empty(employees.uan), empty(employees.esiNo), empty(employees.aadhaar), empty(employees.accountNumber), empty(employees.ifsc), empty(employees.dateOfBirth), empty(employees.fatherSpouseName))))
    .orderBy(employees.employeeCode).limit(1000);
  const below = await db.select({ id: placements.id, emp: employees.employeeCode, name: employees.name, check: placements.minWageCheck })
    .from(placements).innerJoin(employees, eq(employees.id, placements.employeeId))
    .where(and(eq(placements.tenantId, u.tenantId), eq(placements.status, "Active"), inSites, sql`${placements.minWageCheck} not like 'OK%'`)).limit(500);
  const ifscBad = rows.filter((e) => e.ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(e.ifsc));
  const m = (v: unknown) => (v ? "" : "Missing");
  return (
    <>
      <PageHead title="Data health" sub="Fix these before payroll and statutory filing. Click a worker to edit." />
      <h2>Workers with missing details ({rows.length})</h2>
      <div className="table-wrap"><table className="data">
        <thead><tr><th>Employee</th><th>UAN</th><th>ESI no</th><th>Aadhaar</th><th>Bank account</th><th>IFSC</th><th>Date of birth</th><th>Father / spouse</th></tr></thead>
        <tbody>{rows.map((e) => (
          <tr key={e.id}><td><Link href={`/r/employees/${e.id}`}>{e.employeeCode} {e.name}</Link></td><td>{m(e.uan)}</td><td>{m(e.esiNo)}</td><td>{m(e.aadhaar)}</td><td>{m(e.accountNumber)}</td><td>{m(e.ifsc)}</td><td>{m(e.dateOfBirth)}</td><td>{m(e.fatherSpouseName)}</td></tr>
        ))}</tbody>
      </table></div>
      {ifscBad.length ? <><h2>IFSC codes that look wrong ({ifscBad.length})</h2><ul>{ifscBad.map((e) => <li key={e.id}><Link href={`/r/employees/${e.id}`}>{e.employeeCode} {e.name}</Link>: {e.ifsc}</li>)}</ul></> : null}
      <h2>Minimum wage problems ({below.length})</h2>
      <div className="table-wrap"><table className="data"><thead><tr><th>Worker</th><th>Check</th></tr></thead>
        <tbody>{below.map((b) => <tr key={b.id}><td><Link href={`/r/placements/${b.id}`}>{b.emp} {b.name}</Link></td><td>{b.check}</td></tr>)}</tbody></table></div>
    </>
  );
}
