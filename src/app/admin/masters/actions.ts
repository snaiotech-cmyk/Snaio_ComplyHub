"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { audit, requireSuperAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getResource } from "@/lib/resources";
import { CENTRAL_TABLES, ensurePlatform, publishCentral } from "@/lib/services/central";
import { addNewOptions, deleteRecord, importCsv, loadRefs, parseValues, saveRecord } from "@/lib/services/records";
import { saveWageGrid } from "@/lib/services/wage-grid";
import type { SaveState } from "@/app/(app)/r/actions";

const centralRes = (key: string) => (CENTRAL_TABLES.some((t) => t.key === key) ? getResource(key) : undefined);
const go = (path: string, k: "ok" | "err", m: string) => redirect(`${path}?${k}=${encodeURIComponent(m)}`);

export async function saveCentralAction(key: string, id: number | null, _: SaveState, fd: FormData): Promise<SaveState> {
  const raw: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string") raw[k] = v;
  const u = await requireSuperAdmin();
  const res = centralRes(key);
  if (!res) return { errors: ["Not a central master."] };
  const db = getDb();
  const platformId = await ensurePlatform(db);
  await addNewOptions(db, platformId, res, raw);
  const { values, errors } = parseValues(res, raw, await loadRefs(db, platformId, res));
  if (errors.length) return { errors, values: raw };
  let saved;
  try {
    saved = await saveRecord(db, platformId, res, id, { ...values, __central: true }, { skipRecheck: true });
  } catch (e) {
    return { errors: [(e as Error).message], values: raw };
  }
  await audit({ id: u.id, tenantId: null }, id ? "central-update" : "central-create", res.key, saved.id as number);
  revalidatePath(`/admin/masters/${key}`);
  go(`/admin/masters/${key}`, "ok", `${res.singular} saved centrally. Publish to send it to companies.`);
  return {};
}

/** Central minimum wages: every skill level of a state, zone, schedule and date in one go. */
export async function saveCentralWagesAction(_: SaveState, fd: FormData): Promise<SaveState> {
  const raw: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string") raw[k] = v;
  const u = await requireSuperAdmin();
  const db = getDb();
  let n = 0;
  try {
    n = await saveWageGrid(db, await ensurePlatform(db), raw, true);
  } catch (e) {
    return { errors: (e as Error).message.split("\n"), values: raw };
  }
  await audit({ id: u.id, tenantId: null }, "central-update", "minimum-wages", undefined, `${raw.stateName}, ${raw.schedule}, ${raw.effectiveFrom}: ${n} skill levels`);
  go("/admin/masters/minimum-wages", "ok", `Minimum wages saved centrally for ${n} skill levels. Publish to send them to companies.`);
  return {};
}

export async function deleteCentralAction(key: string, id: number) {
  const u = await requireSuperAdmin();
  const res = centralRes(key);
  if (!res) throw new Error("Not a central master.");
  const db = getDb();
  try {
    await deleteRecord(db, await ensurePlatform(db), res, id);
  } catch (e) {
    go(`/admin/masters/${key}/${id}`, "err", (e as Error).message);
  }
  await audit({ id: u.id, tenantId: null }, "central-delete", res.key, id);
  go(`/admin/masters/${key}`, "ok", `${res.singular} deleted. On publish, company copies that were not changed become inactive.`);
}

export async function importCentralAction(key: string, fd: FormData) {
  const u = await requireSuperAdmin();
  const res = centralRes(key);
  const file = fd.get("file");
  if (!res || !res.importable) go(`/admin/masters/${key}`, "err", "Import is not available here.");
  if (!(file instanceof File) || file.size === 0) go(`/admin/masters/${key}`, "err", "Choose a CSV file.");
  const db = getDb();
  const r = await importCsv(db, await ensurePlatform(db), res!, await (file as File).text());
  await audit({ id: u.id, tenantId: null }, "central-import", res!.key, undefined, `${r.inserted} added, ${r.updated} updated, ${r.errors.length} errors`);
  if (r.errors.length) go(`/admin/masters/${key}`, "err", `${r.inserted} added, ${r.updated} updated. ${r.errors.length} lines had errors, first: line ${r.errors[0].line}: ${r.errors[0].message}`);
  go(`/admin/masters/${key}`, "ok", `${r.inserted} added, ${r.updated} updated.`);
}

export async function publishCentralAction() {
  const u = await requireSuperAdmin();
  const r = await publishCentral(getDb());
  const t = r.totals.reduce((a, x) => ({ added: a.added + x.added, updated: a.updated + x.updated, skipped: a.skipped + x.skipped, retired: a.retired + x.retired }), { added: 0, updated: 0, skipped: 0, retired: 0 });
  await audit({ id: u.id, tenantId: null }, "central-publish", "central", undefined, JSON.stringify(t));
  go("/admin/masters", "ok", `Published to ${r.companies} companies: ${t.added} added, ${t.updated} updated, ${t.retired} made inactive, ${t.skipped} kept because the company changed them.`);
}
