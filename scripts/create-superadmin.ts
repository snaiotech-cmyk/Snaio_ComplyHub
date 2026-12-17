/**
 * Creates (or resets the password of) the platform's single Developer Admin login, who manages customer companies.
 * There is only one: if another email already holds it, the script stops.
 *   node dist-scripts/create-superadmin.cjs you@example.com "Your Name" 'a-strong-password'
 */
import bcrypt from "bcryptjs";
import { sql } from "drizzle-orm";
import { closeDb, getDb } from "../src/lib/db";
import { users } from "../src/lib/db/schema";

async function main() {
  const [email, name, password] = process.argv.slice(2);
  if (!email || !name || !password) {
    console.error('Usage: create-superadmin <email> "<name>" <password>');
    process.exit(1);
  }
  if (password.length < 12) throw new Error("Use at least 12 characters for the Developer Admin password.");
  const db = getDb();
  const hash = await bcrypt.hash(password, 12);
  const [ex] = await db.select().from(users).where(sql`lower(${users.email}) = ${email.toLowerCase()}`);
  const [other] = await db.select({ email: users.email }).from(users).where(sql`${users.role} = 'superadmin' and lower(${users.email}) <> ${email.toLowerCase()}`);
  if (other) throw new Error(`The Developer Admin login is already ${other.email}; there is only one. Reset its password with that email instead.`);
  if (ex) {
    if (ex.role !== "superadmin") throw new Error("That email belongs to a company user.");
    await db.update(users).set({ passwordHash: hash, name, active: true }).where(sql`${users.id} = ${ex.id}`);
    console.log("Developer Admin password reset.");
  } else {
    await db.insert(users).values({ email: email.toLowerCase(), name, passwordHash: hash, role: "superadmin", tenantId: null, emailVerifiedAt: new Date() });
    console.log("Developer Admin created.");
  }
  await closeDb();
}
main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
