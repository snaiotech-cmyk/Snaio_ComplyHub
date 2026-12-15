CREATE TABLE "act_choices" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"central_act_id" integer NOT NULL,
	"choice" varchar(10) NOT NULL,
	"by_user" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "act_documents" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"act_id" integer NOT NULL,
	"code" text NOT NULL,
	"form_no" text DEFAULT '' NOT NULL,
	"title" text NOT NULL,
	"rule_ref" text DEFAULT '' NOT NULL,
	"frequency" varchar(30) DEFAULT 'Monthly' NOT NULL,
	"due" text DEFAULT '' NOT NULL,
	"kind" varchar(20) DEFAULT 'template' NOT NULL,
	"builder_key" text,
	"file_key" text,
	"template" jsonb,
	"how_to" text DEFAULT '' NOT NULL,
	"verified" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"central_id" integer,
	"overridden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "acts" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"short_name" text DEFAULT '' NOT NULL,
	"state_name" text DEFAULT 'Central' NOT NULL,
	"level" text DEFAULT '' NOT NULL,
	"covers" text DEFAULT '' NOT NULL,
	"applies_to" text DEFAULT '' NOT NULL,
	"verified" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"central_id" integer,
	"overridden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "generated_docs" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"user_id" integer,
	"user_name" text DEFAULT '' NOT NULL,
	"doc_key" text NOT NULL,
	"title" text NOT NULL,
	"form_no" text DEFAULT '' NOT NULL,
	"format" varchar(10) NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"site_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"period_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"query" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "act_choices" ADD CONSTRAINT "act_choices_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "act_choices" ADD CONSTRAINT "act_choices_central_act_id_acts_id_fk" FOREIGN KEY ("central_act_id") REFERENCES "public"."acts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "act_documents" ADD CONSTRAINT "act_documents_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "act_documents" ADD CONSTRAINT "act_documents_act_id_acts_id_fk" FOREIGN KEY ("act_id") REFERENCES "public"."acts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "acts" ADD CONSTRAINT "acts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "generated_docs" ADD CONSTRAINT "generated_docs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "act_choices_uq" ON "act_choices" USING btree ("tenant_id","central_act_id");--> statement-breakpoint
CREATE UNIQUE INDEX "act_documents_code_uq" ON "act_documents" USING btree ("tenant_id","code");--> statement-breakpoint
CREATE INDEX "act_documents_act_idx" ON "act_documents" USING btree ("act_id");--> statement-breakpoint
CREATE UNIQUE INDEX "acts_code_uq" ON "acts" USING btree ("tenant_id","code");--> statement-breakpoint
CREATE INDEX "generated_docs_tenant_idx" ON "generated_docs" USING btree ("tenant_id","created_at");