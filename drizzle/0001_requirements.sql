CREATE TABLE "company_logos" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"mime" varchar(20) NOT NULL,
	"data" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "form_numbers" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"doc_key" text NOT NULL,
	"state_name" text NOT NULL,
	"form_no" text NOT NULL,
	"title" text NOT NULL,
	"act_name" text,
	"rule_ref" text,
	"verified" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"central_id" integer,
	"overridden" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "joinings" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"employee_id" integer,
	"placement_id" integer,
	"status" varchar(20) DEFAULT 'Documents pending' NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"checklist" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "maternity_records" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"placement_id" integer NOT NULL,
	"notice_date" date,
	"proof_of_pregnancy_date" date,
	"leave_from" date,
	"leave_to" date,
	"event_type" text DEFAULT 'Delivery' NOT NULL,
	"event_date" date,
	"proof_of_event_date" date,
	"advance_paid_on" date,
	"advance_amount" numeric(14, 2) DEFAULT 0 NOT NULL,
	"balance_paid_on" date,
	"balance_amount" numeric(14, 2) DEFAULT 0 NOT NULL,
	"medical_bonus_paid_on" date,
	"medical_bonus_amount" numeric(14, 2) DEFAULT 0 NOT NULL,
	"nominee" text,
	"discharge_date" date,
	"remarks" text
);
--> statement-breakpoint
CREATE TABLE "month_tasks" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"year" integer NOT NULL,
	"month" integer NOT NULL,
	"task_key" text NOT NULL,
	"done_at" timestamp with time zone DEFAULT now() NOT NULL,
	"done_by" text,
	"note" text,
	"data" jsonb
);
--> statement-breakpoint
CREATE TABLE "quick_batches" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"name" text NOT NULL,
	"file_name" text,
	"rows_ok" integer DEFAULT 0 NOT NULL,
	"rows_failed" integer DEFAULT 0 NOT NULL,
	"errors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"company" jsonb,
	"events" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "quick_rows" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"batch_id" integer NOT NULL,
	"line" integer NOT NULL,
	"data" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "accident_reports" ADD COLUMN "shift_department" text;--> statement-breakpoint
ALTER TABLE "company_profile" ADD COLUMN "logo_id" integer;--> statement-breakpoint
ALTER TABLE "holidays" ADD COLUMN "central_id" integer;--> statement-breakpoint
ALTER TABLE "holidays" ADD COLUMN "overridden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "leave_policies" ADD COLUMN "central_id" integer;--> statement-breakpoint
ALTER TABLE "leave_policies" ADD COLUMN "overridden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "minimum_wages" ADD COLUMN "central_id" integer;--> statement-breakpoint
ALTER TABLE "minimum_wages" ADD COLUMN "overridden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_records" ADD COLUMN "bonus_wages" numeric(14, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_records" ADD COLUMN "bonus_eligible" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_records" ADD COLUMN "snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "periods" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "periods" ADD COLUMN "snapshot" jsonb;--> statement-breakpoint
ALTER TABLE "pt_slabs" ADD COLUMN "central_id" integer;--> statement-breakpoint
ALTER TABLE "pt_slabs" ADD COLUMN "overridden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "statutory_configs" ADD COLUMN "bonus_min_pct" numeric(10, 2) DEFAULT 8.33 NOT NULL;--> statement-breakpoint
ALTER TABLE "statutory_configs" ADD COLUMN "bonus_max_pct" numeric(10, 2) DEFAULT 20 NOT NULL;--> statement-breakpoint
ALTER TABLE "statutory_configs" ADD COLUMN "bonus_calc_ceiling" numeric(14, 2) DEFAULT 7000 NOT NULL;--> statement-breakpoint
ALTER TABLE "statutory_configs" ADD COLUMN "bonus_eligibility_limit" numeric(14, 2) DEFAULT 21000 NOT NULL;--> statement-breakpoint
ALTER TABLE "statutory_configs" ADD COLUMN "central_id" integer;--> statement-breakpoint
ALTER TABLE "statutory_configs" ADD COLUMN "overridden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tax_configs" ADD COLUMN "central_id" integer;--> statement-breakpoint
ALTER TABLE "tax_configs" ADD COLUMN "overridden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tax_slabs" ADD COLUMN "central_id" integer;--> statement-breakpoint
ALTER TABLE "tax_slabs" ADD COLUMN "overridden" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "setup_progress" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "setup_completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "company_logos" ADD CONSTRAINT "company_logos_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "form_numbers" ADD CONSTRAINT "form_numbers_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "joinings" ADD CONSTRAINT "joinings_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "joinings" ADD CONSTRAINT "joinings_employee_id_employees_id_fk" FOREIGN KEY ("employee_id") REFERENCES "public"."employees"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "joinings" ADD CONSTRAINT "joinings_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maternity_records" ADD CONSTRAINT "maternity_records_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maternity_records" ADD CONSTRAINT "maternity_records_placement_id_placements_id_fk" FOREIGN KEY ("placement_id") REFERENCES "public"."placements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "month_tasks" ADD CONSTRAINT "month_tasks_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quick_batches" ADD CONSTRAINT "quick_batches_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quick_rows" ADD CONSTRAINT "quick_rows_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quick_rows" ADD CONSTRAINT "quick_rows_batch_id_quick_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."quick_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "form_numbers_doc_idx" ON "form_numbers" USING btree ("tenant_id","doc_key");--> statement-breakpoint
CREATE UNIQUE INDEX "month_tasks_uq" ON "month_tasks" USING btree ("tenant_id","year","month","task_key");--> statement-breakpoint
CREATE INDEX "quick_rows_batch_idx" ON "quick_rows" USING btree ("batch_id");--> statement-breakpoint
CREATE INDEX "adv_rec_period_idx" ON "advance_recoveries" USING btree ("period_id");--> statement-breakpoint
CREATE INDEX "adv_rec_advance_idx" ON "advance_recoveries" USING btree ("advance_id");--> statement-breakpoint
CREATE INDEX "employees_status_idx" ON "employees" USING btree ("tenant_id","status");--> statement-breakpoint
CREATE INDEX "minimum_wages_state_idx" ON "minimum_wages" USING btree ("tenant_id","state_name");--> statement-breakpoint
CREATE INDEX "monthly_inputs_period_idx" ON "monthly_inputs" USING btree ("period_id");--> statement-breakpoint
CREATE INDEX "periods_month_idx" ON "periods" USING btree ("tenant_id","year","month");--> statement-breakpoint
CREATE INDEX "placements_status_idx" ON "placements" USING btree ("tenant_id","status");