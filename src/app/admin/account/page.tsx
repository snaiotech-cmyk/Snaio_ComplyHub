import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { Flash, one, PageHead, type SP } from "@/components/ui";
import { audit, hashPassword, passwordProblem, requireSuperAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";

export const metadata = { title: "My account" };
const back = (k: "ok" | "err", m: string) => redirect(`/admin/account?${k}=${encodeURIComponent(m)}`);

async function changePassword(fd: FormData) {
  "use server";
  const u = await requireSuperAdmin();
  const db = getDb();
  const [me] = await db.select().from(users).where(eq(users.id, u.id));
  if (!(await bcrypt.compare(String(fd.get("current") ?? ""), me.passwordHash))) back("err", "Current password is wrong.");
  const pw = String(fd.get("password") ?? "");
  const p = passwordProblem(pw);
  if (p) back("err", p);
  if (pw !== String(fd.get("again") ?? "")) back("err", "The two new passwords are not the same.");
  await db.update(users).set({ passwordHash: await hashPassword(pw) }).where(eq(users.id, u.id));
  await audit({ id: u.id, tenantId: null }, "password-change", "users", u.id);
  back("ok", "Password changed.");
}

/** The single Developer Admin login of the platform: its details and password. */
export default async function Account({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireSuperAdmin();
  return (
    <>
      <PageHead title="My account" sub={`${u.name} · ${u.email} · the only Developer Admin login of the platform`} />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="card" style={{ maxWidth: 520 }}><h3>Change my password</h3>
        <form action={changePassword}><div className="fields">
          <div className="field"><label>Current password</label><input type="password" name="current" required autoComplete="current-password" /></div>
          <div className="field"><label>New password</label><input type="password" name="password" required autoComplete="new-password" /></div>
          <div className="field"><label>New password again</label><input type="password" name="again" required autoComplete="new-password" /></div>
        </div><div className="btnrow"><button className="btn">Change password</button></div></form></div>
    </>
  );
}
