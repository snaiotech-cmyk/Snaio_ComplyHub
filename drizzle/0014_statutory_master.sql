ALTER TABLE "acts" ADD COLUMN "source" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "generated_docs" ADD COLUMN "months" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
-- wage months of documents generated so far (from their site-months)
UPDATE "generated_docs" g SET "months" = coalesce((
  SELECT jsonb_agg(DISTINCT to_char(make_date(p.year, p.month, 1), 'YYYY-MM'))
  FROM "periods" p WHERE p.id IN (SELECT (jsonb_array_elements_text(g.period_ids))::int)
), '[]'::jsonb);--> statement-breakpoint
-- the two Tamil Nadu documents that had no form number yet
UPDATE "act_documents" SET "form_no" = 'Register of employment' WHERE "code" = 'tn-se-employment' AND "form_no" = 'To be confirmed';--> statement-breakpoint
UPDATE "act_documents" SET "form_no" = 'Holiday list' WHERE "code" = 'tn-nfh-list' AND "form_no" = 'To be confirmed';--> statement-breakpoint
-- LWF statement: Form F in Andhra Pradesh and Telangana
UPDATE "form_numbers" SET "form_no" = 'Form F' WHERE "doc_key" = 'lwf-form-d' AND "state_name" IN ('Andhra Pradesh', 'Telangana') AND "form_no" = 'Form D' AND "overridden" = false;--> statement-breakpoint
-- the assistant: every plan except Basic
UPDATE "plans" SET "features" = "features" || '["assistant"]'::jsonb WHERE "code" <> 'basic' AND NOT ("features" ? 'assistant');--> statement-breakpoint
-- Puducherry: PF/ESI rules (no labour welfare fund), leave policy and form numbers, for every company and the central masters
INSERT INTO "statutory_configs" ("tenant_id","state_name","effective_from","regime_version","epf_employee_pct","epf_employer_pct","epf_wage_ceiling","epf_ceiling_applies","esi_employee_pct","esi_employer_pct","esi_wage_ceiling","esi_disability_ceiling","esi_exempt_daily_wage","lwf_employee","lwf_employer","lwf_months","max_deduction_pct","ot_rate_multiplier","source_note","verified","active","bonus_min_pct","bonus_max_pct","bonus_calc_ceiling","bonus_eligibility_limit","central_id","overridden")
SELECT "tenant_id",'Puducherry',"effective_from","regime_version","epf_employee_pct","epf_employer_pct","epf_wage_ceiling","epf_ceiling_applies","esi_employee_pct","esi_employer_pct","esi_wage_ceiling","esi_disability_ceiling","esi_exempt_daily_wage",0,0,'',"max_deduction_pct","ot_rate_multiplier",'Puducherry: no labour welfare fund.',"verified","active","bonus_min_pct","bonus_max_pct","bonus_calc_ceiling","bonus_eligibility_limit",NULL,false
FROM "statutory_configs" s WHERE s."state_name" = 'Tamil Nadu'
  AND NOT EXISTS (SELECT 1 FROM "statutory_configs" x WHERE x."tenant_id" = s."tenant_id" AND x."state_name" = 'Puducherry' AND x."effective_from" = s."effective_from");--> statement-breakpoint
INSERT INTO "leave_policies" ("tenant_id","state_name","leave_type","days_per_year","accrual","max_carry_forward","encashable","act_reference","verified","active","central_id","overridden")
SELECT "tenant_id",'Puducherry',"leave_type","days_per_year","accrual","max_carry_forward","encashable",'Puducherry Shops and Establishments Act, 1964',"verified","active",NULL,false
FROM "leave_policies" l WHERE l."state_name" = 'Tamil Nadu'
  AND NOT EXISTS (SELECT 1 FROM "leave_policies" x WHERE x."tenant_id" = l."tenant_id" AND x."state_name" = 'Puducherry' AND x."leave_type" = l."leave_type");--> statement-breakpoint
INSERT INTO "form_numbers" ("tenant_id","doc_key","state_name","form_no","title","act_name","rule_ref","verified","active","central_id","overridden")
SELECT "tenant_id","doc_key",'Puducherry',"form_no","title",replace("act_name",'Karnataka','Puducherry'),"rule_ref","verified","active",NULL,false
FROM "form_numbers" f WHERE f."state_name" = 'Karnataka'
  AND NOT EXISTS (SELECT 1 FROM "form_numbers" x WHERE x."tenant_id" = f."tenant_id" AND x."state_name" = 'Puducherry' AND x."doc_key" = f."doc_key");
