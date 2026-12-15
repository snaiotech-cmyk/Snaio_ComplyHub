import Link from "next/link";
import { redirect } from "next/navigation";
import { ActForm } from "@/components/statutory";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { canManageMasters } from "@/lib/roles";
import { saveActAction } from "../../actions";

export const metadata = { title: "Add an act" };

export default async function NewAct({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser();
  if (!canManageMasters(u.role)) redirect("/statutory");
  return (
    <>
      <PageHead title="Add an act" sub="An act your company follows that is not in the list. After saving, add its documents: a built-in format, a register made from a template, an upload file, or a form kept outside the app."
        actions={<Link className="btn secondary" href="/statutory">Back</Link>} />
      <Flash err={one(sp.err)} />
      <div className="card"><ActForm action={saveActAction.bind(null, null)} submit="Add act" /></div>
    </>
  );
}
