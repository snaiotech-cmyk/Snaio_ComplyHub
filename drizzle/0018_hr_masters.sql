CREATE TABLE "designations" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"name" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "hr_templates" (
	"id" serial PRIMARY KEY NOT NULL,
	"tenant_id" integer NOT NULL,
	"kind" varchar(20) DEFAULT 'other' NOT NULL,
	"name" text NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"body" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "designations" ADD CONSTRAINT "designations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hr_templates" ADD CONSTRAINT "hr_templates_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "designations_uq" ON "designations" USING btree ("tenant_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "hr_templates_uq" ON "hr_templates" USING btree ("tenant_id","name");
--> statement-breakpoint
-- every company gets the ready-made designations (plus the ones its placements use) and letter templates
INSERT INTO "designations" ("tenant_id","name") SELECT t.id, d.name FROM "tenants" t CROSS JOIN (VALUES ('Security guard'),('Security supervisor'),('Head guard'),('Housekeeper'),('Housekeeping supervisor'),('Office assistant'),('Driver'),('Electrician'),('Plumber'),('Helper')) AS d(name) WHERE t.status <> 'platform' ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "designations" ("tenant_id","name") SELECT DISTINCT p.tenant_id, trim(p.designation) FROM "placements" p WHERE trim(p.designation) <> '' ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "hr_templates" ("tenant_id","kind","name","title","body") SELECT t.id, 'offer', $tpl$Offer letter$tpl$, $tpl$Offer of employment$tpl$, $tpl$Dear {{employee_name}},

We are pleased to offer you the position of {{position}} in the {{department}} department, posted at {{site}}, on the terms below.

{{pay_table}}

Your gross pay is Rs {{monthly_pay}} a month ({{pay_in_words}}). Statutory deductions (PF, ESI, professional tax, LWF and income tax) apply as per law. Your expected date of joining is {{joining_date}}.

Please bring your Aadhaar, PAN (if any), bank passbook or cancelled cheque, photographs and age proof on the day of joining. This offer is subject to satisfactory documents and to the company's policies, which will be shared at onboarding.

Kindly sign and return a copy of this letter as your acceptance.$tpl$ FROM "tenants" t WHERE t.status <> 'platform' ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "hr_templates" ("tenant_id","kind","name","title","body") SELECT t.id, 'nda', $tpl$Non-disclosure agreement$tpl$, $tpl$Non-disclosure and confidentiality agreement$tpl$, $tpl$This agreement is made on {{today}} between {{company_name}}, {{company_address}} ("the Company") and {{employee_name}}, son / daughter / spouse of {{father_name}} ("the Employee"), engaged as {{position}} at {{site}}.

1. Confidential information. The Employee will keep secret all information about the Company, its clients and the sites where the Employee works, including security arrangements, client premises, documents, systems, customer and employee details, prices and contracts, whether learnt in writing, orally or by observation.

2. Use. The Employee will use confidential information only to do the work assigned, will not copy, photograph, share or remove it from the site, and will not post it on social media or messaging groups.

3. Client property and data. The Employee will follow the client's rules on access, visitors, cameras and personal data, and will report at once any loss or misuse of information.

4. Return. On leaving, or when asked, the Employee will return every document, card, key, uniform and device of the Company or the client.

5. Duration. These duties continue during employment and after it ends.

6. Breach. A breach may lead to disciplinary action, termination and legal remedies as per law.

The Employee has read and understood this agreement and signs it freely.$tpl$ FROM "tenants" t WHERE t.status <> 'platform' ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "hr_templates" ("tenant_id","kind","name","title","body") SELECT t.id, 'appointment', $tpl$Appointment letter$tpl$, $tpl$Letter of appointment$tpl$, $tpl$Dear {{employee_name}},

With reference to your application and the offer you accepted, you are appointed as {{position}} with effect from {{joining_date}} and posted at {{site}}. Your Employee ID is {{employee_id}}.

{{pay_table}}

1. Your wages will be paid monthly, before the 7th of the next month, by bank transfer.
2. You will be covered under the Employees' Provident Fund and the Employees' State Insurance schemes as applicable.
3. Your hours of work, weekly off, holidays and leave will be as per the applicable Shops and Establishments Act / Factories Act and the client's site rules.
4. You may be transferred to any site of the Company with notice.
5. Either side may end the employment with the notice period in your terms, or wages in place of notice, subject to law.
6. You will follow the Company's policies, the code of conduct and the non-disclosure agreement.

Please sign the duplicate copy as your acceptance.$tpl$ FROM "tenants" t WHERE t.status <> 'platform' ON CONFLICT DO NOTHING;--> statement-breakpoint
INSERT INTO "hr_templates" ("tenant_id","kind","name","title","body") SELECT t.id, 'policy', $tpl$Company policies acknowledgement$tpl$, $tpl$Acknowledgement of company policies$tpl$, $tpl$I, {{employee_name}}, {{position}} at {{site}}, confirm that on {{today}} I received and understood the policies of {{company_name}}:

1. Code of conduct and discipline
2. Attendance, leave and holidays
3. Prevention of sexual harassment at the workplace (POSH) and the Internal Committee
4. Health, safety and use of uniform and equipment
5. Use of mobile phones, cameras and social media at client sites
6. Grievances: how to raise one and to whom

I agree to follow them, and I know that a breach may lead to disciplinary action.$tpl$ FROM "tenants" t WHERE t.status <> 'platform' ON CONFLICT DO NOTHING;
