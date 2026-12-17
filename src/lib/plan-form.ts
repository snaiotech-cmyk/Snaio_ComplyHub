/** Reads the company plan fields (plan, billing, licences, price, features, limits, add-ons, packages) posted by TenantPlanForm. */
import { FEATURES, LIMIT_KEYS, type Limits, type Units } from "./plans";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export function readTenantPlanForm(fd: FormData, packageCodes: string[]) {
  const featuresOn: string[] = [];
  const featuresOff: string[] = [];
  for (const f of FEATURES) {
    const v = str(fd, `f_${f.key}`);
    if (v === "on") featuresOn.push(f.key);
    if (v === "off") featuresOff.push(f.key);
  }
  const limitsOverride: Limits = {};
  for (const k of LIMIT_KEYS) {
    const v = str(fd, `limit_${k}`);
    if (v === "") continue;
    limitsOverride[k] = v === "-" || v.toLowerCase() === "none" ? null : Number(v);
  }
  const addons: Units = {};
  for (const k of LIMIT_KEYS) { const v = Number(str(fd, `addon_${k}`) || 0); if (v) addons[k] = v; }
  const price = str(fd, "agreedPrice");
  return {
    planCode: str(fd, "planCode"), billingCycle: (str(fd, "billingCycle") === "monthly" ? "monthly" : "yearly") as "monthly" | "yearly",
    quantity: Number(str(fd, "quantity") || 1), featuresOn, featuresOff, limitsOverride, agreedPrice: price === "" ? null : Number(price), addons,
    packages: packageCodes.map((code) => ({ code, count: Number(str(fd, `pkg_${code}`) || 0) })).filter((p) => p.count),
  };
}
