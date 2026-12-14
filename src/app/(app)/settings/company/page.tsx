import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { audit, requireUser, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { companyProfile, tenants } from "@/lib/db/schema";
import { parseDate } from "@/lib/services/records";

export const metadata = { title: "Company profile" };

const FIELDS: [keyof typeof companyProfile.$inferInsert, string, string?][] = [
  ["companyName", "Company name"], ["companyAddress", "Registered address"], ["authorisedSignatory", "Authorised signatory"],
  ["signatoryDesignation", "Signatory designation"], ["contactNo", "Contact number"], ["email", "Email"], ["hrEmail", "HR email"],
  ["panNo", "PAN"], ["tanNo", "TAN (for TDS)"], ["gstin", "GSTIN"], ["pfCode", "PF establishment code"], ["esiCode", "ESI employer code"],
  ["contractorLicenceNo", "CLRA contractor licence no"], ["licenceValidTill", "Licence valid till", "date"], ["ptRegistration", "PT registration no(s)"], ["lwfRegistration", "LWF registration no"],
];

async function saveCompany(fd: FormData) {
  "use server";
  const u = await requireWriter();
  const v: Record<string, string | null> = {};
  for (const [k, , t] of FIELDS) {
    const raw = String(fd.get(k) ?? "").trim().slice(0, 500);
    v[k] = t === "date" ? (raw ? (parseDate(raw) === "invalid" ? null : parseDate(raw)) : null) : raw || null;
  }
  if (!v.companyName) redirect("/settings/company?err=" + encodeURIComponent("Company name is required."));
  const db = getDb();
  await db.update(companyProfile).set({ ...(v as Record<string, string>), updatedAt: new Date() }).where(eq(companyProfile.tenantId, u.tenantId));
  if (u.role === "owner") await db.update(tenants).set({ name: v.companyName! }).where(eq(tenants.id, u.tenantId));
  await audit(u, "company-profile");
  revalidatePath("/", "layout");
  redirect("/settings/company?ok=" + encodeURIComponent("Company profile saved."));
}

export default async function CompanyPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser();
  const [c] = await getDb().select().from(companyProfile).where(eq(companyProfile.tenantId, u.tenantId));
  return (
    <>
      <PageHead title="Company profile" sub="Printed on every register, wage slip and statutory file." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="card">
        <form action={saveCompany}>
          <div className="fields">
            {FIELDS.map(([k, label, t]) => (
              <div className="field" key={k}><label htmlFor={k}>{label}</label>
                <input id={k} name={k} type={t === "date" ? "date" : "text"} defaultValue={(c?.[k as keyof typeof c] as string) ?? ""} readOnly={u.role === "viewer"} /></div>
            ))}
          </div>
          {u.role !== "viewer" ? <div className="btnrow"><button className="btn">Save</button></div> : null}
        </form>
      </div>
    </>
  );
}
