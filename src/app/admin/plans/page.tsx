import Link from "next/link";
import { sql } from "drizzle-orm";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { getDb } from "@/lib/db";
import { inr } from "@/lib/format";
import { FEATURES, PRICE_UNITS } from "@/lib/plans";
import { ensurePlans, listPlans } from "@/lib/services/plans";
import { copyPlanAction } from "./actions";

export const metadata = { title: "Plans" };

export default async function PlansPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const db = getDb();
  await ensurePlans(db);
  const rows = await listPlans(db);
  const counts = (await db.execute(sql`select plan_code, count(*)::int as n from tenants where status <> 'platform' and archived_at is null group by plan_code`)) as unknown as { plan_code: string; n: number }[];
  const used = new Map(counts.map((c) => [c.plan_code, c.n]));
  const live = FEATURES.filter((f) => f.status === "live").length;
  return (
    <>
      <PageHead title="Plans" sub="One application, many plans. Change a plan here and every company on it follows; switch single features or limits for one company on its page." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="table-wrap"><table className="data">
        <thead><tr><th>Code</th><th>Plan</th><th>Priced by</th><th>Prices (monthly / yearly)</th><th className="num">Features</th><th className="num">Companies</th><th>Shown at sign-up</th><th></th></tr></thead>
        <tbody>{rows.map((p) => (
          <tr key={p.id}>
            <td><code>{p.code}</code></td>
            <td>{p.name} {p.isSystem ? <Badge tone="grey">built-in</Badge> : <Badge>custom</Badge>} {!p.active ? <Badge tone="warn">off</Badge> : null}<div className="small muted">{p.description}</div></td>
            <td className="small">{PRICE_UNITS.find((u) => u.value === p.priceUnit)?.label}</td>
            <td className="small">{p.priceBands.map((b, i) => <div key={i}>{p.priceUnit === "licence" ? "" : `${b.from}–${b.to ?? "more"}: `}Rs {inr(b.monthly, 0)} / Rs {inr(b.yearly, 0)}</div>)}</td>
            <td className="num">{p.features.filter((k) => FEATURES.find((f) => f.key === k)?.status === "live").length} of {live} live{p.features.some((k) => FEATURES.find((f) => f.key === k)?.status === "planned") ? <div className="small muted">+ {p.features.filter((k) => FEATURES.find((f) => f.key === k)?.status === "planned").length} coming</div> : null}</td>
            <td className="num">{used.get(p.code) ?? 0}</td>
            <td>{p.public ? "Yes" : "No"}</td>
            <td><Link href={`/admin/plans/${p.code}`}>Edit</Link></td>
          </tr>
        ))}</tbody>
      </table></div>
      <div className="card" style={{ marginTop: 16 }}>
        <h3>New custom plan</h3>
        <p className="small muted">For a customer who needs a mix (for example Professional plus the employee portal). It starts as a copy; then change features, limits and prices. Custom plans are not shown at sign-up unless you tick it.</p>
        <form action={copyPlanAction}><div className="fields">
          <div className="field"><label>Code</label><input name="code" required placeholder="pro-plus-acme" pattern="[a-z0-9][a-z0-9\-]{1,30}" /></div>
          <div className="field"><label>Name</label><input name="name" required placeholder="Professional Plus (Acme)" /></div>
          <div className="field"><label>Start from</label><select name="from">{rows.map((p) => <option key={p.code} value={p.code}>{p.name}</option>)}</select></div>
        </div><div className="btnrow"><button className="btn">Create</button></div></form>
      </div>
    </>
  );
}
