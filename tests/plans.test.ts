/** Plan rules (pure): features, limits, price bands, licence extension, plan checks, which screen needs what. */
import { describe, expect, it } from "vitest";
import {
  addonProblems, effectiveFeatures, effectiveLimits, extendByCycle, FEATURES, featureForPath, featureForResource, featuresForDoc, limitForRole, packageListPrice, packageNetPrice,
  packageProblem, priceFor, quote, SYSTEM_PACKAGES, SYSTEM_PLANS, validatePackage, validatePlan, type PlanDef,
} from "@/lib/plans";

const plan = (code: string) => SYSTEM_PLANS.find((p) => p.code === code)!;
const none = { featuresOn: [], featuresOff: [] };

describe("plan catalogue", () => {
  it("has the four built-in plans, each valid, each containing the one below (Quick Generate and the figures upload aside)", () => {
    expect(SYSTEM_PLANS.map((p) => p.code)).toEqual(["basic", "standard", "professional", "enterprise"]);
    for (const p of SYSTEM_PLANS) expect(validatePlan(p)).toEqual([]);
    // Quick Generate is Basic's way to make documents; the upload of payroll figures is Standard's
    for (let i = 1; i < SYSTEM_PLANS.length; i++) for (const f of SYSTEM_PLANS[i - 1].features) if (f !== "payroll-import" && f !== "quick") expect(SYSTEM_PLANS[i].features).toContain(f);
    expect(new Set(FEATURES.map((f) => f.key)).size).toBe(FEATURES.length);
  });

  it("Basic is documents from Quick Generate; Standard keeps the employee master and runs payroll or uploads its figures", () => {
    expect([...plan("basic").features].sort()).toEqual(["excel", "pdf", "quick"]);
    for (const f of ["excel", "masters", "payroll", "payroll-import", "registers", "returns", "clm", "statutory-files"]) expect(plan("standard").features).toContain(f);
    for (const f of ["quick", "hr-modules", "approvals", "joining", "exits"]) expect(plan("standard").features).not.toContain(f);
    expect(plan("professional").features).toContain("site-access");
    expect(plan("enterprise").features).toContain("employee-portal");
    for (const p of SYSTEM_PLANS) expect(p.priceUnit).toBe("licence");
  });
});

describe("what a company can use", () => {
  it("plan features plus switched on minus switched off", () => {
    expect(effectiveFeatures(plan("basic"), none)).toEqual(["quick", "pdf", "excel"]);
    const f = effectiveFeatures(plan("professional"), { featuresOn: ["employee-portal"], featuresOff: ["shifts", "whatsapp"] });
    expect(f).toContain("employee-portal");
    expect(f).not.toContain("shifts");
    expect(f).toContain("site-access");
    expect(effectiveFeatures(null, { featuresOn: ["quick"], featuresOff: [] })).toEqual(["quick"]);
  });

  it("limits per licence: Standard 1 Super Admin and 1 site, Professional 3 sites and 3 Site HRs, Enterprise 10/10/3/50", () => {
    expect(effectiveLimits(plan("standard"), { quantity: 1, limitsOverride: {} })).toEqual({ users: 1, siteHrs: 0, divisionManagers: 0, sites: 1, employees: null });
    expect(effectiveLimits(plan("professional"), { quantity: 1, limitsOverride: {} })).toEqual({ users: 1, siteHrs: 3, divisionManagers: 0, sites: 3, employees: null });
    expect(effectiveLimits(plan("enterprise"), { quantity: 1, limitsOverride: {} })).toEqual({ users: 1, siteHrs: 10, divisionManagers: 3, sites: 10, employees: 50 });
  });

  it("more licences multiply the limits; add-ons and packages add to them; overrides win", () => {
    expect(effectiveLimits(plan("standard"), { quantity: 2, limitsOverride: {} }).sites).toBe(2);
    const pkg = { ...SYSTEM_PACKAGES[0] };
    const l = effectiveLimits(plan("enterprise"), { quantity: 1, limitsOverride: {}, addons: { sites: 2, employees: 30, siteHrs: 1 }, packages: [{ code: pkg.code, count: 2 }] }, [pkg]);
    expect(l).toEqual({ users: 1, siteHrs: 11, divisionManagers: 3, sites: 10 + 2 + 10, employees: 50 + 30 + 100 });
    // no limit stays no limit
    expect(effectiveLimits(plan("professional"), { quantity: 1, limitsOverride: {}, addons: { employees: 10 } }).employees).toBeNull();
    const o = effectiveLimits(plan("standard"), { quantity: 1, limitsOverride: { users: null, employees: 40 } });
    expect(o).toMatchObject({ users: null, sites: 1, employees: 40 });
    expect(limitForRole("sitehr")).toBe("siteHrs");
    expect(limitForRole("division")).toBe("divisionManagers");
    expect(limitForRole("hr")).toBe("users");
  });
});

describe("prices", () => {
  const ent: PlanDef = { ...plan("enterprise"), priceUnit: "employees", priceBands: [{ from: 1, to: 10, monthly: 1000, yearly: 10000 }, { from: 11, to: 20, monthly: 1800, yearly: 18000 }, { from: 21, to: null, monthly: 2500, yearly: 25000 }] };
  it("picks the band the quantity falls in", () => {
    expect(priceFor(ent, "monthly", 1).amount).toBe(1000);
    expect(priceFor(ent, "monthly", 10).amount).toBe(1000);
    expect(priceFor(ent, "yearly", 11).amount).toBe(18000);
    expect(priceFor(ent, "yearly", 5000).amount).toBe(25000);
    expect(priceFor(ent, "monthly", 0).quantity).toBe(1);
  });
  it("one-licence plans: the band price is per licence", () => {
    const std: PlanDef = { ...plan("standard"), priceBands: [{ from: 1, to: null, monthly: 2000, yearly: 20000 }] };
    expect(priceFor(std, "yearly", 999)).toMatchObject({ amount: 20000, quantity: 1 });
    expect(quote(std, { billingCycle: "yearly", quantity: 2 }, []).total).toBe(40000);
  });
  it("adds single add-ons (employees per band of 10) and packages less their discount", () => {
    const ent: PlanDef = {
      ...plan("enterprise"), priceBands: [{ from: 1, to: null, monthly: 5000, yearly: 50000 }],
      addonPrices: { users: { monthly: 300, yearly: 3000 }, siteHrs: { monthly: 400, yearly: 4000 }, divisionManagers: { monthly: 600, yearly: 6000 }, sites: { monthly: 500, yearly: 5000 }, employees: { monthly: 200, yearly: 2000 } },
    };
    const pkg = SYSTEM_PACKAGES[0]; // 5 sites + 50 employees, 10% off
    expect(packageListPrice(pkg, ent, "yearly")).toBe(5 * 5000 + 5 * 2000);
    const q = quote(ent, { billingCycle: "yearly", quantity: 1, addons: { sites: 2, employees: 20 }, packages: [{ code: pkg.code, count: 1 }] }, [pkg]);
    expect(q.lines.map((l) => [l.qty, l.amount])).toEqual([[1, 50000], [2, 10000], [2, 4000], [1, packageNetPrice(35000, 10)]]);
    expect(q.total).toBe(50000 + 10000 + 4000 + 31500);
    // an add-on the plan does not sell has no price: the total is unknown
    expect(quote({ ...ent, addonPrices: {} }, { billingCycle: "yearly", quantity: 1, addons: { sites: 1 } }, []).total).toBeNull();
  });
  it("checks add-ons and packages", () => {
    expect(addonProblems(plan("enterprise"), { employees: 25 }).join()).toMatch(/bands of 10/);
    expect(addonProblems(plan("standard"), { sites: 1 }).join()).toMatch(/does not sell/);
    expect(addonProblems(plan("professional"), { sites: 2, siteHrs: 1 })).toEqual([]);
    expect(addonProblems(plan("professional"), { divisionManagers: 1 }).join()).toMatch(/does not sell/);
    expect(packageProblem(SYSTEM_PACKAGES[0], plan("enterprise"))).toBeNull();
    expect(packageProblem(SYSTEM_PACKAGES[0], plan("professional"))).toMatch(/not sold with this plan/);
    expect(packageProblem({ ...SYSTEM_PACKAGES[0], plans: [] }, plan("professional"))).toMatch(/does not sell/);
    expect(validatePackage(SYSTEM_PACKAGES[0])).toEqual([]);
    expect(validatePackage({ ...SYSTEM_PACKAGES[0], items: {} }).join()).toMatch(/at least one/);
    expect(validatePackage({ ...SYSTEM_PACKAGES[0], items: { employees: 15 } }).join()).toMatch(/bands of 10/);
    expect(validatePackage({ ...SYSTEM_PACKAGES[0], discountPct: 120 }).join()).toMatch(/between 0 and 100/);
  });
});

describe("licence extension", () => {
  it("adds one month or year from the later of today and the current end", () => {
    expect(extendByCycle(null, "monthly", "2026-12-15")).toBe("2027-01-15");
    expect(extendByCycle("2027-03-31", "yearly", "2026-12-15")).toBe("2028-03-31");
    expect(extendByCycle("2026-01-31", "monthly", "2026-01-10")).toBe("2026-02-28");
    expect(extendByCycle("2025-06-30", "monthly", "2026-12-15")).toBe("2027-01-15"); // expired: from today
  });
});

describe("plan checks", () => {
  const base: PlanDef = { code: "gold-2027", name: "Gold", description: "", features: ["quick"], limits: {}, priceUnit: "employees", priceBands: [{ from: 1, to: 10, monthly: 1, yearly: 10 }, { from: 11, to: null, monthly: 2, yearly: 20 }] };
  it("accepts a good plan", () => expect(validatePlan(base)).toEqual([]));
  it("refuses bad codes, unknown features, gaps, overlaps and negative prices", () => {
    expect(validatePlan({ ...base, code: "Gold Plan" }).join()).toMatch(/Code/);
    expect(validatePlan({ ...base, features: ["teleport"] }).join()).toMatch(/Unknown feature/);
    expect(validatePlan({ ...base, priceBands: [{ from: 1, to: 10, monthly: 1, yearly: 1 }, { from: 12, to: null, monthly: 1, yearly: 1 }] }).join()).toMatch(/gaps/);
    expect(validatePlan({ ...base, priceBands: [{ from: 1, to: 10, monthly: 1, yearly: 1 }, { from: 8, to: null, monthly: 1, yearly: 1 }] }).join()).toMatch(/gaps or overlaps/);
    expect(validatePlan({ ...base, priceBands: [{ from: 1, to: null, monthly: -5, yearly: 1 }] }).join()).toMatch(/negative/);
    expect(validatePlan({ ...base, priceBands: [{ from: 2, to: null, monthly: 1, yearly: 1 }] }).join()).toMatch(/start at 1/);
    expect(validatePlan({ ...base, priceBands: [] }).join()).toMatch(/at least one/);
  });
});

describe("which feature a screen needs", () => {
  it("maps screens to features", () => {
    expect(featureForPath("/quick")).toBe("quick");
    expect(featureForPath("/quick/12/print/wage-register")).toBe("quick");
    expect(featureForPath("/monthly/4")).toBe("payroll");
    expect(featureForPath("/guide?ym=2026-12")).toBe("payroll");
    expect(featureForPath("/r/advances")).toBe("payroll");
    expect(featureForPath("/r/employees/new")).toBe("masters");
    expect(featureForPath("/reports/print/x")).toBe("registers");
    expect(featureForPath("/joining/3")).toBe("joining");
    expect(featureForPath("/settings/audit")).toBe("audit-log");
    for (const core of ["/dashboard", "/settings/licence", "/settings/company", "/settings/users", "/bugs"]) expect(featureForPath(core)).toBeNull();
    expect(featureForResource("monthly-inputs")).toBe("payroll");
    expect(featureForResource("sites")).toBe("masters");
  });
  it("documents need registers or returns, and Excel needs excel", () => {
    expect(featuresForDoc("period", "pdf")).toEqual(["registers"]);
    expect(featuresForDoc("fy", "xlsx")).toEqual(["returns", "excel"]);
    expect(featuresForDoc("joining", "pdf")).toEqual(["joining"]);
  });
});
