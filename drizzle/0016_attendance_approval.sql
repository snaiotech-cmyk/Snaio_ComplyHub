ALTER TABLE "periods" ADD COLUMN "attendance_approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "periods" ADD COLUMN "attendance_approved_by" text;--> statement-breakpoint
-- months that already have payroll keep running: their attendance counts as approved
UPDATE "periods" SET "attendance_approved_at" = now(), "attendance_approved_by" = 'Before attendance approval' WHERE "status" IN ('Payroll Processed', 'Approved', 'Locked');
