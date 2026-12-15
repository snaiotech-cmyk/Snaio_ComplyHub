# CLM export file (format 1.0)

One Excel workbook for a client's CLM or audit application. It comes from the same register rows as
the printed registers, so a full monthly run and a Quick Generate batch give the same layout.

- From full payroll: **Reports** → pick months → **CLM export** (`/api/clm?periods=1,2`).
- From Quick Generate: open the batch → **CLM export** (`/api/clm?batch=ID`).

Every sheet has a header row in row 1. Column names do not change within a format version; new columns
are only added at the end, and the version number changes if anything is renamed or removed.
`Wage_Month` is `YYYY-MM`. Dates are `DD-MM-YYYY`. Amounts are rupees with two decimals.
ID columns (`Employee_ID`, `UAN`, `ESI_No`) are stored as text so leading zeros survive.

## Contractor

Two columns, `Field` and `Value`: format version, contractor name, address, PAN, GSTIN, EPF
establishment code, ESIC employer code, CLRA licence number and validity, PT and LWF registrations,
authorised signatory, generated at.

## Sites (one row per site)

`Site_Code, Site_Name, Principal_Employer, PE_Registration_No, Contract_No, State, Site_Address,
Nature_of_Work, Site_Licence_No, Months` (Months lists each `YYYY-MM` in the file, space separated).

## Employees (one row per worker per site)

`Employee_ID, Name, Father_Spouse_Name, Gender, Date_of_Birth, Site_Code, Designation, Skill,
Date_of_Joining, Date_of_Exit, UAN, ESI_No`

## Attendance (one row per worker per site per month)

`Wage_Month, Site_Code, Employee_ID, Days_Worked, Weekly_Offs, Paid_Holidays, Paid_Leave, LOP_Days,
Paid_Days, OT_Hours, D1 … D31` (daily muster codes: P present, A absent, WO weekly off, H holiday,
L leave; blank when there is no daily muster).

## Wages (one row per worker per site per month)

`Wage_Month, Site_Code, Employee_ID, Rate_Basic_DA, Basic, DA, HRA, Other_Allowances, OT_Wages, Gross,
EPF_Employee, ESI_Employee, PT, LWF_Employee, TDS, Advance_Fine, Other_Deductions, Total_Deductions,
Net_Pay, Payment_Date, Payment_Ref`

`Rate_Basic_DA` is the monthly Basic + DA rate (daily rate × 26 for daily-rated workers).

## Statutory (one row per worker per site per month)

`Wage_Month, Site_Code, Employee_ID, PF_Wages, EPF_Employee, EPF_Employer, ESI_Wages, ESI_Employee,
ESI_Employer, PT, LWF_Employee, LWF_Employer, TDS, Bonus_Wages, Bonus_Eligible (Y/N)`

## Summary (one row per site per month)

`Wage_Month, Month_Name, Site_Code, Status, Workers, Men, Women, Gross, Net_Pay, PF_Total, ESI_Total,
PT, LWF_Total, TDS, Missing_UAN, Missing_ESI`

`Status` is the month's status (Locked, Approved, …, or Quick for a Quick Generate batch).
`Missing_UAN` / `Missing_ESI` count workers with a deduction but no number.

Statutory rates behind these figures are marked **not verified** until the compliance expert signs them off.
