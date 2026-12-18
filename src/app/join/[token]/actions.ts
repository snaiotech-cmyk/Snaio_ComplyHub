"use server";
import { redirect } from "next/navigation";
import type { SaveState } from "@/app/(app)/r/actions";
import { getDb } from "@/lib/db";
import { submitEmploymentForm } from "@/lib/services/employment-form";
import { UserError } from "@/lib/services/monthly";

/** Public: the private link is the only key. */
export async function submitFormAction(token: string, _: SaveState, fd: FormData): Promise<SaveState> {
  const raw: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string" && v.length < 2000) raw[k] = v;
  try {
    await submitEmploymentForm(getDb(), token, raw);
  } catch (e) {
    // a database error can quote the values, so only its type is logged
    if (!(e instanceof UserError)) console.error("employment form could not be saved:", (e as Error).name);
    return { errors: e instanceof UserError ? e.message.split("\n") : ["The form could not be saved. Try again in a minute."], values: raw };
  }
  redirect(`/join/${token}`);
}
