ALTER TABLE "company_profile" ADD COLUMN "bonus_frequency" varchar(12) DEFAULT 'Yearly' NOT NULL;--> statement-breakpoint
ALTER TABLE "company_profile" ADD COLUMN "bonus_pct" numeric(10, 2) DEFAULT 8.33 NOT NULL;--> statement-breakpoint
ALTER TABLE "pay_components" ADD COLUMN "exclude_pf" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "placements" ADD COLUMN "ctc_monthly" numeric(14, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "salary_templates" ADD COLUMN "ctc_structure" jsonb;--> statement-breakpoint
ALTER TABLE "statutory_configs" ADD COLUMN "epf_wage_basis" text DEFAULT 'Basic + DA' NOT NULL;--> statement-breakpoint
-- the new wage definition applies from the September 2026 rules; earlier months keep Basic + DA
UPDATE "statutory_configs" SET "epf_wage_basis" = 'All except HRA' WHERE "effective_from" >= '2026-09-01';--> statement-breakpoint
UPDATE "pay_components" SET "exclude_pf" = true WHERE "code" IN ('BON', 'INC', 'HRA') OR "name" ILIKE '%house rent%' OR "name" ILIKE '%reimburse%';
