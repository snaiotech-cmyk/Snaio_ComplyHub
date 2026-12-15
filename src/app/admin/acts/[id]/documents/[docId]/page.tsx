import Link from "next/link";
import { notFound } from "next/navigation";
import { DocForm } from "@/components/statutory";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { requireSuperAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ensureLibrary, getActDoc } from "@/lib/services/statutory";
import { saveCentralDocAction } from "../../../actions";

export const metadata = { title: "Central document" };

export default async function CentralDoc({ params, searchParams }: { params: Promise<{ id: string; docId: string }>; searchParams: SP }) {
  const { id, docId } = await params;
  const sp = await searchParams;
  await requireSuperAdmin();
  if (!/^\d+$/.test(docId)) notFound();
  const db = getDb();
  const r = await getActDoc(db, await ensureLibrary(db), Number(docId));
  if (!r || String(r.a.id) !== id) notFound();
  return (
    <>
      <PageHead title={r.d.title} sub={r.a.name} actions={<Link className="btn secondary" href={`/admin/acts/${id}`}>Back to the act</Link>} />
      <Flash err={one(sp.err)} />
      <div className="card"><DocForm doc={r.d} action={saveCentralDocAction.bind(null, r.a.id, r.d.id)} submit="Save document" /></div>
    </>
  );
}
