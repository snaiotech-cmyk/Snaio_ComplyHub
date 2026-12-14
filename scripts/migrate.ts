/** Applies the SQL migrations in ./drizzle. Run on every deploy (the Docker image does it at start-up). */
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { closeDb, getDb } from "../src/lib/db";

async function main() {
  await migrate(getDb(), { migrationsFolder: process.env.MIGRATIONS_DIR ?? "./drizzle" });
  console.log("Database is up to date.");
  await closeDb();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
