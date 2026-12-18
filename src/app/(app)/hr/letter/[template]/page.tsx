import { notFound } from "next/navigation";
import { LetterView } from "@/components/letter";
import { one, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { buildLetter } from "@/lib/services/letters";

export const metadata = { title: "Letter" };

/** Any letter template (NDA, appointment, policies...) for ?candidate= or ?employee=. */
export default async function TemplateLetter({ params, searchParams }: { params: Promise<{ template: string }>; searchParams: SP }) {
  const { template } = await params;
  const sp = await searchParams;
  const u = await requireUser("joining");
  const kind = one(sp.employee) ? "employee" as const : "candidate" as const;
  const id = one(sp[kind]);
  if (!/^\d{1,9}$/.test(template) || !/^\d{1,9}$/.test(id)) notFound();
  let l;
  try { l = await buildLetter(getDb(), u.tenantId, Number(template), { kind, id: Number(id) }, u.siteIds); } catch { notFound(); }
  return <LetterView l={l} />;
}
