# Plans, features and limits

One application serves every company. Each company is on a **plan**. The Developer Admin decides
which features and limits each plan has, and can switch single features on or off for one company
without changing its plan. Changes apply at the company's next page; no deploy is needed.

## The four built-in plans (per licence)

| Plan | Super Admin logins | Site HR logins | Division Managers | Sites | Employees | Features |
| --- | --- | --- | --- | --- | --- | --- |
| Basic | 1 | 0 | 0 | no limit | no limit | Upload one sheet, download every document (View, PDF, Excel); statutory setup and archive. Nothing else kept; no approvals, no assistant |
| Standard | 1 | 0 | 0 | 1 | no limit | One site: the employee master with salaries, and either **payroll run here** (attendance and LOP in, payroll out) or the month's **payroll figures uploaded** from the company's own payroll; every register, return and file, statutory flow, assistant. No Quick Generate, HR modules, placements, leave or approvals |
| Professional | 1 | 3 | 0 | 3 | no limit | Every HR, payroll and statutory module, run by the Site HRs: bulk imports, attendance uploads by day, week, half-month or month (or daily marking), payroll, approvals, custom reports |
| Enterprise | 1 | 10 | 3 | 10 | 50 | Professional + divisions with Division Managers, employee portal, mobile check-in / check-out; coming soon: auditor portal, single sign-on, API |

- *Super Admin logins* are the company's Super Admins. Site HR and Division Manager logins have their own limits; employee portal logins count against employees.
- A company can buy **more than one licence** of a plan: every limit multiplies (2 Standard licences = 2 admin logins, 2 sites).
- **Add-ons** on top of the licences, one at a time: an admin login, a Site HR login, a Division Manager login, a site, or **employees in bands of 10** (10, 20, 30 …). Each plan says which add-ons it sells and their monthly and yearly price (built-in: Standard and Basic none, so they buy another licence or move up; Professional admin logins, Site HR logins and sites; Enterprise all five).
- **Packages**: ready-made bundles of add-ons at a discount, for example *Growth pack: 5 sites + 50 employees at 10% off* (built-in, Enterprise). The price is the add-ons at the plan's prices less the discount. Name, contents, discount and plans are editable.
- Every price starts at **0**: set them on *Developer Admin > Plans* and *> Add-on packages*. All prices are before tax; no invoices are made yet.
- Every new company gets **one free month** (`TRIAL_DAYS`, default 30) on the plan it chose at sign-up (Standard if none).
- Features marked *coming soon* can already be put in a plan, so the plan reads right on the licence page, but they do nothing until they are built.
- Sign-up offers only plans that are **active** and **shown on sign-up**. `/signup?plan=professional` preselects a plan.
- A custom plan can still be priced by number of sites or employees in bands; then the number bought is that limit.
## Developer Admin

**Plans** (`/admin/plans`)
- Lists every plan with how many companies use it.
- Open a plan to change its name, description, features (tick boxes), limits per licence (admin logins, Site HR logins, Division Managers, sites, employees; empty = no limit), price bands (a licence plan has one band: the price of one licence) and the **add-ons it sells** with the price of one.
- **New custom plan** copies an existing plan under a new code and name (for example `vendor-gold`). It is hidden from sign-up until you tick *Shown on sign-up*.
- Built-in plans can be edited but not deleted or switched off. A custom plan can be deleted only when no company uses it.

**Add-on packages** (`/admin/packages`): create, edit, take off sale or delete (only when no company has it) a package, with its price per plan.

**Companies > open a company > Plan**
- **Choosing a plan fills everything in at once**, before saving: its features, its limits times the licences plus add-ons, the add-ons and packages it sells, and the price line by line. The company's own switches are cleared when the plan changes.
- Plan, billing (monthly / yearly), licences bought, add-ons, packages and an agreed price (empty = the list total).
- Creating a company shows the chosen plan's limits, add-ons and features under the plan list.
- Each feature: *as plan*, *on* (extra, for example one Enterprise feature for a Professional client) or *off*.
- Limits: empty = as plan, a number = that limit for this company, `-` = no limit.
- **Record payment**: amount and reference. The company becomes active and *Valid till* moves on by one month or one year from today or from the current end date, whichever is later. There is no payment gateway yet; payments are recorded by hand.

**Developer Admin panel** (`/admin`)
- **Dashboard**: companies (active, free month, expired, suspended, unused for 30 days), licences by plan, employees / logins / sites in use, free months and renewals ending soon, revenue (this month, this year, all time, yearly value of active licences, by month), open bugs by priority.
- **Companies**: search and filter by status (Paid, Free demo, Suspended, Archived). Each company page has tabs: *Overview* (edit name, status, dates, contact), *Plan and features* (pick a plan and its features, limits and price fill in at once), *Billing* (record a payment, which extends the licence), *Users*, and *Archive or delete*. Archive signs everyone out and blocks sign-in, keeping the data; from the Archived list you can restore it, or delete it for ever after typing its name.
- **Companies**, **Payments** (each company page lists its payments), **Bug reports** (filter, reply, set status; closing tells the company), **Chat** (one conversation per company, with files), **Notices** (to the Super Admins of every company or of the ticked ones, in the app and by email), **Notifications**, **Email outbox** (every mail and whether it was sent), **Activity log**, **My account** (the single Developer Admin login; there is only one).
- Renewal reminders go to a company's admins 7 days and 1 day before the free month or licence ends, once each. No GST invoices yet.

**Statutory master** (`/admin/acts`): every act and its documents. Tamil Nadu, Karnataka, Kerala, Andhra Pradesh, Telangana and Puducherry in full, the central set for sites in other states, and the four Labour Codes switched off.
- **Add or edit** an act, and add or edit its documents (built-in format, template register, upload file or kept outside). State: one state, *Other states (central acts)*, or **All India (every company)**.
- **Publish to every company** sends new acts, new documents and edits to all plans. A new act goes to companies that work in its state (by their sites, or the states a Basic company picked); it needs at least one document. *Notify* tells their Super Admins in the app and by email what changed.
- The **switch** on an act or a document works at once for every company and tells them. Switching it on again brings it back.
- What a company edited or switched off itself is kept. A company cannot switch on what you switched off.
- **Offer** (they choose Add or Not now) and **Add it for** chosen companies are for single requests.
The Statutory section is open to every plan; generating a document still needs the plan's document features.

**Central masters** (`/admin/masters`, already there before plans)
- Minimum wages, PT slabs, PF / ESI / LWF / bonus rules, leave policies, TDS, holidays and form numbers are kept once and **published** to every company. A company's own edits are kept.

## What a company sees

- The menu shows only what its plan allows.
- Opening a page outside the plan goes to *Settings > Licence* with the message "… is not included in your … plan".
- Downloads and files outside the plan answer **403**. Excel and CLM buttons are hidden when not in the plan.
- *Settings > Licence* shows the plan, status, free month end, valid till, billing, licences, add-ons, packages, the price line by line, the limits (using / allowed), what add-ons it can buy and the feature list.
- *Settings > Users* shows the logins in use of each kind against the limit.
- Going over a limit (adding or importing employees, sites, adding a login of a kind that is full) is refused with a message and nothing is saved. An import that would cross the limit saves no rows. A company already over a limit (for example after moving to a smaller plan) keeps everything; it only cannot add more.
- Basic: the dashboard opens Quick Generate.

## For developers

- Rules (pure, tested): `src/lib/plans.ts`: `FEATURES`, `SYSTEM_PLANS`, `effectiveFeatures`, `effectiveLimits`, `priceFor`, `quote`, `addonProblems`, `packageProblem`, `limitForRole`, `featureForPath`, `featureForResource`, `featuresForDoc`.
- Database: `plans` table and the plan columns on `tenants` (`drizzle/0002_plans.sql`), add-on prices on `plans`, `addons` and `packages` on `tenants`, and the `addon_packages` table (`drizzle/0005_licences_addons.sql`, which also moves the built-in plans to per-licence limits if they had not been priced yet). `services/plans.ts` seeds the built-in plans (`ensurePlans`, run by `db:migrate`; existing rows are never overwritten), works out a company's access and checks limits (`assertLimit`, `withinLimits` which rolls the change back if a limit is crossed).
- Pages: `requireUser("payroll")`. Actions: `requireWriter("payroll")` / `requireOwner(...)`. API routes: `const deny = planDenied(u, "statutory-files"); if (deny) return deny;`.
- **Adding a feature**: add its key to `FEATURES`, put it in plans in `SYSTEM_PLANS` (new installs) and on *Developer Admin > Plans* (existing databases), map its pages in `featureForPath`, and guard its pages, actions and API routes. `tests/plan-guards.test.ts` fails if a page under a plan path or an API route has no guard.
