import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { audit, requireUser, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { companyProfile, tenants } from "@/lib/db/schema";
import { removeLogo, saveLogo } from "@/lib/services/logo";
import { parseDate } from "@/lib/services/records";
import { loadLetterhead } from "@/lib/services/snapshot";
import { isCompanyAdmin } from "@/lib/roles";

export const metadata = { title: "Company profile" };

const FIELDS: [keyof typeof companyProfile.$inferInsert, string, string?][] = [
  ["companyName", "Company name"], ["companyAddress", "Registered address"], ["authorisedSignatory", "Authorised signatory"],
  ["signatoryDesignation", "Signatory designation"], ["contactNo", "Contact number"], ["email", "Email"], ["hrEmail", "HR email"],
  ["panNo", "PAN"], ["gstin", "GSTIN"], ["pfCode", "PF establishment code"], ["esiCode", "ESI employer code"],
  ["contractorLicenceNo", "CLRA contractor licence no"], ["licenceValidTill", "Licence valid till", "date"], ["ptRegistration", "PT registration no(s)"], ["lwfRegistration", "LWF registration no"],
];

const BONUS_WHEN = [["Monthly", "Every month, with the salary"], ["Half-yearly", "Every half-year"], ["Yearly", "Once a year"]] as const;

/** Where to go after saving: back to the setup wizard when it sent the user here. */
const back = (fd: FormData) => (String(fd.get("_return") ?? "") === "/setup" ? "/setup" : "/settings/company");

async function saveCompany(fd: FormData) {
  "use server";
  const u = await requireWriter();
  const v: Record<string, string | null> = {};
  for (const [k, , t] of FIELDS) {
    const raw = String(fd.get(k) ?? "").trim().slice(0, 500);
    v[k] = t === "date" ? (raw ? (parseDate(raw) === "invalid" ? null : parseDate(raw)) : null) : raw || null;
  }
  if (!v.companyName) redirect(`${back(fd)}?err=` + encodeURIComponent("Company name is required."));
  if (v.panNo && !/^[A-Z]{5}[0-9]{4}[A-Z]$/i.test(v.panNo)) redirect(`${back(fd)}?err=` + encodeURIComponent("PAN should look like ABCDE1234F."));
  if (v.gstin && !/^[0-9]{2}[A-Z0-9]{13}$/i.test(v.gstin)) redirect(`${back(fd)}?err=` + encodeURIComponent("GSTIN should be 15 characters, starting with the 2-digit state code."));
  for (const k of ["panNo", "gstin"]) if (v[k]) v[k] = v[k]!.toUpperCase();
  const freq = String(fd.get("bonusFrequency") ?? ""), pct = Number(fd.get("bonusPct") ?? 8.33);
  if (!(pct >= 8.33 && pct <= 20)) redirect(`${back(fd)}?err=` + encodeURIComponent("The bonus must be between 8.33% and 20%."));
  const db = getDb();
  await db.update(companyProfile).set({ ...(v as Record<string, string>), bonusFrequency: BONUS_WHEN.some(([k]) => k === freq) ? freq : "Yearly", bonusPct: pct, updatedAt: new Date() }).where(eq(companyProfile.tenantId, u.tenantId));
  if (isCompanyAdmin(u.role)) await db.update(tenants).set({ name: v.companyName! }).where(eq(tenants.id, u.tenantId));
  await audit(u, "company-profile");
  revalidatePath("/", "layout");
  redirect(`${back(fd)}?ok=` + encodeURIComponent("Company profile saved."));
}

async function uploadLogo(fd: FormData) {
  "use server";
  const u = await requireWriter();
  const file = fd.get("logo");
  let msg = "Logo saved. It now prints on every register and file.";
  let kind = "ok";
  try {
    if (!(file instanceof File)) throw new Error("Choose a logo file.");
    await saveLogo(getDb(), u.tenantId, new Uint8Array(await file.arrayBuffer()));
    await audit(u, "company-logo");
  } catch (e) {
    msg = (e as Error).message;
    kind = "err";
  }
  revalidatePath("/settings/company");
  redirect(`${back(fd)}?${kind}=${encodeURIComponent(msg)}`);
}

async function deleteLogo() {
  "use server";
  const u = await requireWriter();
  await removeLogo(getDb(), u.tenantId);
  await audit(u, "company-logo-remove");
  redirect("/settings/company?ok=" + encodeURIComponent("Logo removed. Months already approved keep the logo they were approved with."));
}

export default async function CompanyPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser();
  const db = getDb();
  const [c] = await db.select().from(companyProfile).where(eq(companyProfile.tenantId, u.tenantId));
  const lh = await loadLetterhead(db, u.tenantId);
  const ret = one(sp._return);
  const canWrite = u.licence.canWrite;
  return (
    <>
      <PageHead title="Company profile" sub="Printed on every register, wage slip and statutory file." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="card">
        <h3>Letterhead preview</h3>
        <div className="doc" style={{ padding: 8 }}>
          <div className="lh">
            {lh.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`data:${lh.logo.mime};base64,${lh.logo.data}`} alt="Company logo" />
            ) : null}
            <div>
              <div className="lh-name">{lh.name || "Your company name"}</div>
              {lh.address ? <div className="small">{lh.address}</div> : null}
              <div className="lh-ids">{lh.ids.length ? lh.ids.map(([k, v]) => `${k}: ${v}`).join("  |  ") : "Add PAN, GSTIN, PF, ESI, PT and LWF numbers below to print them here."}</div>
            </div>
          </div>
        </div>
        {canWrite ? (
          <div className="btnrow">
            <form action={uploadLogo} className="btnrow" style={{ margin: 0 }}>
              <input type="hidden" name="_return" value={ret} />
              <input type="file" name="logo" accept="image/png,image/jpeg" required />
              <button className="btn secondary">{lh.logo ? "Replace logo" : "Upload logo"}</button>
            </form>
            {lh.logo ? <form action={deleteLogo} style={{ margin: 0 }}><button className="btn secondary small">Remove logo</button></form> : null}
            <span className="small muted">PNG or JPEG, up to 500 KB. A wide logo about 300 x 120 pixels prints best.</span>
          </div>
        ) : null}
      </div>
      <div className="card">
        <form action={saveCompany}>
          <input type="hidden" name="_return" value={ret} />
          <div className="fields">
            {FIELDS.map(([k, label, t]) => (
              <div className="field" key={k}><label htmlFor={k}>{label}</label>
                <input id={k} name={k} type={t === "date" ? "date" : "text"} defaultValue={(c?.[k as keyof typeof c] as string) ?? ""} readOnly={!canWrite} /></div>
            ))}
          </div>
          <div className="fields" style={{ marginTop: 12 }}>
            <div className="section-title">Statutory bonus</div>
            <div className="field"><label htmlFor="bonusFrequency">When the bonus is paid</label><select id="bonusFrequency" name="bonusFrequency" defaultValue={c?.bonusFrequency ?? "Yearly"} disabled={!canWrite}>{BONUS_WHEN.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <div className="help">Every month: payroll adds it for each worker the Bonus Act covers (salary up to Rs 21,000).</div></div>
            <div className="field"><label htmlFor="bonusPct">Bonus percentage</label><input id="bonusPct" name="bonusPct" type="number" min={8.33} max={20} step="0.01" defaultValue={c?.bonusPct ?? 8.33} readOnly={!canWrite} /></div>
          </div>
          {canWrite ? <div className="btnrow"><button className="btn">Save</button></div> : null}
        </form>
      </div>
    </>
  );
}
