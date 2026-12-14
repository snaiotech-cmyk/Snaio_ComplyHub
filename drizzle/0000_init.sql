CREATE TABLE "accident_reports" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"placement_id" integer NOT NULL,
	"accident_date" date NOT NULL,
	"accident_time" text,
	"place" text,
	"activity" text,
	"cause" text,
	"injury" text,
	"witnesses" text,
	"reported_to_esic_on" date,
	"remarks" text
);
--> statement-breakpoint
CREATE TABLE "advance_recoveries" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"advance_id" integer NOT NULL,
	"period_id" integer NOT NULL,
	"amount" numeric(14, 2) DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "advances" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"placement_id" integer NOT NULL,
	"kind" text DEFAULT 'Salary Advance' NOT NULL,
	"entry_date" date NOT NULL,
	"reason" text,
	"total_amount" numeric(14, 2) DEFAULT 0 NOT NULL,
	"installment" numeric(14, 2) DEFAULT 0 NOT NULL,
	"balance" numeric(14, 2) DEFAULT 0 NOT NULL,
	"show_cause_given" boolean DEFAULT false NOT NULL,
	"status" varchar(20) DEFAULT 'Active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attendance" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"period_id" integer NOT NULL,
	"placement_id" integer NOT NULL,
	"worked" numeric(10, 2) DEFAULT 0 NOT NULL,
	"weekly_offs" numeric(10, 2) DEFAULT 0 NOT NULL,
	"holidays" numeric(10, 2) DEFAULT 0 NOT NULL,
	"cl" numeric(10, 2) DEFAULT 0 NOT NULL,
	"sl" numeric(10, 2) DEFAULT 0 NOT NULL,
	"el" numeric(10, 2) DEFAULT 0 NOT NULL,
	"paid_leave" numeric(10, 2) DEFAULT 0 NOT NULL,
	"lop" numeric(10, 2) DEFAULT 0 NOT NULL,
	"paid_days" numeric(10, 2) DEFAULT 0 NOT NULL,
	"ot_hours" numeric(10, 2) DEFAULT 0 NOT NULL,
	"muster_codes" text,
	"remarks" text,
	"upload_id" integer
);
--> statement-breakpoint
CREATE TABLE "attendance_uploads" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"file_name" text NOT NULL,
	"year" integer,
	"month" integer,
	"format" text,
	"rows_ok" integer DEFAULT 0 NOT NULL,
	"rows_failed" integer DEFAULT 0 NOT NULL,
	"errors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"uploaded_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer,
	"user_id" integer,
	"action" text NOT NULL,
	"entity" text,
	"entity_id" integer,
	"detail" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bank_layouts" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"bank_name" text NOT NULL,
	"layout_code" text NOT NULL,
	"header_row" text,
	"column_order" text NOT NULL,
	"delimiter" text DEFAULT 'Comma' NOT NULL,
	"debit_account" text,
	"payment_mode" text,
	"is_default" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bug_reports" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer,
	"reported_by" integer,
	"screen" text NOT NULL,
	"steps" text NOT NULL,
	"expected" text,
	"actual" text NOT NULL,
	"severity" varchar(10) DEFAULT 'Medium' NOT NULL,
	"status" varchar(20) DEFAULT 'Open' NOT NULL,
	"test_case_id" text,
	"screenshot_link" text,
	"fixed_in_build" text,
	"developer_notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "checklist_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"period_id" integer NOT NULL,
	"doc_code" text NOT NULL,
	"status" varchar(20) DEFAULT 'Pending' NOT NULL,
	"completed_on" date,
	"remarks" text
);
--> statement-breakpoint
CREATE TABLE "clients" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"client_code" text NOT NULL,
	"client_name" text NOT NULL,
	"client_address" text,
	"contact_person" text,
	"contact_no" text,
	"email" text,
	"principal_employer_reg_no" text,
	"contract_number" text,
	"contract_start" date,
	"contract_end" date,
	"nature_of_work" text,
	"status" varchar(20) DEFAULT 'Active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "company_profile" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"company_name" text NOT NULL,
	"company_address" text,
	"authorised_signatory" text,
	"signatory_designation" text,
	"contact_no" text,
	"email" text,
	"hr_email" text,
	"pan_no" text,
	"gstin" text,
	"pf_code" text,
	"esi_code" text,
	"tan_no" text,
	"contractor_licence_no" text,
	"licence_valid_till" date,
	"pt_registration" text,
	"lwf_registration" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "company_profile_tenant_id_unique" UNIQUE("tenant_id")
);
--> statement-breakpoint
CREATE TABLE "employees" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"employee_code" text NOT NULL,
	"salutation" text,
	"name" text NOT NULL,
	"father_spouse_name" text,
	"gender" text,
	"date_of_birth" date,
	"contact_no" text,
	"email" text,
	"status" varchar(20) DEFAULT 'Active' NOT NULL,
	"permanent_district" text,
	"permanent_address" text,
	"local_address" text,
	"aadhaar" text,
	"pan" text,
	"uan" text,
	"esi_no" text,
	"is_disabled" boolean DEFAULT false NOT NULL,
	"bank_name" text,
	"account_number" text,
	"ifsc" text,
	"tax_regime" varchar(5) DEFAULT 'New' NOT NULL,
	"declared_80c" numeric(14, 2) DEFAULT 0 NOT NULL,
	"other_declarations" numeric(14, 2) DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "exits" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"placement_id" integer NOT NULL,
	"exit_date" date NOT NULL,
	"exit_reason" text NOT NULL,
	"notice_days_short" numeric(10, 2) DEFAULT 0 NOT NULL,
	"monthly_basic_da" numeric(14, 2) DEFAULT 0 NOT NULL,
	"service_years" numeric(10, 2) DEFAULT 0 NOT NULL,
	"full_years" integer DEFAULT 0 NOT NULL,
	"el_balance" numeric(10, 2) DEFAULT 0 NOT NULL,
	"leave_encashment" numeric(14, 2) DEFAULT 0 NOT NULL,
	"gratuity" numeric(14, 2) DEFAULT 0 NOT NULL,
	"bonus_due" numeric(14, 2) DEFAULT 0 NOT NULL,
	"pending_advance" numeric(14, 2) DEFAULT 0 NOT NULL,
	"notice_recovery" numeric(14, 2) DEFAULT 0 NOT NULL,
	"net_settlement" numeric(14, 2) DEFAULT 0 NOT NULL,
	"status" varchar(20) DEFAULT 'Calculated' NOT NULL,
	"remarks" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "holidays" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"state_name" text NOT NULL,
	"holiday_date" date NOT NULL,
	"name" text NOT NULL,
	"type" text DEFAULT 'Festival' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leave_balances" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"employee_id" integer NOT NULL,
	"year" integer NOT NULL,
	"leave_type" varchar(4) NOT NULL,
	"opening" numeric(10, 2) DEFAULT 0 NOT NULL,
	"accrued" numeric(10, 2) DEFAULT 0 NOT NULL,
	"taken" numeric(10, 2) DEFAULT 0 NOT NULL,
	"encashed" numeric(10, 2) DEFAULT 0 NOT NULL,
	"closing" numeric(10, 2) DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "leave_policies" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"state_name" text NOT NULL,
	"leave_type" varchar(4) NOT NULL,
	"days_per_year" numeric(10, 2) DEFAULT 0 NOT NULL,
	"accrual" text DEFAULT 'Monthly' NOT NULL,
	"max_carry_forward" numeric(10, 2) DEFAULT 0 NOT NULL,
	"encashable" boolean DEFAULT false NOT NULL,
	"act_reference" text,
	"verified" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "minimum_wages" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"state_name" text NOT NULL,
	"zone" text DEFAULT 'All Zones' NOT NULL,
	"schedule" text NOT NULL,
	"skill" text NOT NULL,
	"basic_per_month" numeric(14, 2) DEFAULT 0 NOT NULL,
	"vda_per_month" numeric(14, 2) DEFAULT 0 NOT NULL,
	"effective_from" date NOT NULL,
	"effective_to" date,
	"source_note" text,
	"verified" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "monthly_inputs" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"period_id" integer NOT NULL,
	"placement_id" integer NOT NULL,
	"component_id" integer NOT NULL,
	"amount" numeric(14, 2) DEFAULT 0 NOT NULL,
	"remarks" text
);
--> statement-breakpoint
CREATE TABLE "pay_components" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"type" varchar(10) DEFAULT 'Earning' NOT NULL,
	"calculation" text DEFAULT 'Fixed per month' NOT NULL,
	"default_value" numeric(14, 2) DEFAULT 0 NOT NULL,
	"prorate" boolean DEFAULT true NOT NULL,
	"in_pf" boolean DEFAULT false NOT NULL,
	"in_esi" boolean DEFAULT true NOT NULL,
	"in_bonus" boolean DEFAULT false NOT NULL,
	"taxable" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "payroll_records" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"period_id" integer NOT NULL,
	"placement_id" integer NOT NULL,
	"employee_id" integer NOT NULL,
	"paid_days" numeric(10, 2) DEFAULT 0 NOT NULL,
	"ot_hours" numeric(10, 2) DEFAULT 0 NOT NULL,
	"contract_gross" numeric(14, 2) DEFAULT 0 NOT NULL,
	"basic" numeric(14, 2) DEFAULT 0 NOT NULL,
	"da" numeric(14, 2) DEFAULT 0 NOT NULL,
	"hra" numeric(14, 2) DEFAULT 0 NOT NULL,
	"conveyance" numeric(14, 2) DEFAULT 0 NOT NULL,
	"special" numeric(14, 2) DEFAULT 0 NOT NULL,
	"ot_wages" numeric(14, 2) DEFAULT 0 NOT NULL,
	"other_earnings" numeric(14, 2) DEFAULT 0 NOT NULL,
	"gross" numeric(14, 2) DEFAULT 0 NOT NULL,
	"pf_wages" numeric(14, 2) DEFAULT 0 NOT NULL,
	"esi_wages" numeric(14, 2) DEFAULT 0 NOT NULL,
	"epf_employee" numeric(14, 2) DEFAULT 0 NOT NULL,
	"esi_employee" numeric(14, 2) DEFAULT 0 NOT NULL,
	"pt" numeric(14, 2) DEFAULT 0 NOT NULL,
	"lwf_employee" numeric(14, 2) DEFAULT 0 NOT NULL,
	"tds" numeric(14, 2) DEFAULT 0 NOT NULL,
	"advance_deduction" numeric(14, 2) DEFAULT 0 NOT NULL,
	"fine_deduction" numeric(14, 2) DEFAULT 0 NOT NULL,
	"other_deductions" numeric(14, 2) DEFAULT 0 NOT NULL,
	"total_deductions" numeric(14, 2) DEFAULT 0 NOT NULL,
	"net_pay" numeric(14, 2) DEFAULT 0 NOT NULL,
	"epf_employer" numeric(14, 2) DEFAULT 0 NOT NULL,
	"esi_employer" numeric(14, 2) DEFAULT 0 NOT NULL,
	"lwf_employer" numeric(14, 2) DEFAULT 0 NOT NULL,
	"ctc" numeric(14, 2) DEFAULT 0 NOT NULL,
	"component_breakup" text,
	"tax_regime" varchar(5),
	"manual_tds" numeric(14, 2) DEFAULT 0 NOT NULL,
	"tds_manual" boolean DEFAULT false NOT NULL,
	"warnings" text,
	"payment_date" date,
	"payment_ref" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "periods" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"site_id" integer NOT NULL,
	"year" integer NOT NULL,
	"month" integer NOT NULL,
	"status" varchar(30) DEFAULT 'Open' NOT NULL,
	"reopen_log" text,
	"locked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "placements" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"employee_id" integer NOT NULL,
	"site_id" integer NOT NULL,
	"designation" text NOT NULL,
	"skill" text NOT NULL,
	"date_of_joining" date NOT NULL,
	"date_of_exit" date,
	"wage_type" varchar(10) DEFAULT 'Monthly' NOT NULL,
	"daily_rate" numeric(14, 2) DEFAULT 0 NOT NULL,
	"basic" numeric(14, 2) DEFAULT 0 NOT NULL,
	"da" numeric(14, 2) DEFAULT 0 NOT NULL,
	"hra" numeric(14, 2) DEFAULT 0 NOT NULL,
	"conveyance" numeric(14, 2) DEFAULT 0 NOT NULL,
	"special" numeric(14, 2) DEFAULT 0 NOT NULL,
	"zone" text DEFAULT 'All Zones' NOT NULL,
	"schedule" text,
	"salary_template_id" integer,
	"min_wage" numeric(14, 2) DEFAULT 0 NOT NULL,
	"min_wage_check" text,
	"status" varchar(20) DEFAULT 'Active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pt_slabs" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"state_name" text NOT NULL,
	"local_body" text,
	"basis" text DEFAULT 'Monthly' NOT NULL,
	"from_amount" numeric(14, 2) DEFAULT 0 NOT NULL,
	"to_amount" numeric(14, 2) DEFAULT 0 NOT NULL,
	"amount" numeric(14, 2) DEFAULT 0 NOT NULL,
	"feb_amount" numeric(14, 2) DEFAULT 0 NOT NULL,
	"deduction_months" text DEFAULT '1,2,3,4,5,6,7,8,9,10,11,12' NOT NULL,
	"effective_from" date DEFAULT '2024-04-01' NOT NULL,
	"verified" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "salary_revisions" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"placement_id" integer NOT NULL,
	"effective_from" date NOT NULL,
	"old_values" jsonb NOT NULL,
	"new_basic" numeric(14, 2) DEFAULT 0 NOT NULL,
	"new_da" numeric(14, 2) DEFAULT 0 NOT NULL,
	"new_hra" numeric(14, 2) DEFAULT 0 NOT NULL,
	"new_conveyance" numeric(14, 2) DEFAULT 0 NOT NULL,
	"new_special" numeric(14, 2) DEFAULT 0 NOT NULL,
	"new_daily_rate" numeric(14, 2) DEFAULT 0 NOT NULL,
	"reason" text NOT NULL,
	"remarks" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "salary_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"name" text NOT NULL,
	"designation" text,
	"state_name" text NOT NULL,
	"zone" text DEFAULT 'All Zones' NOT NULL,
	"schedule" text NOT NULL,
	"skill" text NOT NULL,
	"basic_da_rule" text DEFAULT 'Equal to minimum wage' NOT NULL,
	"top_up_amount" numeric(14, 2) DEFAULT 0 NOT NULL,
	"da_share_pct" numeric(10, 2) DEFAULT 0 NOT NULL,
	"hra_pct" numeric(10, 2) DEFAULT 0 NOT NULL,
	"conveyance" numeric(14, 2) DEFAULT 0 NOT NULL,
	"special_allowance" numeric(14, 2) DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sites" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"client_id" integer NOT NULL,
	"site_code" text NOT NULL,
	"site_name" text NOT NULL,
	"location" text,
	"state_name" text NOT NULL,
	"site_address" text,
	"nature_of_work" text,
	"wage_basis" text DEFAULT 'Calendar days of period' NOT NULL,
	"pay_day" integer DEFAULT 7 NOT NULL,
	"site_licence_no" text,
	"esi_sub_code" text,
	"pt_local_body" text,
	"zone" text DEFAULT 'All Zones' NOT NULL,
	"schedule" text,
	"weekly_off_day" text DEFAULT 'Sunday' NOT NULL,
	"latitude" numeric(9, 6),
	"longitude" numeric(9, 6),
	"status" varchar(20) DEFAULT 'Active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "statutory_configs" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"state_name" text NOT NULL,
	"effective_from" date NOT NULL,
	"regime_version" text,
	"epf_employee_pct" numeric(10, 2) DEFAULT 0 NOT NULL,
	"epf_employer_pct" numeric(10, 2) DEFAULT 0 NOT NULL,
	"epf_wage_ceiling" numeric(14, 2) DEFAULT 0 NOT NULL,
	"epf_ceiling_applies" boolean DEFAULT true NOT NULL,
	"esi_employee_pct" numeric(10, 2) DEFAULT 0 NOT NULL,
	"esi_employer_pct" numeric(10, 2) DEFAULT 0 NOT NULL,
	"esi_wage_ceiling" numeric(14, 2) DEFAULT 0 NOT NULL,
	"esi_disability_ceiling" numeric(14, 2) DEFAULT 0 NOT NULL,
	"esi_exempt_daily_wage" numeric(14, 2) DEFAULT 0 NOT NULL,
	"lwf_employee" numeric(14, 2) DEFAULT 0 NOT NULL,
	"lwf_employer" numeric(14, 2) DEFAULT 0 NOT NULL,
	"lwf_months" text DEFAULT '12' NOT NULL,
	"max_deduction_pct" numeric(10, 2) DEFAULT 0 NOT NULL,
	"ot_rate_multiplier" numeric(10, 2) DEFAULT 0 NOT NULL,
	"source_note" text,
	"verified" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tax_configs" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"financial_year" text NOT NULL,
	"std_deduction_new" numeric(14, 2) DEFAULT 0 NOT NULL,
	"std_deduction_old" numeric(14, 2) DEFAULT 0 NOT NULL,
	"rebate_limit_new" numeric(14, 2) DEFAULT 0 NOT NULL,
	"rebate_max_new" numeric(14, 2) DEFAULT 0 NOT NULL,
	"rebate_limit_old" numeric(14, 2) DEFAULT 0 NOT NULL,
	"rebate_max_old" numeric(14, 2) DEFAULT 0 NOT NULL,
	"max_80c" numeric(14, 2) DEFAULT 0 NOT NULL,
	"cess_pct" numeric(10, 2) DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tax_slabs" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"regime" varchar(5) NOT NULL,
	"financial_year" text NOT NULL,
	"from_amount" numeric(14, 2) DEFAULT 0 NOT NULL,
	"to_amount" numeric(14, 2) DEFAULT 0 NOT NULL,
	"rate_pct" numeric(10, 2) DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "template_components" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"template_id" integer NOT NULL,
	"component_id" integer NOT NULL,
	"value" numeric(14, 2) DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tenants" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"status" varchar(20) DEFAULT 'trial' NOT NULL,
	"trial_ends_at" date,
	"valid_till" date,
	"yearly_price" numeric(14, 2) DEFAULT 0 NOT NULL,
	"contact_email" text,
	"contact_phone" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"password_hash" text NOT NULL,
	"role" varchar(20) DEFAULT 'hr' NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"last_login_at" timestamp with time zone,
	"failed_logins" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "accident_reports" ADD CONSTRAINT "accident_reports_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accident_reports" ADD CONSTRAINT "accident_reports_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advance_recoveries" ADD CONSTRAINT "advance_recoveries_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advance_recoveries" ADD CONSTRAINT "advance_recoveries_advance_id_advances_id_fk" FOREIGN KEY ("advance_id") REFERENCES "public"."advances"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advance_recoveries" ADD CONSTRAINT "advance_recoveries_period_id_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."periods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advances" ADD CONSTRAINT "advances_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "advances" ADD CONSTRAINT "advances_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_period_id_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."periods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_uploads" ADD CONSTRAINT "attendance_uploads_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bank_layouts" ADD CONSTRAINT "bank_layouts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bug_reports" ADD CONSTRAINT "bug_reports_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checklist_items" ADD CONSTRAINT "checklist_items_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "checklist_items" ADD CONSTRAINT "checklist_items_period_id_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."periods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clients" ADD CONSTRAINT "clients_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_profile" ADD CONSTRAINT "company_profile_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exits" ADD CONSTRAINT "exits_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "exits" ADD CONSTRAINT "exits_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "holidays" ADD CONSTRAINT "holidays_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_balances" ADD CONSTRAINT "leave_balances_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_balances" ADD CONSTRAINT "leave_balances_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "leave_policies" ADD CONSTRAINT "leave_policies_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "minimum_wages" ADD CONSTRAINT "minimum_wages_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_inputs" ADD CONSTRAINT "monthly_inputs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_inputs" ADD CONSTRAINT "monthly_inputs_period_id_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."periods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_inputs" ADD CONSTRAINT "monthly_inputs_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_inputs" ADD CONSTRAINT "monthly_inputs_component_id_pay_components_id_fk" FOREIGN KEY ("component_id") REFERENCES "public"."pay_components"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pay_components" ADD CONSTRAINT "pay_components_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_records" ADD CONSTRAINT "payroll_records_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_records" ADD CONSTRAINT "payroll_records_period_id_periods_id_fk" FOREIGN KEY ("period_id") REFERENCES "public"."periods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_records" ADD CONSTRAINT "payroll_records_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payroll_records" ADD CONSTRAINT "payroll_records_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "periods" ADD CONSTRAINT "periods_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "periods" ADD CONSTRAINT "periods_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placements" ADD CONSTRAINT "placements_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placements" ADD CONSTRAINT "placements_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "placements" ADD CONSTRAINT "placements_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pt_slabs" ADD CONSTRAINT "pt_slabs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_revisions" ADD CONSTRAINT "salary_revisions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_revisions" ADD CONSTRAINT "salary_revisions_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "salary_templates" ADD CONSTRAINT "salary_templates_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sites" ADD CONSTRAINT "sites_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sites" ADD CONSTRAINT "sites_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "statutory_configs" ADD CONSTRAINT "statutory_configs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_configs" ADD CONSTRAINT "tax_configs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tax_slabs" ADD CONSTRAINT "tax_slabs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "template_components" ADD CONSTRAINT "template_components_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "template_components" ADD CONSTRAINT "template_components_template_id_salary_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."salary_templates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "template_components" ADD CONSTRAINT "template_components_component_id_pay_components_id_fk" FOREIGN KEY ("component_id") REFERENCES "public"."pay_components"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "attendance_uq" ON "attendance" USING btree ("period_id","placement_id");--> statement-breakpoint
CREATE INDEX "audit_tenant_idx" ON "audit_log" USING btree ("tenant_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "checklist_uq" ON "checklist_items" USING btree ("period_id","doc_code");--> statement-breakpoint
CREATE UNIQUE INDEX "clients_code_uq" ON "clients" USING btree ("tenant_id","client_code");--> statement-breakpoint
CREATE UNIQUE INDEX "employees_code_uq" ON "employees" USING btree ("tenant_id","employee_code");--> statement-breakpoint
CREATE UNIQUE INDEX "leave_bal_uq" ON "leave_balances" USING btree ("tenant_id","employee_id","year","leave_type");--> statement-breakpoint
CREATE UNIQUE INDEX "pay_components_code_uq" ON "pay_components" USING btree ("tenant_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "payroll_uq" ON "payroll_records" USING btree ("period_id","placement_id");--> statement-breakpoint
CREATE INDEX "payroll_tenant_idx" ON "payroll_records" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "periods_uq" ON "periods" USING btree ("tenant_id","site_id","year","month");--> statement-breakpoint
CREATE INDEX "placements_emp_idx" ON "placements" USING btree ("tenant_id","employee_id");--> statement-breakpoint
CREATE INDEX "placements_site_idx" ON "placements" USING btree ("tenant_id","site_id");--> statement-breakpoint
CREATE UNIQUE INDEX "sites_code_uq" ON "sites" USING btree ("tenant_id","site_code");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_uq" ON "users" USING btree (lower("email"));