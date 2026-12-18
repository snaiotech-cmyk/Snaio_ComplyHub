# ComplyHub

Payroll, attendance and labour-law compliance for **manpower vendors** (contract labour suppliers) in India.
Multi-tenant SaaS: one account per customer company, 1 month free demo, then a fixed yearly licence.

This is the standalone web version of the ComplyHub Zoho Creator app (v19). The payroll rules were ported from v19 and are
tested against the v19 test pack: the expected payroll for 24 workers in 6 states matches to the paisa.

## What it does

| Area | Features |
| --- | --- |
| Masters | Clients (principal employers), sites, minimum wages (state, zone, schedule, skill), pay components, salary templates, holidays, bank file layouts |
| Statutory rules | PF / ESI / LWF per state with effective dates, professional tax slabs (monthly and half-yearly states), leave policies, TDS settings and slabs (new and old regime). Seeded for Tamil Nadu, Andhra Pradesh, Karnataka, Kerala, Telangana, Puducherry and Maharashtra |
| People | Employees with KYC, UAN, ESI, bank, TDS regime; placements with automatic minimum wage check; salary revision with history; exit with full and final (gratuity, leave encashment, pro-rata bonus, recoveries); leave balances; accident reports |
| Monthly run | Open month for all sites, one attendance CSV for all sites (15-column and old 12-column formats, validated row by row), monthly inputs (arrears, bonus, deductions), advances / loans / fines with instalments, payroll, approve, lock, reopen with reason |
| Payroll | Pro-rata on calendar / 26 / 30 day basis, daily-wage workers, overtime at 2x, PF with ceiling, ESI with ceiling, disability ceiling and low-wage exemption, PT, LWF, TDS projection, 50% deduction cap, 3% fine cap |
| Registers | Form XXVII/XVII wage register, XXVIII/XIX wage slips, XVI muster roll (day-wise, built from totals), XXVI/XIII employment register, XXIX deductions/fines/advances, XXIII overtime, XIV employment card, XV service certificate, statutory dues summary, client audit (CLM) pack. Print or save as PDF |
| Returns | Form XXIV half-yearly return, ESI Form 11 accident register, Equal Remuneration Form D, Bonus Forms C and D, Maternity Benefit Form A, LWF Form D. Every register and return downloads as PDF and Excel, one by one or as a ZIP pack; form numbers per state come from the form-number master |
| Locked months | An approved or locked month refuses attendance uploads, payroll runs (single and bulk), monthly inputs, advance changes and accident / maternity entries dated in it. Its registers keep that month's worker, site and letterhead details (snapshot), so later master edits do not change them |
| Quick Generate (Basic plan) | Registers, returns and the CLM file straight from one 24-column sheet, without masters or a monthly run |
| CLM export | One Excel workbook in a fixed layout for client CLM / audit tools ([docs/CLM_EXPORT.md](docs/CLM_EXPORT.md)) |
| HR letters and documents | Offer letter, NDA, appointment letter and any other letter from templates the company edits, printed on its letterhead; Aadhaar, bank and other papers uploaded at onboarding, checked by HR and kept on the employee record |
| Guidance | Setup wizard, monthly guide map (next task, overdue and missed steps, owner sign-off, sent to auditor), joining workflow with document checklist, Employee ID search-and-fill in every form |
| Files | Bank salary file (generic or per-bank layout), PF ECR 2.0 text file, ESI monthly contribution file (Excel or CSV), payroll export, PT summary |
| Dashboard | Today's tasks, site-wise headcount with red badges for problems, payroll trend, dues, workers by state/skill/gender, data health, months not locked, contracts ending |
| Central masters | Super admin keeps minimum wages, statutory rules and form numbers centrally and publishes them to every company (company overrides are kept) |
| Plans | Basic, Standard, Professional (priced by sites), Enterprise (priced by employees), monthly or yearly, one free month. Developer Admin edits plans, makes custom plans and switches single features or limits per company ([docs/PLANS.md](docs/PLANS.md)) |
| Platform | Sign-up with free month, users and roles (owner, HR, viewer), activity log, in-app bug tracker, super admin for companies, licences and bugs, installable as a phone app (PWA) |

## Stack

Next.js 16 (App Router, server actions) · TypeScript · PostgreSQL 16 · Drizzle ORM · self-hosted login (bcrypt, database sessions) ·
plain CSS gradient theme · Vitest · Docker Compose with Caddy (HTTPS) and nightly `pg_dump` backups to S3 / Cloudflare R2.

## Run it on your computer

Needs Node 22 or newer. No PostgreSQL or Docker install is needed: `npm run db:local` runs a local
PostgreSQL 16 (keep that window open). The full walkthrough with sample data is
**[docs/STEP_BY_STEP_CHECK.md](docs/STEP_BY_STEP_CHECK.md)**.

```bash
npm install
npm run db:local                 # window 1: local database on port 54329
cp .env.example .env            # window 2: set DATABASE_URL=postgres://complyhub:complyhub@localhost:54329/complyhub
npm run db:migrate
npm run superadmin -- admin@example.com "Admin" 'a-long-password'
npm run db:seed-demo -- demo@example.com 'DemoPassword2026'   # optional demo company
npm run dev                      # http://localhost:3000
```

## Tests

```bash
npm test                         # payroll engine, attendance, leave, exit (no database needed)
npm run test:db                  # + full monthly run on a throwaway Postgres database (TEST_DATABASE_URL)
npm run typecheck
```

## Deploy

See **[docs/DEPLOY_HOSTINGER.md](docs/DEPLOY_HOSTINGER.md)**: Hostinger KVM 2 Mumbai, Docker Compose, HTTPS, firewall,
backups, updates, restore.

## Documents

- [docs/USER_GUIDE.md](docs/USER_GUIDE.md): for HR users, step by step
- [docs/DEVELOPER_GUIDE.md](docs/DEVELOPER_GUIDE.md): code layout, payroll rules, adding a screen or a state
- [docs/TESTING.md](docs/TESTING.md): automated tests and the manual test checklist (3 gates)
- [docs/PLANS.md](docs/PLANS.md): plans, features, limits, prices and the Developer Admin plan screens
- [docs/CLM_EXPORT.md](docs/CLM_EXPORT.md): sheets and columns of the CLM export file
- [docs/STEP_BY_STEP_CHECK.md](docs/STEP_BY_STEP_CHECK.md): run it locally and check all 18 requirements with [sample-data/](sample-data/README.md)

## Open decisions (placeholders in `.env`)

Product name / domain (`PRODUCT_NAME`, `APP_DOMAIN`), the selling GST entity (`SELLER_GST_ENTITY`, `SELLER_GSTIN`) and the
yearly price (`YEARLY_PRICE_INR`). A compliance expert tests the whole application, rates and form numbers included, before go-live (docs/TESTING.md, gate 3).
