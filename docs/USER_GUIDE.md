# ComplyHub user guide (HR)

## Roles

| Role | Can do |
| --- | --- |
| Owner | Everything, including adding users and reopening approved or locked months |
| HR | Day-to-day work: masters, people, attendance, payroll, approve, lock, registers |
| Viewer | Look and download only |

## First-time setup (about one hour)

1. **Settings > Company profile**: name, address, PF and ESI codes, CLRA licence and validity, PAN, TAN, GSTIN, signatory. These print on every register.
2. **Statutory rules**: PF, ESI and LWF per state, professional tax slabs, leave policies and TDS slabs are filled in for TN, AP, KA, KL, TS and MH. Ask your compliance expert to check each row and tick *Verified*. When a rate changes, add a new row with a new *Effective from* date instead of editing the old row, so earlier months stay correct.
3. **Masters > Minimum wages**: one row per state, zone, schedule of employment and skill, with Basic and VDA per month. Use *Import CSV* for many rows. When a new notification comes, add rows with the new effective date: every active placement is re-checked automatically.
4. **Masters > Pay components**: arrears, bonus, incentive, night shift, washing, canteen and so on come ready. Add your own: choose Earning or Deduction, how it is calculated, and whether it counts for PF, ESI and TDS.
5. **Masters > Salary templates** (optional): a salary structure per designation. Basic + DA follows the minimum wage (equal, plus a top-up, or fixed); HRA as a % ; conveyance and special allowance fixed. Add allowances under *Template lines*.
6. **Clients**, then **Sites**: each site's state, zone and schedule decide minimum wage, PT, LWF and leave. Set the *wage basis* (calendar days, 26 or 30) and the *weekly off day*.
7. **Employees**: add one by one or *Import CSV* (Employee ID, name, father/spouse, gender, date of birth, Aadhaar, PAN, UAN, ESI number, bank, IFSC, TDS regime and 80C for old regime).
8. **Placements**: put each employee at a site with designation, skill, date of joining and salary (or pick a salary template and leave Basic empty to fill it). The *Minimum wage check* column shows OK, BELOW or Not checked.
9. **Masters > Holidays**: national holidays are there; add state festival holidays.

## Every month

1. **Monthly run > Open a month** (opens it for every active site).
2. **Download the template with your workers**, fill the month totals per worker: days worked, weekly offs, paid holidays, CL, SL, EL, loss-of-pay days, overtime hours. One file for all sites.
3. **Upload and check**. Rows with problems are listed with the line number and reason (unknown worker, more days than the month has, negative numbers, worker not placed at that site, month already locked). Fix and upload again; accepted rows are simply updated. Leave balances update automatically.
4. **Monthly inputs**: one-off amounts for the month (arrears, bonus, incentive, canteen, safety shoes).
5. **Advances and fines**: enter a salary advance, loan, fine or damage with its monthly instalment. Payroll recovers it within the 50% deduction limit; fines are limited to 3% of wages.
6. **Run payroll** for each site or for all sites of the month at once. Check the warnings and totals. You can run it again as often as needed.
7. **Approve payroll**, then **Lock month**. A locked month cannot be changed; the owner can reopen it with a reason, which is kept in the log.
8. **Registers and files**: print or save as PDF the wage register, wage slips, muster roll, deductions and overtime registers, employment register; download the bank file, PF ECR, ESI file and statutory dues.

## People events

- **Salary revision**: pick the worker, the date and the new rates. The old rates are kept and the minimum wage is re-checked.
- **Exits and F&F**: pick the worker, last working day and reason. ComplyHub calculates leave encashment (EL balance x Basic+DA / 26), gratuity (15/26 x Basic+DA x completed years, from 5 years of service), pro-rata bonus (8.33% of up to Rs 7,000 per month this financial year, for wages up to Rs 21,000), less pending advances and notice-pay recovery. The placement is closed and Form XV is ready to print. Pay the last month's salary through the normal monthly payroll.
- **Employment card (Form XIV)**: open the employee and click *Employment card*.

## Data health

The *Data health* page lists workers missing UAN, ESI number, Aadhaar, bank details, date of birth or father's name, wrong-looking IFSC codes and minimum wage problems. Fix these before filing: the PF and ESI files leave out workers without UAN or ESI number, and the bank file leaves out workers without bank details (next to each of these files on *Registers and files* there is a *who was left out* list).

## Reporting a bug

*Settings > Report a bug*: say which screen, the steps, what you expected and what happened. You can follow its status on the same page.

## Install on a phone

Open the site in Chrome (Android) or Safari (iPhone) and choose *Add to Home screen*.
