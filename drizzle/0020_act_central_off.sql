ALTER TABLE "act_documents" ADD COLUMN "central_off" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "acts" ADD COLUMN "central_off" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- copies that are off because the master switched them off (not the company) come back when the master switches them on
UPDATE "acts" a SET "central_off" = true FROM "acts" c WHERE a."central_id" = c."id" AND NOT a."active" AND NOT c."active"
  AND NOT EXISTS (SELECT 1 FROM "act_choices" x WHERE x."tenant_id" = a."tenant_id" AND x."central_act_id" = c."id" AND x."choice" = 'declined');--> statement-breakpoint
UPDATE "act_documents" d SET "central_off" = true FROM "act_documents" c WHERE d."central_id" = c."id" AND NOT d."active" AND NOT c."active";
