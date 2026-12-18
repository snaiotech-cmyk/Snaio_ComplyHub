CREATE TABLE "schedules" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "sites" ADD COLUMN "has_clra" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "schedules_uq" ON "schedules" USING btree ("tenant_id","name");--> statement-breakpoint
-- the fixed list every company had becomes its master, with any other name its sites already use
INSERT INTO "schedules" ("tenant_id", "name") SELECT t."id", n FROM "tenants" t CROSS JOIN unnest(ARRAY['Security Services','Housekeeping and Cleaning','Engineering and Factory','Shops and Establishments','Other']) n ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "schedules" ("tenant_id", "name") SELECT DISTINCT "tenant_id", "schedule" FROM "sites" WHERE coalesce("schedule", '') <> '' ON CONFLICT DO NOTHING;--> statement-breakpoint
UPDATE "sites" SET "has_clra" = true WHERE coalesce(trim("site_licence_no"), '') <> '';--> statement-breakpoint
-- offer letters still using the ready-made sentence get the full list of mandatory documents (edited letters are left alone)
UPDATE "hr_templates" SET "body" = replace("body", 'Please bring your Aadhaar, PAN (if any), bank passbook or cancelled cheque, photographs and age proof on the day of joining. This offer is subject to satisfactory documents and to the company''s policies, which will be shared at onboarding.', 'On the day of joining you must bring the originals and one copy of each of these documents:

1. Aadhaar card
2. PAN card
3. One more government photo ID with your address (voter ID, driving licence or passport)
4. Bank passbook or cancelled cheque
5. Passport-size photographs
6. If you are a fresher: your education certificates and mark sheets
7. If you have worked before: your experience or relieving letter and last payslips

All of these documents are mandatory. This offer is subject to their verification and to the company''s policies, which will be shared at onboarding.') WHERE "kind" = 'offer';