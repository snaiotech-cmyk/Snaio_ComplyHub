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
import { saveCtcTemplate } from "@/lib/services/salary";
import { saveWageGrid } from "@/lib/services/wage-grid";
import { LIMITED_RESOURCES, withinLimits } from "@/lib/services/plans";
import { addNewOptions, deleteRecord, importCsv, parseValues, refsForSubmit, saveRecord } from "@/lib/services/records";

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
  await addNewOptions(db, u.tenantId, res, raw);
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

/** Minimum wages: every skill level of a state, zone, schedule and date in one go. */
export async function saveWageGridAction(_: SaveState, fd: FormData): Promise<SaveState> {
  const raw: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string") raw[k] = v;
  let n = 0;
  try {
    const u = await requireWriter(featureForResource("minimum-wages"));
    if (!roleAllowsResource(u.role, "minimum-wages")) throw new Error("Your role cannot change this.");
    n = await saveWageGrid(getDb(), u.tenantId, raw, false);
    await audit(u, "update", "minimum-wages", undefined, `${raw.stateName}, ${raw.schedule}, ${raw.effectiveFrom}: ${n} skill levels`);
  } catch (e) {
    return { errors: (e as Error).message.split("\n"), values: raw };
  }
  revalidatePath("/r/minimum-wages");
  redirect(`/r/minimum-wages?ok=${encodeURIComponent(`Minimum wages saved for ${n} skill ${n === 1 ? "level" : "levels"}. Salaries were checked again.`)}`);
}

/** Salary template that starts from the CTC (the template builder). */
export async function saveTemplateAction(id: number | null, _: SaveState, fd: FormData): Promise<SaveState> {
  const raw: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string") raw[k] = v;
  try {
    const u = await requireWriter(featureForResource("salary-templates"));
    if (!roleAllowsResource(u.role, "salary-templates")) throw new Error("Your role cannot change this.");
    const json = (s: string | undefined) => { try { return JSON.parse(s ?? ""); } catch { throw new Error("The form could not be read. Reload the page and try again."); } };
    const lines = (Array.isArray(json(raw.lines)) ? json(raw.lines) : []).map((l: { componentId: unknown; value: unknown }) => ({ componentId: Number(l.componentId), value: Number(l.value) || 0 }));
    const saved = await saveCtcTemplate(getDb(), u.tenantId, id, { name: raw.name ?? "", designation: raw.designation ?? "", structure: json(raw.structure), lines, active: raw.active === "on" });
    await audit(u, id ? "update" : "create", "salary-templates", saved);
  } catch (e) {
    return { errors: [(e as Error).message], values: raw };
  }
  revalidatePath("/r/salary-templates");
  redirect(`/r/salary-templates?ok=${encodeURIComponent("Salary template saved. Pick it on a placement and enter the CTC.")}`);
}

/** Masters with an on/off switch in their list. */
const SWITCHABLE = ["pay-components", "salary-templates", "schedules", "designations", "departments", "leave-types"];
export async function setActiveAction(key: string, id: number, fd: FormData) {
  const on = fd.get("on") === "1";
  let to: string;
  try {
    const u = await requireWriter(featureForResource(key));
    const res = getResource(key);
    if (!res || !SWITCHABLE.includes(key) || !roleAllowsResource(u.role, key)) throw new Error("Your role cannot change this.");
    await saveRecord(getDb(), u.tenantId, res, id, { active: on }, { siteIds: u.siteIds });
    await audit(u, on ? "switch-on" : "switch-off", key, id);
    to = `/r/${key}?ok=${encodeURIComponent(`${res.singular} switched ${on ? "on" : "off"}.`)}`;
  } catch (e) {
    to = `/r/${key}?err=${encodeURIComponent((e as Error).message)}`;
  }
  revalidatePath(`/r/${key}`);
  redirect(to);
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
