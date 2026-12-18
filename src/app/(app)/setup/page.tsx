import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { audit, requireUser, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { tenants } from "@/lib/db/schema";
import { MastersGuide } from "@/components/masters-guide";
import { mastersFor, setupState } from "@/lib/services/guide";

export const metadata = { title: "Setup wizard" };

async function skipStep(key: string) {
  "use server";
  const u = await requireWriter("masters");
  await getDb().update(tenants).set({
    setupProgress: sql`jsonb_set(coalesce(${tenants.setupProgress}, '{}'::jsonb), '{skipped}', coalesce(${tenants.setupProgress}->'skipped', '[]'::jsonb) || to_jsonb(${key}::text))`,
  }).where(eq(tenants.id, u.tenantId));
  revalidatePath("/setup");
  redirect("/setup");
}

async function finishSetup() {
  "use server";
  const u = await requireWriter("masters");
  await getDb().update(tenants).set({ setupCompletedAt: new Date() }).where(eq(tenants.id, u.tenantId));
  await audit(u, "setup-finished");
  redirect("/guide?ok=" + encodeURIComponent("Setup finished. The guide map now walks you through each month."));
}

export default async function SetupWizard({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser("payroll");
  const { steps, progress, completedAt } = await setupState(getDb(), u.tenantId);
  const masters = await mastersFor(getDb(), u.tenantId, u.features);
  const canWrite = u.licence.canWrite;
  const current = progress.next;
  return (
    <>
      <PageHead title="Setup wizard" sub={`Step by step from a new account to your first month. ${progress.done} of ${progress.total} done.`} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      {completedAt ? <div className="alert ok">Setup was finished. You can still come back here to check anything.</div> : null}
      {current ? (
        <div className="card" style={{ borderLeft: "4px solid #2563eb" }}>
          <div className="small muted">Next step</div>
          <h3 style={{ marginTop: 4 }}>{current.title}</h3>
          <p>{current.help}</p>
          {current.detail ? <p className="small">{current.detail}</p> : null}
          <div className="btnrow">
            <Link className="btn" href={current.href}>Do it now</Link>
            {canWrite && current.optional ? <form action={skipStep.bind(null, current.key)} style={{ margin: 0 }}><button className="btn secondary">Skip for now</button></form> : null}
          </div>
        </div>
      ) : (
        <div className="card">
          <h3>All set</h3>
          <p>Your company, sites, rules and workers are in place. Follow the guide map every month.</p>
          {canWrite && !completedAt ? <form action={finishSetup}><button className="btn">Finish setup</button></form> : <Link className="btn" href="/guide">Open the guide map</Link>}
        </div>
      )}
      <div className="card">
        <ol className="guide-map">
          {steps.map((s) => (
            <li key={s.key} className={`step ${s.done ? "done" : s === current ? "next" : s.skipped ? "na" : ""}`}>
              <div className="step-head"><b>{s.title}</b>{s.optional ? <span className="small muted"> (optional)</span> : null} {s.done ? <span className="badge ok">Done</span> : s.skipped ? <span className="badge grey">Skipped</span> : null}</div>
              <div className="small muted">{s.help}</div>
              {!s.done && s.detail ? <div className="small">{s.detail}</div> : null}
              {!s.done ? <div className="btnrow" style={{ marginTop: 4 }}><Link className="btn secondary small" href={s.href}>Open</Link></div> : null}
            </li>
          ))}
        </ol>
        {canWrite && !completedAt && progress.requiredLeft === 0 && current ? <form action={finishSetup}><button className="btn secondary">Finish setup now</button></form> : null}
      </div>
      <MastersGuide list={masters} open />
    </>
  );
}
