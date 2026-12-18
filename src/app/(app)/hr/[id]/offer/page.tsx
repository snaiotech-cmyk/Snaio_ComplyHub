import { notFound } from "next/navigation";
import { LetterView } from "@/components/letter";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { buildLetter } from "@/lib/services/letters";

export const metadata = { title: "Offer letter" };

/** The offer letter, from the company's offer template. */
export default async function OfferLetter({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) notFound();
  const u = await requireUser("joining");
  let l;
  try { l = await buildLetter(getDb(), u.tenantId, "offer", { kind: "candidate", id: Number(id) }, u.siteIds); } catch { notFound(); }
  return <LetterView l={l} />;
}
