# Testing ComplyHub

## Automated (run on every push by GitHub Actions)

| Test | What it proves |
| --- | --- |
| `tests/payroll-engine.test.ts` | All 24 workers of `14_Expected_Payroll_Dec2026.csv` (6 states: monthly and daily wage, 26/30/calendar basis, OT, arrears, bonus, incentive, canteen and safety-shoe deductions, festival advance, ESI ceiling and disability ceiling, AP/KA/MH/TS PT, December LWF, new and old regime TDS) match every money column; totals gross 6,21,678.49 and net 5,53,980.49 |
| `tests/attendance-leave-exit.test.ts` | The 24-row 15-column file is accepted; each of the 6 rows in the error file is rejected with the right reason; the old 12-column file is accepted; muster roll puts WO on Sundays and PH on 25 Dec; 72 leave balances match `15_Expected_Leave_Balances_2026.csv`; FT-E010 full and final matches `16_Expected_Exit_FT-E010.csv` |
| `tests/integration.test.ts` (needs `TEST_DATABASE_URL`) | Fresh company, CSV import of the whole test pack, FT-E018 flagged below minimum wage, open month, upload, payroll run twice (advance recovered once), leave balances, bank file leaves out the worker without bank details, ECR and ESI files, approve, lock, locked month refuses changes, reopen, a second company cannot use the first company's sites |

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
