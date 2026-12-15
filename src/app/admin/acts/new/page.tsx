import Link from "next/link";
import { ActForm } from "@/components/statutory";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { requireSuperAdmin } from "@/lib/auth";
import { saveCentralActAction } from "../actions";

export const metadata = { title: "Add a central act" };

export default async function NewCentralAct({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  await requireSuperAdmin();
  return (
    <>
      <PageHead title="Add a central act" sub="Save the act, add its documents, then offer it to companies or add it for them." actions={<Link className="btn secondary" href="/admin/acts">Back</Link>} />
      <Flash err={one(sp.err)} />
      <div className="card"><ActForm action={saveCentralActAction.bind(null, null)} submit="Add act" /></div>
    </>
  );
}
