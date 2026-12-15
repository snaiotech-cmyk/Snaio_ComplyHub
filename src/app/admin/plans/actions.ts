"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { audit, requireSuperAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { FEATURES, type LimitKey, type Limits, type PlanDef, type PriceBand, type PriceUnit } from "@/lib/plans";
import { deletePlan, getPlan, recordPayment, savePlan, setTenantPlan } from "@/lib/services/plans";

const go = (path: string, k: "ok" | "err", m: string) => redirect(`${path}${path.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(m)}`);
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
/** Empty = no value (no limit / plan default). */
const optInt = (fd: FormData, k: string): number | null | undefined => {
  const v = str(fd, k);
  if (v === "") return undefined;
  if (v === "-" || v.toLowerCase() === "none") return null;
  return Number(v);
};
const LIMIT_KEYS: LimitKey[] = ["users", "sites", "employees"];

function readBands(fd: FormData): PriceBand[] {
  const bands: PriceBand[] = [];
  for (let i = 0; i < 12; i++) {
    const from = str(fd, `band_from_${i}`);
    if (!from) continue;
    const to = str(fd, `band_to_${i}`);
    bands.push({ from: Number(from), to: to ? Number(to) : null, monthly: Number(str(fd, `band_monthly_${i}`) || 0), yearly: Number(str(fd, `band_yearly_${i}`) || 0) });
  }
  return bands;
}

export async function savePlanAction(originalCode: string | null, fd: FormData) {
  const u = await requireSuperAdmin();
  const limits: Limits = {};
  for (const k of LIMIT_KEYS) { const v = optInt(fd, `limit_${k}`); if (v !== undefined) limits[k] = v; }
  const plan: PlanDef & { public: boolean; active: boolean; sortOrder: number } = {
    code: originalCode ?? str(fd, "code").toLowerCase(), name: str(fd, "name"), description: str(fd, "description"),
    features: fd.getAll("feature").map(String).filter((f) => FEATURES.some((x) => x.key === f)),
    limits, priceUnit: str(fd, "priceUnit") as PriceUnit, priceBands: readBands(fd),
    public: fd.get("public") === "on", active: fd.get("active") === "on", sortOrder: Number(str(fd, "sortOrder") || 100),
  };
  const back = originalCode ? `/admin/plans/${originalCode}` : "/admin/plans";
  try {
    await savePlan(getDb(), plan, originalCode == null);
  } catch (e) {
    go(back, "err", (e as Error).message);
  }
  await audit({ id: u.id, tenantId: null }, originalCode ? "plan-update" : "plan-create", "plans", undefined, plan.code);
  revalidatePath("/admin/plans");
  go(`/admin/plans/${plan.code}`, "ok", `Plan ${plan.name} saved. Companies on this plan see the change at their next page.`);
}

/** New custom plan, starting as a copy of an existing one. */
export async function copyPlanAction(fd: FormData) {
  const u = await requireSuperAdmin();
  const db = getDb();
  const from = await getPlan(db, str(fd, "from"));
  if (!from) go("/admin/plans", "err", "Pick the plan to start from.");
  const code = str(fd, "code").toLowerCase();
  try {
    await savePlan(db, { ...from!, code, name: str(fd, "name") || code, public: false, active: true, sortOrder: 200 }, true);
  } catch (e) {
    go("/admin/plans", "err", (e as Error).message);
  }
  await audit({ id: u.id, tenantId: null }, "plan-create", "plans", undefined, `${code} from ${from!.code}`);
  go(`/admin/plans/${code}`, "ok", `Plan created from ${from!.name}. Change its features, limits and prices, then save.`);
}

export async function deletePlanAction(code: string) {
  const u = await requireSuperAdmin();
  try {
    await deletePlan(getDb(), code);
  } catch (e) {
    go(`/admin/plans/${code}`, "err", (e as Error).message);
  }
  await audit({ id: u.id, tenantId: null }, "plan-delete", "plans", undefined, code);
  go("/admin/plans", "ok", `Plan ${code} deleted.`);
}

/** A company's plan, billing, quantity, price and feature / limit switches. */
export async function tenantPlanAction(tenantId: number, fd: FormData) {
  const u = await requireSuperAdmin();
  const on: string[] = [];
  const off: string[] = [];
  for (const f of FEATURES) {
    const v = str(fd, `f_${f.key}`);
    if (v === "on") on.push(f.key);
    if (v === "off") off.push(f.key);
  }
  const limits: Limits = {};
  for (const k of LIMIT_KEYS) { const v = optInt(fd, `limit_${k}`); if (v !== undefined) limits[k] = v; }
  const price = str(fd, "agreedPrice");
  const back = `/admin/tenants/${tenantId}`;
  try {
    await setTenantPlan(getDb(), tenantId, {
      planCode: str(fd, "planCode"), billingCycle: str(fd, "billingCycle") === "monthly" ? "monthly" : "yearly", quantity: Number(str(fd, "quantity") || 1),
      featuresOn: on, featuresOff: off, limitsOverride: limits, agreedPrice: price === "" ? null : Number(price),
    });
  } catch (e) {
    go(back, "err", (e as Error).message);
  }
  await audit({ id: u.id, tenantId: null }, "tenant-plan", "tenants", tenantId, `${str(fd, "planCode")} ${str(fd, "billingCycle")} x${str(fd, "quantity")} +[${on}] -[${off}]`);
  revalidatePath(back);
  go(back, "ok", "Plan saved. The company sees it at its next page.");
}

export async function recordPaymentAction(tenantId: number, fd: FormData) {
  const u = await requireSuperAdmin();
  const till = await recordPayment(getDb(), tenantId, str(fd, "note").slice(0, 200));
  await audit({ id: u.id, tenantId: null }, "tenant-payment", "tenants", tenantId, `valid till ${till}`);
  go(`/admin/tenants/${tenantId}`, "ok", `Payment recorded. Licence active till ${till}.`);
}
