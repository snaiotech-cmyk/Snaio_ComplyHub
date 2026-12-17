import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { PrintButton } from "@/components/print-button";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { departments, sites } from "@/lib/db/schema";
import { dmy, inr } from "@/lib/format";
import { getCandidate, OFFER_PARTS, offerTotal } from "@/lib/services/lifecycle";
import { loadLetterhead } from "@/lib/services/snapshot";

export const metadata = { title: "Offer letter" };

/** The offer letter on the company letterhead, ready to print or save as PDF. */
export default async function OfferLetter({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) notFound();
  const u = await requireUser("joining");
  const db = getDb();
  let c;
  try { c = await getCandidate(db, u.tenantId, Number(id), u.siteIds); } catch { notFound(); }
  const lh = await loadLetterhead(db, u.tenantId);
  const [site] = c.siteId ? await db.select().from(sites).where(eq(sites.id, c.siteId)) : [];
  const [dept] = c.departmentId ? await db.select().from(departments).where(eq(departments.id, c.departmentId)) : [];
  const total = offerTotal(c.offer);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="doc letter">
      <div className="no-print btnrow" style={{ marginBottom: 12 }}><PrintButton /></div>
      <div className="lh">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {lh.logo ? <img src={`data:${lh.logo.mime};base64,${lh.logo.data}`} alt="" /> : null}
        <div><div className="lh-name">{lh.name}</div><div className="lh-ids">{lh.address}</div></div>
      </div>
      <p style={{ textAlign: "right" }}>Date: {dmy(c.offerReleasedAt ? c.offerReleasedAt.toISOString().slice(0, 10) : today)}</p>
      <p>To,<br /><b>{c.name}</b>{c.contactNo ? <><br />Mobile: {c.contactNo}</> : null}{c.email ? <><br />Email: {c.email}</> : null}</p>
      <h1 style={{ textAlign: "left" }}>Offer of employment</h1>
      <p>Dear {c.name},</p>
      <p>We are pleased to offer you the position of <b>{c.position}</b>{dept ? <> in the <b>{dept.name}</b> department</> : null}{site ? <>, posted at <b>{site.siteName}</b> ({site.location ?? site.stateName})</> : null}, on the terms below.</p>
      <table className="kv">
        <thead><tr><th>Pay component</th><th className="num">Per month (Rs)</th><th className="num">Per year (Rs)</th></tr></thead>
        <tbody>{OFFER_PARTS.filter((p) => c.offer[p.key]).map((p) => <tr key={p.key}><td>{p.label}</td><td className="num">{inr(c.offer[p.key], 0)}</td><td className="num">{inr(c.offer[p.key] * 12, 0)}</td></tr>)}</tbody>
        <tfoot><tr><td>Gross pay</td><td className="num">{inr(total, 0)}</td><td className="num">{inr(total * 12, 0)}</td></tr></tfoot>
      </table>
      <p>Statutory deductions (PF, ESI, professional tax, LWF and income tax) apply as per law. {c.expectedJoining ? <>Your expected date of joining is <b>{dmy(c.expectedJoining)}</b>.</> : null}</p>
      <p>Please bring your Aadhaar, PAN (if any), bank passbook or cancelled cheque, photographs and age proof on the day of joining. This offer is subject to satisfactory documents and to the company&apos;s policies, which will be shared at onboarding.</p>
      <p>Kindly sign and return a copy of this letter as your acceptance.</p>
      <div className="sign"><div>For {lh.name}<br /><br /><br />{lh.signatory || "Authorised signatory"}{lh.signatoryDesignation ? `, ${lh.signatoryDesignation}` : ""}</div><div>Accepted by<br /><br /><br />{c.name}</div></div>
    </div>
  );
}
