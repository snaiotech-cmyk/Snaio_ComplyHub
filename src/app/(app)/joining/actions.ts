"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { audit, requireWriter } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { completeJoining, createJoining, updateChecklist } from "@/lib/services/joining";
import type { SaveState } from "../r/actions";

export async function createJoiningAction(_: SaveState, fd: FormData): Promise<SaveState> {
  const raw: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string") raw[k] = v;
  let u;
  try {
    u = await requireWriter();
  } catch (e) {
    return { errors: [(e as Error).message], values: raw };
  }
  let id = 0;
  let extra = "";
  try {
    const r = await createJoining(getDb(), u.tenantId, raw);
    id = r.joining.id;
    if (typeof r.placement.minWageCheck === "string") extra = ` Minimum wage: ${r.placement.minWageCheck}.`;
    await audit(u, "create", "joinings", id, `${r.employee.employeeCode} ${r.employee.name}`);
  } catch (e) {
    return { errors: (e as Error).message.split("\n"), values: raw };
  }
  revalidatePath("/joining");
  redirect(`/joining/${id}?ok=${encodeURIComponent(`Joining saved. Tick the documents as you collect them.${extra}`)}`);
}

export async function checklistAction(id: number, fd: FormData) {
  const u = await requireWriter();
  const checked = fd.getAll("doc").map(String);
  await updateChecklist(getDb(), u.tenantId, id, checked);
  await audit(u, "joining-checklist", "joinings", id, checked.join(","));
  revalidatePath(`/joining/${id}`);
  redirect(`/joining/${id}?ok=${encodeURIComponent("Checklist saved.")}`);
}

export async function completeAction(id: number) {
  const u = await requireWriter();
  try {
    await completeJoining(getDb(), u.tenantId, id);
  } catch (e) {
    redirect(`/joining/${id}?err=${encodeURIComponent((e as Error).message)}`);
  }
  await audit(u, "joining-complete", "joinings", id);
  revalidatePath("/joining");
  redirect(`/joining/${id}?ok=${encodeURIComponent("Joining file complete.")}`);
}
