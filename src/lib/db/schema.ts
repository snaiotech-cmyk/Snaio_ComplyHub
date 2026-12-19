/**
 * ComplyHub database schema (PostgreSQL, Drizzle ORM).
 * Every business table carries tenant_id: one tenant = one customer company.
 * All queries go through helpers that add tenant_id, see src/lib/db/tenant.ts.
 */
import { sql } from "drizzle-orm";
import {
  boolean, date, index, integer, jsonb, numeric, pgTable, serial, text, timestamp, uniqueIndex, varchar, type AnyPgColumn,
} from "drizzle-orm/pg-core";
import type { AddonPrices, Limits, PackageRef, Units } from "../plans";

const money = (name: string) => numeric(name, { precision: 14, scale: 2, mode: "number" }).notNull().default(0);
const dec = (name: string) => numeric(name, { precision: 10, scale: 2, mode: "number" }).notNull().default(0);
const created = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updated = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const tenant = () => integer("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" });

// ---------------------------------------------------------------- platform
export const tenants = pgTable("tenants", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  status: varchar("status", { length: 20 }).notNull().default("trial"), // trial | active | suspended | platform (holds the central masters)
  /** set = archived by the Developer Admin: hidden from the list, nobody can sign in; restore or delete for ever */
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  trialEndsAt: date("trial_ends_at", { mode: "string" }),
  validTill: date("valid_till", { mode: "string" }),
  yearlyPrice: money("yearly_price"),
  contactEmail: text("contact_email"),
  contactPhone: text("contact_phone"),
  notes: text("notes"),
  /** Setup wizard: steps the company has acknowledged, and when it finished. */
  setupProgress: jsonb("setup_progress").$type<Record<string, boolean>>().notNull().default({}),
  setupCompletedAt: timestamp("setup_completed_at", { withTimezone: true }),
  /** Plan (code from plans), billing cycle, quantity bought (sites or employees for banded plans), and per-company feature / limit switches. */
  planCode: varchar("plan_code", { length: 40 }).notNull().default("standard"),
  billingCycle: varchar("billing_cycle", { length: 10 }).notNull().default("yearly"), // monthly | yearly
  quantity: integer("quantity").notNull().default(1),
  featuresOn: jsonb("features_on").$type<string[]>().notNull().default([]),
  featuresOff: jsonb("features_off").$type<string[]>().notNull().default([]),
  limitsOverride: jsonb("limits_override").$type<Limits>().notNull().default({}),
  /** Add-ons bought one at a time (employees as a number of employees, whole bands of 10) and packages bought. */
  addons: jsonb("addons").$type<Units>().notNull().default({}),
  packages: jsonb("packages").$type<PackageRef[]>().notNull().default([]),
  /** Price agreed with this company for one billing cycle; null = the plan's band price. */
  agreedPrice: numeric("agreed_price", { precision: 14, scale: 2, mode: "number" }),
  createdAt: created(),
});

/** Plan catalogue kept by the Developer Admin: the four built-in plans and any custom plan. */
export const plans = pgTable("plans", {
  id: serial("id").primaryKey(),
  code: varchar("code", { length: 40 }).notNull(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  isSystem: boolean("is_system").notNull().default(false),
  features: jsonb("features").$type<string[]>().notNull().default([]),
  limits: jsonb("limits").$type<Limits>().notNull().default({}),
  priceUnit: varchar("price_unit", { length: 20 }).notNull().default("licence"), // licence | sites | employees
  /** Add-ons sold with this plan and the price of one (employees: one band of 10). */
  addonPrices: jsonb("addon_prices").$type<AddonPrices>().notNull().default({}),
  priceBands: jsonb("price_bands").$type<{ from: number; to: number | null; monthly: number; yearly: number }[]>().notNull().default([]),
  /** Offered at sign-up (custom plans for one customer usually are not). */
  public: boolean("public").notNull().default(true),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(100),
  createdAt: created(),
}, (t) => [uniqueIndex("plans_code_uq").on(t.code)]);

/** Add-on packages (for example 5 sites + 50 employees at 10% off), kept by the Developer Admin. */
export const addonPackages = pgTable("addon_packages", {
  id: serial("id").primaryKey(),
  code: varchar("code", { length: 40 }).notNull(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  items: jsonb("items").$type<Units>().notNull().default({}),
  discountPct: numeric("discount_pct", { precision: 5, scale: 2, mode: "number" }).notNull().default(0),
  /** Plans it is sold with; empty = any plan that sells every add-on in it. */
  plans: jsonb("plans").$type<string[]>().notNull().default([]),
  active: boolean("active").notNull().default(true),
  createdAt: created(),
}, (t) => [uniqueIndex("addon_packages_code_uq").on(t.code)]);

/** Central master rows copied into companies carry central_id; a company edit sets overridden so publishing skips it. */
const centralCols = () => ({
  centralId: integer("central_id"),
  overridden: boolean("overridden").notNull().default(false),
});

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").references(() => tenants.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  role: varchar("role", { length: 20 }).notNull().default("hr"), // owner (Super Admin) | division | sitehr | employee | superadmin (Developer Admin) (see lib/roles.ts)
  /** Division Manager: the division whose sites they see. */
  divisionId: integer("division_id"),
  /** Employee portal login: the worker this login belongs to. */
  employeeId: integer("employee_id"),
  active: boolean("active").notNull().default(true),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  failedLogins: integer("failed_logins").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  /** Set when the user proves the email is theirs with a code (first sign-in or password reset). */
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [uniqueIndex("users_email_uq").on(sql`lower(${t.email})`)]);

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(), // sha256 of the cookie token
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: created(),
});

export const auditLog = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id"),
  userId: integer("user_id"),
  action: text("action").notNull(),
  entity: text("entity"),
  entityId: integer("entity_id"),
  detail: text("detail"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("audit_tenant_idx").on(t.tenantId, t.at)]);

// ---------------------------------------------------------------- company and clients
export const companyProfile = pgTable("company_profile", {
  id: serial("id").primaryKey(),
  tenantId: tenant().unique(),
  companyName: text("company_name").notNull(),
  companyAddress: text("company_address"),
  authorisedSignatory: text("authorised_signatory"),
  signatoryDesignation: text("signatory_designation"),
  contactNo: text("contact_no"),
  email: text("email"),
  hrEmail: text("hr_email"),
  panNo: text("pan_no"),
  gstin: text("gstin"),
  pfCode: text("pf_code"),
  esiCode: text("esi_code"),
  /** no longer asked for or printed (2026-12); kept so old values are not lost */
  tanNo: text("tan_no"),
  contractorLicenceNo: text("contractor_licence_no"),
  licenceValidTill: date("licence_valid_till", { mode: "string" }),
  ptRegistration: text("pt_registration"),
  lwfRegistration: text("lwf_registration"),
  /** When the statutory bonus is paid (Monthly | Half-yearly | Yearly) and at what percentage. */
  bonusFrequency: varchar("bonus_frequency", { length: 12 }).notNull().default("Yearly"),
  bonusPct: dec("bonus_pct").default(8.33),
  logoId: integer("logo_id"),
  updatedAt: updated(),
});

/** Letterhead logos. Never changed once saved, so a locked month's snapshot can point at its logo. */
export const companyLogos = pgTable("company_logos", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  mime: varchar("mime", { length: 20 }).notNull(),
  data: text("data").notNull(), // base64
  createdAt: created(),
});

export const clients = pgTable("clients", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  clientCode: text("client_code").notNull(),
  clientName: text("client_name").notNull(),
  clientAddress: text("client_address"),
  contactPerson: text("contact_person"),
  contactNo: text("contact_no"),
  email: text("email"),
  principalEmployerRegNo: text("principal_employer_reg_no"),
  /** the client's code for this vendor (was "Contract number"; same column, so old values carried over) */
  vendorCode: text("contract_number"),
  contractStart: date("contract_start", { mode: "string" }),
  contractEnd: date("contract_end", { mode: "string" }),
  natureOfWork: text("nature_of_work"),
  status: varchar("status", { length: 20 }).notNull().default("Active"),
  createdAt: created(),
}, (t) => [uniqueIndex("clients_code_uq").on(t.tenantId, t.clientCode)]);

export const sites = pgTable("sites", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  clientId: integer("client_id").notNull().references(() => clients.id),
  siteCode: text("site_code").notNull(),
  siteName: text("site_name").notNull(),
  location: text("location"),
  stateName: text("state_name").notNull(),
  siteAddress: text("site_address"),
  natureOfWork: text("nature_of_work"),
  wageBasis: text("wage_basis").notNull().default("Calendar days of period"),
  /** no longer on the form (2026-12) */
  payDay: integer("pay_day").notNull().default(7),
  /** whether this site has a CLRA licence; the number is asked only then */
  hasClra: boolean("has_clra").notNull().default(false),
  siteLicenceNo: text("site_licence_no"),
  esiSubCode: text("esi_sub_code"),
  ptLocalBody: text("pt_local_body"),
  zone: text("zone").notNull().default("All Zones"),
  schedule: text("schedule"),
  weeklyOffDay: text("weekly_off_day").notNull().default("Sunday"),
  latitude: numeric("latitude", { precision: 9, scale: 6, mode: "number" }),
  longitude: numeric("longitude", { precision: 9, scale: 6, mode: "number" }),
  /** Light colour name from site-colors.ts; empty = picked from the id. */
  color: varchar("color", { length: 20 }),
  status: varchar("status", { length: 20 }).notNull().default("Active"),
  createdAt: created(),
}, (t) => [uniqueIndex("sites_code_uq").on(t.tenantId, t.siteCode)]);

/** Sites a Site HR works on. */
export const userSites = pgTable("user_sites", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  siteId: integer("site_id").notNull().references(() => sites.id, { onDelete: "cascade" }),
}, (t) => [uniqueIndex("user_sites_uq").on(t.userId, t.siteId), index("user_sites_tenant_idx").on(t.tenantId)]);

/** A group of sites (by state or any mix) under one Division Manager. */
export const divisions = pgTable("divisions", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  name: text("name").notNull(),
  createdAt: created(),
}, (t) => [uniqueIndex("divisions_name_uq").on(t.tenantId, sql`lower(${t.name})`)]);

export const divisionSites = pgTable("division_sites", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  divisionId: integer("division_id").notNull().references(() => divisions.id, { onDelete: "cascade" }),
  siteId: integer("site_id").notNull().references(() => sites.id, { onDelete: "cascade" }),
}, (t) => [uniqueIndex("division_sites_uq").on(t.divisionId, t.siteId)]);

// ---------------------------------------------------------------- people
export const employees = pgTable("employees", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  employeeCode: text("employee_code").notNull(),
  /** Department (master); set at onboarding. */
  departmentId: integer("department_id").references((): AnyPgColumn => departments.id, { onDelete: "set null" }),
  salutation: text("salutation"),
  name: text("name").notNull(),
  fatherSpouseName: text("father_spouse_name"),
  /** printed on the service certificate (Form XV) */
  identificationMarks: text("identification_marks"),
  gender: text("gender"),
  dateOfBirth: date("date_of_birth", { mode: "string" }),
  contactNo: text("contact_no"),
  email: text("email"),
  status: varchar("status", { length: 20 }).notNull().default("Active"), // Active | Exited
  permanentDistrict: text("permanent_district"),
  permanentAddress: text("permanent_address"),
  localAddress: text("local_address"),
  aadhaar: text("aadhaar"),
  pan: text("pan"),
  uan: text("uan"),
  esiNo: text("esi_no"),
  isDisabled: boolean("is_disabled").notNull().default(false),
  bankName: text("bank_name"),
  accountNumber: text("account_number"),
  ifsc: text("ifsc"),
  taxRegime: varchar("tax_regime", { length: 5 }).notNull().default("New"),
  declared80C: money("declared_80c"),
  otherDeclarations: money("other_declarations"),
  createdAt: created(),
}, (t) => [uniqueIndex("employees_code_uq").on(t.tenantId, t.employeeCode), index("employees_status_idx").on(t.tenantId, t.status)]);

export const placements = pgTable("placements", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  employeeId: integer("employee_id").notNull().references(() => employees.id),
  siteId: integer("site_id").notNull().references(() => sites.id),
  designation: text("designation").notNull(),
  skill: text("skill").notNull(),
  dateOfJoining: date("date_of_joining", { mode: "string" }).notNull(),
  dateOfExit: date("date_of_exit", { mode: "string" }),
  wageType: varchar("wage_type", { length: 10 }).notNull().default("Monthly"),
  dailyRate: money("daily_rate"),
  basic: money("basic"),
  da: money("da"),
  hra: money("hra"),
  conveyance: money("conveyance"),
  special: money("special"),
  zone: text("zone").notNull().default("All Zones"),
  schedule: text("schedule"),
  salaryTemplateId: integer("salary_template_id"),
  /** monthly cost to company the pay was worked out from (templates that start from the CTC) */
  ctcMonthly: money("ctc_monthly"),
  minWage: money("min_wage"),
  minWageCheck: text("min_wage_check"),
  status: varchar("status", { length: 20 }).notNull().default("Active"), // Active | Completed
  createdAt: created(),
}, (t) => [index("placements_emp_idx").on(t.tenantId, t.employeeId), index("placements_site_idx").on(t.tenantId, t.siteId), index("placements_status_idx").on(t.tenantId, t.status)]);

export const salaryRevisions = pgTable("salary_revisions", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  placementId: integer("placement_id").notNull().references(() => placements.id),
  effectiveFrom: date("effective_from", { mode: "string" }).notNull(),
  oldValues: jsonb("old_values").notNull(),
  newBasic: money("new_basic"),
  newDa: money("new_da"),
  newHra: money("new_hra"),
  newConveyance: money("new_conveyance"),
  newSpecial: money("new_special"),
  newDailyRate: money("new_daily_rate"),
  reason: text("reason").notNull(),
  remarks: text("remarks"),
  createdAt: created(),
});

export const exits = pgTable("exits", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  placementId: integer("placement_id").notNull().references(() => placements.id),
  exitDate: date("exit_date", { mode: "string" }).notNull(),
  exitReason: text("exit_reason").notNull(),
  noticeDaysShort: dec("notice_days_short"),
  monthlyBasicDa: money("monthly_basic_da"),
  serviceYears: dec("service_years"),
  fullYears: integer("full_years").notNull().default(0),
  elBalance: dec("el_balance"),
  leaveEncashment: money("leave_encashment"),
  gratuity: money("gratuity"),
  bonusDue: money("bonus_due"),
  pendingAdvance: money("pending_advance"),
  noticeRecovery: money("notice_recovery"),
  netSettlement: money("net_settlement"),
  /** Initiated -> Approved -> Exited (the placement is closed) -> Paid. */
  status: varchar("status", { length: 20 }).notNull().default("Initiated"),
  initiatedBy: text("initiated_by"),
  approvedBy: text("approved_by"),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  exitedBy: text("exited_by"),
  exitedAt: timestamp("exited_at", { withTimezone: true }),
  remarks: text("remarks"),
  createdAt: created(),
});

// ---------------------------------------------------------------- masters
export const minimumWages = pgTable("minimum_wages", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  stateName: text("state_name").notNull(),
  zone: text("zone").notNull().default("All Zones"),
  schedule: text("schedule").notNull(),
  skill: text("skill").notNull(),
  basicPerMonth: money("basic_per_month"),
  vdaPerMonth: money("vda_per_month"),
  effectiveFrom: date("effective_from", { mode: "string" }).notNull(),
  effectiveTo: date("effective_to", { mode: "string" }),
  sourceNote: text("source_note"),
  verified: boolean("verified").notNull().default(false),
  active: boolean("active").notNull().default(true),
  ...centralCols(),
}, (t) => [index("minimum_wages_state_idx").on(t.tenantId, t.stateName)]);

export const payComponents = pgTable("pay_components", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  code: text("code").notNull(),
  name: text("name").notNull(),
  type: varchar("type", { length: 10 }).notNull().default("Earning"),
  calculation: text("calculation").notNull().default("Fixed per month"),
  defaultValue: money("default_value"),
  prorate: boolean("prorate").notNull().default(true),
  inPf: boolean("in_pf").notNull().default(false),
  excludePf: boolean("exclude_pf").notNull().default(false),
  inEsi: boolean("in_esi").notNull().default(true),
  inBonus: boolean("in_bonus").notNull().default(false),
  taxable: boolean("taxable").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  active: boolean("active").notNull().default(true),
}, (t) => [uniqueIndex("pay_components_code_uq").on(t.tenantId, t.code)]);

export const salaryTemplates = pgTable("salary_templates", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  name: text("name").notNull(),
  designation: text("designation"),
  stateName: text("state_name").notNull(),
  zone: text("zone").notNull().default("All Zones"),
  schedule: text("schedule").notNull(),
  skill: text("skill").notNull(),
  basicDaRule: text("basic_da_rule").notNull().default("Equal to minimum wage"),
  topUpAmount: money("top_up_amount"),
  daSharePct: dec("da_share_pct"),
  hraPct: dec("hra_pct"),
  conveyance: money("conveyance"),
  specialAllowance: money("special_allowance"),
  /** a template that starts from the CTC: how each part is worked out (lib/payroll/ctc.ts); null = follows the minimum wage */
  ctcStructure: jsonb("ctc_structure").$type<import("../payroll/ctc").CtcStructure | null>(),
  active: boolean("active").notNull().default(true),
});

export const templateComponents = pgTable("template_components", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  templateId: integer("template_id").notNull().references(() => salaryTemplates.id, { onDelete: "cascade" }),
  componentId: integer("component_id").notNull().references(() => payComponents.id),
  value: money("value"),
});

export const holidays = pgTable("holidays", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  stateName: text("state_name").notNull(),
  holidayDate: date("holiday_date", { mode: "string" }).notNull(),
  name: text("name").notNull(),
  type: text("type").notNull().default("Festival"),
  ...centralCols(),
});

export const leavePolicies = pgTable("leave_policies", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  stateName: text("state_name").notNull(),
  leaveType: varchar("leave_type", { length: 4 }).notNull(),
  daysPerYear: dec("days_per_year"),
  accrual: text("accrual").notNull().default("Monthly"),
  maxCarryForward: dec("max_carry_forward"),
  encashable: boolean("encashable").notNull().default(false),
  actReference: text("act_reference"),
  verified: boolean("verified").notNull().default(false),
  active: boolean("active").notNull().default(true),
  ...centralCols(),
});

export const leaveBalances = pgTable("leave_balances", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  employeeId: integer("employee_id").notNull().references(() => employees.id),
  year: integer("year").notNull(),
  leaveType: varchar("leave_type", { length: 4 }).notNull(),
  opening: dec("opening"),
  accrued: dec("accrued"),
  taken: dec("taken"),
  encashed: dec("encashed"),
  closing: dec("closing"),
}, (t) => [uniqueIndex("leave_bal_uq").on(t.tenantId, t.employeeId, t.year, t.leaveType)]);

export const ptSlabs = pgTable("pt_slabs", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  stateName: text("state_name").notNull(),
  localBody: text("local_body"),
  basis: text("basis").notNull().default("Monthly"),
  fromAmount: money("from_amount"),
  toAmount: money("to_amount"),
  amount: money("amount"),
  febAmount: money("feb_amount"),
  deductionMonths: text("deduction_months").notNull().default("1,2,3,4,5,6,7,8,9,10,11,12"),
  effectiveFrom: date("effective_from", { mode: "string" }).notNull().default("2024-04-01"),
  verified: boolean("verified").notNull().default(false),
  active: boolean("active").notNull().default(true),
  ...centralCols(),
});

export const statutoryConfigs = pgTable("statutory_configs", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  stateName: text("state_name").notNull(),
  effectiveFrom: date("effective_from", { mode: "string" }).notNull(),
  regimeVersion: text("regime_version"),
  /** "Basic + DA", or "All except HRA" (from September 2026) */
  epfWageBasis: text("epf_wage_basis").notNull().default("Basic + DA"),
  epfEmployeePct: dec("epf_employee_pct"),
  epfEmployerPct: dec("epf_employer_pct"),
  epfWageCeiling: money("epf_wage_ceiling"),
  epfCeilingApplies: boolean("epf_ceiling_applies").notNull().default(true),
  esiEmployeePct: dec("esi_employee_pct"),
  esiEmployerPct: dec("esi_employer_pct"),
  esiWageCeiling: money("esi_wage_ceiling"),
  esiDisabilityCeiling: money("esi_disability_ceiling"),
  esiExemptDailyWage: money("esi_exempt_daily_wage"),
  lwfEmployee: money("lwf_employee"),
  lwfEmployer: money("lwf_employer"),
  lwfMonths: text("lwf_months").notNull().default("12"),
  maxDeductionPct: dec("max_deduction_pct"),
  otRateMultiplier: dec("ot_rate_multiplier"),
  /** Payment of Bonus Act: minimum / maximum %, the Rs 7,000 calculation floor and the Rs 21,000 eligibility limit. */
  bonusMinPct: dec("bonus_min_pct").default(8.33),
  bonusMaxPct: dec("bonus_max_pct").default(20),
  bonusCalcCeiling: money("bonus_calc_ceiling").default(7000),
  bonusEligibilityLimit: money("bonus_eligibility_limit").default(21000),
  sourceNote: text("source_note"),
  verified: boolean("verified").notNull().default(false),
  active: boolean("active").notNull().default(true),
  ...centralCols(),
});

export const taxConfigs = pgTable("tax_configs", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  financialYear: text("financial_year").notNull(),
  stdDeductionNew: money("std_deduction_new"),
  stdDeductionOld: money("std_deduction_old"),
  rebateLimitNew: money("rebate_limit_new"),
  rebateMaxNew: money("rebate_max_new"),
  rebateLimitOld: money("rebate_limit_old"),
  rebateMaxOld: money("rebate_max_old"),
  max80C: money("max_80c"),
  cessPct: dec("cess_pct"),
  active: boolean("active").notNull().default(true),
  ...centralCols(),
});

export const taxSlabs = pgTable("tax_slabs", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  regime: varchar("regime", { length: 5 }).notNull(),
  financialYear: text("financial_year").notNull(),
  fromAmount: money("from_amount"),
  toAmount: money("to_amount"),
  ratePct: dec("rate_pct"),
  active: boolean("active").notNull().default(true),
  ...centralCols(),
});

/** Form number of each register or return per state (CLRA state rules differ from the central rules). */
export const formNumbers = pgTable("form_numbers", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  docKey: text("doc_key").notNull(),
  stateName: text("state_name").notNull(), // a state, or "Central"
  formNo: text("form_no").notNull(),
  title: text("title").notNull(),
  actName: text("act_name"),
  ruleRef: text("rule_ref"),
  verified: boolean("verified").notNull().default(false),
  active: boolean("active").notNull().default(true),
  ...centralCols(),
}, (t) => [index("form_numbers_doc_idx").on(t.tenantId, t.docKey)]);

export const bankLayouts = pgTable("bank_layouts", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  bankName: text("bank_name").notNull(),
  layoutCode: text("layout_code").notNull(),
  headerRow: text("header_row"),
  columnOrder: text("column_order").notNull(),
  delimiter: text("delimiter").notNull().default("Comma"),
  debitAccount: text("debit_account"),
  paymentMode: text("payment_mode"),
  isDefault: boolean("is_default").notNull().default(false),
});

// ---------------------------------------------------------------- monthly run
export const periods = pgTable("periods", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  siteId: integer("site_id").notNull().references(() => sites.id),
  year: integer("year").notNull(),
  month: integer("month").notNull(),
  status: varchar("status", { length: 30 }).notNull().default("Open"), // Open | Attendance Validated | Payroll Processed | Approved | Locked
  reopenLog: text("reopen_log"),
  lockedAt: timestamp("locked_at", { withTimezone: true }),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  /** Company, client and site details frozen when the month is approved (registers print these). */
  snapshot: jsonb("snapshot"),
  /** Approval chain: the Site HR sends the processed payroll for approval, the Division Manager approves, the Super Admin gives the final approval (status Approved). */
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  submittedBy: text("submitted_by"),
  divisionApprovedAt: timestamp("division_approved_at", { withTimezone: true }),
  divisionApprovedBy: text("division_approved_by"),
  /** the month's attendance register checked and approved by HR; payroll runs only after this */
  attendanceApprovedAt: timestamp("attendance_approved_at", { withTimezone: true }),
  attendanceApprovedBy: text("attendance_approved_by"),
  createdAt: created(),
}, (t) => [uniqueIndex("periods_uq").on(t.tenantId, t.siteId, t.year, t.month), index("periods_month_idx").on(t.tenantId, t.year, t.month)]);

export const attendance = pgTable("attendance", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  periodId: integer("period_id").notNull().references(() => periods.id, { onDelete: "cascade" }),
  placementId: integer("placement_id").notNull().references(() => placements.id),
  worked: dec("worked"),
  weeklyOffs: dec("weekly_offs"),
  holidays: dec("holidays"),
  cl: dec("cl"),
  sl: dec("sl"),
  el: dec("el"),
  paidLeave: dec("paid_leave"),
  /** Maternity leave days: paid by ESI when the woman is covered, else by the company. Not part of paidDays. */
  maternity: dec("maternity"),
  lop: dec("lop"),
  paidDays: dec("paid_days"),
  otHours: dec("ot_hours"),
  musterCodes: text("muster_codes"),
  remarks: text("remarks"),
  uploadId: integer("upload_id"),
}, (t) => [uniqueIndex("attendance_uq").on(t.periodId, t.placementId)]);

export const attendanceUploads = pgTable("attendance_uploads", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  fileName: text("file_name").notNull(),
  year: integer("year"),
  month: integer("month"),
  format: text("format"),
  rowsOk: integer("rows_ok").notNull().default(0),
  rowsFailed: integer("rows_failed").notNull().default(0),
  errors: jsonb("errors").notNull().default([]),
  uploadedBy: integer("uploaded_by"),
  createdAt: created(),
});

export const monthlyInputs = pgTable("monthly_inputs", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  periodId: integer("period_id").notNull().references(() => periods.id, { onDelete: "cascade" }),
  placementId: integer("placement_id").notNull().references(() => placements.id),
  componentId: integer("component_id").notNull().references(() => payComponents.id),
  amount: money("amount"),
  remarks: text("remarks"),
}, (t) => [index("monthly_inputs_period_idx").on(t.periodId)]);

export const advances = pgTable("advances", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  placementId: integer("placement_id").notNull().references(() => placements.id),
  kind: text("kind").notNull().default("Salary Advance"), // Salary Advance | Loan | Fine | Damage
  entryDate: date("entry_date", { mode: "string" }).notNull(),
  reason: text("reason"),
  totalAmount: money("total_amount"),
  installment: money("installment"),
  balance: money("balance"),
  showCauseGiven: boolean("show_cause_given").notNull().default(false),
  showCauseDate: date("show_cause_date", { mode: "string" }),
  status: varchar("status", { length: 20 }).notNull().default("Active"), // Active | Closed
  createdAt: created(),
});

export const advanceRecoveries = pgTable("advance_recoveries", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  advanceId: integer("advance_id").notNull().references(() => advances.id, { onDelete: "cascade" }),
  periodId: integer("period_id").notNull().references(() => periods.id, { onDelete: "cascade" }),
  amount: money("amount"),
}, (t) => [index("adv_rec_period_idx").on(t.periodId), index("adv_rec_advance_idx").on(t.advanceId)]);

export const payrollRecords = pgTable("payroll_records", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  periodId: integer("period_id").notNull().references(() => periods.id, { onDelete: "cascade" }),
  placementId: integer("placement_id").notNull().references(() => placements.id),
  employeeId: integer("employee_id").notNull().references(() => employees.id),
  paidDays: dec("paid_days"),
  otHours: dec("ot_hours"),
  contractGross: money("contract_gross"),
  basic: money("basic"),
  da: money("da"),
  hra: money("hra"),
  conveyance: money("conveyance"),
  special: money("special"),
  otWages: money("ot_wages"),
  otherEarnings: money("other_earnings"),
  gross: money("gross"),
  pfWages: money("pf_wages"),
  esiWages: money("esi_wages"),
  epfEmployee: money("epf_employee"),
  esiEmployee: money("esi_employee"),
  pt: money("pt"),
  lwfEmployee: money("lwf_employee"),
  tds: money("tds"),
  advanceDeduction: money("advance_deduction"),
  fineDeduction: money("fine_deduction"),
  otherDeductions: money("other_deductions"),
  totalDeductions: money("total_deductions"),
  netPay: money("net_pay"),
  epfEmployer: money("epf_employer"),
  esiEmployer: money("esi_employer"),
  lwfEmployer: money("lwf_employer"),
  ctc: money("ctc"),
  componentBreakup: text("component_breakup"),
  taxRegime: varchar("tax_regime", { length: 5 }),
  manualTds: money("manual_tds"),
  tdsManual: boolean("tds_manual").notNull().default(false),
  warnings: text("warnings"),
  paymentDate: date("payment_date", { mode: "string" }),
  paymentRef: text("payment_ref"),
  /** Salary counted for bonus this month, after the ceiling (higher of Rs 7,000 or minimum wage). */
  bonusWages: money("bonus_wages"),
  bonusEligible: boolean("bonus_eligible").notNull().default(false),
  maternityDays: dec("maternity_days"),
  /** What the company paid for those days; 0 when ESI pays. */
  maternityPay: money("maternity_pay"),
  /** Worker and placement details (and day-wise muster) frozen when the month is approved. */
  snapshot: jsonb("snapshot"),
  createdAt: created(),
}, (t) => [uniqueIndex("payroll_uq").on(t.periodId, t.placementId), index("payroll_tenant_idx").on(t.tenantId)]);

export const checklistItems = pgTable("checklist_items", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  periodId: integer("period_id").notNull().references(() => periods.id, { onDelete: "cascade" }),
  docCode: text("doc_code").notNull(),
  status: varchar("status", { length: 20 }).notNull().default("Pending"), // Pending | Done | Not applicable
  completedOn: date("completed_on", { mode: "string" }),
  remarks: text("remarks"),
}, (t) => [uniqueIndex("checklist_uq").on(t.periodId, t.docCode)]);

export const accidentReports = pgTable("accident_reports", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  placementId: integer("placement_id").notNull().references(() => placements.id),
  accidentDate: date("accident_date", { mode: "string" }).notNull(),
  accidentTime: text("accident_time"),
  place: text("place"),
  activity: text("activity"),
  cause: text("cause"),
  injury: text("injury"),
  witnesses: text("witnesses"),
  shiftDepartment: text("shift_department"),
  reportedToEsicOn: date("reported_to_esic_on", { mode: "string" }),
  noticeDate: date("notice_date", { mode: "string" }),
  noticeTime: text("notice_time"),
  noticeBy: text("notice_by"),
  enteredBy: text("entered_by"),
  remarks: text("remarks"),
});

/** Maternity benefit events, printed on Form A. */
export const maternityRecords = pgTable("maternity_records", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  placementId: integer("placement_id").notNull().references(() => placements.id),
  noticeDate: date("notice_date", { mode: "string" }),
  proofOfPregnancyDate: date("proof_of_pregnancy_date", { mode: "string" }),
  leaveFrom: date("leave_from", { mode: "string" }),
  leaveTo: date("leave_to", { mode: "string" }),
  eventType: text("event_type").notNull().default("Delivery"),
  eventDate: date("event_date", { mode: "string" }),
  proofOfEventDate: date("proof_of_event_date", { mode: "string" }),
  advancePaidOn: date("advance_paid_on", { mode: "string" }),
  advanceAmount: money("advance_amount"),
  balancePaidOn: date("balance_paid_on", { mode: "string" }),
  balanceAmount: money("balance_amount"),
  medicalBonusPaidOn: date("medical_bonus_paid_on", { mode: "string" }),
  medicalBonusAmount: money("medical_bonus_amount"),
  /** Two or more surviving children: 12 weeks instead of 26. */
  twoChildren: boolean("two_children").notNull().default(false),
  /** Automatic (ESI when covered) | ESI | Company */
  paidBy: varchar("paid_by", { length: 12 }).notNull().default("Automatic"),
  illnessProofDate: date("illness_proof_date", { mode: "string" }),
  leave9PaidOn: date("leave9_paid_on", { mode: "string" }),
  leave9Amount: money("leave9_amount"),
  leave10PaidOn: date("leave10_paid_on", { mode: "string" }),
  leave10Amount: money("leave10_amount"),
  leave10Period: text("leave10_period"),
  deathDetails: text("death_details"),
  childPayee: text("child_payee"),
  nominee: text("nominee"),
  dischargeDate: date("discharge_date", { mode: "string" }),
  remarks: text("remarks"),
});

// ---------------------------------------------------------------- guide map
/** One row per finished step of a month's guide map (bank file, PF paid, sign-off, auditor...). */
export const monthTasks = pgTable("month_tasks", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  year: integer("year").notNull(),
  month: integer("month").notNull(),
  taskKey: text("task_key").notNull(),
  doneAt: timestamp("done_at", { withTimezone: true }).notNull().defaultNow(),
  doneBy: text("done_by"),
  note: text("note"),
  data: jsonb("data"),
}, (t) => [uniqueIndex("month_tasks_uq").on(t.tenantId, t.year, t.month, t.taskKey)]);

// ---------------------------------------------------------------- quick generate
export const quickBatches = pgTable("quick_batches", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  name: text("name").notNull(),
  fileName: text("file_name"),
  rowsOk: integer("rows_ok").notNull().default(0),
  rowsFailed: integer("rows_failed").notNull().default(0),
  errors: jsonb("errors").notNull().default([]),
  /** company details at upload (letterhead) */
  company: jsonb("company"),
  /** guide steps done: template, upload, review, documents, pack */
  events: jsonb("events").$type<Record<string, string>>().notNull().default({}),
  createdBy: integer("created_by"),
  createdAt: created(),
});

export const quickRows = pgTable("quick_rows", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  batchId: integer("batch_id").notNull().references(() => quickBatches.id, { onDelete: "cascade" }),
  line: integer("line").notNull(),
  data: jsonb("data").notNull(),
}, (t) => [index("quick_rows_batch_idx").on(t.batchId)]);

// ---------------------------------------------------------------- joining
export const joinings = pgTable("joinings", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  employeeId: integer("employee_id").references(() => employees.id),
  placementId: integer("placement_id").references(() => placements.id),
  status: varchar("status", { length: 20 }).notNull().default("Documents pending"), // Documents pending | Completed
  details: jsonb("details").$type<Record<string, string>>().notNull().default({}),
  checklist: jsonb("checklist").$type<Record<string, boolean>>().notNull().default({}),
  createdAt: created(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
});

// ---------------------------------------------------------------- support
export const bugReports = pgTable("bug_reports", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").references(() => tenants.id, { onDelete: "cascade" }),
  reportedBy: integer("reported_by"),
  screen: text("screen").notNull(),
  steps: text("steps").notNull(),
  expected: text("expected"),
  actual: text("actual").notNull(),
  severity: varchar("severity", { length: 10 }).notNull().default("Medium"),
  status: varchar("status", { length: 20 }).notNull().default("Open"), // Open | In Progress | Fixed | Retest Passed | Rejected
  testCaseId: text("test_case_id"),
  screenshotLink: text("screenshot_link"),
  fixedInBuild: text("fixed_in_build"),
  developerNotes: text("developer_notes"),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  createdAt: created(),
  updatedAt: updated(),
});

// ---------------------------------------------------------------- platform: email, codes, notifications, chat, payments

/** One-time codes sent by email: first sign-in check (verify) and forgot password (reset). Only a hash is kept. */
export const otpCodes = pgTable("otp_codes", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
  purpose: varchar("purpose", { length: 10 }).notNull(), // verify | reset
  codeHash: text("code_hash").notNull(),
  /** Hash of the ticket kept in the browser cookie while the code is being entered. */
  ticketHash: text("ticket_hash").notNull(),
  attempts: integer("attempts").notNull().default(0),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [uniqueIndex("otp_codes_ticket_uq").on(t.ticketHash), index("otp_codes_user_idx").on(t.userId)]);

/** Every email the application sends, with what happened to it. */
export const emailOutbox = pgTable("email_outbox", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").references(() => tenants.id, { onDelete: "set null" }),
  toAddress: text("to_address").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  status: varchar("status", { length: 20 }).notNull(), // sent | failed | not-configured
  error: text("error"),
  createdAt: created(),
}, (t) => [index("email_outbox_created_idx").on(t.createdAt)]);

/**
 * In-app notifications. tenant_id set = for that company's Super Admins; null = for the Developer Admin team.
 * dedupe_key stops the same reminder twice.
 */
export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").references(() => tenants.id, { onDelete: "cascade" }),
  kind: varchar("kind", { length: 20 }).notNull(), // notice | bug | chat | renewal | act | system
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  link: text("link"),
  dedupeKey: text("dedupe_key"),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [index("notifications_tenant_idx").on(t.tenantId, t.readAt), uniqueIndex("notifications_dedupe_uq").on(t.dedupeKey)]);

/** Notices the Developer Admin sends to client Super Admins (in the app and by email). */
export const developerNotices = pgTable("developer_notices", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  /** Company ids it went to; empty = every company. */
  tenantIds: jsonb("tenant_ids").$type<number[]>().notNull().default([]),
  sentTo: integer("sent_to").notNull().default(0),
  sentBy: integer("sent_by"),
  createdAt: created(),
});

/** Replies on a bug report, both ways. */
export const bugMessages = pgTable("bug_messages", {
  id: serial("id").primaryKey(),
  bugId: integer("bug_id").notNull().references(() => bugReports.id, { onDelete: "cascade" }),
  side: varchar("side", { length: 10 }).notNull(), // company | developer
  userId: integer("user_id"),
  body: text("body").notNull(),
  createdAt: created(),
}, (t) => [index("bug_messages_bug_idx").on(t.bugId)]);

/** Files attached to chat messages (kept in the database, like logos). */
export const chatFiles = pgTable("chat_files", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  data: text("data").notNull(),
  createdAt: created(),
});

/** Chat between a company's Super Admin and the Developer Admin team: one conversation per company. */
export const chatMessages = pgTable("chat_messages", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  side: varchar("side", { length: 10 }).notNull(), // company | developer
  userId: integer("user_id"),
  body: text("body").notNull().default(""),
  fileId: integer("file_id").references(() => chatFiles.id, { onDelete: "set null" }),
  /** When the other side read it. */
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: created(),
}, (t) => [index("chat_messages_tenant_idx").on(t.tenantId, t.id)]);

/** Payments received for a licence. */
export const payments = pgTable("payments", {
  id: serial("id").primaryKey(),
  tenantId: integer("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  amount: numeric("amount", { precision: 14, scale: 2, mode: "number" }).notNull().default(0),
  cycle: varchar("cycle", { length: 10 }).notNull(),
  planCode: varchar("plan_code", { length: 40 }).notNull(),
  reference: text("reference"),
  validTill: date("valid_till", { mode: "string" }).notNull(),
  createdBy: integer("created_by"),
  createdAt: created(),
}, (t) => [index("payments_tenant_idx").on(t.tenantId)]);

// ---------------------------------------------------------------- statutory section (acts library)

/**
 * Acts in use. Rows of the platform tenant are the Developer Admin's central library; a company has its own copy
 * of each act it added (central_id links it, overridden = the company changed it) plus acts it made itself.
 */
export const acts = pgTable("acts", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  code: text("code").notNull(),
  name: text("name").notNull(),
  shortName: text("short_name").notNull().default(""),
  /** the state whose rules and forms apply, or "Central" */
  stateName: text("state_name").notNull().default("Central"),
  /** e.g. "Central Act, Tamil Nadu Rules" */
  level: text("level").notNull().default(""),
  covers: text("covers").notNull().default(""),
  appliesTo: text("applies_to").notNull().default(""),
  /** the rules or notification the act's forms come from */
  source: text("source").notNull().default(""),
  verified: boolean("verified").notNull().default(false),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  /** a company's copy switched off by the Developer Admin (not by the company): it comes back when they switch it on */
  centralOff: boolean("central_off").notNull().default(false),
  ...centralCols(),
  createdAt: created(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [uniqueIndex("acts_code_uq").on(t.tenantId, t.code)]);

/** Documents under an act: built-in registers, template registers, upload files and documents kept outside the app. */
export const actDocuments = pgTable("act_documents", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  actId: integer("act_id").notNull().references(() => acts.id, { onDelete: "cascade" }),
  code: text("code").notNull(),
  formNo: text("form_no").notNull().default(""),
  title: text("title").notNull(),
  ruleRef: text("rule_ref").notNull().default(""),
  frequency: varchar("frequency", { length: 30 }).notNull().default("Monthly"),
  due: text("due").notNull().default(""),
  kind: varchar("kind", { length: 20 }).notNull().default("template"), // builtin | template | file | reference
  builderKey: text("builder_key"),
  fileKey: text("file_key"),
  template: jsonb("template").$type<import("../statutory").DocTemplate | null>(),
  howTo: text("how_to").notNull().default(""),
  verified: boolean("verified").notNull().default(false),
  active: boolean("active").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  /** a company's copy switched off by the Developer Admin (not by the company): it comes back when they switch it on */
  centralOff: boolean("central_off").notNull().default(false),
  ...centralCols(),
  createdAt: created(),
}, (t) => [uniqueIndex("act_documents_code_uq").on(t.tenantId, t.code), index("act_documents_act_idx").on(t.actId)]);

/** A company's answer to a central act: added or "not now". No row = not decided yet (offered). */
export const actChoices = pgTable("act_choices", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  centralActId: integer("central_act_id").notNull().references(() => acts.id, { onDelete: "cascade" }),
  choice: varchar("choice", { length: 10 }).notNull(), // added | declined
  byUser: integer("by_user"),
  at: created(),
}, (t) => [uniqueIndex("act_choices_uq").on(t.tenantId, t.centralActId)]);

/** Every document generated (viewed, printed or downloaded): what, for which sites and months, by whom. */
export const generatedDocs = pgTable("generated_docs", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  userId: integer("user_id"),
  userName: text("user_name").notNull().default(""),
  docKey: text("doc_key").notNull(),
  title: text("title").notNull(),
  formNo: text("form_no").notNull().default(""),
  format: varchar("format", { length: 10 }).notNull(), // view | pdf | xlsx | zip | file | csv
  label: text("label").notNull().default(""),
  siteIds: jsonb("site_ids").$type<number[]>().notNull().default([]),
  periodIds: jsonb("period_ids").$type<number[]>().notNull().default([]),
  /** wage months it covers (yyyy-mm), for the monthly tracker and archive (also for Quick Generate, which has no periods) */
  months: jsonb("months").$type<string[]>().notNull().default([]),
  /** the query string that makes the same document again */
  query: text("query").notNull().default(""),
  createdAt: created(),
}, (t) => [index("generated_docs_tenant_idx").on(t.tenantId, t.createdAt)]);

// ---------------------------------------------------------------- daily attendance, transfers, employee check-in

/**
 * Day-by-day attendance marked by a Site HR (Professional and up) or from an employee's check-in.
 * At month end the days are added up into the month's attendance row (see services/daily.ts).
 */
export const dailyAttendance = pgTable("daily_attendance", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  placementId: integer("placement_id").notNull().references(() => placements.id, { onDelete: "cascade" }),
  day: date("day", { mode: "string" }).notNull(),
  code: varchar("code", { length: 4 }).notNull(), // P | A | WO | PH | CL | SL | EL | HD (half day)
  otHours: dec("ot_hours"),
  /** manual (marked by HR) or checkin (from the employee's check-in) */
  source: varchar("source", { length: 10 }).notNull().default("manual"),
  markedBy: integer("marked_by"),
  updatedAt: updated(),
}, (t) => [uniqueIndex("daily_att_uq").on(t.placementId, t.day), index("daily_att_tenant_day_idx").on(t.tenantId, t.day)]);

/** A worker moved from one site to another. Asked for by a Site HR, approved by the Division Manager or Super Admin. */
export const transfers = pgTable("transfers", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  placementId: integer("placement_id").notNull().references(() => placements.id),
  fromSiteId: integer("from_site_id").notNull().references(() => sites.id),
  toSiteId: integer("to_site_id").notNull().references(() => sites.id),
  effectiveDate: date("effective_date", { mode: "string" }).notNull(),
  designation: text("designation"),
  reason: text("reason").notNull(),
  status: varchar("status", { length: 20 }).notNull().default("Pending"), // Pending | Approved | Rejected
  requestedBy: integer("requested_by"),
  decidedBy: integer("decided_by"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  decisionNote: text("decision_note"),
  /** The placement made at the new site when approved. */
  newPlacementId: integer("new_placement_id"),
  createdAt: created(),
}, (t) => [index("transfers_tenant_idx").on(t.tenantId, t.status)]);

/** Employee check-in and check-out from the portal (Enterprise), with the phone's location when given. */
export const checkins = pgTable("checkins", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  employeeId: integer("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
  placementId: integer("placement_id").references(() => placements.id),
  kind: varchar("kind", { length: 3 }).notNull(), // in | out
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  latitude: numeric("latitude", { precision: 9, scale: 6, mode: "number" }),
  longitude: numeric("longitude", { precision: 9, scale: 6, mode: "number" }),
}, (t) => [index("checkins_emp_idx").on(t.tenantId, t.employeeId, t.at)]);

/**
 * Platform-wide settings set by the Developer Admin on screen (one row per key), e.g. "mail" for the SMTP server.
 * Secrets inside value are encrypted with src/lib/secret-box.ts, never stored as plain text.
 */
export const platformSettings = pgTable("platform_settings", {
  key: varchar("key", { length: 60 }).primaryKey(),
  value: jsonb("value").notNull(),
  updatedBy: integer("updated_by").references(() => users.id, { onDelete: "set null" }),
  updatedAt: updated(),
});

// ---------------------------------------------------------------- HR management (change #5)

/** Departments (master, Super Admin). */
export const departments = pgTable("departments", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  name: text("name").notNull(),
  code: varchar("code", { length: 20 }),
  active: boolean("active").notNull().default(true),
  createdAt: created(),
}, (t) => [uniqueIndex("departments_uq").on(t.tenantId, t.name)]);

/** Leave types (master): CL, SL, EL, maternity, paternity and any the company adds. Codes are used in attendance and balances. */
export const leaveTypes = pgTable("leave_types", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  code: varchar("code", { length: 4 }).notNull(),
  name: text("name").notNull(),
  paid: boolean("paid").notNull().default(true),
  daysPerYear: dec("days_per_year"),
  forGender: varchar("for_gender", { length: 10 }).notNull().default("All"), // All | Female | Male
  active: boolean("active").notNull().default(true),
}, (t) => [uniqueIndex("leave_types_uq").on(t.tenantId, t.code)]);

/**
 * Recruitment and onboarding. A candidate moves Recruitment (offer letter released and accepted) -> Onboarding
 * (full details, department, site, policies and NDA accepted, documents) -> Converted (an employee and placement are made).
 */
export const candidates = pgTable("candidates", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  stage: varchar("stage", { length: 20 }).notNull().default("Recruitment"), // Recruitment | Onboarding | Converted | Dropped
  name: text("name").notNull(),
  email: text("email"),
  contactNo: text("contact_no"),
  source: text("source"),
  position: text("position"),
  departmentId: integer("department_id").references(() => departments.id, { onDelete: "set null" }),
  siteId: integer("site_id").references(() => sites.id, { onDelete: "set null" }),
  expectedJoining: date("expected_joining", { mode: "string" }),
  /** Offered monthly pay: basic, da, hra, conveyance, special. */
  offer: jsonb("offer").$type<Record<string, number>>().notNull().default({}),
  offerStatus: varchar("offer_status", { length: 20 }).notNull().default("Draft"), // Draft | Released | Accepted | Declined
  offerReleasedAt: timestamp("offer_released_at", { withTimezone: true }),
  offerAcceptedAt: timestamp("offer_accepted_at", { withTimezone: true }),
  /** Every joining-form field filled during onboarding (same names as the joining form). */
  data: jsonb("data").$type<Record<string, string>>().notNull().default({}),
  checklist: jsonb("checklist").$type<Record<string, boolean>>().notNull().default({}),
  policiesAcceptedAt: timestamp("policies_accepted_at", { withTimezone: true }),
  ndaAcceptedAt: timestamp("nda_accepted_at", { withTimezone: true }),
  /** Employment form filled by the person through a private link: only the hash of the link is kept. */
  formTokenHash: varchar("form_token_hash", { length: 64 }),
  formExpiresAt: timestamp("form_expires_at", { withTimezone: true }),
  formSubmittedAt: timestamp("form_submitted_at", { withTimezone: true }),
  notes: text("notes"),
  employeeId: integer("employee_id").references(() => employees.id, { onDelete: "set null" }),
  createdBy: integer("created_by"),
  createdAt: created(),
  updatedAt: updated(),
}, (t) => [index("candidates_stage_idx").on(t.tenantId, t.stage), uniqueIndex("candidates_form_uq").on(t.formTokenHash)]);

/** Leave asked for by an employee (portal) or entered by HR; approved by the Site HR (or above). */
export const leaveRequests = pgTable("leave_requests", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  employeeId: integer("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
  placementId: integer("placement_id").references(() => placements.id, { onDelete: "set null" }),
  leaveType: varchar("leave_type", { length: 4 }).notNull(),
  fromDate: date("from_date", { mode: "string" }).notNull(),
  toDate: date("to_date", { mode: "string" }).notNull(),
  days: dec("days"),
  reason: text("reason"),
  status: varchar("status", { length: 20 }).notNull().default("Pending"), // Pending | Approved | Rejected
  requestedBy: integer("requested_by"),
  decidedBy: integer("decided_by"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  decisionNote: text("decision_note"),
  createdAt: created(),
}, (t) => [index("leave_requests_idx").on(t.tenantId, t.status)]);

/** Attendance correction (regularisation) for one day; approved by the Site HR (or above). */
export const attendanceRequests = pgTable("attendance_requests", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  employeeId: integer("employee_id").notNull().references(() => employees.id, { onDelete: "cascade" }),
  placementId: integer("placement_id").references(() => placements.id, { onDelete: "set null" }),
  day: date("day", { mode: "string" }).notNull(),
  code: varchar("code", { length: 4 }).notNull(),
  reason: text("reason"),
  status: varchar("status", { length: 20 }).notNull().default("Pending"),
  requestedBy: integer("requested_by"),
  decidedBy: integer("decided_by"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  decisionNote: text("decision_note"),
  createdAt: created(),
}, (t) => [index("attendance_requests_idx").on(t.tenantId, t.status)]);

/** A custom report someone built and saved (report builder). */
export const savedReports = pgTable("saved_reports", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  userId: integer("user_id"),
  name: text("name").notNull(),
  dataset: varchar("dataset", { length: 30 }).notNull(),
  columns: jsonb("columns").$type<string[]>().notNull().default([]),
  filters: jsonb("filters").$type<Record<string, string>>().notNull().default({}),
  createdAt: created(),
});


/** Designations (master): Security guard, Housekeeper, Supervisor… picked for candidates and placements. */
export const designations = pgTable("designations", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  name: text("name").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: created(),
}, (t) => [uniqueIndex("designations_uq").on(t.tenantId, t.name)]);

/**
 * HR letter templates (master): offer letter, NDA, appointment letter, policy acknowledgement and any the company
 * adds. The body is plain text with {{placeholders}} filled from the candidate or employee; {{pay_table}} prints the pay.
 */
export const hrTemplates = pgTable("hr_templates", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  kind: varchar("kind", { length: 20 }).notNull().default("other"), // offer | nda | appointment | policy | other
  name: text("name").notNull(),
  title: text("title").notNull().default(""),
  body: text("body").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: created(),
}, (t) => [uniqueIndex("hr_templates_uq").on(t.tenantId, t.name)]);

/**
 * Files collected from a candidate or employee (Aadhaar copy, bank passbook, signed NDA...), kept in the database.
 * Uploaded at onboarding they belong to the candidate; converting to an employee links them to the employee too.
 */
export const employeeFiles = pgTable("employee_files", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  candidateId: integer("candidate_id").references(() => candidates.id, { onDelete: "set null" }),
  employeeId: integer("employee_id").references(() => employees.id, { onDelete: "cascade" }),
  /** A key of the joining checklist (aadhaar, bank...), "nda", "policies" or "other". */
  docKey: varchar("doc_key", { length: 30 }).notNull(),
  label: text("label").notNull(),
  name: text("name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  data: text("data").notNull(),
  uploadedBy: integer("uploaded_by"),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  verifiedBy: text("verified_by"),
  createdAt: created(),
}, (t) => [index("employee_files_owner_idx").on(t.tenantId, t.employeeId), index("employee_files_candidate_idx").on(t.tenantId, t.candidateId)]);

/** Schedules of employment (master): the scheduled employments minimum wages are notified for. Sites, templates and wages pick from it. */
export const schedules = pgTable("schedules", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  name: text("name").notNull(),
  active: boolean("active").notNull().default(true),
  createdAt: created(),
}, (t) => [uniqueIndex("schedules_uq").on(t.tenantId, t.name)]);

/** The bank's own Excel template, kept as it was uploaded; the salary rows are written into it under its own headings. */
export const bankTemplates = pgTable("bank_templates", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  bankName: text("bank_name").notNull(),
  fileName: text("file_name").notNull(),
  data: text("data").notNull(),
  sheet: text("sheet").notNull(),
  headerRow: integer("header_row").notNull(),
  /** column number -> what goes in it: a token (NAME, ACCOUNT...) or "=fixed text" */
  columns: jsonb("columns").$type<Record<string, string>>().notNull().default({}),
  debitAccount: text("debit_account"),
  paymentMode: text("payment_mode"),
  createdAt: created(),
}, (t) => [index("bank_templates_tenant_idx").on(t.tenantId)]);

/** What was filed on the EPFO and ESIC portals for a wage month: challan, ECR copy, payment confirmation... */
export const filingFiles = pgTable("filing_files", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  year: integer("year").notNull(),
  month: integer("month").notNull(),
  kind: varchar("kind", { length: 30 }).notNull(),
  name: text("name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  data: text("data").notNull(),
  amount: money("amount"),
  refNo: text("ref_no"),
  paidOn: date("paid_on", { mode: "string" }),
  uploadedBy: text("uploaded_by"),
  createdAt: created(),
}, (t) => [index("filing_files_month_idx").on(t.tenantId, t.year, t.month)]);

/** Acts and documents switched off for one site (a row = off). Everything the company switched on applies to a site otherwise. */
export const siteDocOffs = pgTable("site_doc_offs", {
  id: serial("id").primaryKey(),
  tenantId: tenant(),
  siteId: integer("site_id").notNull().references(() => sites.id, { onDelete: "cascade" }),
  kind: varchar("kind", { length: 5 }).notNull(), // act | doc
  refId: integer("ref_id").notNull(),
  createdAt: created(),
}, (t) => [uniqueIndex("site_doc_offs_uq").on(t.siteId, t.kind, t.refId), index("site_doc_offs_tenant_idx").on(t.tenantId)]);
