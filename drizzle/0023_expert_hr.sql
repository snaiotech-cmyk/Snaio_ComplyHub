ALTER TABLE "exits" ALTER COLUMN "status" SET DEFAULT 'Initiated';--> statement-breakpoint
ALTER TABLE "attendance" ADD COLUMN "maternity" numeric(10, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "candidates" ADD COLUMN "form_token_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "candidates" ADD COLUMN "form_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "candidates" ADD COLUMN "form_submitted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "exits" ADD COLUMN "initiated_by" text;--> statement-breakpoint
ALTER TABLE "exits" ADD COLUMN "approved_by" text;--> statement-breakpoint
ALTER TABLE "exits" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "exits" ADD COLUMN "exited_by" text;--> statement-breakpoint
ALTER TABLE "exits" ADD COLUMN "exited_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "maternity_records" ADD COLUMN "two_children" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "maternity_records" ADD COLUMN "paid_by" varchar(12) DEFAULT 'Automatic' NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_records" ADD COLUMN "maternity_days" numeric(10, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "payroll_records" ADD COLUMN "maternity_pay" numeric(14, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "candidates_form_uq" ON "candidates" USING btree ("form_token_hash");
--> statement-breakpoint
-- exits recorded before the steps existed had already closed the placement
UPDATE "exits" SET "status" = 'Exited' WHERE "status" IN ('Calculated', 'Approved');--> statement-breakpoint
-- every company with letter templates gets the experience letter
INSERT INTO "hr_templates" ("tenant_id", "kind", "name", "title", "body") SELECT DISTINCT "tenant_id", 'experience', 'Experience letter', 'Experience certificate', 'To whomsoever it may concern

This is to certify that {{employee_name}} (Employee ID {{employee_id}}) worked with {{company_name}} as {{position}} at {{site}} from {{joining_date}} to {{exit_date}}, a service of {{service_period}}.

The employee has been relieved from duty after completing the exit formalities.

We wish {{employee_name}} success in the future.' FROM "hr_templates" ON CONFLICT DO NOTHING;
