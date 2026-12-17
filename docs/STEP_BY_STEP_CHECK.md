# Run ComplyHub on your computer and check it step by step

This guide runs the app on a Windows laptop with no Docker and no PostgreSQL install. Then it checks
each of the 18 requirements with the files in [`sample-data/`](../sample-data/README.md).
Tick each box as you go. If a result is different, note the step number and use *Report a bug*.

---

## Part A: start the app

### A1. One-time install (about 5 minutes)

1. Install **Node.js 22 or newer** from https://nodejs.org (LTS).
2. Open **PowerShell** and get the code:
   ```powershell
   git clone https://github.com/<your-account>/<repo>.git F:\snaio_complyhub   # or use the folder you already have
   cd F:\snaio_complyhub
   git checkout feature/requirements-complete
   npm install
   ```
3. Create the settings file `.env` in the project folder with these lines:
   ```
   DATABASE_URL=postgres://complyhub:complyhub@localhost:54329/complyhub
   APP_URL=http://localhost:3000
   ALLOW_SIGNUP=true
   TRIAL_DAYS=30
   ```

### A2. Start the database (window 1, keep it open)

```powershell
cd F:\snaio_complyhub
npm run db:local
```
Wait for **"Local database is running"**. The data is kept in the `.local-db` folder, so it is still
there after a restart.

### A3. First time only: tables, admin and demo company (window 2)

```powershell
cd F:\snaio_complyhub
npm run db:migrate
npm run superadmin -- admin@local.test "Developer Admin" "SuperAdmin@2026"
npm run db:seed-demo -- owner@demo.test "Demo@12345"
```
The last command prints 9 import lines and then **"Demo company #2 ready"**. The demo company is
*Sunrise Facility Services Pvt Ltd (demo)*: 24 workers, 6 sites in 6 states, and December 2026
payroll already run.

### A4. Start the app (window 2)

```powershell
npm run dev
```
Open **http://localhost:3000** in Chrome.

| Who | Email | Password |
| --- | --- | --- |
| Company owner (demo company) | owner@demo.test | Demo@12345 |
| Developer Admin (platform) | admin@local.test | SuperAdmin@2026 |

**Start again from a clean demo:** stop both windows with Ctrl+C, delete the `.local-db` folder, then repeat A2 and A3.

**Run the automated tests** (172 tests, about 30 seconds) while the database window is open:
```powershell
$env:TEST_DATABASE_URL="postgres://complyhub:complyhub@localhost:54329/complyhub_test"; npx vitest run
```

---

## Part B: check each requirement

Sign in as **owner@demo.test** unless a step says otherwise.

### 1. Users and scope: payroll, employees, salary structures, onboarding
- [ ] The left menu has the Monthly run, Employees, Placements, Salary templates, New joining and Registers and files.
- [ ] **Employees**: 24 workers. **Placements**: 24 rows.
- [ ] Onboarding is checked in step 1b below.

### 1b. Joining workflow (onboarding)
1. **New joining**. The Employee ID is already filled with **FT-E025**.
2. Type: Name *Kavya S*, Gender *Female*, Date of birth *10-05-1998*, Aadhaar *888800009999*. Then Site *Alpha Chennai Plant*,
   Designation *Security Guard*, Skill *Unskilled*, Date of joining *today*, Wage type *Monthly*, Basic *12000*, DA *3500*, HRA *750*.
   Then Nominee *Suresh S*, Relation *Father*.
3. Save.
- [ ] The joining page opens with "Joining saved" and a minimum wage result.
- [ ] Try the same form with Date of birth *01-01-2012*. It is refused with **"The worker is under 18"**.
- [ ] Click **Mark joining file complete** with no boxes ticked. It is refused, and the page lists what is missing.
- [ ] Tick all the required documents, click **Save checklist**, then **Mark joining file complete**. The badge turns to **Complete**.
- [ ] The print links (Appointment letter, EPF Form 11, Employment card) open with Kavya's details.
- [ ] While a joining is open, the **New joining** menu item shows a number badge. It goes away when the joining is complete.

### 2. Simple: setup wizard and master-driven monthly run
- [ ] **Setup wizard**: every step shows a tick for the demo company. Each button opens the right screen.
- [ ] Sign out, then **Sign up** a new company (any email and password). The dashboard shows a setup banner and the wizard shows the first step to do.
- [ ] In that new company, add a client from the wizard. After saving, you come back to the wizard and the step is ticked.

### 3. States and central acts
- [ ] **Sites** has TN, KA, MH, TS, AP and KL sites.
- [ ] **PF, ESI and LWF**, **Professional tax** and **Leave policies** have rows for all six states, each marked *not verified*.
- [ ] **Form numbers**: the wage register is **Form XXVII** for Tamil Nadu and **Form XVII** for the other states. Rows are marked *not verified*.

### 4. Editable masters
- [ ] Open **Minimum wages**, edit a row's VDA and save. The placements on that minimum wage are checked again.
- [ ] **Pay components** has Arrears, Bonus, Incentive, Canteen, Safety shoe and Food allowance.
- [ ] **Salary templates** and **Template lines**: 2 templates. **Bank file layouts**: add one.
- [ ] **Placements**: FT-E018 shows **BELOW** in the minimum wage check.

### 5. TDS: new and old regime
- [ ] Open the payroll for the MH site in December: **FT-E013** (new regime, Rs 1.2 lakh a month) has TDS.
- [ ] **FT-E014** (old regime, with 80C) has TDS calculated with 80C. Compare with `14_Expected_Payroll_Dec2026.csv`.

### 6. Bank file, PF ECR, ESI upload
**Registers and files**: select all December 2026 sites.
- [ ] **Bank file** downloads. Its *left out* list shows **FT-E022** (no bank details).
- [ ] **PF ECR** downloads as text. Its left-out list shows **FT-E016** (no UAN).
- [ ] **ESI file** downloads as Excel. CSV is also offered.

### 7. Attendance: one upload of monthly totals
On **Monthly run**:
- [ ] Upload `12_Attendance_Dec2026_errors.csv`. All 6 rows are refused:
  - unknown employee FT-E999
  - 33 days in a 31-day month
  - negative days
  - unknown site FT-XX-99
  - FT-E001 not placed at FT-KA-01
  - month missing
- [ ] Upload `11_Attendance_Dec2026_all_sites.csv`. **24 rows saved**.
- [ ] Upload `13_Attendance_Dec2026_old_12col_KL.csv`. It is accepted (old format).
- [ ] Run payroll for all sites. Totals: **gross 6,21,678.49** and **net 5,53,980.49**, the same as `14_Expected_Payroll_Dec2026.csv`.
- [ ] Muster roll (Registers and files): **WO** on the weekly off days (Sundays, or Mondays at the Pune site) and **PH** on 25 December.

### 8. Employee ID auto-fill
- [ ] **Advances and fines > Add**: in the Worker box type *FT-E00*. A list shows each worker's name, site, client, UAN and ESI number. Pick one.
- [ ] The same search appears in Monthly inputs, Accident reports, Maternity benefit, Exits and Salary revision.

### 9. Dashboard
- [ ] **Dashboard > Today's tasks** shows **"Open the month for every site, November 2026, overdue"**, because the demo starts in December and November was never opened. It lists tasks that are overdue or due within 7 days. December's tasks fall due in January.
- [ ] **Headcount by site** lists all 6 sites. Sites with problems (missing UAN, ESI or bank details, or below minimum wage) have red badges.
- [ ] Menu badges: **Guide map 1** (the overdue task) and **Monthly run 6** (six December sites not yet locked).
- [ ] The page opens in about a second.

### 10. Guide map
- [ ] **Guide map** for December 2026 lists the steps in order:
  - Open, Attendance, Payroll, Approve
  - Bank file, TDS paid, Registers, PF ECR, ESI, LWF, PT
  - Lock, Owner sign-off, Sent to auditor
- [ ] Open, Attendance and Payroll are ticked. **Approve** is marked **Next**. The later steps are *waiting*, with due dates in January 2027 (bank file and TDS on the 7th, PF and ESI on the 15th, lock on the 20th).
- [ ] Pick **November 2026**: *Open the month* is red (**overdue**).
- [ ] **Monthly run**: click **Approve** for each December site. Back on the Guide map, Approve is ticked and the **bank file** step is now Next.
- [ ] Download the bank file (step 6). Its step ticks itself.
- [ ] Mark **TDS paid** done by hand, then undo it.
- [ ] **Sent to auditor** without a note is refused. With a note (for example *Emailed to Alpha audit team*) it is saved.
- [ ] **Owner sign-off** is only offered to the owner. Add an HR user under *Users*; signed in as that user, the sign-off is refused.

### 11. PDF letterhead
1. **Company profile**: type in the details from `00_Company_Profile.csv`: PAN *AAACS1234F*, GSTIN *33AAACS1234F1Z5*, PF code, ESI code, CLRA licence, PT registration *PT-TN-778899*, LWF *LWF-TN-1122*, and signatory *K. Srinivasan, Director*.
2. Upload any small PNG or JPEG as the logo (up to 500 KB).
- [ ] The letterhead preview on the same page shows the logo and every detail.
- [ ] A wrong PAN (for example *ABC123*) is refused.
- [ ] Download the **Wage register** as PDF. Every page has the logo, address, PAN, GSTIN, EPF, ESIC, CLRA licence, PT and LWF numbers and the signatory.

### 12. Documents in PDF and Excel
On **Registers and files**, with the December sites selected:
- [ ] Open, then download as **PDF** and as **Excel**: wage register, wage slips, muster roll, overtime register, deductions / fines / advances register (Form XXIX), employment register.
- [ ] Employment card (Form XIV): from an employee or a joining. Service certificate (Form XV): from an exit.
- [ ] **ZIP pack** downloads all of them in one file.
- [ ] *Half-yearly and yearly returns* card:
  - **Form XXIV** for *Jul-Dec 2026*
  - **Bonus Form C and D** for *FY 2026-27*
  - **ER Form D** and **LWF Form D** for *2026*

  Each opens, and each downloads as PDF and Excel.
- [ ] Enter an accident under **Accident reports**: worker FT-E005, date 15-12-2026, place *Loading bay*, injury *Cut on left hand*. **ESI Form 11** then shows it.
- [ ] Enter a maternity case under **Maternity benefit**: worker FT-E002, leave from 01-12-2026, leave to 31-05-2027, event *Delivery*, event date 05-12-2026. **Maternity Form A** then shows it.
- [ ] Form numbers the expert has not checked yet show a **not verified** badge.

### 13. Quick Generate
- [ ] **Quick Generate**: download the Excel template. It has 24 columns.
- [ ] Upload `Q02_Quick_Generate_with_errors.csv`. Result: **1 row ready, 5 errors**, each with its line number:
  - name missing
  - 34 days in November
  - duplicate Q-101
  - month 13
  - rate missing

  The errors CSV downloads.
- [ ] Upload `Q01_Quick_Generate_sample.csv`. Result: **20 rows ready, no errors**.
- [ ] The batch page has its own summary (workers, gross, PF, ESI per month and site) and its own guide steps (upload, check, documents, pack, CLM). The steps tick as you go.
- [ ] Download any register, the ZIP pack and the CLM file from the batch.
- [ ] Nothing was added to **Employees** (still 24 + Kavya).

### 14. CLM export file
- [ ] **Registers and files > CLM export**: one Excel file with 7 sheets: Contractor, Sites, Employees, Attendance, Wages, Statutory, Summary.
- [ ] The columns match `docs/CLM_EXPORT.md`.

### 15. Licence, many companies, Developer Admin, demo month, no client portal
- [ ] **Licence** (owner): shows the trial end date, 30 days after sign-up.
- [ ] Sign in as **admin@local.test**. **Companies** lists the demo company and any company you signed up.
- [ ] Open a company: change *Valid till* and *Status* (trial / active / suspended) and save.
- [ ] Set the scale-test company to **suspended**, or set its trial end date in the past. Signed in to it, a banner shows and saving anything is refused (read-only). Set it back to *active* afterwards.
- [ ] **Central masters**: open Minimum wages, edit a row and save. Then **Publish**: it first shows how many rows change in each company, then publishes.
- [ ] In the demo company, a minimum wage row you edited yourself is **kept** after a publish.
- [ ] There is no client login. Only Super Admin, Division Manager, Site HR, Employee and the Developer Admin exist.

### 15b. Plans and features ([docs/PLANS.md](PLANS.md))
- [ ] Developer Admin > **Plans** lists Basic, Standard, Professional and Enterprise. Open Enterprise: features, limits and the 4 employee bands.
- [ ] Companies > demo company > **Plan**: choose **Basic** and save. Signed in as the owner, the menu shows only Dashboard, Quick Generate, settings and bugs; Dashboard opens Quick Generate.
- [ ] Open `/monthly` by hand: it goes to *Settings > Licence* with "… is not included in your Basic plan". The licence page shows the plan, limits and features.
- [ ] Back in Developer Admin, set **Registers** and **Excel** to *on* for the company (still Basic). *Registers and files* now appears in its menu and the wage register downloads; the CLM file still does not.
- [ ] Set the plan back to **Standard** with every feature *as plan*. The full menu is back.
- [ ] Under *Limits for this company*, set **Employees** to the number of active employees the company has now (see *Settings > Licence*). Adding one more employee, or importing `sample-data/T05_Employees_import_30.csv`, is refused and nothing is added. Clear the limit afterwards.
- [ ] **Record payment** on the company: status becomes active and *Valid till* moves on by one year (yearly billing).

### 16. Bonus ceiling = higher of Rs 7,000 or minimum wage
- [ ] **Bonus Form C, FY 2026-27**: FT-E001's bonus wage for December is worked out on the Tamil Nadu minimum wage of **14,500** (test value), not on 7,000.
  Earned Basic + DA × 14,500 / 15,500, above 7,000.
- [ ] Bonus = 8.33% of the bonus wages, at least Rs 100. Workers with fewer than 30 days in the year are not eligible.

### 17. Locked months stay locked
1. **Monthly run**: for every December site, **Approve** (if you did not in step 10), then **Lock**.
- [ ] Uploading `11_Attendance_Dec2026_all_sites.csv` again is refused for the locked month.
- [ ] **Run payroll** (one site or all sites) is refused with **"This month is Locked. Reopen it before running payroll again."** Nothing changes.
- [ ] A Monthly input, an Advance change or an Accident entry dated in December is refused.
- [ ] Rename FT-E001 to *Arun Kumar R* in Employees. The **December** wage register still prints *Arun Kumar*, because a locked month keeps its details.
- [ ] As owner, **Reopen** with a reason of at least 5 characters (for example *Correction from client*). The reason is in the **Activity log**. Signed in as an HR user, reopening is refused.

### 18. 2,000–3,000 employees and the phone view
1. Sign up a new company, *Scale Test Pvt Ltd*.
2. Import `01`–`07` from sample-data in this order: clients, sites, minimum wages, pay components, salary templates, template lines, holidays.
3. Import `P01_Employees_3000.csv` into Employees, then `P02_Placements_3000.csv` into Placements.
4. **Monthly run**: open December 2026, upload `P03_Attendance_Dec2026_3000.csv`, then run payroll for all sites.
- [ ] 3,000 employees, 3,000 placements and 3,000 attendance rows are saved, with no errors. Each import takes a few seconds.
- [ ] Payroll for all sites finishes in a few seconds.
- [ ] Wage register as PDF for all sites: under 10 seconds. Wage slips as PDF (3,000 slips): about 10 seconds.
- [ ] Dashboard and Guide map still open in about a second.
- [ ] **Phone**: in Chrome press F12, then the phone icon (device toolbar), and pick a phone.
  - The menu folds away and the pages fit the screen.
  - The tables scroll sideways.
  - On a real phone on the same Wi-Fi, run `npm run dev -- -H 0.0.0.0` and open `http://<laptop-IP>:3000`.

### Extra checks with the remaining files
- [ ] **Exits and F&F**: FT-E010, last day 31-12-2026. Gratuity **80,769** and bonus **5,248**. Compare with `16_Expected_Exit_FT-E010.csv`.
- [ ] **Salary revision**: raise FT-E018 to the minimum wage. The check changes from **BELOW** to **OK**.
- [ ] **Leave balances**: compare with `15_Expected_Leave_Balances_2026.csv`.
- [ ] **Second month**:
  1. Open **November 2026** and upload `19_Attendance_Nov2026_all_sites.csv` (23 rows saved). Run payroll.
  2. The Guide map shows November's missed steps in red.
  3. Form XXIV *Jul-Dec 2026* now covers both months.
- [ ] Import `T05_Employees_import_30.csv` into Employees: 30 rows added.

---

All statutory rates and form numbers are **test values marked "not verified"** until the compliance expert checks them.
