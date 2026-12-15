/** Plan rules (pure): features, limits, price bands, licence extension, plan checks, which screen needs what. */
import { describe, expect, it } from "vitest";
import {
  effectiveFeatures, effectiveLimits, extendByCycle, FEATURES, featureForPath, featureForResource, featuresForDoc, priceFor, SYSTEM_PLANS, validatePlan, type PlanDef,
} from "@/lib/plans";

const plan = (code: string) => SYSTEM_PLANS.find((p) => p.code === code)!;
const none = { featuresOn: [], featuresOff: [] };

describe("plan catalogue", () => {
  it("has the four built-in plans, each valid, each containing the one below", () => {
    expect(SYSTEM_PLANS.map((p) => p.code)).toEqual(["basic", "standard", "professional", "enterprise"]);
    for (const p of SYSTEM_PLANS) expect(validatePlan(p)).toEqual([]);
    for (let i = 1; i < SYSTEM_PLANS.length; i++) for (const f of SYSTEM_PLANS[i - 1].features) expect(SYSTEM_PLANS[i].features).toContain(f);
    expect(new Set(FEATURES.map((f) => f.key)).size).toBe(FEATURES.length);
  });

  it("Basic is PDFs from Quick Generate only; Standard stores data and runs payroll", () => {
    expect(plan("basic").features.sort()).toEqual(["pdf", "quick"]);
    for (const f of ["excel", "masters", "payroll", "registers", "returns", "clm", "statutory-files", "joining"]) expect(plan("standard").features).toContain(f);
    expect(plan("professional").features).toContain("site-access");
    expect(plan("enterprise").features).toContain("employee-portal");
    expect(plan("professional").priceUnit).toBe("sites");
    expect(plan("enterprise").priceUnit).toBe("employees");
    expect(plan("basic").priceUnit).toBe("licence");
  });
});

describe("what a company can use", () => {
  it("plan features plus switched on minus switched off", () => {
    expect(effectiveFeatures(plan("basic"), none)).toEqual(["quick", "pdf"]);
    const f = effectiveFeatures(plan("professional"), { featuresOn: ["employee-portal"], featuresOff: ["shifts", "whatsapp"] });
    expect(f).toContain("employee-portal");
    expect(f).not.toContain("shifts");
    expect(f).toContain("site-access");
    expect(effectiveFeatures(null, { featuresOn: ["quick"], featuresOff: [] })).toEqual(["quick"]);
  });

  it("limits: plan limits, the bought quantity for banded plans, then company overrides", () => {
    expect(effectiveLimits(plan("standard"), { quantity: 1, limitsOverride: {} })).toEqual({ users: 3, sites: null, employees: null });
    expect(effectiveLimits(plan("professional"), { quantity: 5, limitsOverride: {} }).sites).toBe(5);
    expect(effectiveLimits(plan("enterprise"), { quantity: 250, limitsOverride: {} }).employees).toBe(250);
    const o = effectiveLimits(plan("standard"), { quantity: 1, limitsOverride: { users: null, employees: 40 } });
    expect(o).toEqual({ users: null, sites: null, employees: 40 });
  });
});

describe("prices", () => {
  const ent: PlanDef = { ...plan("enterprise"), priceBands: [{ from: 1, to: 10, monthly: 1000, yearly: 10000 }, { from: 11, to: 20, monthly: 1800, yearly: 18000 }, { from: 21, to: null, monthly: 2500, yearly: 25000 }] };
  it("picks the band the quantity falls in", () => {
    expect(priceFor(ent, "monthly", 1).amount).toBe(1000);
    expect(priceFor(ent, "monthly", 10).amount).toBe(1000);
    expect(priceFor(ent, "yearly", 11).amount).toBe(18000);
    expect(priceFor(ent, "yearly", 5000).amount).toBe(25000);
    expect(priceFor(ent, "monthly", 0).quantity).toBe(1);
  });
  it("one-licence plans ignore the quantity", () => {
    const std: PlanDef = { ...plan("standard"), priceBands: [{ from: 1, to: null, monthly: 2000, yearly: 20000 }] };
    expect(priceFor(std, "yearly", 999)).toMatchObject({ amount: 20000, quantity: 1 });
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
