# Testing ComplyHub

## Automated (run on every push by GitHub Actions)

| Test | What it proves |
| --- | --- |
| `tests/payroll-engine.test.ts` | All 24 workers of `14_Expected_Payroll_Dec2026.csv` (6 states: monthly and daily wage, 26/30/calendar basis, OT, arrears, bonus, incentive, canteen and safety-shoe deductions, festival advance, ESI ceiling and disability ceiling, AP/KA/MH/TS PT, December LWF, new and old regime TDS) match every money column; totals gross 6,21,678.49 and net 5,53,980.49 |
| `tests/attendance-leave-exit.test.ts` | The 24-row 15-column file is accepted; each of the 6 rows in the error file is rejected with the right reason; the old 12-column file is accepted; muster roll puts WO on Sundays and PH on 25 Dec; 72 leave balances match `15_Expected_Leave_Balances_2026.csv`; FT-E010 full and final matches `16_Expected_Exit_FT-E010.csv` |
| `tests/integration.test.ts` (needs `TEST_DATABASE_URL`) | Fresh company, CSV import of the whole test pack, FT-E018 flagged below minimum wage, open month, upload, payroll run twice (advance recovered once), leave balances, bank file leaves out the worker without bank details, ECR and ESI files, approve, lock, locked month refuses changes, reopen, a second company cannot use the first company's sites |
| `tests/registers.test.ts` | Every register and return builder: Form XXIV, ESI Form 11, ER Form D, Bonus C and D (8.33%, Rs 100 minimum, 30-day rule, ceiling = higher of Rs 7,000 or minimum wage), Maternity Form A, LWF Form D; PDF and Excel render |
| `tests/guide.test.ts` | Guide map states (done, next, due, overdue, missed, not needed), owner-only sign-off, auditor note, setup wizard progress |
| `tests/quick.test.ts` | Quick Generate sheet: loose headers, line-numbered errors, duplicates, days within month, PF only with UAN, ESI only with ESI number |
| `tests/integration-docs.test.ts` (database) | Bonus ceiling on real data, all period documents, half-year / FY / year returns, approved months keep their details, locked-month edit guards, Employee ID lookup, guide, setup and dashboard, Quick batch and CLM file, central masters publish keeps company overrides |
| `tests/letters-files.test.ts` (part database) | Letters filled from the company's templates, offer email, uploads at onboarding, verify and remove, other sites and companies refused |
| `tests/statutory-publish.test.ts` (part database) | The statutory master reaching companies: new state and all-India acts on every plan, edits, off and on again, a company's own choices kept, notifications |
| `tests/expert-payroll.test.ts` (part database) | PF on the new wage definition, PT on the half-year's earnings, salary from the CTC, monthly bonus, minimum wages on one screen, schedules, vendor code, CLRA tick |
| `tests/expert-hr.test.ts` (part database) | Exit steps and letters, maternity paid by ESI or the company, employment form link |
| `tests/expert-files.test.ts` (part database) | Bank sheet and own bank template, PF and ESI papers, documents per site, masters list |
| `tests/expert-formats.test.ts` (part database) | The expert's official formats: headings, numbers, notes, Form XXIX from real advances |
| `tests/joining.test.ts` (database) | Next Employee ID, one form for worker + placement, under-18 and rate checks save nothing, document checklist, complete, joining letters, company isolation |
| `tests/plans.test.ts` | Plan rules: features of each built-in plan, per-company on / off, limits (quantity sets the sites or employees limit, overrides, no limit), price bands monthly and yearly, licence extension by cycle, page and document to feature mapping |
| `tests/plan-guards.test.ts` | Every page and action under a plan path calls its feature guard, and every API route calls `planDenied` |
| `tests/plans-db.test.ts` (database) | Built-in plans seeded without overwriting edits, new company on Standard with a free month, Basic features only, per-company switches, an import over the employee limit saves nothing, sites and users limits, custom plans, agreed price, recording a payment |
| `tests/performance.test.ts` (database) | 3,000 workers: import, attendance, payroll for all sites, approve + lock, wage register and slips as PDF and Excel, dashboard and guide within set time limits. Timings are printed. On a Windows laptop the whole month took about 20 seconds. The slowest step was 3,000 wage slips as PDF, about 8 seconds |

## Manual test gates

Use the demo company (`seed-demo`) or load `tests/fixtures/00`-`18` through the screens in that order.

### Gate 1: screens and bugs (your team)

- [ ] Sign up, sign in, sign out; 5 wrong passwords lock for 15 minutes
- [ ] Every menu item opens without an error on desktop and on a phone
- [ ] Add, edit and delete a client, site, employee, placement; required fields are enforced
- [ ] Import CSV for employees with one bad row: good rows saved, bad row reported with its line number
- [ ] Export CSV from each list opens in Excel
- [ ] Viewer user cannot change anything; HR user cannot reopen a locked month
- [ ] Report a bug, see it in super admin, update its status, see the status back in the company

### Gate 2: functional (functional team)

- [ ] Upload `11_Attendance_Dec2026_all_sites.csv`: 24 rows saved
- [ ] Upload `12_Attendance_Dec2026_errors.csv`: 6 rows rejected with clear reasons
- [ ] Monthly inputs `17_...csv` and advance `18_...csv` entered
- [ ] Run payroll for all 6 sites; compare the payroll export with `14_Expected_Payroll_Dec2026.csv`
- [ ] Wage register, slips, muster roll, deductions and OT registers print correctly on A4 landscape
- [ ] Bank file, PF ECR and ESI file download; left-out lists show FT-E022 (bank), FT-E016 (UAN)
- [ ] Approve, lock, try to upload again (refused), reopen with reason, reason is in the log
- [ ] Exit FT-E010 on 31-Dec-2026: gratuity 80,769, bonus 5,248, net matches `16_...csv` (EL balance depends on leave posted)
- [ ] Salary revision for FT-E018 to minimum wage: check changes from BELOW to OK

### Gate 3: expert approval (compliance expert)

- [ ] PF, ESI, LWF rows per state verified and ticked
- [ ] PT slabs per state and local body verified (TN slabs per Chennai Corporation from April 2024)
- [ ] Minimum wages entered from current notifications for each state, zone, schedule and skill used
- [ ] Leave policies per state Shops and Establishments / Factories rules
- [ ] TDS slabs and rebate for the financial year
- [ ] Register formats (XVI, XXVI, XXVII, XXVIII, XXIX, XXIII, XIV, XV) acceptable to inspectors in each state
