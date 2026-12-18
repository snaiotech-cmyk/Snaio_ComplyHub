-- Plan models (2026-12-18, second round): Quick Generate only on Basic; Standard runs payroll here or uploads its
-- figures; HR Management modules on Professional and Enterprise; approvals Professional and up.
UPDATE "plans" SET "features" = '["pdf","excel","registers","returns","clm","masters","payroll","statutory-files","audit-log","assistant","payroll-import"]'::jsonb,
  "description" = 'One Super Admin login and one site: the employee master with salaries, payroll run here (attendance and LOP in, payroll out) or the figures uploaded from your own payroll, and every compliance document.'
WHERE "code" = 'standard';--> statement-breakpoint
UPDATE "plans" SET "features" = '["pdf","excel","registers","returns","clm","masters","payroll","statutory-files","audit-log","assistant","hr-modules","joining","exits","site-access","daily-attendance","shifts","approvals","biometric","report-builder","whatsapp"]'::jsonb
WHERE "code" = 'professional';--> statement-breakpoint
UPDATE "plans" SET "features" = '["pdf","excel","registers","returns","clm","masters","payroll","statutory-files","audit-log","assistant","hr-modules","joining","exits","site-access","daily-attendance","shifts","approvals","biometric","report-builder","whatsapp","divisions","employee-portal","mobile-checkin","auditor-portal","sso","api"]'::jsonb
WHERE "code" = 'enterprise';
