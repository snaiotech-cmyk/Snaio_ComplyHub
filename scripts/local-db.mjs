// Local PostgreSQL 16 for trying ComplyHub on a laptop without installing Postgres or Docker.
// Data is kept in .local-db/ (ignored by git). Stop with Ctrl+C.
//   npm run db:local            -> postgres://complyhub:complyhub@localhost:54329/complyhub
// Not used in production: the server runs Postgres in Docker (docs/DEPLOY_HOSTINGER.md).
import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";
import path from "node:path";

const dir = path.resolve(process.cwd(), ".local-db");
const port = Number(process.env.LOCAL_DB_PORT ?? 54329);
const pg = new EmbeddedPostgres({ databaseDir: dir, user: "complyhub", password: "complyhub", port, persistent: true });

if (!existsSync(dir)) await pg.initialise();
await pg.start();
for (const name of ["complyhub", "complyhub_test"]) {
  try { await pg.createDatabase(name); } catch { /* already there */ }
}
console.log(`\nLocal database is running. Keep this window open.\n  App:   postgres://complyhub:complyhub@localhost:${port}/complyhub\n  Tests: postgres://complyhub:complyhub@localhost:${port}/complyhub_test\n`);

const stop = async () => { await pg.stop(); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
setInterval(() => {}, 1 << 30);
