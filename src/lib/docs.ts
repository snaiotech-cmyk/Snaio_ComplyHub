/** Registers and statutory files offered on the Registers and files page. */
export const DOCS = [
  { key: "wage-register", name: "Wage register", form: "Form XXVII (TN CLRA) / Form XVII (central)", who: "Inspector, client audit" },
  { key: "wage-slips", name: "Wage slips", form: "Form XXVIII / Form XIX", who: "Every worker" },
  { key: "muster-roll", name: "Muster roll (day-wise)", form: "Form XVI", who: "Inspector, client audit" },
  { key: "employment-register", name: "Register of workmen employed", form: "Form XXVI / Form XIII", who: "Inspector" },
  { key: "deductions-register", name: "Register of deductions, fines and advances", form: "Form XXIX / Forms XX, XXI, XXII", who: "Inspector" },
  { key: "overtime-register", name: "Overtime register", form: "Form XXIII", who: "Inspector" },
  { key: "statutory-dues", name: "Statutory dues summary (PF, ESI, PT, LWF, TDS)", form: "Challan working", who: "Accounts" },
  { key: "clm-pack", name: "Client audit pack (summary per site)", form: "CLM export", who: "Principal employer" },
];
export const FILES = [
  { key: "bank", name: "Bank salary file", note: "Uses your default bank layout (Settings > Bank file layouts)." },
  { key: "ecr", name: "PF ECR text file", note: "Upload on the EPFO unified portal. Workers without UAN are listed separately." },
  { key: "esi", name: "ESI monthly contribution file", note: "CSV with the ESIC portal columns." },
  { key: "payroll", name: "Payroll export (all columns)", note: "Open in Excel." },
  { key: "pt", name: "Professional tax summary", note: "Per state and slab." },
];

