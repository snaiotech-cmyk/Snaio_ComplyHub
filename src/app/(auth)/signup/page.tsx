import Link from "next/link";
import { one, type SP } from "@/components/ui";
import { getDb } from "@/lib/db";
import { PRODUCT } from "@/lib/format";
import { ensurePlans, listPlans } from "@/lib/services/plans";
import { SignupForm } from "./form";
import { Brand } from "@/components/brand";

export const metadata = { title: "Start free month" };
export const dynamic = "force-dynamic";

/** /signup?plan=professional preselects a plan (for links from the pricing page). */
export default async function SignupPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const days = Number(process.env.TRIAL_DAYS ?? 30);
  const open = (process.env.ALLOW_SIGNUP ?? "true") === "true";
  let plans: { code: string; name: string; description: string }[] = [];
  if (open) {
    const db = getDb();
    await ensurePlans(db);
    plans = (await listPlans(db, { activeOnly: true, publicOnly: true })).map((p) => ({ code: p.code, name: p.name, description: p.description }));
  }
  return (
    <div className="auth">
      <div className="box">
        <div className="logo"><Brand product={PRODUCT} size={34} /></div>
        <p className="muted" style={{ textAlign: "center" }}>{days} days free on any plan, then monthly or yearly.</p>
        {open ? <SignupForm plans={plans} defaultPlan={one(sp.plan)} /> : <div className="alert info">Sign-up is closed. Please contact us for an account.</div>}
        <p className="small" style={{ textAlign: "center", marginTop: 16 }}>Already registered? <Link href="/login">Sign in</Link></p>
      </div>
    </div>
  );
}
