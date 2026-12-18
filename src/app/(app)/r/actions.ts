"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { audit, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { divisionSites } from "@/lib/db/schema";
import { tellApprovers } from "@/lib/services/approvals";
import { unknownPlaceholders } from "@/lib/hr-templates";
import { featureForResource } from "@/lib/plans";
import { getResource } from "@/lib/resources";
import { roleAllowsResource } from "@/lib/roles";
import { LIMITED_RESOURCES, withinLimits } from "@/lib/services/plans";
import { deleteRecord, importCsv, parseValues, refsForSubmit, saveRecord } from "@/lib/services/records";

const limitKeys = (key: string) => (LIMITED_RESOURCES[key] ? [LIMITED_RESOURCES[key]] : []);

export type SaveState = { errors?: string[]; values?: Record<string, string> };

export async function saveRecordAction(key: string, id: number | null, _: SaveState, fd: FormData): Promise<SaveState> {
  const raw: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string") raw[k] = v;
  let u;
  try {
    u = await requireWriter(featureForResource(key));
    if (!roleAllowsResource(u.role, key)) throw new Error("Your role cannot change this.");
  } catch (e) {
    return { errors: [(e as Error).message], values: raw };
  }
  const res = getResource(key);
  if (!res) return { errors: ["Unknown screen."] };
  const db = getDb();
  const refs = await refsForSubmit(db, u.tenantId, res, raw, u.siteIds);
  const { values, errors } = parseValues(res, raw, refs);
  if (key === "hr-templates") for (const p of unknownPlaceholders(String(values.body ?? ""))) errors.push(`{{${p}}} is not a detail the app can fill in. Check the spelling against the list under the text.`);
  if (errors.length) return { errors, values: raw };
  let saved;
  // a Division Manager's new site joins their division and waits for the Super Admin's approval
  const divisionSite = key === "sites" && id == null && u.role === "division";
  try {
    if (key === "sites" && u.role === "division" && id != null && values.status && values.status !== "Pending approval") delete values.status;
    saved = divisionSite
      ? await db.transaction(async (tx) => {
        const t = tx as unknown as typeof db;
        const row = await saveRecord(t, u.tenantId, res, null, { ...values, status: "Pending approval" });
        if (u.divisionId) await t.insert(divisionSites).values({ tenantId: u.tenantId, divisionId: u.divisionId, siteId: row.id as number });
        return row;
      })
      : await withinLimits(db, u.tenantId, limitKeys(key), (tx) => saveRecord(tx, u.tenantId, res, id, values, { siteIds: u.siteIds }));
    if (divisionSite) await tellApprovers(db, u.tenantId, `New site ${String(values.siteName ?? "")} added by ${u.name}: approval needed`, "/approvals");
  } catch (e) {
    return { errors: [(e as Error).message], values: raw };
  }
  await audit(u, id ? "update" : "create", res.key, saved.id);
  revalidatePath(`/r/${key}`);
  const extra = key === "placements" && typeof saved.minWageCheck === "string" ? ` Minimum wage: ${saved.minWageCheck}.` : "";
  const to = raw._return === "/setup" ? "/setup" : `/r/${key}`;
  redirect(`${to}?ok=${encodeURIComponent(divisionSite ? "Site added. It waits for the Super Admin's approval before it can be used." : `${res.singular} saved.${extra}`)}`);
}

export async function deleteRecordAction(key: string, id: number) {
  const u = await requireWriter(featureForResource(key));
  const res = getResource(key);
  if (!res || res.deletable === false || !roleAllowsResource(u.role, key)) throw new Error("Not allowed.");
  try {
    await deleteRecord(getDb(), u.tenantId, res, id, u.siteIds);
  } catch (e) {
    redirect(`/r/${key}/${id}?err=${encodeURIComponent((e as Error).message)}`);
  }
  await audit(u, "delete", res.key, id);
  redirect(`/r/${key}?ok=${encodeURIComponent(`${res.singular} deleted.`)}`);
}

export type ImportState = { done?: boolean; inserted?: number; updated?: number; errors?: { line: number; message: string }[] };

export async function importAction(key: string, _: ImportState, fd: FormData): Promise<ImportState> {
  let u;
  try {
    u = await requireWriter(featureForResource(key));
    if (!roleAllowsResource(u.role, key)) throw new Error("Your role cannot import this.");
  } catch (e) {
    return { done: true, errors: [{ line: 0, message: (e as Error).message }] };
  }
  const res = getResource(key);
  const file = fd.get("file");
  if (!res || !res.importable) return { done: true, errors: [{ line: 0, message: "Import is not available here." }] };
  if (!(file instanceof File) || file.size === 0) return { done: true, errors: [{ line: 0, message: "Choose a CSV file." }] };
  if (file.size > 10 * 1024 * 1024) return { done: true, errors: [{ line: 0, message: "File is larger than 10 MB." }] };
  const text = await file.text();
  let r;
  try {
    r = await withinLimits(getDb(), u.tenantId, limitKeys(key), (tx) => importCsv(tx, u.tenantId, res, text, u.siteIds));
  } catch (e) {
    return { done: true, errors: [{ line: 0, message: (e as Error).message }] };
  }
  await audit(u, "import", res.key, undefined, `${file.name}: ${r.inserted} added, ${r.updated} updated, ${r.errors.length} errors`);
  revalidatePath(`/r/${key}`);
  return { done: true, ...r };
}
