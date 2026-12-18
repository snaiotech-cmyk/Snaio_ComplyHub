/** The papers kept for each wage month after filing PF and ESI. */
export const FILING_KINDS: { key: string; group: "PF" | "ESI"; label: string; help: string; required: boolean }[] = [
  { key: "pf-challan", group: "PF", label: "PF challan", help: "EPFO portal: Payments, then the challan (TRRN) of this month.", required: true },
  { key: "pf-ecr", group: "PF", label: "ECR copy", help: "EPFO portal: ECR upload, then the ECR statement PDF of this month.", required: true },
  { key: "pf-payment", group: "PF", label: "PF payment confirmation", help: "The payment receipt after the bank has paid the challan.", required: true },
  { key: "esi-challan", group: "ESI", label: "ESI challan", help: "ESIC portal: Generate challan, then the paid challan of this month.", required: true },
  { key: "esi-contribution", group: "ESI", label: "ESI monthly contribution", help: "ESIC portal: the contribution history of this month.", required: true },
  { key: "esi-mc", group: "ESI", label: "ESI MC template", help: "The monthly contribution Excel file you uploaded on the ESIC portal.", required: false },
];
/** Whether every needed paper of a group is there. */
export const filingsComplete = (group: "PF" | "ESI", have: string[]) => FILING_KINDS.filter((k) => k.group === group && k.required).every((k) => have.includes(k.key));
