/**
 * HR letter templates: the ready-made texts every company starts with, and filling the {{placeholders}}.
 * Pure (no database), so it is unit tested directly.
 */
export const TEMPLATE_KINDS = ["offer", "nda", "appointment", "policy", "experience", "other"] as const;
export const KIND_NAMES: Record<string, string> = { offer: "Offer letter", nda: "Non-disclosure agreement", appointment: "Appointment letter", policy: "Policy acknowledgement", experience: "Experience letter", other: "Other letter" };

/** What a template can use. */
export const PLACEHOLDERS: { key: string; label: string }[] = [
  { key: "employee_name", label: "Name" }, { key: "employee_id", label: "Employee ID (after joining)" }, { key: "father_name", label: "Father's / spouse's name" },
  { key: "position", label: "Position / designation" }, { key: "department", label: "Department" }, { key: "site", label: "Site and place" },
  { key: "joining_date", label: "Date of joining" }, { key: "monthly_pay", label: "Gross pay per month" }, { key: "annual_pay", label: "Gross pay per year" },
  { key: "pay_in_words", label: "Gross pay per month in words" }, { key: "pay_table", label: "Table of pay components" },
  { key: "company_name", label: "Company name" }, { key: "company_address", label: "Company address" }, { key: "signatory", label: "Authorised signatory" },
  { key: "exit_date", label: "Last working date (after the exit)" }, { key: "service_period", label: "Length of service (after the exit)" },
  { key: "today", label: "Today's date" }, { key: "mobile", label: "Mobile" }, { key: "email", label: "Email" },
];

export const DEFAULT_TEMPLATES: { kind: string; name: string; title: string; body: string }[] = [
  {
    kind: "offer", name: "Offer letter", title: "Offer of employment",
    body: `Dear {{employee_name}},

We are pleased to offer you the position of {{position}} in the {{department}} department, posted at {{site}}, on the terms below.

{{pay_table}}

Your gross pay is Rs {{monthly_pay}} a month ({{pay_in_words}}). Statutory deductions (PF, ESI, professional tax, LWF and income tax) apply as per law. Your expected date of joining is {{joining_date}}.

On the day of joining you must bring the originals and one copy of each of these documents:

1. Aadhaar card
2. PAN card
3. One more government photo ID with your address (voter ID, driving licence or passport)
4. Bank passbook or cancelled cheque
5. Passport-size photographs
6. If you are a fresher: your education certificates and mark sheets
7. If you have worked before: your experience or relieving letter and last payslips

All of these documents are mandatory. This offer is subject to their verification and to the company's policies, which will be shared at onboarding.

Kindly sign and return a copy of this letter as your acceptance.`,
  },
  {
    kind: "nda", name: "Non-disclosure agreement", title: "Non-disclosure and confidentiality agreement",
    body: `This agreement is made on {{today}} between {{company_name}}, {{company_address}} ("the Company") and {{employee_name}}, son / daughter / spouse of {{father_name}} ("the Employee"), engaged as {{position}} at {{site}}.

1. Confidential information. The Employee will keep secret all information about the Company, its clients and the sites where the Employee works, including security arrangements, client premises, documents, systems, customer and employee details, prices and contracts, whether learnt in writing, orally or by observation.

2. Use. The Employee will use confidential information only to do the work assigned, will not copy, photograph, share or remove it from the site, and will not post it on social media or messaging groups.

3. Client property and data. The Employee will follow the client's rules on access, visitors, cameras and personal data, and will report at once any loss or misuse of information.

4. Return. On leaving, or when asked, the Employee will return every document, card, key, uniform and device of the Company or the client.

5. Duration. These duties continue during employment and after it ends.

6. Breach. A breach may lead to disciplinary action, termination and legal remedies as per law.

The Employee has read and understood this agreement and signs it freely.`,
  },
  {
    kind: "appointment", name: "Appointment letter", title: "Letter of appointment",
    body: `Dear {{employee_name}},

With reference to your application and the offer you accepted, you are appointed as {{position}} with effect from {{joining_date}} and posted at {{site}}. Your Employee ID is {{employee_id}}.

{{pay_table}}

1. Your wages will be paid monthly, before the 7th of the next month, by bank transfer.
2. You will be covered under the Employees' Provident Fund and the Employees' State Insurance schemes as applicable.
3. Your hours of work, weekly off, holidays and leave will be as per the applicable Shops and Establishments Act / Factories Act and the client's site rules.
4. You may be transferred to any site of the Company with notice.
5. Either side may end the employment with the notice period in your terms, or wages in place of notice, subject to law.
6. You will follow the Company's policies, the code of conduct and the non-disclosure agreement.

Please sign the duplicate copy as your acceptance.`,
  },
  {
    kind: "policy", name: "Company policies acknowledgement", title: "Acknowledgement of company policies",
    body: `I, {{employee_name}}, {{position}} at {{site}}, confirm that on {{today}} I received and understood the policies of {{company_name}}:

1. Code of conduct and discipline
2. Attendance, leave and holidays
3. Prevention of sexual harassment at the workplace (POSH) and the Internal Committee
4. Health, safety and use of uniform and equipment
5. Use of mobile phones, cameras and social media at client sites
6. Grievances: how to raise one and to whom

I agree to follow them, and I know that a breach may lead to disciplinary action.`,
  },
  {
    kind: "experience", name: "Experience letter", title: "Experience certificate",
    body: `To whomsoever it may concern

This is to certify that {{employee_name}}, son / daughter / spouse of {{father_name}} (Employee ID {{employee_id}}), was employed with {{company_name}} from {{joining_date}} to {{exit_date}}, a service of {{service_period}}.

At the time of leaving, the employee was working as {{position}} and was posted at {{site}}.

The employee has been relieved from duty after completing the exit formalities. This certificate is issued for the employee's record and for future employment.

We wish {{employee_name}} success in the future.`,
  },
];

/** Fills {{placeholders}}; unknown ones are left visible so nothing is silently dropped. */
export function fillTemplate(body: string, values: Record<string, string>) {
  return body.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (all, k: string) => (k in values ? values[k] : all));
}

/** Placeholders in a body that the app does not know (to warn when saving). */
export function unknownPlaceholders(body: string) {
  const known = new Set(PLACEHOLDERS.map((p) => p.key));
  return [...new Set([...body.matchAll(/\{\{\s*([^{}]*?)\s*\}\}/g)].map((m) => m[1]).filter((k) => !known.has(k)))];
}

export const DEFAULT_DESIGNATIONS = ["Security guard", "Security supervisor", "Head guard", "Housekeeper", "Housekeeping supervisor", "Office assistant", "Driver", "Electrician", "Plumber", "Helper"];
