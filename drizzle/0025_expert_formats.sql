ALTER TABLE "accident_reports" ADD COLUMN "notice_date" date;--> statement-breakpoint
ALTER TABLE "accident_reports" ADD COLUMN "notice_time" text;--> statement-breakpoint
ALTER TABLE "accident_reports" ADD COLUMN "notice_by" text;--> statement-breakpoint
ALTER TABLE "accident_reports" ADD COLUMN "entered_by" text;--> statement-breakpoint
ALTER TABLE "advances" ADD COLUMN "show_cause_date" date;--> statement-breakpoint
ALTER TABLE "employees" ADD COLUMN "identification_marks" text;--> statement-breakpoint
ALTER TABLE "maternity_records" ADD COLUMN "illness_proof_date" date;--> statement-breakpoint
ALTER TABLE "maternity_records" ADD COLUMN "leave9_paid_on" date;--> statement-breakpoint
ALTER TABLE "maternity_records" ADD COLUMN "leave9_amount" numeric(14, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "maternity_records" ADD COLUMN "leave10_paid_on" date;--> statement-breakpoint
ALTER TABLE "maternity_records" ADD COLUMN "leave10_amount" numeric(14, 2) DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "maternity_records" ADD COLUMN "leave10_period" text;--> statement-breakpoint
ALTER TABLE "maternity_records" ADD COLUMN "death_details" text;--> statement-breakpoint
ALTER TABLE "maternity_records" ADD COLUMN "child_payee" text;