CREATE TABLE "bank_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"bank_name" text NOT NULL,
	"file_name" text NOT NULL,
	"data" text NOT NULL,
	"sheet" text NOT NULL,
	"header_row" integer NOT NULL,
	"columns" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"debit_account" text,
	"payment_mode" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "filing_files" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"year" integer NOT NULL,
	"month" integer NOT NULL,
	"kind" varchar(30) NOT NULL,
	"name" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"data" text NOT NULL,
	"amount" numeric(14, 2) DEFAULT 0 NOT NULL,
	"ref_no" text,
	"paid_on" date,
	"uploaded_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_doc_offs" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"site_id" integer NOT NULL,
	"kind" varchar(5) NOT NULL,
	"ref_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bank_templates" ADD CONSTRAINT "bank_templates_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "filing_files" ADD CONSTRAINT "filing_files_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_doc_offs" ADD CONSTRAINT "site_doc_offs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_doc_offs" ADD CONSTRAINT "site_doc_offs_site_id_sites_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."sites"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bank_templates_tenant_idx" ON "bank_templates" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "filing_files_month_idx" ON "filing_files" USING btree ("tenant_id","year","month");--> statement-breakpoint
CREATE UNIQUE INDEX "site_doc_offs_uq" ON "site_doc_offs" USING btree ("site_id","kind","ref_id");--> statement-breakpoint
CREATE INDEX "site_doc_offs_tenant_idx" ON "site_doc_offs" USING btree ("tenant_id");