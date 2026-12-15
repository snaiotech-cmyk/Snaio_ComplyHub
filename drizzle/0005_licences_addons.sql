CREATE TABLE "addon_packages" (
	"id" serial PRIMARY KEY NOT NULL,
	"code" varchar(40) NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"items" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"discount_pct" numeric(5, 2) DEFAULT 0 NOT NULL,
	"plans" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "plans" ADD COLUMN "addon_prices" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "addons" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "tenants" ADD COLUMN "packages" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "addon_packages_code_uq" ON "addon_packages" USING btree ("code");--> statement-breakpoint
CREATE TEMP TABLE "_converted" AS SELECT "code" FROM "plans"
  WHERE "is_system" AND "code" IN ('professional', 'enterprise') AND "price_unit" <> 'licence'
  AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements("price_bands") b WHERE (b->>'monthly')::numeric <> 0 OR (b->>'yearly')::numeric <> 0);--> statement-breakpoint
UPDATE "tenants" SET "quantity" = 1 WHERE "plan_code" IN (SELECT "code" FROM "_converted");--> statement-breakpoint
UPDATE "plans" SET "price_unit" = 'licence', "price_bands" = '[{"from":1,"to":null,"monthly":0,"yearly":0}]'::jsonb WHERE "code" IN (SELECT "code" FROM "_converted");--> statement-breakpoint
DROP TABLE "_converted";--> statement-breakpoint
UPDATE "plans" SET "limits" = '{"users":1,"siteHrs":0,"divisionManagers":0}'::jsonb WHERE "is_system" AND "code" = 'basic' AND "limits" = '{"users":1}'::jsonb;--> statement-breakpoint
UPDATE "plans" SET "limits" = '{"users":1,"siteHrs":0,"divisionManagers":0,"sites":3}'::jsonb,
  "description" = 'One admin login, up to 3 sites: employee master, monthly template upload, payroll, statutory files and every compliance document.'
  WHERE "is_system" AND "code" = 'standard' AND "limits" = '{"users":3}'::jsonb;--> statement-breakpoint
UPDATE "plans" SET "limits" = '{"users":1,"siteHrs":3,"divisionManagers":0,"sites":5}'::jsonb,
  "addon_prices" = '{"users":{"monthly":0,"yearly":0},"siteHrs":{"monthly":0,"yearly":0},"sites":{"monthly":0,"yearly":0}}'::jsonb,
  "description" = 'Standard plus up to 5 sites and 3 Site HR logins who enter daily data for their sites; one button runs the month.'
  WHERE "is_system" AND "code" = 'professional' AND "limits" = '{}'::jsonb;--> statement-breakpoint
UPDATE "plans" SET "limits" = '{"users":1,"siteHrs":10,"divisionManagers":2,"sites":10,"employees":100}'::jsonb,
  "addon_prices" = '{"users":{"monthly":0,"yearly":0},"siteHrs":{"monthly":0,"yearly":0},"divisionManagers":{"monthly":0,"yearly":0},"sites":{"monthly":0,"yearly":0},"employees":{"monthly":0,"yearly":0}}'::jsonb,
  "description" = 'Professional plus 10 sites, 10 Site HR logins, 2 Division Managers and 100 employees with their own portal and check-in.'
  WHERE "is_system" AND "code" = 'enterprise' AND "limits" = '{}'::jsonb;--> statement-breakpoint
INSERT INTO "addon_packages" ("code", "name", "description", "items", "discount_pct", "plans")
  VALUES ('growth-5-50', 'Growth pack: 5 sites + 50 employees', '5 extra sites and 50 extra employees at 10% off the add-on prices.', '{"sites":5,"employees":50}'::jsonb, 10, '["enterprise"]'::jsonb)
  ON CONFLICT DO NOTHING;