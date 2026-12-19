/**
 * The data every register is built from. Full payroll (with frozen details for approved months) and
 * Quick Generate rows are both turned into RegRow, so the same builders serve both.
 */
export interface RegSite {
  code: string; name: string; address: string; location: string; state: string; natureOfWork: string;
  licenceNo: string; weeklyOffDay: string; ptLocalBody: string;
}
export interface RegClient { code: string; name: string; address: string; peRegNo: string; contractNo: string; contractStart: string; contractEnd: string; natureOfWork: string }
export interface RegEmp {
  code: string; name: string; father: string; gender: string; dob: string; permanentAddress: string; localAddress: string;
  uan: string; esiNo: string; bankName: string; account: string; ifsc: string; pan: string;
  email?: string; mobile?: string; departmentId?: number | null;
}
export interface RegPlacement {
  designation: string; skill: string; doj: string; doe: string; wageType: string; dailyRate: number;
  basic: number; da: number; hra: number; conveyance: number; special: number;
}
export interface RegAtt { worked: number; weeklyOffs: number; holidays: number; cl: number; sl: number; el: number; paidLeave: number; lop: number; maternity?: number; otHours: number; remarks: string }
export interface RegPay {
  paidDays: number; otHours: number; contractGross: number; basic: number; da: number; hra: number; conveyance: number; special: number;
  otWages: number; otherEarnings: number; gross: number; pfWages: number; esiWages: number; epfEmployee: number; esiEmployee: number;
  pt: number; lwfEmployee: number; tds: number; advanceDeduction: number; fineDeduction: number; otherDeductions: number;
  totalDeductions: number; netPay: number; epfEmployer: number; esiEmployer: number; lwfEmployer: number; componentBreakup: string;
  paymentDate: string; paymentRef: string; bonusWages: number; bonusEligible: boolean;
}
export interface RegRow {
  /** groups rows into one site-month block */
  periodKey: string;
  year: number; month: number; status: string;
  site: RegSite; client: RegClient; emp: RegEmp; pl: RegPlacement; att: RegAtt | null; pay: RegPay;
  muster: string[];
}

export interface Recovery {
  empCode: string; empName: string; siteCode: string; kind: string; date: string; reason: string; showCause: boolean;
  total: number; recovered: number; balance: number; month: string;
}
export interface Accident {
  date: string; time: string; empCode: string; empName: string; esiNo: string; gender: string; dob: string; designation: string;
  siteCode: string; shiftDepartment: string; place: string; activity: string; cause: string; injury: string; witnesses: string; reportedOn: string; remarks: string;
  address?: string; noticeDate?: string; noticeTime?: string; noticeBy?: string; enteredBy?: string;
}
/** One advance, damage or fine as it stands at the end of a wage month. */
export interface AdvanceLine {
  empCode: string; siteCode: string; year: number; month: number; group: "Advance" | "Damage" | "Fine"; date: string; reason: string; showCause: string; total: number; installments: number; completedOn: string;
}
export interface Maternity {
  empCode: string; siteCode: string; noticeDate: string; proofOfPregnancyDate: string; leaveFrom: string; leaveTo: string; eventType: string;
  eventDate: string; proofOfEventDate: string; advancePaidOn: string; advanceAmount: number; balancePaidOn: string; balanceAmount: number;
  medicalBonusPaidOn: string; medicalBonusAmount: number; nominee: string; dischargeDate: string; remarks: string;
  illnessProofDate?: string; leave9PaidOn?: string; leave9Amount?: number; leave10PaidOn?: string; leave10Amount?: number; leave10Period?: string; deathDetails?: string; childPayee?: string;
}

/** Resolves the form number, act and rule for a document in a state (falls back to the central row). */
export type FormResolver = (docKey: string, state?: string) => { formNo: string; title: string; actName: string; ruleRef: string; verified: boolean };
