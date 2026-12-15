# Sample data

Everything needed to try ComplyHub end to end. The step-by-step walkthrough that uses these files is
**[docs/STEP_BY_STEP_CHECK.md](../docs/STEP_BY_STEP_CHECK.md)**.

The demo loader (`npm run db:seed-demo`) already loads files 00–11, 17 and 18 into a demo company
called *Sunrise Facility Services Pvt Ltd (demo)* and runs the December 2026 payroll. The other files
are for you to upload through the screens.

| File | Upload where | What it is | What you should see |
| --- | --- | --- | --- |
| 00_Company_Profile.csv | (type into Settings > Company profile) | Company name, address, PAN, GSTIN, PF / ESI codes, CLRA licence, PT / LWF registrations | Printed on every register's letterhead |
| 01_Clients.csv | Clients > Import CSV | 3 principal employers | 3 rows |
| 02_Sites.csv | Sites > Import CSV | 6 sites: TN, KA, MH, TS, AP, KL | 6 rows |
| 03_Minimum_Wages.csv | Minimum wages > Import CSV | 17 minimum wage rows (test values) | 17 rows |
| 04_Pay_Components_new.csv | Pay components > Import CSV | Food allowance, safety shoe deduction | 2 rows |
| 05_Salary_Templates.csv / 06_Template_Lines.csv | Salary templates / Template lines > Import CSV | 2 salary structures | 2 + 3 rows |
| 07_Holidays.csv | Holidays > Import CSV | Christmas, Karnataka Rajyotsava, Maharashtra Day | 3 rows |
| 08_Leave_Policy_new.csv | (reference) | Leave policy per state, already built in | — |
| 09_Employees.csv | Employees > Import CSV | 24 workers; some have gaps on purpose (FT-E016 no UAN, FT-E022 no bank, FT-E023 no Aadhaar) | 24 rows |
| 10_Placements.csv | Placements > Import CSV | Each worker at a site with salary | 24 rows; FT-E018 shows **BELOW** minimum wage |
| 11_Attendance_Dec2026_all_sites.csv | Monthly run > Upload attendance | December 2026, all 6 sites, 15-column format | 24 rows saved |
| 12_Attendance_Dec2026_errors.csv | Monthly run > Upload attendance | 6 wrong rows | All 6 rejected, each with its line number and reason |
| 13_Attendance_Dec2026_old_12col_KL.csv | Monthly run > Upload attendance | The old 12-column format | Accepted |
| 14_Expected_Payroll_Dec2026.csv | (compare) | The correct December payroll | Totals: gross 6,21,678.49, net 5,53,980.49 |
| 15_Expected_Leave_Balances_2026.csv | (compare) | Correct leave balances | Leave balances screen matches |
| 16_Expected_Exit_FT-E010.csv | (compare) | Correct full and final for FT-E010 | Exits screen matches |
| 17_Manual_Monthly_Inputs_Dec2026.csv | (type into Monthly inputs) | Arrears, bonus, incentive, canteen and safety shoe amounts | Already loaded by the demo loader |
| 18_Manual_Advance.csv | (type into Advances and fines) | Festival advance of 3,000 for FT-E003, 1,000 a month | Already loaded by the demo loader |
| 19_Attendance_Nov2026_all_sites.csv | Monthly run > Upload attendance (after opening November 2026) | A second month for 23 workers | 23 rows saved |
| T05_Employees_import_30.csv | Employees > Import CSV | 30 more workers (bulk import practice) | 30 rows |
| Q01_Quick_Generate_sample.csv | Quick Generate > Upload | 10 workers × 2 months, 3 clients in TN, KA, MH (one exit, one without UAN / ESI) | 20 rows ready, no errors |
| Q02_Quick_Generate_with_errors.csv | Quick Generate > Upload | 1 good row and 5 mistakes | 1 ready, 5 errors: no name, 34 days in November, duplicate, month 13, no rate |
| P01_Employees_3000.csv | Employees > Import CSV (in a new company) | 3,000 workers for the scale check | 3,000 rows |
| P02_Placements_3000.csv | Placements > Import CSV | Their placements on the 6 sites | 3,000 rows |
| P03_Attendance_Dec2026_3000.csv | Monthly run > Upload attendance | Their December attendance | 3,000 rows saved |

All names, numbers, Aadhaar, PAN, UAN and bank details are made up. Minimum wages and statutory rates
in these files are **test values**, not the notified rates.
