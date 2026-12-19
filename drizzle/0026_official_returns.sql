-- a fuller experience letter, only where the company has not changed the text
UPDATE "hr_templates" SET "body" = 'To whomsoever it may concern

This is to certify that {{employee_name}}, son / daughter / spouse of {{father_name}} (Employee ID {{employee_id}}), was employed with {{company_name}} from {{joining_date}} to {{exit_date}}, a service of {{service_period}}.

At the time of leaving, the employee was working as {{position}} and was posted at {{site}}.

The employee has been relieved from duty after completing the exit formalities. This certificate is issued for the employee''s record and for future employment.

We wish {{employee_name}} success in the future.' WHERE "kind" = 'experience' AND replace("body", chr(13), '') = 'To whomsoever it may concern

This is to certify that {{employee_name}} (Employee ID {{employee_id}}) worked with {{company_name}} as {{position}} at {{site}} from {{joining_date}} to {{exit_date}}, a service of {{service_period}}.

The employee has been relieved from duty after completing the exit formalities.

We wish {{employee_name}} success in the future.';--> statement-breakpoint
-- Tamil Nadu profession tax: the half-yearly return in Forms 14 and 15 (rule 277(3): by 30 September and 31 March)
UPDATE "act_documents" SET "kind" = 'builtin', "builder_key" = 'pt-return', "file_key" = NULL, "form_no" = 'Forms 14 and 15', "title" = 'Half-yearly profession tax return (Tamil Nadu)', "rule_ref" = 'Rules 277 and 278', "due" = 'By 30 September and 31 March' WHERE "code" = 'tn-pt-return' AND "kind" = 'file' AND "file_key" = 'pt';--> statement-breakpoint
-- Form XXIII is rule 78(1)(a)(iii) of the Central Rules
UPDATE "form_numbers" SET "rule_ref" = 'Rule 78(1)(a)(iii)' WHERE "doc_key" = 'overtime-register' AND "rule_ref" = 'Rule 78(1)(a)(v)';--> statement-breakpoint
UPDATE "act_documents" SET "rule_ref" = 'Rule 78(1)(a)(iii)' WHERE "builder_key" = 'overtime-register' AND "rule_ref" = 'Rule 78(1)(a)(v)';
--> statement-breakpoint
-- Tamil Nadu profession tax: the Greater Chennai Corporation's slabs and the months of rule 277(2) (notice of 4 August 2026); only rows still as first set up
UPDATE "pt_slabs" SET "amount" = 1025 WHERE "state_name" = 'Tamil Nadu' AND "basis" = 'Half-yearly' AND "from_amount" = 60001 AND "to_amount" = 75000 AND "amount" = 1250;--> statement-breakpoint
UPDATE "pt_slabs" SET "amount" = 1250 WHERE "state_name" = 'Tamil Nadu' AND "basis" = 'Half-yearly' AND "from_amount" = 75001 AND "amount" = 1500;--> statement-breakpoint
UPDATE "pt_slabs" SET "deduction_months" = '8,1' WHERE "state_name" = 'Tamil Nadu' AND "basis" = 'Half-yearly' AND replace("deduction_months", ' ', '') = '9,3';
