# ComplyHub user guide (HR)

## Roles

Four roles inside a company: **Super Admin**, **Division Manager** (Enterprise), **Site HR** (Professional and Enterprise) and **Employee** (Enterprise portal). Basic and Standard have the Super Admin only.

| Role | Sees | Can do |
| --- | --- | --- |
| Super Admin (all plans) | Every site | Everything: masters (minimum wages, clients, salary templates), users, divisions, sites, site colours, approvals (final approval of payroll), the **Licence** and payments, notifications and chat with the ComplyHub team |
| Division Manager (Enterprise) | The sites of their division | Their sites' people, months, documents; approve and lock months; add, switch off and move Site HRs of their sites; site colours |
| Site HR (Professional, Enterprise) | Their own sites | Five big buttons: **Home, Employees, Attendance, Run month, Documents**, plus Transfers, New joining and My account. Marks daily attendance and runs the month; the Division Manager or Super Admin approves and locks |
| Employee (Enterprise, portal) | Only themself | Their own portal at */me*: check in and out, this month's attendance, payslips of approved months, leave balance, their details and tax declaration. Never sees the company app |

- **Email is the login** and is unique across the whole application.
- Someone above can switch off anyone below. Nobody can switch themself off.
- The ComplyHub team's own login is the **Developer Admin**: it runs the whole product (every company, plan and setting) and is not part of any company.
- **View as** (top bar, Super Admin): see the app exactly as a **Division Manager** (pick a division), a **Site** (pick a site: its dashboard, employees, site details, documents built this month and % of this month's tasks done) or an **Employee** (type the Employee ID: their portal) sees it. A dark strip shows what you are viewing; **Back to my view** returns. A Division Manager can view each of their own sites the same way. Changes made while viewing are recorded under your own name; an employee's check-in and declaration stay with the employee.
- **Finding a screen:** press **Ctrl K** (or the Search box at the top of the menu) and type part of its name, for example *PF* or *attendance*. Menu sections fold away; the one you are in stays open.
- A Site HR who has one site is always inside it. Data from other sites (lists, uploads, months, documents, dashboard) is never shown to them, even if a link asks for it.
- **Divisions** (*Settings > Users > Divisions*, Enterprise): group sites by state or any mix. A site is in one division at most. Then add the Division Manager on the Users page and pick the division.
- If the plan goes back below Professional, Site HR and Division Manager logins see a page saying their plan has no site logins; nothing is deleted.
- Everyone changes their own password on *Settings > My account*.

## First-time setup (about one hour)

The **Setup wizard** (left menu) shows these steps, ticks each one that is done and links to the screen for the next one. Each screen brings you back to the wizard after you save.

1. **Settings > Company profile**: name, address, PF and ESI codes, CLRA licence and validity, PAN, TAN, GSTIN, PT and LWF registrations, signatory, and the company logo (PNG or JPEG, up to 500 KB). These print on every register's letterhead, and the preview on the same page shows how.
2. **Statutory rules**: PF, ESI and LWF per state, professional tax slabs, leave policies and TDS slabs are filled in for TN, AP, KA, KL, TS, Puducherry and MH. When a rate changes, add a new row with a new *Effective from* date instead of editing the old row, so earlier months stay correct.
3. **Masters > Minimum wages**: one row per state, zone, schedule of employment and skill, with Basic and VDA per month. Use *Import CSV* for many rows. When a new notification comes, add rows with the new effective date: every active placement is re-checked automatically.
4. **Masters > Pay components**: arrears, bonus, incentive, night shift, washing, canteen and so on come ready. Add your own: choose Earning or Deduction, how it is calculated, and whether it counts for PF, ESI and TDS.
5. **Masters > Salary templates** (optional): a salary structure per designation. Start from the **CTC**: switch on the components the salary has, say how each is worked out, and try a CTC beside it. Then pick the template on a placement and type the CTC: the breakup opens and fills in the pay. A template can also follow the minimum wage. Switch components on or off under *Pay components*.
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
8. **Registers and files**: open the registers, or download them as PDF or Excel: wage register, wage slips, muster roll, deductions register, overtime register, employment register. Download the bank file, PF ECR, ESI file and statutory dues, or everything for the selected months as one ZIP pack.
9. **Guide map**: lists every step of the month with its due date: bank file, TDS, registers, PF, ESI, LWF, PT, lock, owner sign-off and sent to auditor. Steps done on their own screen tick themselves; mark the others done on the guide map. Overdue and missed steps are red, and the dashboard lists today's tasks.

An approved or locked month keeps its registers exactly as they were. Later changes to a worker, a site or the company letterhead do not change them. Attendance, payroll, monthly inputs, advances, and accident or maternity entries for that month are refused until the owner reopens the month.

## Year and half-year returns

On **Registers and files**, the *Returns* card makes these returns:
- Form XXIV (half-yearly return)
- Bonus Forms C and D (financial year)
- Equal Remuneration Form D
- LWF Form D
- Maternity Benefit Form A
- ESI Form 11 (accident register)

Bonus is 8.33% of the higher of Rs 7,000 or the minimum wage. Enter accidents under *Accident reports* and maternity cases under *Maternity benefit* first.

## Quick Generate (Basic plan)

Use this for a client where you only need the registers:
1. Open **Quick Generate** and download the template: 24 columns, one row per worker per site per month.
2. Fill it in and upload it. Rows with problems are listed with their line number.
3. Download any register, the ZIP pack or the CLM file.

Nothing is added to your masters.

## CLM export

**Registers and files > CLM export** gives one Excel file in a fixed layout for the client's CLM or audit software. A Quick Generate batch has the same button. The layout is described in `docs/CLM_EXPORT.md`.

## Daily attendance and Run month (Professional and up)

- **Attendance** (*Monthly run > Daily attendance*, or the Site HR's 📅 button): pick the site and the day, set each worker to Present, Absent, Weekly off, Paid holiday, CL, SL, EL or Half day, add overtime hours, and **Save**. *Mark the rest present and save* fills every blank with Present. A future date, another person's site and an approved or locked month are refused.
- **Whole month** shows the month as a grid with each worker's totals. Past days left blank count as absent when the month is run; days still to come are not counted.
- An employee's **check-in** on the portal marks them present for the day, unless HR already marked it.
- **Run month** (▶️): one button for every site you work on. It opens the month, adds the daily marks up into the month's attendance (days worked, offs, holidays, CL/SL/EL, loss of pay, overtime, and the day-wise muster codes for Form XVI), and runs payroll. Each site gets a plain result, for example "No attendance yet". Workers with no daily marks keep their uploaded attendance. Then the Division Manager or Super Admin approves and locks.
- **Documents** (📄): the month's wage slips, wage register, attendance register, overtime, deductions and worker registers as view, PDF or Excel, with earlier months one click away.
- On the **Standard** plan, *Attendance* shows the monthly template (already listing your workers) and the upload instead.

## Transfers

- *People > Transfers*: pick the worker, the new site, the first day there, an optional new designation and the reason, then **Ask for approval**. A Site HR can only move workers from their own sites.
- The Super Admin, or a Division Manager who looks after **both** sites, approves or rejects it. Approving ends the old placement the day before and starts a new one at the new site with the same pay; the minimum wage is checked again. If the old site's last day is in an approved or locked month, it is refused until that month is reopened.

## Employee portal (Enterprise)

- The Super Admin adds a login on *Settings > Users* with role **Employee** and the worker's Employee ID. One login per worker; it does not count as an admin login. A worker who leaves (Exits) has the login switched off.
- The worker signs in at the same address and lands on **My portal**: check in / check out (with the phone's location if they allow it), this month's attendance, leave left, last net pay, payslips (only approved or locked months), their details (Aadhaar, PAN and bank shown as the last four digits) and the income tax declaration (regime, 80C, other deductions), which payroll uses from the next run.

## People events

- **New joining**: one form adds both the worker and the placement.
  - The Employee ID is filled with the next number in your series.
  - It refuses workers under 18 and checks the minimum wage.
  - The joining shows a checklist of documents: Aadhaar, bank details, photos, age proof, EPF Form 11 and Form 2, appointment letter, employment card.
  - It has print links for the appointment letter, EPF Form 11 and the employment card.
  - Mark it complete when every required document is in. Open joinings show as a badge in the menu.
- **Employee ID search**: wherever a form asks for a worker, type part of the Employee ID or the name and pick from the list.
- **Salary revision**: pick the worker, the date and the new rates. The old rates are kept and the minimum wage is re-checked.
- **Exits and F&F**: pick the worker, last working day and reason. ComplyHub calculates leave encashment (EL balance x Basic+DA / 26), gratuity (15/26 x Basic+DA x completed years, from 5 years of service), pro-rata bonus (8.33% of up to Rs 7,000 per month this financial year, for wages up to Rs 21,000), less pending advances and notice-pay recovery. The placement is closed and Form XV is ready to print. Pay the last month's salary through the normal monthly payroll.
- **Employment card (Form XIV)**: open the employee and click *Employment card*.

## Data health

The *Data health* page lists workers missing UAN, ESI number, Aadhaar, bank details, date of birth or father's name, wrong-looking IFSC codes and minimum wage problems. Fix these before filing: the PF and ESI files leave out workers without UAN or ESI number, and the bank file leaves out workers without bank details (next to each of these files on *Registers and files* there is a *who was left out* list).

## Sites and the top banner

The banner at the top of every screen shows your logo and company name. *Sites (open one)* lists your sites as coloured cards; open one and the banner shows that site's name in its colour. *Overall view (all sites)* goes back to every site together. Each site's colour is set on the site's own page (*Site colour*); empty picks one automatically.

Your logo (Settings > Company profile) prints on every register, return, wage slip and report, in PDF and Excel. Files you upload to a portal (PF ECR, ESI upload, bank salary file) and the CLM file for the client's audit tool stay plain, because those portals and tools reject extra rows or pictures.

## Your plan

*Settings > Licence* shows your plan, the free month end, the licence end, your licences, add-ons and packages, the price line by line, the limits (how many admin logins, Site HR logins, Division Managers, sites and employees you use and are allowed) and which features your plan has. Pages outside your plan are not in the menu; if you open one, this page tells you which feature is missing.

What each plan does:

- **Basic**: upload one sheet (Quick Generate) and view or download every document as PDF or Excel.
- **Standard** (one site): keep the employee master with salaries, then under **Payroll (run or upload)** choose either way:
  run the payroll here (attendance and LOP days in, approve the attendance register, run), or download the sheet, enter the
  figures from your own payroll and upload it. Either way every register, return and file is made under Statutory.
- **Professional**: every HR, payroll and statutory module, run by your Site HRs. Attendance: mark each day, or on
  *Attendance › Upload attendance for a period* pick one day, a week, half a month or the whole month, download the
  sheet (one column per day), fill the codes and upload it.
- **Enterprise**: Professional plus the employee portal (check-in and check-out, leave requests, payslips) and
  Division Managers.

Every document can be viewed and downloaded as PDF or Excel. *Sites › Add a site* shows how many sites your plan allows.

Need more? Buy another licence of your plan (every limit doubles), add-ons one at a time (a login, a site, or employees in bands of 10), or a package of add-ons at a discount. Standard has one site and no add-ons: move to Professional for more sites. Contact us to add them.

## Dashboards

The dashboard depends on your role:

- **Super Admin**: tabs for *Overview* (tasks, site-wise headcount, trend), *HRMS strategy*
  (headcount trend, joiners and leavers, attrition, payroll and employer cost, cost-to-company split, cost per site),
  *Employees* (by site, state, skill, gender and age; missing UAN / ESI / bank / Aadhaar / PAN; client contracts ending),
  *Statutory* (the month's PF, ESI, PT, LWF and TDS dues, filings done and pending, documents generated), *Licence*
  (plan, renewal, limits used against allowed, add-ons) and *Alerts* (overdue filings, minimum wage problems, licences
  and contracts ending, limits nearly used, missing details).
- **Division Manager**: the same tabs for the division's sites, plus the sites side by side.
- **Site HR**: one simple page for their sites: workers, the month's progress (opened, attendance, payroll, approved,
  locked), the month's registers to download, and what needs attention.

The charts show the latest wage month with payroll (last month, or this month if it was run early) and the 11 before it.

## Statutory: setup, documents, generate, archive

Generating the statutory documents of each state is the heart of ComplyHub, on **every plan**. The *Statutory* page
works in four steps:

1. **Setup.** Every state where you have a site gets its standard acts and documents from the ComplyHub master,
   switched on: **Tamil Nadu, Karnataka, Kerala, Andhra Pradesh, Telangana and Puducherry** in full (CLRA, Minimum
   Wages, Payment of Wages, EPF, ESI, Bonus, Gratuity, Maternity Benefit, Equal Remuneration, Shops and
   Establishments, National and Festival Holidays, Labour Welfare Fund, Professional Tax), and the central acts for
   sites in any other state. Switch off an act or a single document that does not apply to you. *Add a state*
   switches on a state's acts when you have no site there yet (on the Basic plan, which keeps no sites, this is how you
   choose your states). The four **Labour Codes** are listed switched off: switch one on when your state notifies its
   rules under it; until then the old Acts' registers apply.
2. **Documents.** Pick the wage month: every switched-on document that is due (monthly ones each month, half-yearly
   returns in January and July, yearly ones in January) with its state, how many sites it is made from, and whether it
   is done. The percentage shows how much of the month is complete.
3. **Generate.** One ZIP per state with every register of the month (PDF or Excel), and each document still to do with
   View, PDF and Excel links. On the Basic plan the documents come from one uploaded sheet (Quick Generate).
4. **Archive.** Every document opened or downloaded, kept by wage month: who made it, when, for which sites, with links
   to make it again. Approved months come out the same, because their details were frozen at approval.

Open an act to read what it covers, who it applies to and which rules its forms come from. The Super Admin and Division
Managers switch acts and documents on or off, add their own acts and template registers (tick the columns, one page per
site-month, a totals row). Site HRs see and generate the documents of their own sites.

## Reporting a bug

*Report a bug*: say which screen, the priority (High: work stopped or numbers wrong; Medium: something fails but
there is a way round; Low: looks or wording), the steps, what you expected and what happened. Open a bug to read the
ComplyHub team's replies and answer them. When the team fixes or closes it, your Super Admin gets a notification and an
email. Replying to a closed bug opens it again.

## Signing in, first time and forgotten password

Your email is your login. The first time a new user signs in, ComplyHub emails a 6-digit code to confirm the address;
after that it is email and password only. Forgot the password? *Forgot password?* on the sign-in page emails a code to
set a new one (this also signs you out everywhere else). A code works for 10 minutes; ask for a new one if it expires.

## Notifications and Chat with us (Super Admin)

The bell at the top shows new notifications: notices from the ComplyHub team, replies on your bugs, chat messages and
licence reminders (7 days and 1 day before the end). The same also come by email. *Chat with us* is a direct
conversation with the ComplyHub team; you can attach a PDF, picture, Excel, Word, CSV or text file up to 5 MB.
Only the Super Admin sees these two pages.

## Install on a phone

Open the site in Chrome (Android) or Safari (iPhone) and choose *Add to Home screen*.

## HR Management (employee lifecycle)

**HR Management › Employee lifecycle** takes a person from candidate to employee in three stages, with a **Convert**
button between each:

1. **Recruitment**: add the candidate (name, email, mobile, source, position, department, site, expected joining and the
   offered monthly pay). **Release offer** marks the offer letter released and emails it when there is an email; **View /
   print offer letter** gives the letter on your letterhead. The wording comes from **Masters > Letter templates**, and the
   email carries the whole letter. Mark **Candidate accepted** (or Declined).
2. **Onboarding** (only after the offer is accepted): every joining detail (personal, KYC, bank, placement, pay), the
   documents collected, and the declarations: **company policies accepted** and **NDA signed**.
3. **Convert to employee**: makes the employee record and the placement at the site (minimum wage and age checked) and
   carries the documents over.

**The employee record** (open **Record** on the Employees list) shows everything in one place: overview, job and **CTC
structure**, a **calendar of attendance** for any month (present, LOP, leave, offs), leave balances and requests, the
history (recruited, onboarded, joined, revisions, transfers, exit) and the joining documents.

Masters › **Departments** and **Leave types** (CL, SL, EL, maternity, paternity, leave without pay and any you add).

## Approvals

The **bell** (top right) counts what waits for **your** approval; **Approvals** lists it:

- **Payroll**: the Site HR runs the draft and presses **Checked: send for approval** → the **Division Manager** approves
  (when the site is in a division with a manager) → the **Super Admin** gives the **final approval** on every plan.
- **Transfers**, **exit and F&F** (the Division Manager gives the final approval for their sites), **leave** and
  **attendance corrections** asked for in the employee portal (the Site HR of the site approves), and **new sites**
  added by a Division Manager (the Super Admin approves).
- **Leave and corrections**: HR enters leave or a corrected day for an employee directly (no approval needed); it is
  marked in the daily attendance straight away. On the Professional plan this is how leave is entered.

## Maps and the assistant

**Guide map** has three views: **This month** (every step with its due date), **6 months** and **Year** (every month's
progress, the half-yearly Form XXIV and the yearly returns). The top strip shows where you are, the next step and how
much is done. Site HRs and Division Managers see their own sites.

The **assistant** (round button, bottom right, on every screen and in the employee portal) answers "What's my next
step?", "Where did I stop?", "What is waiting for my approval?" and how-to questions, links straight to the screen, and
can **raise a bug** for you. The Super Admin can also reach the ComplyHub team from it.

## Custom reports

**Reports › Custom reports**: pick employees, payroll or attendance, tick the columns, filter by site and months, run,
download CSV, or **save** the report. Saved reports also show to the Super Admin.

## Letters and employee documents (Professional and Enterprise)

- **Masters > Letter templates** holds the offer letter, NDA, appointment letter and policies acknowledgement. Edit the text or
  add your own letter; words in double braces such as `{{employee_name}}` are filled in when it is printed. A misspelt one is
  refused when you save.
- Print a letter from the candidate's onboarding page, the joining file or the employee record (**Documents** tab). A detail not
  entered yet prints as a blank line. Use **Print / save as PDF**.
- **Uploaded documents**, on the same three screens: choose the document, pick a PDF, JPG or PNG (up to 5 MB) and upload. It ticks
  the checklist. Open it, compare it with the original and click **Mark verified**. Converting a candidate moves the files to the
  employee record. A Site HR sees only people at their own sites, and each opening is written to the activity log.

## Masters added in December 2026

- **Schedules of employment**: your own list; sites, minimum wages and templates pick from it. *+ Add new…* on the site form adds to it.
- **Minimum wages**: one screen per state, schedule, zone and date with all skill levels together.
- **Site**: tick *This site has a CLRA licence* to enter its number. **Client**: *Vendor code* replaces the contract number.
- **Company profile > Statutory bonus**: paid every month with the salary, every half-year or once a year, and the percentage.

## HR changes in December 2026

- **Exits**: start the exit, approve it, mark the worker as exited, then mark the settlement as paid. The site's HR can do every step. The worker stays active until marked as exited. The service certificate and the experience letter open after that; none is given for absconding. Change the experience letter under *Masters > Letter templates*.
- **Maternity benefit**: record the leave under *HR Management > Maternity benefit* (leave the end date empty for the full 26 weeks). Payroll pays nothing for those days when ESI covers her; otherwise the company pays her salary. *Benefit paid by* changes this for one person. The employee record (Leave) shows the days taken and left, and the report builder has a *Maternity benefit* report.
- **Employment form**: in onboarding, *Send the employment form* emails a private link (also shown to copy). It works for 14 days and once. The person fills in and confirms; the details appear in the onboarding form.

## Bank, PF and ESI papers, documents per site (December 2026)

- **Bank salary sheet**: *Registers and files > Bank salary sheet* prints the list for the branch on your letterhead with the total in words and the authorised signatory.
- **Your bank's own template**: *Settings > Bank templates (Excel)*. Upload the bank's .xlsx once, check which detail goes in each column, save. Every month download it filled under *Registers and files*.
- **PF and ESI papers**: *Monthly run > PF and ESI papers*. Keep the PF challan, ECR copy and payment confirmation, and the ESI challan, monthly contribution and MC template. The guide map ticks the step when they are all there.
- **Documents per site**: *Statutory > Setup > Choose per site*. Switch off an act or document for one site: it is then not made there. *Something missing?* at the end of that page asks the ComplyHub team.
- **Documents** are grouped as Monthly, Half-yearly, Yearly and When needed.
- **Setup wizard** and **Guide map** list every master with what it is for, where it is and how to fill it.

## Official formats (December 2026)

These print exactly as the compliance expert's formats, without the letterhead, one page per site and month: bonus Form C (year, and *Bonus paid with the month's salary*), accident book Form 11, maternity Form A, equal remuneration Form D, Form XXIX (advances, damage or loss, fines), employment card Form XIV and service certificate Form XV.

The other registers and returns follow the layout printed in the rules themselves:

- **Tamil Nadu**: register of employment Form XXVI (each day's hours; set for A3 paper), register of wages Form XXVII and wage slip Form XXVIII, as in the Government Gazette of 3 August 2011.
- **Other states**: Forms XIII, XVI, XVII, XIX, XXIII and XXIV of the Central Rules, with the state's own form number.
- **Half-yearly profession tax return (Tamil Nadu)**: Form 14, Form 15 and, for Chennai, the Corporation's employee list. Pick April-September or October-March under *Half-yearly and yearly returns*. Fill in the PTNAN under Settings > Company profile (*PT registration*).
- **Labour welfare fund**: Tamil Nadu Form A, Karnataka Form D and the list of employees. **Bonus Form D**: the annual return.
- **ESI file**: the ESIC portal's columns. A worker with 0 days gets a reason code, and one who left last month appears once more with the last working day.
- **Employment form**: on the joining page, *Employment form (to sign)*, on your letterhead.

Boxes the app cannot know (canteen, rest rooms, challan number) stay empty for you to fill in.

New entry fields that fill them: identification marks (employee), date of show cause notice (advances and fines), notice details (accident report), and the leave wages, illness proof and payee entries (maternity benefit).
