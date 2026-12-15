"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { audit, requireSuperAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { FEATURES, LIMIT_KEYS, type AddonPrices, type Limits, type PlanDef, type PriceBand, type PriceUnit, type Units } from "@/lib/plans";
import { recordPayment } from "@/lib/services/platform";
import { deletePackage, deletePlan, getPlan, listPackages, savePackage, savePlan, setTenantPlan } from "@/lib/services/plans";

const go = (path: string, k: "ok" | "err", m: string) => redirect(`${path}${path.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(m)}`);
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
/** Empty = no value (no limit / plan default). */
const optInt = (fd: FormData, k: string): number | null | undefined => {
  const v = str(fd, k);
  if (v === "") return undefined;
  if (v === "-" || v.toLowerCase() === "none") return null;
  return Number(v);
};

function readAddonPrices(fd: FormData): AddonPrices {
  const out: AddonPrices = {};
  for (const k of LIMIT_KEYS) if (fd.get(`addon_sold_${k}`) === "on") out[k] = { monthly: Number(str(fd, `addon_monthly_${k}`) || 0), yearly: Number(str(fd, `addon_yearly_${k}`) || 0) };
  return out;
}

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
    limits, priceUnit: str(fd, "priceUnit") as PriceUnit, priceBands: readBands(fd), addonPrices: readAddonPrices(fd),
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
  const addons: Units = {};
  for (const k of LIMIT_KEYS) { const v = Number(str(fd, `addon_${k}`) || 0); if (v) addons[k] = v; }
  const db = getDb();
  const packages = (await listPackages(db)).map((p) => ({ code: p.code, count: Number(str(fd, `pkg_${p.code}`) || 0) })).filter((p) => p.count);
  try {
    await setTenantPlan(db, tenantId, {
      planCode: str(fd, "planCode"), billingCycle: str(fd, "billingCycle") === "monthly" ? "monthly" : "yearly", quantity: Number(str(fd, "quantity") || 1),
      featuresOn: on, featuresOff: off, limitsOverride: limits, agreedPrice: price === "" ? null : Number(price), addons, packages,
    });
  } catch (e) {
    go(back, "err", (e as Error).message);
  }
  await audit({ id: u.id, tenantId: null }, "tenant-plan", "tenants", tenantId, `${str(fd, "planCode")} ${str(fd, "billingCycle")} x${str(fd, "quantity")} +[${on}] -[${off}]`);
  revalidatePath(back);
  go(back, "ok", "Plan saved. The company sees it at its next page.");
}

/** Creates or edits an add-on package. */
export async function savePackageAction(originalCode: string | null, fd: FormData) {
  const u = await requireSuperAdmin();
  const items: Units = {};
  for (const k of LIMIT_KEYS) { const v = Number(str(fd, `item_${k}`) || 0); if (v) items[k] = v; }
  const code = originalCode ?? str(fd, "code").toLowerCase();
  try {
    await savePackage(getDb(), {
      code, name: str(fd, "name"), description: str(fd, "description"), items, discountPct: Number(str(fd, "discountPct") || 0),
      plans: fd.getAll("plan").map(String), active: fd.get("active") === "on",
    }, originalCode == null);
  } catch (e) {
    go("/admin/packages", "err", (e as Error).message);
  }
  await audit({ id: u.id, tenantId: null }, originalCode ? "package-update" : "package-create", "addon_packages", undefined, code);
  go("/admin/packages", "ok", `Package ${str(fd, "name")} saved.`);
}

export async function deletePackageAction(code: string) {
  const u = await requireSuperAdmin();
  try {
    await deletePackage(getDb(), code);
  } catch (e) {
    go("/admin/packages", "err", (e as Error).message);
  }
  await audit({ id: u.id, tenantId: null }, "package-delete", "addon_packages", undefined, code);
  go("/admin/packages", "ok", `Package ${code} deleted.`);
}

export async function recordPaymentAction(tenantId: number, fd: FormData) {
  const u = await requireSuperAdmin();
  const amount = Number(str(fd, "amount") || 0);
  let till = "";
  try {
    till = await recordPayment(getDb(), tenantId, { amount, reference: str(fd, "note"), by: u.id });
  } catch (e) {
    go(`/admin/tenants/${tenantId}`, "err", (e as Error).message);
  }
  await audit({ id: u.id, tenantId: null }, "tenant-payment", "tenants", tenantId, `Rs ${amount}, valid till ${till}`);
  go(`/admin/tenants/${tenantId}`, "ok", `Payment recorded. Licence active till ${till}.`);
}
