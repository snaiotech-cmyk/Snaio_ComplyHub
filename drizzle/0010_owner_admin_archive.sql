ALTER TABLE "tenants" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
UPDATE "users" u SET "role" = 'admin' WHERE u."role" = 'owner' AND EXISTS (SELECT 1 FROM "users" o WHERE o."tenant_id" = u."tenant_id" AND o."role" = 'owner' AND o."id" < u."id");
