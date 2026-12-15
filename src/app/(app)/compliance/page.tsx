import Link from "next/link";
import { and, eq, sql } from "drizzle-orm";
import { PageHead } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { clients, companyProfile, sites } from "@/lib/db/schema";
import { dmy } from "@/lib/format";
import { MONTHS } from "@/lib/seeds";

export const metadata = { title: "Compliance calendar" };

const MONTHLY = [
  { day: 7, item: "Deposit TDS deducted last month (challan ITNS 281)", act: "Income Tax Act" },
  { day: 7, item: "Pay wages (establishments with fewer than 1,000 workers)", act: "Payment of Wages Act" },
  { day: 15, item: "PF ECR upload and payment", act: "EPF Act" },
  { day: 15, item: "ESI contribution payment", act: "ESI Act" },
  { day: 20, item: "Professional tax (Karnataka, Maharashtra, AP, Telangana: monthly)", act: "State PT Acts" },
  { day: 25, item: "Give wage slips; update wage, muster and deduction registers; client audit pack", act: "CLRA Rules" },
];
const PERIODIC = [
  { when: "15 January / 15 July", item: "LWF for Maharashtra (June, December)", act: "MH LWF Act" },
  { when: "31 January", item: "LWF Tamil Nadu, Karnataka, AP, Telangana (December contribution)", act: "State LWF Acts" },
  { when: "30 April / 31 October", item: "Half-yearly PT Tamil Nadu and Kerala (deducted March / September)", act: "TN / Kerala PT" },
  { when: "31 May, 31 Jul, 31 Oct, 31 Jan", item: "Quarterly TDS return (Form 24Q)", act: "Income Tax Act" },
  { when: "15 June", item: "Form 16 to employees", act: "Income Tax Act" },
  { when: "30 July / 30 January", item: "Half-yearly return of contractor (Form XXIV)", act: "CLRA Rules" },
  { when: "Within 8 months of year end", item: "Bonus paid and Form C / D register", act: "Payment of Bonus Act" },
];

export default async function Compliance() {
  const u = await requireUser("payroll");
  const db = getDb();
  const [c] = await db.select().from(companyProfile).where(eq(companyProfile.tenantId, u.tenantId));
  const contracts = await db.select().from(clients).where(and(eq(clients.tenantId, u.tenantId), sql`${clients.contractEnd} is not null`)).orderBy(clients.contractEnd);
  const siteCount = await db.select({ s: sites.stateName, n: sql<number>`count(*)::int` }).from(sites).where(eq(sites.tenantId, u.tenantId)).groupBy(sites.stateName);
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  return (
    <>
      <PageHead title="Compliance calendar" sub={`Due dates for ${MONTHS[now.getMonth()]} ${now.getFullYear()} and ${MONTHS[next.getMonth()]}. States you work in: ${siteCount.map((x) => x.s).join(", ") || "none yet"}.`} />
      <div className="grid g2">
        <div className="card"><h3>Every month</h3>
          <table className="data"><thead><tr><th>By</th><th>What</th><th>Law</th></tr></thead>
            <tbody>{MONTHLY.map((m) => <tr key={m.item}><td>{m.day}th</td><td>{m.item}</td><td className="small">{m.act}</td></tr>)}</tbody></table></div>
        <div className="card"><h3>Half-yearly and yearly</h3>
          <table className="data"><thead><tr><th>By</th><th>What</th><th>Law</th></tr></thead>
            <tbody>{PERIODIC.map((m) => <tr key={m.item}><td className="nowrap">{m.when}</td><td>{m.item}</td><td className="small">{m.act}</td></tr>)}</tbody></table></div>
      </div>
      <div className="grid g2">
        <div className="card"><h3>Licences and contracts</h3>
          <table className="data"><tbody>
            <tr><td>Contractor licence {c?.contractorLicenceNo ?? "(not entered)"}</td><td>{c?.licenceValidTill ? `valid till ${dmy(c.licenceValidTill)}` : <Link href="/settings/company">Enter in company profile</Link>}</td></tr>
            {contracts.map((x) => <tr key={x.id}><td>Client contract: {x.clientName}</td><td>ends {dmy(x.contractEnd)}</td></tr>)}
          </tbody></table></div>
        <div className="card"><h3>Note</h3><p className="small">Dates are the common statutory due dates. Confirm state-specific dates with your compliance expert; rules in the Statutory rules menu are marked unverified until checked.</p></div>
      </div>
    </>
  );
}
