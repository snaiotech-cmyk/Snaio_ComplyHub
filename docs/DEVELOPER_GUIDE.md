# ComplyHub developer guide

## Layout

```
src/
  app/
    (auth)/            login, signup, logout (server actions)
    (app)/             everything a company user sees; layout.tsx = sidebar + licence banner
      r/[resource]/    generic list / add / edit / import screens driven by src/lib/resources.ts
      monthly/         monthly run: open month, attendance upload, payroll, approve, lock, reopen
      reports/         registers (print/[doc]) and file downloads
      guide/ setup/    monthly guide map and setup wizard (pure rules in lib/guide.ts)
      quick/           Quick Generate batches (lib/quick.ts + services/quick.ts)
      joining/         joining workflow (services/joining.ts)
      exits/ revisions/ bugs/ settings/ dashboard/ data-health/ compliance/
    admin/             super admin: companies, licences, bug reports, central masters (admin/masters)
    api/               docs/[doc] (PDF, Excel, ZIP pack), clm, quick/*, lookup (Employee ID search), statutory files, health check
  components/          small shared UI (forms, nav, badges)
  lib/
    payroll/engine.ts  THE payroll calculation (pure function, no database)
    payroll/round.ts   half-up rounding identical to the Creator app
    attendance.ts      attendance CSV parser/validator and muster builder (pure)
    leave-exit.ts      leave accrual and full-and-final rules (pure)
    seeds.ts           default statutory masters copied into each new company
    resources.ts       field definitions for 19 screens
    db/schema.ts       PostgreSQL tables (Drizzle)
    registers/         document engine: types (RegRow), builders.ts and person.ts (pure DocModel builders),
                       load.ts (database -> RegRow, form numbers, snapshots), render-pdf.ts, render-xlsx.ts, clm.ts
    services/          database work: monthly run, records/CSV, outputs, dashboard, people, snapshot, central,
                       guide, tasks, quick, joining, logo
    auth.ts licence.ts tenant-setup.ts
drizzle/               SQL migrations (generated)
scripts/               migrate, create-superadmin, seed-demo (bundled to dist-scripts/*.cjs for Docker)
tests/                 vitest; fixtures = the v19 test pack CSVs
deploy/                Caddyfile, backup container, server-setup, update, restore
```

## Multi-tenancy

Every business table has `tenant_id`. Every query adds `eq(table.tenantId, user.tenantId)`; the generic record service does
it in one place (`services/records.ts`). Users get their tenant from the session; nothing takes a tenant id from the browser.
Records from another company return 404 (tested in `tests/integration.test.ts`, "keeps companies apart").

## Auth

bcrypt (cost 12) passwords, random 256-bit session token in an httpOnly SameSite=Lax cookie (Secure when `APP_URL` is https),
SHA-256 of the token stored in `sessions`, 7-day expiry. 5 wrong passwords lock the account for 15 minutes. Server actions
check the role on every call (`requireWriter`, `requireOwner`, `requireSuperAdmin`); an expired demo or licence makes the
company read-only. Next.js server actions reject cross-origin posts.

The email is the unique login. An email one-time code (`services/otp.ts`) is used only twice: the first sign-in of a new
user (`users.email_verified_at` is empty, so `/login` sends them to `/verify`) and a forgotten password (`/forgot` →
`/reset`). Codes are 6 digits, 10 minutes, 5 tries, one per minute; only hashes are stored, and the browser holds a
random ticket (`ch_otp` cookie) naming the code. A password reset ends every session of that user. `/forgot` answers the
same whether or not the email exists.

### Messages between companies and the Developer Admin

- `services/mail.ts`: `sendMail` never throws; every mail is logged in `email_outbox` (sent / failed / not-configured).
  SMTP comes from Developer Admin > Email settings (`platform_settings` key `mail`, password sealed with
  `lib/secret-box.ts`, AES-256-GCM keyed from `APP_SECRET` or `DATABASE_URL`), else from the `SMTP_*` env vars.
  Settings are cached for 30 s and reloaded on save. Sign-in codes are not kept in the outbox once email is set up.
- `services/notify.ts`: `notifyCompany` (that company's admins only) and `notifyDevelopers`, each in the app
  (`notifications`, `dedupe_key` stops repeats) and by email. `sendNotice` = Developer Admin notices.
- `services/bugs.ts` (High / Medium / Low, replies both ways, closing tells the company, a company reply reopens),
  `services/chat.ts` (one conversation per company, attachments up to 5 MB checked by content, served by
  `/api/chat-file/[id]`), `services/platform.ts` (dashboard numbers, payments, renewal reminders 7 and 1 days before).
- Chat and notifications are for the company Super Admin (role `owner`) only; Site HR and Division Managers do not see them.

### Roles and site-only data

- Role rules are pure, in `src/lib/roles.ts`: labels, which screens (`roleAllowsPath`) and resources (`roleAllowsResource`) a
  scoped role (`division`, `sitehr`) may open, who may create and manage whom, `scopedBlock`, `effectiveSites`.
- `getCurrentUser` loads `allowedSiteIds` (`user_sites` for a Site HR, `division_sites` for a Division Manager; null = all
  sites) and `siteIds`, the sites this request works on (the site opened from */sites*, cookie `ch_site`, else all allowed).
- `src/proxy.ts` puts the path in `x-ch-path`; `requireUser` sends a scoped role away from screens it may not open. API
  routes use `roleDenied(u, allowed)`.
- Every screen and service a scoped role can reach takes `siteIds` and filters by it (`siteCondition` in
  `services/records.ts`, `assertPlacementInSites`, `assertPeriodInSites`, `importAttendance`, `dashboard`, `navBadges`).
  Documents get `scopeSites` from the server, never from the URL. A new screen open to scoped roles must do the same.
- Users and divisions: `src/lib/services/users.ts`. Tests: `tests/roles-sites.test.ts`.

### Daily attendance, transfers and the employee portal

- `daily_attendance` (one row per placement per day; `source` manual or checkin), `transfers`, `checkins`, and
  `users.employee_id` (migration `0008_daily_transfers_portal`).
- `services/daily.ts`: `saveDay`, `dayRoster`, `monthGrid`, `rollUpMonth` (writes the month's `attendance` row from the days,
  keeps the codes as `muster_codes`, sets the period to Attendance Validated, posts leave) and `runMonth` (roll up and run
  payroll per site). Unmarked past days count as absent; days still to come (`~`) are not counted. `localToday()` is India time.
- `services/transfers.ts`: request (from the user's own sites), `mayDecide` (owner / hr / a division over both sites),
  approve (ends the old placement the day before, saves a new one through `saveRecord` so the minimum wage is re-checked).
- Employee portal: role `employee` (`lib/roles.ts`), `requireEmployee()` in `lib/auth.ts`, pages under `src/app/me`, data in
  `services/portal.ts` (every query is limited to the login's `employeeId`). `requireUser` sends an employee to `/me`;
  `homeFor(role)` picks the landing page. Employee logins are not counted in `usage().users`.
- Site HR menu: `SITE_HR_NAV` in `src/app/(app)/layout.tsx`. Tests: `tests/daily-transfers-portal.test.ts`.

### HR letters and uploaded documents

- `lib/hr-templates.ts` (pure): ready-made texts, `PLACEHOLDERS`, `fillTemplate`. `services/letters.ts`: `buildLetter` fills a template
  for a candidate or employee, `letterText` is the email version. Pages: `/hr/[id]/offer`, `/hr/letter/[template]?candidate=|employee=`.
- `employee_files` (migration 0019) and `services/employee-files.ts`: every function checks the company and the user's sites.
  `/api/employee-file/[id]` serves a file and logs the opening. Tests: `tests/letters-files.test.ts`.

### Dashboards

`src/lib/insights.ts` (pure: wage months, age bands, attrition, `buildAlerts`) and `services/insights.ts`
(`strategy`, `people`, `statutoryDash`, `licenceDash`, all scoped by site ids). `/dashboard?tab=` picks the panel
(`app/(app)/dashboard/panels.tsx`); the Site HR always gets `SiteHrHome`. Charts are CSS / SVG in
`components/charts.tsx` (no chart library).

### Statutory section (acts library)

- `src/lib/statutory.ts` (pure): document kinds (builtin, template, file, reference), the template column catalogue
  `FIELDS` (keys are stored in templates: never rename one), `templateRegister` (Sl no + columns, per site-month
  pages with contractor / principal employer meta, totals, "only rows where") and the starting library `TN_LIBRARY`.
- Tables `acts`, `act_documents` (tenant-scoped with `central_id` / `overridden` like the central masters),
  `act_choices` (a company's Add / Not now per central act) and `generated_docs` (history).
- `services/statutory.ts`: the platform tenant holds the central library (`ensureLibrary` seeds it); a company gets
  the starting set on its first visit (`ensureCompanyActs`); later central acts are offered (`offerAct`, notify) or
  assigned (`assignAct`); `publishActs` pushes central edits to company copies that were not changed.
- A template document's code is its document key: `/api/docs/<code>` and `/reports/print/<code>` build it through
  `buildDocument`, which falls back to `templateDoc` when the key is not a built-in. `logGenerated` is called by
  `/api/docs`, `/reports/print` and `/api/files`.

## Payroll rules (src/lib/payroll/engine.ts)

1. Paid days = worked + weekly offs + paid holidays + leave (CL+SL+EL, or Paid_Leave_Days in the old file), capped at days in month.
2. Divisor = site wage basis: calendar days, 26 or 30. Monthly heads are multiplied by min(paid / divisor, 1). Daily workers: rate x paid days; contract rate = daily x 26.
3. OT = (Basic + DA) / divisor / 8 x OT multiplier (2) x hours. Daily: rate / 8 x 2 x hours.
4. Template lines (fixed, % of Basic, % of Basic+DA; prorated if flagged) and monthly inputs are added as other earnings / deductions with their PF, ESI and TDS flags.
5. EPF = 12% of the PF wages (`pfWagesOf`). Rules before September 2026: earned Basic + DA + components marked for PF, capped at the ceiling. From September 2026 (`epf_wage_basis` = "All except HRA"): when the salary's Basic + DA is below Rs 25,000, the other monthly components (conveyance, special, other allowances) are added up to Rs 25,000; HRA, overtime and components marked "Never counts for PF" (bonus, incentive) are not. At or above Rs 25,000 nothing is added. Employer share uses the same wages.
6. ESI only if the contract rate is within the ceiling (21,000, or 25,000 for disabled workers): 0.75% / 3.25% of (gross minus non-ESI components), each rounded up to the rupee; employee share is nil when the average daily wage is 176 or less.
7. PT from the state slabs. Half-yearly states deduct once per half-year (Tamil Nadu in August and January, rule 277(2); Kerala and Puducherry in September and March) on the gross of April-September or October-March: earned months from payroll, months still to come at the monthly salary; a month worked but not in ComplyHub counts at the monthly salary, with a warning. Monthly states use the contract rate; February amount where set.
8. LWF in the state's LWF months.
9. TDS = ((contract rate + other earnings - non-taxable) x 12 - standard deduction [- 80C and other declarations, old regime]) on the slabs, minus rebate when within the limit, plus 4% cess, / 12, rounded. Can be overridden per worker (manual TDS).
10. Advances and fines are recovered up to the instalment, the balance, and the room left under the 50% deduction cap; fines are capped at 3% of gross.
11. Salary from the CTC (`payroll/ctc.ts`): a salary template with `ctc_structure` splits the CTC; the employer's PF and ESI are inside it and the special allowance is the balance. The company profile says when the bonus is paid: "Monthly" adds it to each month's pay as component BON.
12. Net = gross - (PF + ESI + PT + LWF + TDS + recoveries + other deductions). CTC = gross + employer PF + employer ESI + employer LWF.

Running payroll again replaces that month's rows and recoveries, so advance balances are never recovered twice.

## Adding things

- **A field on an existing screen**: add the column in `db/schema.ts`, run `npm run db:generate -- --name <change>`, add the field to `resources.ts`. The list, form, CSV import and export pick it up.
- **A new master screen**: add a table with `tenant_id`, add a `ResourceDef` in `resources.ts`, add a link in `app/(app)/layout.tsx`.
- **A new state**: add it to `STATES` and `STATE_CODES` in `seeds.ts`, with PT, LWF and leave seeds. Existing companies get the new rows by adding them on the rules screens (or a one-off script calling the same inserts).
- **A new register or return**: add an entry to `lib/docs.ts` (key, act, scope, default form number and per-state form numbers). Then add a pure builder `(ctx: BuildCtx) => DocModel` to `PERIOD_BUILDERS` in `registers/builders.ts`, or `(ctx: PersonCtx) => DocModel` to `PERSON_BUILDERS` in `registers/person.ts`. The HTML view, PDF, Excel, ZIP pack and Quick Generate all pick it up. Add a row to the central form-number master with `verified = false`.
- **A new monthly guide step**: add it to `MONTH_STEPS` in `lib/guide.ts`. If its own screen completes it, call `markTask` / `markTaskForPeriods` there.

## Locked months and snapshots

Approving a month stores a snapshot of each worker's employee, placement and site details and the company letterhead (`services/snapshot.ts`). `loadRegRows` uses the snapshot for any approved or locked period, so later edits do not change those registers. `services/records.ts` refuses adding, changing or deleting monthly inputs, advances with recoveries, and accident or maternity entries that fall in an approved or locked month; `services/monthly.ts` refuses attendance and payroll for those months. Reopening (owner only, with a reason) drops the snapshot.

## Central masters

The platform tenant (status `platform`) holds the central minimum wages, statutory rules and form numbers. `services/central.ts` `publishCentral` copies them into every company and skips rows the company has overridden. A dry run returns the counts first.

## Plans and features

Each page, action and API route checks the company's plan: `requireUser("payroll")`, `requireWriter(feature)`,
`requireOwner(feature)`, and `planDenied(u, ...features)` in API routes. Guards sit in each page, not in the layout,
because layouts do not run again on client navigation. Limits use `withinLimits` / `assertLimit` from `services/plans.ts`.
`tests/plan-guards.test.ts` fails when a page or API route has no guard. Details and "adding a feature": [PLANS.md](PLANS.md).

## Database changes

```bash
npm run db:generate -- --name add_something    # writes drizzle/000N_add_something.sql
npm run db:migrate                              # applies it locally
```

Commit the SQL file. Production applies it automatically when the container starts.

## Tests

`npm test` runs the pure tests (payroll engine against `14_Expected_Payroll_Dec2026.csv`, attendance errors, muster, leave, exit).
`npm run test:db` also runs `tests/integration.test.ts` on a real database: it imports the v19 test pack through the
same CSV importers the screens use, uploads attendance, runs payroll twice, and checks payroll, leave balances, bank / ECR / ESI
files, lock and reopen, and company isolation. CI (`.github/workflows/ci.yml`) runs both plus a production build.
The database tests also include `integration-docs`, `joining` and `performance` (3,000 workers through a whole month). See `docs/TESTING.md`.

### Roles and company archive

- Four company roles: `owner` (shown as **Super Admin**: everything, licence, final approvals), `division` (Division Manager,
  Enterprise), `sitehr` (Site HR, Professional and Enterprise) and `employee` (portal, Enterprise). `isCompanyAdmin(role)`
  is true for `owner`. Migration 0011 turned the old `admin`, `hr` and `viewer` logins into `owner`.
- The platform role `superadmin` is labelled **Developer Admin** on screen.
- `tenants.archived_at`: set by `archiveCompany` (`lib/services/companies.ts`), which also deletes the company's sessions.
  `verifyLogin` and `getCurrentUser` refuse archived companies. `deleteCompanyForever` needs the company archived and its
  name typed; the tenant row's cascades remove every record. Archived companies are left out of the dashboard, notices,
  acts offers and renewal reminders.
- UI: `components/nav.tsx` (folding menu sections remembered in localStorage, Ctrl+K palette), `components/icons.tsx`,
  `components/user-foot.tsx`. The theme lives in `app/globals.css` (dark-glass sidebar, glass top bar).

### Developer Admin, chat and plan switches

- **One Developer Admin login** (role `superadmin`). There is no team page; `scripts/create-superadmin.ts` refuses a second
  email and only resets the existing login's password. The login's own password is changed on `/admin/account`.
- **Chat** (`components/chat-view.tsx`): messenger-style thread (date dividers, read ticks, image previews, Enter to send,
  refresh every 8 s). `/admin/chat` is a two-pane list + thread; `chatInbox` returns each company's last message.
- **Feature switches** (`components/feature-switches.tsx`): mode `plan` posts `feature=<key>` per switch on; mode `company`
  posts `f_<key>=on|off` only where the company differs from its plan. `lib/plan-form.ts` reads the company plan fields for
  both the company Plan tab and "New company". A new custom plan loads the chosen plan's features, limits and add-ons.

## Exit steps, maternity and the employment form (December 2026)

- `services/people.ts`: `startExit` (Initiated) > `approveExit` > `completeExit` (closes the placement, recalculates the figures) > `payExit`. `lettersAllowed` in `leave-exit.ts` decides who gets the service certificate and the `experience` letter.
- `lib/maternity.ts` gives the leave length and the days in a month. Attendance keeps ML days in their own column; payroll uses them, or the LOP days inside a recorded leave. `calculatePayroll` decides who pays (ESI wage ceiling, or `paid_by`) and stores `maternity_days` and `maternity_pay`.
- `services/employment-form.ts`: `/join/<token>` is public. Only the SHA-256 of the token is stored; only the person's own fields can be written.

## Bank templates, filing papers and documents per site (December 2026)

- `services/bank-templates.ts`: the uploaded .xlsx is stored as it is; `guessToken` matches the headings; `fillBankTemplate` writes the rows under them. `bankSheet` in `registers/builders.ts` is the letter to the bank (not part of the register pack).
- `services/filings.ts` and `lib/filings.ts`: papers per wage month; `pf-proof` and `esi-proof` on the guide map read them (from wage month November 2026, `since`).
- `site_doc_offs` holds only what is switched off for a site. `allowedPeriods` in `services/site-docs.ts` is checked by `buildDocument`, so a switched-off document cannot be made from any screen.
- `lib/masters-guide.ts` holds the help text of every master.

## Official formats (December 2026)

`registers/official.ts` holds the expert's layouts. A model with `official: true` has no letterhead; `boxes`, `rule`, `table.groups` (grouped headings) and `table.numbers` (column numbers) are drawn by the HTML, PDF and Excel renderers. Keep the heading wording as in the prescribed form.

`registers/clra.ts` (contract labour forms) and `registers/returns.ts` (bonus, welfare fund, profession tax) follow the published rules; the source of each layout is named at the top of the file. Tamil Nadu's layout is used when the form-number master says XXVI, XXVII or XXVIII. `sign` sets who signs, `paper: "A3"` the paper, and `fyHalf` on a `DocDef` makes the half-years April-September and October-March.
