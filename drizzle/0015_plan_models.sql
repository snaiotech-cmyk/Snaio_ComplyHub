-- Plan models (2026-12-18): Basic sheet to documents (PDF and Excel); Standard one site, employee master and payroll
-- figures upload; Professional every module run by Site HRs; Enterprise adds the employee portal.
UPDATE "plans" SET "features" = '["quick","pdf","excel"]'::jsonb,
  "description" = 'Upload one sheet and download every compliance document as PDF or Excel. Nothing else is kept.'
WHERE "code" = 'basic';--> statement-breakpoint
UPDATE "plans" SET "features" = '["quick","pdf","excel","registers","returns","clm","masters","payroll-import","statutory-files","audit-log","assistant"]'::jsonb,
  "limits" = "limits" || '{"sites":1}'::jsonb,
  "description" = 'One Super Admin login and one site: the employee master, the month''s payroll figures uploaded from your own payroll, and every compliance document.'
WHERE "code" = 'standard';--> statement-breakpoint
UPDATE "plans" SET "features" = '["quick","pdf","excel","registers","returns","clm","masters","payroll","statutory-files","joining","exits","audit-log","assistant","site-access","daily-attendance","shifts","approvals","biometric","report-builder","whatsapp"]'::jsonb,
  "description" = 'Every HR, payroll and statutory module for up to 3 sites, each run by its own Site HR: bulk imports, attendance uploads by day, week or month, payroll and documents.'
WHERE "code" = 'professional';--> statement-breakpoint
UPDATE "plans" SET "features" = '["quick","pdf","excel","registers","returns","clm","masters","payroll","statutory-files","joining","exits","audit-log","assistant","site-access","daily-attendance","shifts","approvals","biometric","report-builder","whatsapp","divisions","employee-portal","mobile-checkin","auditor-portal","sso","api"]'::jsonb
WHERE "code" = 'enterprise';
