import type { DB } from "./db";
import {
  bankLayouts, companyProfile, designations, formNumbers, hrTemplates, holidays, leavePolicies, leaveTypes, payComponents, ptSlabs, schedules, statutoryConfigs, taxConfigs, taxSlabs, tenants, users,
} from "./db/schema";
import { DOC_DEFS } from "./docs";
import {
  SEED_BANK_LAYOUT, SEED_HOLIDAYS, SEED_LEAVE, SEED_LWF, SEED_PAY_COMPONENTS, SEED_PT, SEED_STATUTORY, SCHEDULES, SEED_TAX_CONFIG, SEED_TAX_SLABS, STATES, seedFormNumbers,
} from "./seeds";
import { copyCentralToCompany, ensurePlatform } from "./services/central";
import { ensurePlans } from "./services/plans";

/** Leave types every company starts with; more can be added on the Leave types master. */
export const DEFAULT_LEAVE_TYPES = [
  { code: "CL", name: "Casual leave", paid: true, forGender: "All" }, { code: "SL", name: "Sick leave", paid: true, forGender: "All" },
  { code: "EL", name: "Earned leave", paid: true, forGender: "All" }, { code: "ML", name: "Maternity leave", paid: true, forGender: "Female" },
  { code: "PL", name: "Paternity leave", paid: true, forGender: "Male" }, { code: "LOP", name: "Leave without pay", paid: false, forGender: "All" },
];

export function addDays(iso: string, days: number) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Writes the built-in default masters into a tenant. Used once, for the platform tenant that holds the central masters. */
export async function seedMasters(db: DB, tenantId: number, year = new Date().getFullYear()) {
  await db.insert(payComponents).values(SEED_PAY_COMPONENTS.map((c) => ({ ...c, tenantId })));
  const stat: (typeof statutoryConfigs.$inferInsert)[] = [];
  const pt: (typeof ptSlabs.$inferInsert)[] = [];
  const leave: (typeof leavePolicies.$inferInsert)[] = [];
  for (const state of STATES) {
    const lwf = SEED_LWF[state];
    for (const s of SEED_STATUTORY) {
      stat.push({
        tenantId, stateName: state, ...s,
        lwfEmployee: lwf.employee, lwfEmployer: lwf.employer, lwfMonths: lwf.months.join(","),
      });
    }
    const p = SEED_PT[state];
    for (const [fromAmount, toAmount, amount, febAmount] of p.slabs) {
      pt.push({ tenantId, stateName: state, localBody: p.localBody, basis: p.basis, fromAmount, toAmount, amount, febAmount, deductionMonths: p.months.join(",") });
    }
    for (const [lt, [days, accrual]] of Object.entries(SEED_LEAVE[state])) {
      leave.push({ tenantId, stateName: state, leaveType: lt, daysPerYear: days, accrual, maxCarryForward: lt === "EL" ? 30 : 0, encashable: lt === "EL", actReference: "State Shops and Establishments / Factories Act default" });
    }
  }
  await db.insert(statutoryConfigs).values(stat);
  await db.insert(ptSlabs).values(pt);
  await db.insert(leavePolicies).values(leave);
  await db.insert(taxConfigs).values({ tenantId, ...SEED_TAX_CONFIG });
  await db.insert(taxSlabs).values(SEED_TAX_SLABS.map((s) => ({ tenantId, financialYear: SEED_TAX_CONFIG.financialYear, ...s })));
  await db.insert(bankLayouts).values({ tenantId, ...SEED_BANK_LAYOUT });
  await db.insert(schedules).values(SCHEDULES.map((name) => ({ tenantId, name })));
  await db.insert(leaveTypes).values(DEFAULT_LEAVE_TYPES.map((l) => ({ tenantId, ...l })));
  const hol: (typeof holidays.$inferInsert)[] = [];
  for (const y of [year, year + 1]) for (const h of SEED_HOLIDAYS) hol.push({ tenantId, stateName: h.stateName, holidayDate: `${y}${h.date}`, name: h.name, type: h.type });
  await db.insert(holidays).values(hol);
  await db.insert(formNumbers).values(seedFormNumbers(DOC_DEFS).map((f) => ({ tenantId, ...f })));
}

export async function createCompany(db: DB, opts: {
  companyName: string; ownerName: string; ownerEmail: string; passwordHash: string; trialDays?: number; contactPhone?: string;
  /** Plan for the free month and after (default Standard), billing cycle and quantity bought. */
  planCode?: string; billingCycle?: "monthly" | "yearly"; quantity?: number;
}) {
  return db.transaction(async (tx) => {
    const start = new Date().toISOString().slice(0, 10);
    const [t] = await tx.insert(tenants).values({
      name: opts.companyName, status: "trial", trialEndsAt: addDays(start, opts.trialDays ?? Number(process.env.TRIAL_DAYS ?? 30)),
      contactEmail: opts.ownerEmail, contactPhone: opts.contactPhone, yearlyPrice: Number(process.env.YEARLY_PRICE_INR ?? 0),
      planCode: opts.planCode ?? "standard", billingCycle: opts.billingCycle ?? "yearly", quantity: Math.max(1, opts.quantity ?? 1),
    }).returning();
    await tx.insert(companyProfile).values({ tenantId: t.id, companyName: opts.companyName, email: opts.ownerEmail });
    const [u] = await tx.insert(users).values({
      tenantId: t.id, email: opts.ownerEmail.trim().toLowerCase(), name: opts.ownerName, passwordHash: opts.passwordHash, role: "owner",
    }).returning();
    // masters come from the central masters the Developer Admin maintains
    await ensurePlans(tx as unknown as DB);
    const platformId = await ensurePlatform(tx as unknown as DB);
    await copyCentralToCompany(tx as unknown as DB, platformId, t.id);
    // HR masters the company edits: designations and letter templates (offer, NDA, appointment, policies)
    const { DEFAULT_DESIGNATIONS, DEFAULT_TEMPLATES } = await import("./hr-templates");
    await tx.insert(schedules).values(SCHEDULES.map((name) => ({ tenantId: t.id, name })));
    await tx.insert(designations).values(DEFAULT_DESIGNATIONS.map((name) => ({ tenantId: t.id, name })));
    await tx.insert(hrTemplates).values(DEFAULT_TEMPLATES.map((x) => ({ tenantId: t.id, ...x })));
    return { tenant: t, user: u };
  });
}
