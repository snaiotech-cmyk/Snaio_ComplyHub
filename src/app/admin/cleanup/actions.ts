"use server";
import { ne } from "drizzle-orm";
import { redirect } from "next/navigation";
import { audit, requireSuperAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { tenants } from "@/lib/db/schema";
import { PLATFORM_STATUS } from "@/lib/services/central";
import { deleteCompanies } from "@/lib/services/companies";

const enc = encodeURIComponent;

/** Deletes the ticked companies (or every company) with all their data, after DELETE is typed. */
export async function deleteCompaniesAction(fd: FormData) {
  let to: string;
  try {
    const u = await requireSuperAdmin();
    if (String(fd.get("confirm") ?? "").trim() !== "DELETE") throw new Error("Type DELETE in capitals to confirm.");
    const db = getDb();
    const ids = fd.get("all") === "1"
      ? (await db.select({ id: tenants.id }).from(tenants).where(ne(tenants.status, PLATFORM_STATUS))).map((t) => t.id)
      : fd.getAll("id").map(Number);
    const names = await deleteCompanies(db, ids);
    await audit(u, "companies-delete", "tenants", undefined, names.join(", ").slice(0, 1900));
    to = `/admin/cleanup?ok=${enc(`Deleted ${names.length} ${names.length === 1 ? "company" : "companies"} with all their data: ${names.join(", ")}.`)}`;
  } catch (e) {
    to = `/admin/cleanup?err=${enc((e as Error).message)}`;
  }
  redirect(to);
}
