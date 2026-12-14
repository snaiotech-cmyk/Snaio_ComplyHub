import { eq } from "drizzle-orm";
import { PageHead } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { tenants } from "@/lib/db/schema";
import { dmy, inr, PRODUCT } from "@/lib/format";

export const metadata = { title: "Licence" };

export default async function LicencePage() {
  const u = await requireUser();
  const [t] = await getDb().select().from(tenants).where(eq(tenants.id, u.tenantId));
  const price = t.yearlyPrice || Number(process.env.YEARLY_PRICE_INR ?? 0);
  return (
    <>
      <PageHead title="Licence" />
      <div className="card">
        <table className="data"><tbody>
          <tr><td>Company</td><td>{t.name}</td></tr>
          <tr><td>Status</td><td>{u.licence.label}</td></tr>
          <tr><td>Free demo ends</td><td>{dmy(t.trialEndsAt)}</td></tr>
          <tr><td>Yearly licence valid till</td><td>{dmy(t.validTill) || "Not activated yet"}</td></tr>
          <tr><td>Yearly price</td><td>{price ? `Rs ${inr(price, 0)} + GST` : "As quoted"}</td></tr>
        </tbody></table>
        <p className="small">The first month is free. After that {PRODUCT} is a fixed yearly licence per company. When the demo or licence ends your data stays safe and readable; changes need an active licence. To activate or renew, contact {process.env.SELLER_GST_ENTITY || "the ComplyHub team"}.</p>
      </div>
    </>
  );
}
