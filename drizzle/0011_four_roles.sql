-- Four company roles: Super Admin (stored as "owner"), Division Manager, Site HR, Employee.
-- Admin, head office HR and Viewer logins become Super Admins.
UPDATE "users" SET "role" = 'owner' WHERE "role" IN ('admin', 'hr', 'viewer');--> statement-breakpoint
-- Built-in plans: Professional 3 sites; Enterprise 3 Division Managers and 50 employees.
UPDATE "plans" SET "limits" = "limits" || '{"sites": 3}'::jsonb WHERE "code" = 'professional' AND "is_system";--> statement-breakpoint
UPDATE "plans" SET "limits" = "limits" || '{"divisionManagers": 3, "employees": 50}'::jsonb WHERE "code" = 'enterprise' AND "is_system";
