/** One-person documents: employment card, service certificate, appointment letter, EPF Form 11. */
import { dmy } from "../format";
import { r2 } from "../payroll/round";
import type { Letterhead } from "../services/snapshot";
import type { DocModel, DocSection } from "./model";
import { safeFile } from "./model";
import { employmentCard, serviceCertificate } from "./official";
import type { FormResolver, RegClient, RegEmp, RegPlacement, RegSite } from "./types";

export interface PersonCtx {
  lh: Letterhead;
  forms: FormResolver;
  emp: RegEmp & { contactNo?: string; email?: string; aadhaar?: string; maritalStatus?: string; identificationMarks?: string };
  placements: { pl: RegPlacement; site: RegSite; client: RegClient }[];
  exit?: { date: string; reason: string };
  /** joining details: nominee, relation, previous PF, etc. */
  details?: Record<string, string>;
}

const rate = (pl: RegPlacement) =>
  pl.wageType === "Daily"
    ? `Rs ${pl.dailyRate} per day`
    : `Rs ${r2(pl.basic + pl.da + pl.hra + pl.conveyance + pl.special)} per month (Basic ${pl.basic}, DA ${pl.da})`;

const mask = (s?: string) => (s && s.length > 4 ? `XXXX XXXX ${s.slice(-4)}` : s ?? "");

function head(forms: FormResolver, key: string, state?: string) {
  const f = forms(key, state);
  return { formNo: f.formNo, title: f.title, subtitle: [f.actName, f.ruleRef].filter(Boolean).join(", ") };
}

const model = (key: string, title: string, ctx: PersonCtx, sections: DocSection[]): DocModel => ({
  key, title, orientation: "portrait", letterhead: ctx.lh, sections, fileName: safeFile(`${key}-${ctx.emp.code}`),
});

export function appointmentLetter(ctx: PersonCtx): DocModel {
  const { pl, site, client } = ctx.placements[0];
  const d = ctx.details ?? {};
  return model("appointment-letter", "Appointment letter", ctx, [{
    title: "Letter of appointment", signature: true,
    meta: [["Date", dmy(d.letterDate || pl.doj)], ["Ref", `${ctx.emp.code}/${pl.doj.slice(0, 4)}`]],
    paragraphs: [
      `To ${ctx.emp.name}, ${ctx.emp.father ? `S/o or D/o or W/o ${ctx.emp.father}, ` : ""}${ctx.emp.localAddress || ctx.emp.permanentAddress}`,
      `We are pleased to appoint you as ${pl.designation} (${pl.skill}) with ${ctx.lh.name}, deployed at ${site.name}${site.location ? `, ${site.location}` : ""}, ${site.state}, for our client ${client.name}, with effect from ${dmy(pl.doj)}.`,
      `Your wages will be ${rate(pl)}, paid monthly by the ${d.payDay || "7th"} of the following month to your bank account. Statutory deductions (PF, ESI, professional tax, LWF and income tax, where applicable) will be made as per law.`,
      `Your weekly off is ${site.weeklyOffDay}. Hours of work, leave, holidays and other conditions are as per the applicable Shops and Establishments / Factories Act, the Contract Labour Act and the client's site rules.`,
      `Your employment is co-terminus with our contract at this site. Either side may end this employment with ${d.noticeDays || "30"} days' notice or wages in lieu of notice.`,
      "Please sign and return the duplicate copy as your acceptance.",
      "Accepted: ______________________   (signature of employee)        Date: ____________",
    ],
  }]);
}

export function epfForm11(ctx: PersonCtx): DocModel {
  const { pl } = ctx.placements[0];
  const d = ctx.details ?? {};
  return model("epf-form-11", "EPF declaration form", ctx, [{
    ...head(ctx.forms, "epf-form-11"), signature: true,
    kv: [
      ["1. Name of the member", ctx.emp.name], ["2. Father's / spouse's name", ctx.emp.father], ["3. Date of birth", dmy(ctx.emp.dob)],
      ["4. Gender", ctx.emp.gender], ["5. Marital status", ctx.emp.maritalStatus || d.maritalStatus || ""], ["6. Email / mobile", `${ctx.emp.email || "-"} / ${ctx.emp.contactNo || "-"}`],
      ["7. Earlier a member of EPF Scheme, 1952?", d.previousPf ? "Yes" : "No"], ["8. Earlier a member of EPS, 1995?", d.previousEps ? "Yes" : "No"],
      ["9. Previous UAN / PF account no", ctx.emp.uan || d.previousPf || "-"], ["10. Date of exit from previous employment", dmy(d.previousExit) || "-"],
      ["11. International worker", "No"], ["12. Bank account and IFSC", `${ctx.emp.account ? `xxxx${ctx.emp.account.slice(-4)}` : "-"} / ${ctx.emp.ifsc || "-"}`],
      ["13. Aadhaar", mask(ctx.emp.aadhaar)], ["14. PAN", ctx.emp.pan || "-"], ["15. Date of joining", dmy(pl.doj)],
      ["16. Nominee (Form 2)", d.nominee ? `${d.nominee}${d.nomineeRelation ? ` (${d.nomineeRelation})` : ""}` : "-"],
    ],
    paragraphs: [
      "Undertaking: I certify that all the information given above is true to the best of my knowledge and belief.",
      "Signature of member: ______________________     Date: ____________",
      `Declaration by present employer: the member ${ctx.emp.name} has joined on ${dmy(pl.doj)} and has been allotted PF member id / UAN ${ctx.emp.uan || "(to be generated)"}. Establishment code: ${ctx.lh.raw.pfCode ?? ""}.`,
    ],
  }]);
}

/** The employment form on the company letterhead, filled from what the person sent or HR entered, for signature and the personal file. */
export function employmentForm(ctx: PersonCtx): DocModel {
  const { pl, site } = ctx.placements[0], e = ctx.emp, d = ctx.details ?? {}, doc = model("employment-form", "Employment form", ctx, []);
  return { ...doc, sections: [
    { title: "EMPLOYMENT FORM", meta: [["Employee ID", e.code], ["Date of joining", dmy(pl.doj)], ["Position", pl.designation], ["Place of work", [site.name, site.location].filter(Boolean).join(", ")]],
      table: { columns: [{ label: "1. Personal details", share: 0.36 }, { label: "", share: 0.64 }], rows: [["Full name", e.name], ["Father's / spouse's name", e.father], ["Date of birth", dmy(e.dob)], ["Gender", e.gender], ["Marital status", e.maritalStatus || d.maritalStatus || ""], ["Mobile number", e.contactNo ?? ""], ["Email", e.email ?? ""], ["Identification marks", e.identificationMarks ?? ""]] } },
    { table: { columns: [{ label: "2. Address", share: 0.36 }, { label: "", share: 0.64 }], rows: [["Permanent address", e.permanentAddress], ["Present address", e.localAddress || e.permanentAddress]] } },
    { table: { columns: [{ label: "3. Identity, PF and ESI", share: 0.36 }, { label: "", share: 0.64 }], rows: [["Aadhaar", mask(e.aadhaar)], ["PAN", e.pan], ["PF UAN", e.uan], ["ESI number", e.esiNo], ["Previous PF number", d.previousPf ?? ""], ["Exit date from previous employer", dmy(d.previousExit)]] } },
    { table: { columns: [{ label: "4. Bank account for salary", share: 0.36 }, { label: "", share: 0.64 }], rows: [["Bank", e.bankName], ["Account number", mask(e.account)], ["IFSC", e.ifsc]] } },
    { table: { columns: [{ label: "5. Nominee", share: 0.36 }, { label: "", share: 0.64 }], rows: [["Name of nominee", d.nominee ?? ""], ["Relation", d.nomineeRelation ?? ""]] } },
    { paragraphs: ["DECLARATION: The details above are true and complete to the best of my knowledge. I will inform the company in writing of any change. I understand that a false statement may lead to the end of my employment, as per law."],
      signature: true, sign: { left: "Signature of the employee: ____________________   Date: ____________", right: "Verified by: authorised signatory" } },
  ] };
}

export const PERSON_BUILDERS: Record<string, (ctx: PersonCtx) => DocModel> = {
  "employment-form": employmentForm, "employment-card": employmentCard, "service-certificate": serviceCertificate, "appointment-letter": appointmentLetter, "epf-form-11": epfForm11,
};
