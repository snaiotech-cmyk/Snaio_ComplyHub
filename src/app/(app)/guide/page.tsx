import Link from "next/link";
import { PageHead } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Getting started" };

const STEPS: [string, string, string][] = [
  ["Company profile", "/settings/company", "Name, address, PF and ESI codes, CLRA licence. These print on every register."],
  ["Check the statutory rules", "/r/statutory", "PF, ESI and LWF per state, PT slabs, leave policies and TDS slabs come pre-filled. Ask your expert to verify and tick Verified."],
  ["Minimum wages", "/r/minimum-wages", "Enter the notified Basic and VDA for each state, zone, schedule and skill you use. Import a CSV for many rows."],
  ["Pay components and salary templates", "/r/pay-components", "Add allowances or deductions (washing, night shift, canteen...). Build templates per designation; Basic + DA follows the minimum wage."],
  ["Clients and sites", "/r/clients", "Add each principal employer, then each site with its state, zone, schedule, wage basis and weekly off day."],
  ["Employees", "/r/employees", "Add workers or import them from CSV (Employee ID, name, UAN, ESI, Aadhaar, bank, TDS regime)."],
  ["Placements", "/r/placements", "Place each worker at a site with designation, skill and salary. The app checks the minimum wage automatically."],
  ["Holidays", "/r/holidays", "National holidays are added. Add your state festival holidays so the muster roll shows PH on the right days."],
  ["Monthly run", "/monthly", "Open the month, download the attendance template, fill day totals, upload, add monthly inputs, run payroll, approve, lock."],
  ["Registers and files", "/reports", "Print wage register, wage slips, muster roll and other forms. Download bank, PF ECR and ESI files."],
];

export default async function Guide() {
  await requireUser();
  return (
    <>
      <PageHead title="Getting started" sub="Ten steps from a new account to your first locked payroll month." />
      <div className="card">
        <table className="data"><tbody>
          {STEPS.map(([t, href, d], i) => (
            <tr key={t}><td style={{ width: 36 }}><b>{i + 1}</b></td><td><Link href={href}><b>{t}</b></Link><div className="small muted">{d}</div></td></tr>
          ))}
        </tbody></table>
      </div>
      <div className="card">
        <h3>The attendance file</h3>
        <p>One CSV per month for all sites. One row per worker per site with month totals: Site_Code, Wage_Month, Wage_Year, Employee_ID, Days_Worked, Weekly_Offs, Paid_Holidays, CL_Days, SL_Days, EL_Days, Paid_Leave_Days, LOP_Days, Overtime_Hours, Daily_Muster_Codes, Remarks.</p>
        <p>The total of days cannot be more than the days in the month. The old 12-column file (Paid_Leave_Days without the CL/SL/EL split) is also accepted. You never type day codes: the muster roll is built from the totals, the site&apos;s weekly off day and the holiday calendar.</p>
      </div>
      <div className="card">
        <h3>How pay is calculated</h3>
        <ul className="small">
          <li>Paid days = worked + weekly offs + paid holidays + paid leave (capped at days in month). Monthly salary is reduced by paid days / wage basis (calendar days, 26 or 30).</li>
          <li>Overtime = (Basic + DA) / wage basis / 8 hours x 2 x OT hours.</li>
          <li>PF 12% of Basic + DA + components marked for PF, up to the PF wage ceiling of the state rule in force.</li>
          <li>ESI 0.75% / 3.25% when the monthly rate is within the ESI ceiling (Rs 25,000 for disabled workers); no employee share when the average daily wage is Rs 176 or less.</li>
          <li>PT from the state slab (half-yearly states test 6 months&apos; salary); LWF in the state&apos;s LWF months.</li>
          <li>TDS = yearly projection of the monthly salary on the chosen regime, with standard deduction, rebate and 4% cess, divided by 12.</li>
          <li>Advances and fines are recovered within the 50% total deduction limit; fines are limited to 3% of wages.</li>
        </ul>
      </div>
    </>
  );
}
