/**
 * Field definitions for every master and people screen. One definition drives the list page,
 * the add/edit form, CSV export and CSV import (see src/app/(app)/r/[resource]).
 */
import * as s from "./db/schema";
import { MONTHS, SKILLS, STATES, WAGE_BASES, WEEKDAYS, ZONES } from "./seeds";
import { DOC_KEYS } from "./docs";
import { PLACEHOLDERS } from "./hr-templates";
import { PF_BASES } from "./payroll/engine";
import { SITE_COLOR_NAMES } from "./site-colors";

export * from "./resource-types";
import type { FieldDef, RefKey } from "./resource-types";

/** Shown on masters that come from the central (Developer Admin) masters. */
const CENTRAL_FIELDS: FieldDef[] = [
  { name: "centralId", label: "From central masters (row no.)", type: "number", readOnly: true, section: "Source" },
  { name: "overridden", label: "Changed by this company (central updates skip it)", type: "checkbox", readOnly: true },
];

export interface ResourceDef {
  key: string;
  title: string;
  singular: string;
  group: "HR Management" | "Clients and sites" | "Wages and pay" | "Statutory rules" | "Monthly" | "Settings";
  /** Developer Admin manages this master centrally and publishes it to companies */
  central?: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  table: any;
  fields: FieldDef[];
  help?: string;
  search?: string[];
  orderBy?: string;
  importable?: boolean;
  deletable?: boolean;
  /** the column used as a readable name in links and lookups */
  labelField: string;
}

const yes = true;
const states = STATES as readonly string[];

export const RESOURCES: ResourceDef[] = [
  {
    key: "employees", title: "Employees", singular: "Employee", group: "HR Management", table: s.employees, labelField: "name",
    help: "Every worker once. Place them at a site under Placements.", importable: yes, search: ["employeeCode", "name", "uan", "aadhaar"], orderBy: "employeeCode",
    fields: [
      { name: "employeeCode", label: "Employee ID", type: "text", required: yes, list: yes, aliases: ["Employee_ID"], section: "Personal details" },
      { name: "salutation", label: "Salutation", type: "select", options: ["Mr", "Ms", "Mrs"] },
      { name: "name", label: "Name", type: "text", required: yes, list: yes, aliases: ["Employee_Name"] },
      { name: "fatherSpouseName", label: "Father / spouse name", type: "text", aliases: ["Father_Spouse_Name"] },
      { name: "identificationMarks", label: "Identification marks", type: "text", aliases: ["Identification_Marks"], help: "Printed on the service certificate" },
      { name: "departmentId", label: "Department", type: "ref", ref: "departments" },
      { name: "gender", label: "Gender", type: "select", options: ["Male", "Female", "Other"], list: yes },
      { name: "dateOfBirth", label: "Date of birth", type: "date", aliases: ["Date_of_Birth"] },
      { name: "contactNo", label: "Mobile", type: "text", aliases: ["Contact_No"] },
      { name: "email", label: "Email", type: "email" },
      { name: "status", label: "Status", type: "select", options: ["Active", "Exited"], default: "Active", list: yes, aliases: ["Employment_Status"] },
      { name: "permanentDistrict", label: "Permanent district", type: "text", section: "Address", aliases: ["Permanent_District"] },
      { name: "permanentAddress", label: "Permanent address", type: "textarea", aliases: ["Permanent_Address"] },
      { name: "localAddress", label: "Local address", type: "textarea", aliases: ["Local_Address"] },
      { name: "aadhaar", label: "Aadhaar", type: "text", section: "KYC and statutory", aliases: ["Aadhaar_Number"] },
      { name: "pan", label: "PAN", type: "text", aliases: ["PAN_No"] },
      { name: "uan", label: "PF UAN", type: "text", list: yes, aliases: ["PF_UAN"] },
      { name: "esiNo", label: "ESI IP number", type: "text", list: yes, aliases: ["ESI_No"] },
      { name: "isDisabled", label: "Person with disability (ESI ceiling Rs 25,000)", type: "checkbox", aliases: ["Is_Disabled"] },
      { name: "bankName", label: "Bank", type: "text", section: "Bank", aliases: ["Bank_Name"] },
      { name: "accountNumber", label: "Account number", type: "text", aliases: ["Account_Number"] },
      { name: "ifsc", label: "IFSC", type: "text", aliases: ["IFSC_Code"] },
      { name: "taxRegime", label: "TDS regime", type: "select", options: ["New", "Old"], default: "New", section: "TDS", aliases: ["Tax_Regime"] },
      { name: "declared80C", label: "Declared 80C (old regime)", type: "money", aliases: ["Declared_80C"] },
      { name: "otherDeclarations", label: "Other deductions declared (old regime)", type: "money", aliases: ["Other_Declarations"] },
    ],
  },
  {
    key: "placements", title: "Placements", singular: "Placement", group: "HR Management", table: s.placements, labelField: "designation",
    help: "Which worker works at which site, on what salary. Pick a salary template to fill rates from the minimum wage.",
    importable: yes, search: ["designation"], orderBy: "id",
    fields: [
      { name: "employeeId", label: "Employee", type: "ref", ref: "employees", required: yes, list: yes, aliases: ["Employee"], section: "Assignment" },
      { name: "siteId", label: "Site", type: "ref", ref: "sites", required: yes, list: yes, aliases: ["Site"] },
      { name: "designation", label: "Designation", type: "text", required: yes, list: yes, suggestRef: "designations" },
      { name: "skill", label: "Skill category", type: "select", options: SKILLS, required: yes, list: yes, aliases: ["Skill_Category"] },
      { name: "dateOfJoining", label: "Date of joining", type: "date", required: yes, list: yes, aliases: ["Date_of_Joining"] },
      { name: "dateOfExit", label: "Date of exit", type: "date", readOnly: yes, aliases: ["Date_of_Exit"] },
      { name: "zone", label: "Minimum wage zone (blank = site zone)", type: "select", options: ZONES, default: "All Zones" },
      { name: "schedule", label: "Schedule of employment (blank = site)", type: "select", optionsRef: "schedules", aliases: ["Schedule_Of_Employment"] },
      { name: "salaryTemplateId", label: "Salary template (fills rates)", type: "ref", ref: "salaryTemplates", aliases: ["Salary_Template"], section: "Salary" },
      { name: "ctcMonthly", label: "CTC per month (with a CTC template)", type: "money", help: "Type the CTC to see the breakup and fill in the pay below.", aliases: ["CTC_Per_Month"] },
      { name: "wageType", label: "Wage type", type: "select", options: ["Monthly", "Daily"], default: "Monthly", required: yes, aliases: ["Wage_Type"] },
      { name: "dailyRate", label: "Daily wage rate", type: "money", aliases: ["Daily_Wage_Rate"] },
      { name: "basic", label: "Basic per month", type: "money", list: yes, aliases: ["Basic_Rate"] },
      { name: "da", label: "DA per month", type: "money", aliases: ["DA_Rate"] },
      { name: "hra", label: "HRA per month", type: "money", aliases: ["HRA_Rate"] },
      { name: "conveyance", label: "Conveyance per month", type: "money", aliases: ["Conveyance_Rate"] },
      { name: "special", label: "Special allowance per month", type: "money", aliases: ["Special_Allowance_Rate"] },
      { name: "minWage", label: "Minimum wage Basic + DA", type: "money", readOnly: yes },
      { name: "minWageCheck", label: "Minimum wage check", type: "text", readOnly: yes, list: yes },
      { name: "status", label: "Status", type: "select", options: ["Active", "Completed"], default: "Active", list: yes, aliases: ["Deployment_Status"] },
    ],
  },
  {
    key: "clients", title: "Clients (principal employers)", singular: "Client", group: "Clients and sites", table: s.clients, labelField: "clientName",
    importable: yes, search: ["clientCode", "clientName"], orderBy: "clientCode",
    fields: [
      { name: "clientCode", label: "Client code", type: "text", required: yes, list: yes, aliases: ["Client_Code"] },
      { name: "clientName", label: "Client name", type: "text", required: yes, list: yes, aliases: ["Client_Name"] },
      { name: "clientAddress", label: "Address", type: "textarea", aliases: ["Client_Address"] },
      { name: "contactPerson", label: "Contact person", type: "text", list: yes, aliases: ["Contact_Person"] },
      { name: "contactNo", label: "Contact number", type: "text", aliases: ["Contact_No"] },
      { name: "email", label: "Email", type: "email" },
      { name: "principalEmployerRegNo", label: "Principal employer registration no", type: "text", aliases: ["Principal_Employer_Reg_No"] },
      { name: "vendorCode", label: "Vendor code", type: "text", list: yes, aliases: ["Vendor_Code", "Contract_Number"] },
      { name: "contractStart", label: "Contract start", type: "date", aliases: ["Contract_Start"] },
      { name: "contractEnd", label: "Contract end", type: "date", list: yes, aliases: ["Contract_End"] },
      { name: "natureOfWork", label: "Nature of work", type: "text", aliases: ["Nature_of_Work"] },
      { name: "status", label: "Status", type: "select", options: ["Active", "Inactive"], default: "Active", list: yes, aliases: ["Client_Status"] },
    ],
  },
  {
    key: "sites", title: "Sites", singular: "Site", group: "Clients and sites", table: s.sites, labelField: "siteName",
    help: "A client location. State, zone and schedule decide minimum wage, PT, LWF and leave rules.",
    importable: yes, search: ["siteCode", "siteName", "location"], orderBy: "siteCode",
    fields: [
      { name: "clientId", label: "Client", type: "ref", ref: "clients", required: yes, list: yes, aliases: ["Client_Ref", "Client"] },
      { name: "siteCode", label: "Site code", type: "text", required: yes, list: yes, aliases: ["Site_Code"] },
      { name: "siteName", label: "Site name", type: "text", required: yes, list: yes, aliases: ["Site_Name"] },
      { name: "location", label: "City / location", type: "text" },
      { name: "stateName", label: "State", type: "select", options: states, required: yes, list: yes, aliases: ["State_Name"] },
      { name: "siteAddress", label: "Address", type: "textarea", aliases: ["Site_Address"] },
      { name: "natureOfWork", label: "Nature of work at site", type: "text", aliases: ["Nature_of_Work_at_Site"] },
      { name: "zone", label: "Minimum wage zone", type: "select", options: ZONES, default: "All Zones" },
      { name: "schedule", label: "Schedule of employment", type: "select", optionsRef: "schedules", addable: true, list: yes, aliases: ["Schedule_Of_Employment"] },
      { name: "wageBasis", label: "Monthly wage basis", type: "select", options: WAGE_BASES, default: "Calendar days of period", aliases: ["Monthly_Wage_Basis"] },
      { name: "weeklyOffDay", label: "Weekly off day", type: "select", options: WEEKDAYS, default: "Sunday", aliases: ["Weekly_Off_Day"] },
      { name: "hasClra", label: "This site has a CLRA licence", type: "checkbox", aliases: ["Has_CLRA"] },
      { name: "siteLicenceNo", showIf: "hasClra", label: "CLRA licence no for this site", type: "text", aliases: ["Site_Licence_No"] },
      { name: "esiSubCode", label: "ESI sub code", type: "text", aliases: ["ESI_Sub_Code"] },
      { name: "ptLocalBody", label: "PT local body", type: "text", aliases: ["PT_Local_Body"] },
      { name: "latitude", label: "Latitude (map)", type: "number" },
      { name: "longitude", label: "Longitude (map)", type: "number" },
      { name: "color", label: "Site colour (banner and cards)", type: "select", options: SITE_COLOR_NAMES, help: "Empty = picked automatically", aliases: ["Site_Colour"] },
      { name: "status", label: "Status", type: "select", options: ["Active", "Pending approval", "Closed"], default: "Active", list: yes, aliases: ["Site_Status"] },
    ],
  },
  {
    key: "minimum-wages", title: "Minimum wages", singular: "Minimum wage row", group: "Wages and pay", table: s.minimumWages, labelField: "skill",
    help: "Monthly minimum wage per state, zone, schedule and skill. Placements are checked against the latest active row.",
    importable: yes, orderBy: "stateName",
    central: true, fields: [
      { name: "stateName", label: "State", type: "select", options: states, required: yes, list: yes, aliases: ["State_Name"] },
      { name: "zone", label: "Zone", type: "select", options: ZONES, default: "All Zones", list: yes },
      { name: "schedule", label: "Schedule of employment", type: "select", optionsRef: "schedules", addable: true, required: yes, list: yes, aliases: ["Schedule_Of_Employment"] },
      { name: "skill", label: "Skill category", type: "select", options: SKILLS, required: yes, list: yes, aliases: ["Skill_Category"] },
      { name: "basicPerMonth", label: "Basic per month", type: "money", list: yes, aliases: ["Basic_Per_Month"] },
      { name: "vdaPerMonth", label: "VDA / DA per month", type: "money", list: yes, aliases: ["VDA_Per_Month"] },
      { name: "effectiveFrom", label: "Effective from", type: "date", required: yes, list: yes, aliases: ["Effective_From"] },
      { name: "effectiveTo", label: "Effective to (blank = still valid)", type: "date", aliases: ["Effective_To"] },
      { name: "sourceNote", label: "Notification / source", type: "text", aliases: ["Source_Note"] },
      { name: "active", label: "Active", type: "checkbox", default: true, aliases: ["Is_Active"] },
      ...CENTRAL_FIELDS,
    ],
  },
  {
    key: "pay-components", title: "Pay components", singular: "Pay component", group: "Wages and pay", table: s.payComponents, labelField: "name",
    help: "Earnings and deductions you can add to any salary. Switch off the ones you do not use: they disappear from templates and payroll.",
    importable: yes, orderBy: "sortOrder",
    fields: [
      { name: "code", label: "Code", type: "text", required: yes, list: yes, aliases: ["Component_Code"] },
      { name: "name", label: "Name", type: "text", required: yes, list: yes, aliases: ["Component_Name"] },
      { name: "type", label: "Type", type: "select", options: ["Earning", "Deduction"], default: "Earning", required: yes, list: yes, aliases: ["Component_Type"] },
      { name: "calculation", label: "Calculation", type: "select", options: ["Fixed per month", "Percent of Basic", "Percent of Basic + DA", "Monthly input"], default: "Fixed per month", required: yes, list: yes },
      { name: "defaultValue", label: "Default value (Rs or %)", type: "money", aliases: ["Default_Value"] },
      { name: "prorate", label: "Reduce for unpaid days", type: "checkbox", default: true, aliases: ["Prorate_By_Paid_Days"] },
      { name: "inPf", label: "Counts for PF wages (months before September 2026)", type: "checkbox", aliases: ["In_PF_Wages"] },
      { name: "excludePf", label: "Never counts for PF (HRA, bonus, incentive, reimbursement)", type: "checkbox", aliases: ["Exclude_From_PF"] },
      { name: "inEsi", label: "Counts for ESI wages", type: "checkbox", default: true, list: yes, aliases: ["In_ESI_Wages"] },
      { name: "inBonus", label: "Counts for bonus wages", type: "checkbox", aliases: ["In_Bonus_Wages"] },
      { name: "taxable", label: "Taxable for TDS", type: "checkbox", default: true, list: yes },
      { name: "sortOrder", label: "Order on wage slip", type: "number", aliases: ["Sort_Order"] },
      { name: "active", label: "In use", type: "checkbox", default: true, list: yes, aliases: ["Is_Active"] },
    ],
  },
  {
    key: "salary-templates", title: "Salary templates", singular: "Salary template", group: "Wages and pay", table: s.salaryTemplates, labelField: "name",
    help: "Salary structure per designation. Start from the CTC and switch on the components you need, or let Basic + DA follow the minimum wage.",
    importable: yes, orderBy: "name",
    fields: [
      { name: "name", label: "Template name", type: "text", required: yes, list: yes, aliases: ["Template_Name"] },
      { name: "designation", label: "Designation", type: "text", list: yes },
      { name: "stateName", label: "State", type: "select", options: states, required: yes, list: yes, aliases: ["State_Name"] },
      { name: "zone", label: "Zone", type: "select", options: ZONES, default: "All Zones" },
      { name: "schedule", label: "Schedule of employment", type: "select", optionsRef: "schedules", addable: true, required: yes, aliases: ["Schedule_Of_Employment"] },
      { name: "skill", label: "Skill category", type: "select", options: SKILLS, required: yes, list: yes, aliases: ["Skill_Category"] },
      { name: "basicDaRule", label: "Basic + DA", type: "select", options: ["Equal to minimum wage", "Minimum wage plus fixed top-up", "Fixed amount"], default: "Equal to minimum wage", list: yes, aliases: ["Basic_DA_Rule"] },
      { name: "topUpAmount", label: "Top-up or fixed Basic + DA amount", type: "money", aliases: ["Top_Up_Amount"] },
      { name: "daSharePct", label: "Share of Basic + DA shown as DA (%)", type: "number", aliases: ["DA_Share_Pct"] },
      { name: "hraPct", label: "HRA (% of Basic + DA)", type: "number", aliases: ["HRA_Pct"] },
      { name: "conveyance", label: "Conveyance per month", type: "money" },
      { name: "specialAllowance", label: "Special allowance per month", type: "money", aliases: ["Special_Allowance"] },
      { name: "active", label: "In use", type: "checkbox", default: true, list: yes, aliases: ["Is_Active"] },
    ],
  },
  {
    key: "template-components", title: "Template component lines", singular: "Template line", group: "Wages and pay", table: s.templateComponents, labelField: "id",
    importable: yes, orderBy: "templateId",
    fields: [
      { name: "templateId", label: "Salary template", type: "ref", ref: "salaryTemplates", required: yes, list: yes, aliases: ["Salary_Template"] },
      { name: "componentId", label: "Pay component", type: "ref", ref: "payComponents", required: yes, list: yes, aliases: ["Pay_Component"] },
      { name: "value", label: "Value (Rs or %, blank = component default)", type: "money", list: yes, aliases: ["Comp_Value"] },
    ],
  },
  {
    key: "holidays", title: "Holiday calendar", singular: "Holiday", group: "Wages and pay", table: s.holidays, labelField: "name",
    importable: yes, orderBy: "holidayDate",
    central: true, fields: [
      { name: "stateName", label: "State", type: "select", options: ["All States", ...states], required: yes, list: yes, aliases: ["State_Name"] },
      { name: "holidayDate", label: "Date", type: "date", required: yes, list: yes, aliases: ["Holiday_Date"] },
      { name: "name", label: "Holiday", type: "text", required: yes, list: yes, aliases: ["Holiday_Name"] },
      { name: "type", label: "Type", type: "select", options: ["National", "Festival", "Optional"], default: "Festival", list: yes, aliases: ["Holiday_Type"] },
      ...CENTRAL_FIELDS,
    ],
  },
  {
    key: "leave-policies", title: "Leave policies", singular: "Leave policy", group: "Statutory rules", table: s.leavePolicies, labelField: "leaveType",
    importable: yes, orderBy: "stateName",
    central: true, fields: [
      { name: "stateName", label: "State", type: "select", options: states, required: yes, list: yes, aliases: ["State_Name"] },
      { name: "leaveType", label: "Leave type", type: "select", optionsRef: "leaveTypes", options: ["CL", "SL", "EL"], required: yes, list: yes, aliases: ["Leave_Type"] },
      { name: "daysPerYear", label: "Days per year", type: "number", list: yes, aliases: ["Days_Per_Year"] },
      { name: "accrual", label: "Accrual", type: "select", options: ["Monthly", "Yearly on 1 January", "1 day per 20 days worked"], default: "Monthly", list: yes },
      { name: "maxCarryForward", label: "Maximum carry forward (days)", type: "number", aliases: ["Max_Carry_Forward"] },
      { name: "encashable", label: "Encashable at exit", type: "checkbox" },
      { name: "actReference", label: "Act / rule reference", type: "text", aliases: ["Act_Reference"] },
      { name: "active", label: "Active", type: "checkbox", default: true, aliases: ["Is_Active"] },
      ...CENTRAL_FIELDS,
    ],
  },
  {
    key: "leave-balances", title: "Leave balances", singular: "Leave balance", group: "HR Management", table: s.leaveBalances, labelField: "leaveType",
    help: "Updated automatically when attendance is uploaded. Enter opening balances here.", importable: yes, orderBy: "employeeId",
    fields: [
      { name: "employeeId", label: "Employee", type: "ref", ref: "employees", required: yes, list: yes, aliases: ["Employee"] },
      { name: "year", label: "Year", type: "number", required: yes, list: yes },
      { name: "leaveType", label: "Leave type", type: "select", optionsRef: "leaveTypes", options: ["CL", "SL", "EL"], required: yes, list: yes },
      { name: "opening", label: "Opening", type: "number", list: yes },
      { name: "accrued", label: "Accrued", type: "number", list: yes, readOnly: yes },
      { name: "taken", label: "Taken", type: "number", list: yes, readOnly: yes },
      { name: "encashed", label: "Encashed", type: "number" },
      { name: "closing", label: "Closing", type: "number", list: yes, readOnly: yes },
    ],
  },
  {
    key: "departments", title: "Departments", singular: "Department", group: "HR Management", table: s.departments, labelField: "name",
    importable: yes, orderBy: "name", help: "Departments are assigned to employees at onboarding.",
    fields: [
      { name: "name", label: "Department", type: "text", required: yes, list: yes },
      { name: "code", label: "Short code", type: "text", list: yes },
      { name: "active", label: "In use", type: "checkbox", default: true, list: yes },
    ],
  },
  {
    key: "schedules", title: "Schedules of employment", singular: "Schedule of employment", group: "Wages and pay", table: s.schedules, labelField: "name",
    importable: yes, orderBy: "name", help: "The scheduled employments you work in (security, housekeeping…). Sites, minimum wages and salary templates pick from this list.",
    fields: [
      { name: "name", label: "Schedule of employment", type: "text", required: yes, list: yes },
      { name: "active", label: "In use", type: "checkbox", default: true, list: yes },
    ],
  },
  {
    key: "designations", title: "Designations", singular: "Designation", group: "HR Management", table: s.designations, labelField: "name",
    importable: yes, orderBy: "name", help: "Designations are suggested when you add a candidate or a placement.",
    fields: [
      { name: "name", label: "Designation", type: "text", required: yes, list: yes },
      { name: "active", label: "In use", type: "checkbox", default: true, list: yes },
    ],
  },
  {
    key: "hr-templates", title: "Letter templates", singular: "Letter template", group: "HR Management", table: s.hrTemplates, labelField: "name", orderBy: "name",
    help: "Offer letter, NDA, appointment letter and any letter you add. Write the text; {{employee_name}}, {{position}}, {{site}}, {{joining_date}}, {{monthly_pay}}, {{pay_table}}, {{company_name}} and the others are filled in when the letter is printed for a candidate or employee.",
    fields: [
      { name: "name", label: "Template name", type: "text", required: yes, list: yes },
      { name: "kind", label: "Kind", type: "select", options: ["offer", "nda", "appointment", "policy", "experience", "other"], required: yes, list: yes },
      { name: "title", label: "Heading printed on the letter", type: "text" },
      { name: "body", label: "Text (use {{placeholders}})", type: "textarea", required: yes, rows: 18, help: `You can use: ${PLACEHOLDERS.map((p) => `{{${p.key}}}`).join(", ")}.` },
      { name: "active", label: "In use", type: "checkbox", default: true, list: yes },
    ],
  },
  {
    key: "leave-types", title: "Leave types", singular: "Leave type", group: "HR Management", table: s.leaveTypes, labelField: "code",
    orderBy: "code", help: "Every leave type the company uses: CL, SL, EL, maternity, paternity and any other. The code (up to 4 letters) is used in attendance and balances.",
    fields: [
      { name: "code", label: "Code (up to 4 letters)", type: "text", required: yes, list: yes },
      { name: "name", label: "Leave type", type: "text", required: yes, list: yes },
      { name: "paid", label: "Paid leave", type: "checkbox", default: true, list: yes },
      { name: "daysPerYear", label: "Days per year (if fixed)", type: "number", list: yes },
      { name: "forGender", label: "For", type: "select", options: ["All", "Female", "Male"], default: "All", list: yes },
      { name: "active", label: "In use", type: "checkbox", default: true, list: yes },
    ],
  },
  {
    key: "pt-slabs", title: "Professional tax slabs", singular: "PT slab", group: "Statutory rules", table: s.ptSlabs, labelField: "stateName",
    help: "Half-yearly states (TN, Kerala) test six months' salary and deduct in the months listed.", importable: yes, orderBy: "stateName",
    central: true, fields: [
      { name: "stateName", label: "State", type: "select", options: states, required: yes, list: yes },
      { name: "localBody", label: "Local body", type: "text" },
      { name: "basis", label: "Basis", type: "select", options: ["Monthly", "Half-yearly"], default: "Monthly", list: yes },
      { name: "fromAmount", label: "Salary from", type: "money", list: yes },
      { name: "toAmount", label: "Salary to (0 = no limit)", type: "money", list: yes },
      { name: "amount", label: "PT amount", type: "money", list: yes },
      { name: "febAmount", label: "February amount (if different)", type: "money" },
      { name: "deductionMonths", label: "Deduction months (1-12, comma separated)", type: "text", list: yes },
      { name: "effectiveFrom", label: "Effective from", type: "date", default: "2024-04-01" },
      { name: "active", label: "Active", type: "checkbox", default: true },
      ...CENTRAL_FIELDS,
    ],
  },
  {
    key: "statutory", title: "PF, ESI and LWF rules", singular: "Statutory rule", group: "Statutory rules", table: s.statutoryConfigs, labelField: "stateName",
    help: "One row per state and start date. Payroll uses the latest row that started on or before the month end.", orderBy: "stateName",
    central: true, fields: [
      { name: "stateName", label: "State", type: "select", options: states, required: yes, list: yes },
      { name: "effectiveFrom", label: "Effective from", type: "date", required: yes, list: yes },
      { name: "regimeVersion", label: "Regime / version", type: "text", list: yes },
      { name: "epfWageBasis", label: "PF is worked out on", type: "select", options: PF_BASES, default: PF_BASES[0], list: yes, section: "EPF", help: "All except HRA: when Basic + DA is below the ceiling, the other monthly components except HRA are added, up to the ceiling. Overtime and bonus never count." },
      { name: "epfEmployeePct", label: "EPF employee %", type: "number" },
      { name: "epfEmployerPct", label: "EPF employer %", type: "number" },
      { name: "epfWageCeiling", label: "EPF wage ceiling", type: "money", list: yes },
      { name: "epfCeilingApplies", label: "Apply EPF ceiling", type: "checkbox", default: true },
      { name: "esiEmployeePct", label: "ESI employee %", type: "number", section: "ESI" },
      { name: "esiEmployerPct", label: "ESI employer %", type: "number" },
      { name: "esiWageCeiling", label: "ESI wage ceiling", type: "money", list: yes },
      { name: "esiDisabilityCeiling", label: "ESI ceiling for disabled workers", type: "money" },
      { name: "esiExemptDailyWage", label: "No employee ESI at average daily wage up to", type: "money" },
      { name: "lwfEmployee", label: "LWF employee", type: "money", section: "LWF and limits", list: yes },
      { name: "lwfEmployer", label: "LWF employer", type: "money", list: yes },
      { name: "lwfMonths", label: "LWF months (1-12, comma separated)", type: "text", list: yes },
      { name: "maxDeductionPct", label: "Maximum total deductions (% of gross)", type: "number" },
      { name: "otRateMultiplier", label: "Overtime rate (x ordinary rate)", type: "number" },
      { name: "bonusMinPct", label: "Bonus minimum %", type: "number", default: 8.33, section: "Payment of Bonus Act" },
      { name: "bonusMaxPct", label: "Bonus maximum %", type: "number", default: 20 },
      { name: "bonusCalcCeiling", label: "Bonus calculation floor (Rs 7,000; the minimum wage is used when higher)", type: "money", default: 7000 },
      { name: "bonusEligibilityLimit", label: "Bonus eligibility: salary up to", type: "money", default: 21000 },
      { name: "sourceNote", label: "Source note", type: "text", section: "Source" },
      { name: "active", label: "Active", type: "checkbox", default: true },
      ...CENTRAL_FIELDS,
    ],
  },
  {
    key: "tds-settings", title: "TDS settings", singular: "TDS setting", group: "Statutory rules", table: s.taxConfigs, labelField: "financialYear", orderBy: "financialYear",
    help: "TDS is a monthly projection: (monthly salary x 12 - standard deduction) on the slabs, rebate, cess, divided by 12.",
    central: true, fields: [
      { name: "financialYear", label: "Financial year", type: "text", required: yes, list: yes },
      { name: "stdDeductionNew", label: "Standard deduction, new regime", type: "money", list: yes },
      { name: "stdDeductionOld", label: "Standard deduction, old regime", type: "money", list: yes },
      { name: "rebateLimitNew", label: "Rebate income limit, new regime", type: "money" },
      { name: "rebateMaxNew", label: "Maximum rebate, new regime", type: "money" },
      { name: "rebateLimitOld", label: "Rebate income limit, old regime", type: "money" },
      { name: "rebateMaxOld", label: "Maximum rebate, old regime", type: "money" },
      { name: "max80C", label: "Section 80C limit", type: "money" },
      { name: "cessPct", label: "Cess %", type: "number", list: yes },
      { name: "active", label: "Active", type: "checkbox", default: true, list: yes },
      ...CENTRAL_FIELDS,
    ],
  },
  {
    key: "tds-slabs", title: "TDS slabs", singular: "TDS slab", group: "Statutory rules", table: s.taxSlabs, labelField: "regime", orderBy: "fromAmount", importable: yes,
    central: true, fields: [
      { name: "regime", label: "Regime", type: "select", options: ["New", "Old"], required: yes, list: yes },
      { name: "financialYear", label: "Financial year", type: "text", required: yes, list: yes, default: "2026-27" },
      { name: "fromAmount", label: "From (exclusive)", type: "money", list: yes },
      { name: "toAmount", label: "To (0 = no limit)", type: "money", list: yes },
      { name: "ratePct", label: "Rate %", type: "number", list: yes },
      { name: "active", label: "Active", type: "checkbox", default: true },
      ...CENTRAL_FIELDS,
    ],
  },
  {
    key: "form-numbers", title: "Form numbers per state", singular: "Form number", group: "Statutory rules", table: s.formNumbers, labelField: "formNo",
    help: "The form number and rule printed on each register and return, per state (\"Central\" is used when a state has no row).",
    importable: yes, orderBy: "docKey", central: true, search: ["docKey", "formNo", "title"],
    fields: [
      { name: "docKey", label: "Document", type: "select", options: DOC_KEYS, required: yes, list: yes },
      { name: "stateName", label: "State", type: "select", options: ["Central", ...states], required: yes, list: yes },
      { name: "formNo", label: "Form number", type: "text", required: yes, list: yes },
      { name: "title", label: "Title", type: "text", required: yes, list: yes },
      { name: "actName", label: "Act", type: "text" },
      { name: "ruleRef", label: "Rule reference", type: "text" },
      { name: "active", label: "Active", type: "checkbox", default: true },
      ...CENTRAL_FIELDS,
    ],
  },
  {
    key: "bank-layouts", title: "Bank file layouts", singular: "Bank layout", group: "Settings", table: s.bankLayouts, labelField: "bankName", orderBy: "bankName",
    help: "Columns use tokens: EMPID, NAME, ACCOUNT, IFSC, AMOUNT, NARRATION, DEBIT_ACCOUNT, PAYDATE, MODE.",
    fields: [
      { name: "bankName", label: "Bank name", type: "text", required: yes, list: yes },
      { name: "layoutCode", label: "Layout code", type: "text", required: yes, list: yes },
      { name: "headerRow", label: "Header row (column titles, comma separated)", type: "text" },
      { name: "columnOrder", label: "Columns (tokens, comma separated)", type: "text", required: yes, list: yes },
      { name: "delimiter", label: "Delimiter", type: "select", options: ["Comma", "Pipe", "Semicolon"], default: "Comma" },
      { name: "debitAccount", label: "Our debit account number", type: "text" },
      { name: "paymentMode", label: "Payment mode text (for example NEFT)", type: "text" },
      { name: "isDefault", label: "Default layout", type: "checkbox", list: yes },
    ],
  },
  {
    key: "monthly-inputs", title: "Monthly inputs", singular: "Monthly input", group: "Monthly", table: s.monthlyInputs, labelField: "id",
    help: "One-off amounts for a month: arrears, bonus, incentive, canteen and so on. Included when payroll runs.", importable: yes, orderBy: "id",
    fields: [
      { name: "periodId", label: "Month (site)", type: "ref", ref: "periods", required: yes, list: yes },
      { name: "placementId", label: "Worker", type: "ref", ref: "placements", required: yes, list: yes },
      { name: "componentId", label: "Pay component", type: "ref", ref: "payComponents", required: yes, list: yes },
      { name: "amount", label: "Amount", type: "money", required: yes, list: yes },
      { name: "remarks", label: "Remarks", type: "text", list: yes },
    ],
  },
  {
    key: "advances", title: "Advances, loans and fines", singular: "Advance or fine", group: "Monthly", table: s.advances, labelField: "kind",
    help: "Recovered in monthly instalments when payroll runs, within the 50% deduction limit. Fines are limited to 3% of wages.", orderBy: "entryDate",
    fields: [
      { name: "placementId", label: "Worker", type: "ref", ref: "placements", required: yes, list: yes },
      { name: "kind", label: "Type", type: "select", options: ["Salary Advance", "Loan", "Fine", "Damage"], default: "Salary Advance", required: yes, list: yes },
      { name: "entryDate", label: "Date", type: "date", required: yes, list: yes },
      { name: "reason", label: "Reason / particulars", type: "text" },
      { name: "totalAmount", label: "Total amount", type: "money", required: yes, list: yes },
      { name: "installment", label: "Monthly instalment", type: "money", list: yes },
      { name: "balance", label: "Balance to recover", type: "money", readOnly: yes, list: yes },
      { name: "showCauseGiven", label: "Show cause given (fines and damages)", type: "checkbox" },
      { name: "showCauseDate", label: "Date of show cause notice", type: "date", showIf: "showCauseGiven" },
      { name: "status", label: "Status", type: "select", options: ["Active", "Closed"], default: "Active", list: yes },
    ],
  },
  {
    key: "accidents", title: "Accident reports", singular: "Accident report", group: "HR Management", table: s.accidentReports, labelField: "accidentDate", orderBy: "accidentDate",
    fields: [
      { name: "placementId", label: "Worker", type: "ref", ref: "placements", required: yes, list: yes },
      { name: "accidentDate", label: "Date", type: "date", required: yes, list: yes },
      { name: "accidentTime", label: "Time", type: "text" },
      { name: "place", label: "Place", type: "text", list: yes },
      { name: "activity", label: "What the worker was doing", type: "text" },
      { name: "cause", label: "Cause", type: "textarea" },
      { name: "injury", label: "Nature of injury", type: "text", list: yes },
      { name: "witnesses", label: "Two witnesses (name, address, occupation)", type: "text" },
      { name: "shiftDepartment", label: "Shift and department", type: "text" },
      { name: "reportedToEsicOn", label: "Reported to ESIC on", type: "date" },
      { name: "noticeDate", label: "Date of notice (empty = day of the accident)", type: "date", section: "Notice (Form 11)" },
      { name: "noticeTime", label: "Time of notice", type: "text" },
      { name: "noticeBy", label: "Notice given by (name, occupation, address)", type: "text" },
      { name: "enteredBy", label: "Entry made by (name and designation)", type: "text" },
      { name: "remarks", label: "Remarks", type: "textarea" },
    ],
  },
];

RESOURCES.push({
  key: "maternity", title: "Maternity benefit", singular: "Maternity entry", group: "HR Management", table: s.maternityRecords, labelField: "eventType", orderBy: "leaveFrom",
  help: "Notice, proofs, leave and payments under the Maternity Benefit Act. Payroll follows it: nothing from the company when ESI pays, the salary when ESI does not cover her. Printed on Form A.",
  fields: [
    { name: "placementId", label: "Worker", type: "ref", ref: "placements", required: yes, list: yes },
    { name: "noticeDate", label: "Date of notice (section 6)", type: "date" },
    { name: "proofOfPregnancyDate", label: "Proof of pregnancy produced on", type: "date" },
    { name: "leaveFrom", label: "Leave from", type: "date", required: yes, list: yes },
    { name: "leaveTo", label: "Leave to", type: "date", list: yes, help: "Empty = the full leave: 26 weeks, 12 weeks with two or more children, 6 weeks after a miscarriage" },
    { name: "twoChildren", label: "Already has two or more children", type: "checkbox" },
    { name: "paidBy", label: "Benefit paid by", type: "select", options: ["Automatic", "ESI", "Company"], default: "Automatic", help: "Automatic: ESI when she is covered by ESI (the company pays nothing), else the company pays her salary" },
    { name: "eventType", label: "Event", type: "select", options: ["Delivery", "Miscarriage", "Medical termination", "Tubectomy", "Illness", "Death"], default: "Delivery", list: yes },
    { name: "eventDate", label: "Date of event (birth of child etc.)", type: "date", list: yes },
    { name: "proofOfEventDate", label: "Proof of event produced on", type: "date" },
    { name: "advancePaidOn", label: "Advance paid on", type: "date", section: "Payments" },
    { name: "advanceAmount", label: "Advance amount", type: "money", list: yes },
    { name: "balancePaidOn", label: "Balance paid on", type: "date" },
    { name: "balanceAmount", label: "Balance amount", type: "money", list: yes },
    { name: "medicalBonusPaidOn", label: "Medical bonus paid on", type: "date" },
    { name: "medicalBonusAmount", label: "Medical bonus amount", type: "money" },
    { name: "illnessProofDate", label: "Proof of illness produced on (section 10)", type: "date", section: "Other entries of Form A" },
    { name: "leave9PaidOn", label: "Leave wages paid on (section 9)", type: "date" },
    { name: "leave9Amount", label: "Leave wages amount (section 9)", type: "money" },
    { name: "leave10PaidOn", label: "Leave wages paid on (section 10)", type: "date" },
    { name: "leave10Amount", label: "Leave wages amount (section 10)", type: "money" },
    { name: "leave10Period", label: "Period of leave (section 10)", type: "text" },
    { name: "deathDetails", label: "If she died: date, and who was paid", type: "text" },
    { name: "childPayee", label: "If the child survives: who was paid", type: "text" },
    { name: "nominee", label: "Nominee", type: "text" },
    { name: "dischargeDate", label: "Date of discharge / dismissal (if any)", type: "date" },
    { name: "remarks", label: "Remarks", type: "textarea" },
  ],
});

export function getResource(key: string) {
  return RESOURCES.find((r) => r.key === key);
}

export { MONTHS };
