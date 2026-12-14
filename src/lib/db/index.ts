import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type DB = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __db?: DB; __sql?: ReturnType<typeof postgres> };

function connect(): DB {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  const client = postgres(url, { max: Number(process.env.DB_POOL_SIZE ?? 10), prepare: true });
  globalForDb.__sql = client;
  return drizzle(client, { schema });
}

/** Shared connection pool (one per server process). */
export function getDb(): DB {
  if (!globalForDb.__db) globalForDb.__db = connect();
  return globalForDb.__db;
}

export async function closeDb() {
  await globalForDb.__sql?.end({ timeout: 5 });
  globalForDb.__db = undefined;
  globalForDb.__sql = undefined;
}

export { schema };
