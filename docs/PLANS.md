# Plans, features and limits

One application serves every company. Each company is on a **plan**. The Super Admin decides
which features and limits each plan has, and can switch single features on or off for one company
without changing its plan. Changes apply at the company's next page; no deploy is needed.

## The four built-in plans

| Plan | Price by | Limits (built-in defaults) | Features |
| --- | --- | --- | --- |
| Basic | one licence | 1 user | Quick Generate, PDF |
| Standard | one licence | 3 users | Basic + Excel, registers, returns, CLM file, masters, payroll, statutory files (bank, ECR, ESI), joining, exits, activity log |
| Professional | number of sites (bands 1–5, 6–10, 11+) | sites = number bought | Standard + site-wise HR access, daily attendance, shifts, approvals, biometric import, report builder, WhatsApp (coming soon) |
| Enterprise | number of employees (bands 1–10, 11–20, 21–30, 31+) | employees = number bought | Professional + divisions with Division Managers, employee portal, mobile check-in / check-out, auditor portal, single sign-on, API (coming soon) |

- Every plan has a **monthly** and a **yearly** price per band. All prices start at **0**: set them on *Super Admin > Plans*.
- Every new company gets **one free month** (`TRIAL_DAYS`, default 30) on the plan it chose at sign-up (Standard if none).
- Features marked *coming soon* can already be put in a plan, so the plan reads right on the licence page, but they do nothing until they are built.
- Sign-up offers only plans that are **active** and **shown on sign-up**. `/signup?plan=professional` preselects a plan.

## Super Admin

**Plans** (`/admin/plans`)
- Lists every plan with how many companies use it.
- Open a plan to change its name, description, features (tick boxes), limits (users, sites, employees; empty = no limit) and price bands (from, to, monthly price, yearly price; empty *to* = and above).
- **New custom plan** copies an existing plan under a new code and name (for example `vendor-gold`). It is hidden from sign-up until you tick *Shown on sign-up*.
- Built-in plans can be edited but not deleted or switched off. A custom plan can be deleted only when no company uses it.

**Companies > open a company > Plan**
- Plan, billing (monthly / yearly), quantity (sites for Professional, employees for Enterprise) and an agreed price (empty = list price from the bands).
- Each feature: *as plan*, *on* (extra, for example one Enterprise feature for a Professional client) or *off*.
- Limits: empty = as plan, a number = that limit for this company, `-` = no limit.
- **Record payment**: amount and reference. The company becomes active and *Valid till* moves on by one month or one year from today or from the current end date, whichever is later. There is no payment gateway yet; payments are recorded by hand.

**Central masters** (`/admin/masters`, already there before plans)
- Minimum wages, PT slabs, PF / ESI / LWF / bonus rules, leave policies, TDS, holidays and form numbers are kept once and **published** to every company. A company's own edits are kept.

## What a company sees

- The menu shows only what its plan allows.
- Opening a page outside the plan goes to *Settings > Licence* with the message "… is not included in your … plan".
- Downloads and files outside the plan answer **403**. Excel and CLM buttons are hidden when not in the plan.
- *Settings > Licence* shows the plan, status, free month end, valid till, billing, quantity, price, the limits (using / allowed) and the feature list.
- Going over a limit (adding or importing employees, sites, adding users) is refused with a message and nothing is saved. An import that would cross the limit saves no rows.
- Basic: the dashboard opens Quick Generate.

## For developers

- Rules (pure, tested): `src/lib/plans.ts`: `FEATURES`, `SYSTEM_PLANS`, `effectiveFeatures`, `effectiveLimits`, `priceFor`, `featureForPath`, `featureForResource`, `featuresForDoc`.
- Database: `plans` table and the plan columns on `tenants` (`drizzle/0002_plans.sql`). `services/plans.ts` seeds the built-in plans (`ensurePlans`, run by `db:migrate`; existing rows are never overwritten), works out a company's access and checks limits (`assertLimit`, `withinLimits` which rolls the change back if a limit is crossed).
- Pages: `requireUser("payroll")`. Actions: `requireWriter("payroll")` / `requireOwner(...)`. API routes: `const deny = planDenied(u, "statutory-files"); if (deny) return deny;`.
- **Adding a feature**: add its key to `FEATURES`, put it in plans in `SYSTEM_PLANS` (new installs) and on *Super Admin > Plans* (existing databases), map its pages in `featureForPath`, and guard its pages, actions and API routes. `tests/plan-guards.test.ts` fails if a page under a plan path or an API route has no guard.
