import { and, eq, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { Badge, Flash, one, PageHead, type SP } from "@/components/ui";
import { audit, hashPassword, passwordProblem, requireOwner, requireUser } from "@/lib/auth";
import bcrypt from "bcryptjs";
import { getDb } from "@/lib/db";
import { sessions, users } from "@/lib/db/schema";
import { assertLimit } from "@/lib/services/plans";

export const metadata = { title: "Users" };
const back = (k: "ok" | "err", m: string) => redirect(`/settings/users?${k}=${encodeURIComponent(m)}`);

async function addUser(fd: FormData) {
  "use server";
  const u = await requireOwner();
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const name = String(fd.get("name") ?? "").trim();
  const role = String(fd.get("role") ?? "hr");
  const pw = String(fd.get("password") ?? "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name) back("err", "Enter a name and a valid email.");
  if (!["owner", "hr", "viewer"].includes(role)) back("err", "Pick a role.");
  const p = passwordProblem(pw);
  if (p) back("err", p);
  const db = getDb();
  const [ex] = await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${email}`);
  if (ex) back("err", "That email already has an account.");
  const over = await assertLimit(db, u.tenantId, "users").then(() => null, (e: Error) => e.message);
  if (over) back("err", over);
  await db.insert(users).values({ tenantId: u.tenantId, email, name, role, passwordHash: await hashPassword(pw) });
  await audit(u, "user-add", "users", undefined, email);
  back("ok", `User ${email} added. Share the password with them privately; they can change it here after signing in.`);
}

async function toggleUser(id: number) {
  "use server";
  const u = await requireOwner();
  if (id === u.id) back("err", "You cannot deactivate yourself.");
  const db = getDb();
  const [t] = await db.select().from(users).where(and(eq(users.tenantId, u.tenantId), eq(users.id, id)));
  if (!t) back("err", "User not found.");
  if (!t!.active) { const over = await assertLimit(db, u.tenantId, "users").then(() => null, (e: Error) => e.message); if (over) back("err", over); }
  await db.update(users).set({ active: !t!.active }).where(eq(users.id, id));
  if (t!.active) await db.delete(sessions).where(eq(sessions.userId, id));
  await audit(u, t!.active ? "user-deactivate" : "user-activate", "users", id);
  back("ok", `${t!.email} ${t!.active ? "deactivated" : "activated"}.`);
}

async function changePassword(fd: FormData) {
  "use server";
  const u = await requireUser();
  const db = getDb();
  const [me] = await db.select().from(users).where(eq(users.id, u.id));
  if (!(await bcrypt.compare(String(fd.get("current") ?? ""), me.passwordHash))) back("err", "Current password is wrong.");
  const pw = String(fd.get("password") ?? "");
  const p = passwordProblem(pw);
  if (p) back("err", p);
  await db.update(users).set({ passwordHash: await hashPassword(pw) }).where(eq(users.id, u.id));
  await audit(u, "password-change", "users", u.id);
  back("ok", "Password changed.");
}

export default async function UsersPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const u = await requireUser();
  const list = await getDb().select().from(users).where(eq(users.tenantId, u.tenantId)).orderBy(users.name);
  return (
    <>
      <PageHead title="Users" sub="Owner: everything, including reopening locked months and managing users. HR: day-to-day work. Viewer: read only." />
      <Flash ok={one(sp.ok)} err={one(sp.err)} />
      <div className="table-wrap"><table className="data">
        <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Last sign-in</th><th></th></tr></thead>
        <tbody>{list.map((x) => (
          <tr key={x.id}><td>{x.name}</td><td>{x.email}</td><td>{x.role}</td><td><Badge>{x.active ? "Active" : "Inactive"}</Badge></td>
            <td>{x.lastLoginAt ? x.lastLoginAt.toISOString().slice(0, 16).replace("T", " ") : ""}</td>
            <td>{u.role === "owner" && x.id !== u.id ? <form action={toggleUser.bind(null, x.id)}><button className="btn secondary small">{x.active ? "Deactivate" : "Activate"}</button></form> : null}</td></tr>
        ))}</tbody>
      </table></div>
      <div className="grid g2" style={{ marginTop: 16 }}>
        {u.role === "owner" ? (
          <div className="card"><h3>Add a user</h3>
            <form action={addUser}><div className="fields">
              <div className="field"><label>Name</label><input type="text" name="name" required /></div>
              <div className="field"><label>Email</label><input type="email" name="email" required /></div>
              <div className="field"><label>Role</label><select name="role" defaultValue="hr"><option value="hr">HR</option><option value="viewer">Viewer</option><option value="owner">Owner</option></select></div>
              <div className="field"><label>Starting password</label><input type="password" name="password" required autoComplete="new-password" /></div>
            </div><div className="btnrow"><button className="btn">Add user</button></div></form></div>
        ) : null}
        <div className="card"><h3>Change my password</h3>
          <form action={changePassword}><div className="fields">
            <div className="field"><label>Current password</label><input type="password" name="current" required autoComplete="current-password" /></div>
            <div className="field"><label>New password</label><input type="password" name="password" required autoComplete="new-password" /></div>
          </div><div className="btnrow"><button className="btn">Change password</button></div></form></div>
      </div>
    </>
  );
}
