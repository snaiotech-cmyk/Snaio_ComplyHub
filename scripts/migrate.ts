/** Applies the SQL migrations in ./drizzle. Run on every deploy (the Docker image does it at start-up). */
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { closeDb, getDb } from "../src/lib/db";
import { ensurePlatform } from "../src/lib/services/central";
import { ensurePlans } from "../src/lib/services/plans";

async function main() {
  await migrate(getDb(), { migrationsFolder: process.env.MIGRATIONS_DIR ?? "./drizzle" });
  // the central masters the Developer Admin maintains (filled with the built-in defaults the first time)
  await ensurePlatform(getDb());
  // the four built-in plans (Basic, Standard, Professional, Enterprise); never overwrites edits
  await ensurePlans(getDb());
  console.log("Database is up to date.");
  await closeDb();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
