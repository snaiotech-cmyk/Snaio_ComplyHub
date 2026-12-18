/**
 * The in-app assistant (rule-based): answers from a built-in FAQ and from the person's own map and approvals.
 * No outside AI service and no running cost; the same answer data can feed an AI model later.
 */
export type Role = "owner" | "division" | "sitehr" | "employee";
export interface Link { label: string; href: string }
export interface Reply { text: string; links?: Link[]; chips?: string[]; bugForm?: boolean }
export interface AssistantContext {
  role: Role; name: string; canChatTeam: boolean;
  /** the plan's features: answers about screens outside the plan are not offered (undefined = no limit) */
  features?: string[];
  progress?: { label: string; done: number; total: number; pct: number; next: Link | null; overdue: number };
  approvals?: number;
  employee?: { checkedIn: boolean; checkinOn: boolean; lastPayslip: string | null };
}

interface Faq { q: string; words: string[]; roles?: Role[]; a: string; links?: Link[]; feature?: string }

const FAQ: Faq[] = [
  { q: "How do I run payroll?", feature: "payroll", words: ["run payroll", "payroll", "salary", "process"], roles: ["owner", "division", "sitehr"],
    a: "Open the month, put the attendance in (daily marks or the monthly upload), then run payroll. A Site HR checks it and sends it for approval; the Division Manager approves, and the Super Admin gives the final approval.", links: [{ label: "Run month", href: "/run-month" }, { label: "Monthly run", href: "/monthly" }] },
  { q: "How do I mark attendance?", feature: "payroll", words: ["attendance", "mark", "present", "absent", "muster"], roles: ["owner", "division", "sitehr"],
    a: "Daily: open Daily attendance, pick the site and the day, mark each worker (or \"Mark the rest present\"). Monthly: download the template on Monthly run, fill the day totals and upload it.", links: [{ label: "Daily attendance", href: "/attendance" }, { label: "Monthly run", href: "/monthly" }] },
  { q: "How do I add a new employee?", feature: "joining", words: ["add employee", "new employee", "join", "joining", "recruit", "candidate", "hire"], roles: ["owner", "division", "sitehr"],
    a: "Use Employee lifecycle: add the candidate in Recruitment and release the offer letter; when they accept, convert to Onboarding, fill the details and tick the documents, policies and NDA; then convert to Employee.", links: [{ label: "Employee lifecycle", href: "/hr" }] },
  { q: "How do I release an offer letter?", feature: "joining", words: ["offer", "offer letter", "appointment"], roles: ["owner", "division", "sitehr"],
    a: "Open the candidate under Employee lifecycle, enter the position and the monthly pay, then press Release offer. It is emailed when the candidate has an email; you can also print it.", links: [{ label: "Employee lifecycle", href: "/hr" }] },
  { q: "Where are the registers and wage slips?", feature: "registers", words: ["register", "wage slip", "payslip", "documents", "forms", "pdf", "excel", "download"], roles: ["owner", "division", "sitehr"],
    a: "Registers and files: tick the months, then view, print or download each register as PDF or Excel, or all of them as one ZIP. Site HR: the Documents button.", links: [{ label: "Registers and files", href: "/reports" }, { label: "Documents", href: "/documents" }] },
  { q: "How do I file PF and ESI?", feature: "statutory-files", words: ["pf", "esi", "ecr", "epf", "esic", "challan"], roles: ["owner", "division"],
    a: "After the month is approved, download the PF ECR file and the ESI Excel file on Registers and files, upload them on the EPFO and ESIC portals and pay by the 15th. Workers left out are listed in their own file.", links: [{ label: "Registers and files", href: "/reports" }] },
  { q: "How do I pay salaries to the bank?", feature: "statutory-files", words: ["bank", "bank file", "neft", "pay wages"], roles: ["owner", "division"],
    a: "Download the bank salary file on Registers and files once the month is approved. Set your bank's column order on Settings › Bank file layouts.", links: [{ label: "Registers and files", href: "/reports" }, { label: "Bank file layouts", href: "/r/bank-layouts" }] },
  { q: "Why does it say below the minimum wage?", feature: "masters", words: ["minimum wage", "below", "min wage"], roles: ["owner", "division", "sitehr"],
    a: "Each placement is checked against the minimum wage for its state, zone, schedule and skill. Raise the pay on the placement, or add the missing minimum wage row on Masters › Minimum wages.", links: [{ label: "Placements", href: "/r/placements" }, { label: "Minimum wages", href: "/r/minimum-wages" }] },
  { q: "How do I enter leave?", feature: "payroll", words: ["leave", "cl", "sl", "el", "maternity", "paternity", "holiday"], roles: ["owner", "division", "sitehr"],
    a: "Leave and corrections: pick the employee, the leave type and the dates. It is marked in the daily attendance straight away. Employees with the portal ask there; their requests wait in Approvals.", links: [{ label: "Leave and corrections", href: "/leave" }, { label: "Approvals", href: "/approvals" }] },
  { q: "How do I correct a wrong attendance day?", feature: "payroll", words: ["correct", "correction", "regularise", "regularize", "wrong day"], roles: ["owner", "division", "sitehr"],
    a: "Leave and corrections › Correct a day: pick the employee, the day and what it should be. Approved or locked months must be reopened first.", links: [{ label: "Leave and corrections", href: "/leave" }] },
  { q: "How do I transfer an employee to another site?", feature: "exits", words: ["transfer", "move", "shift site"], roles: ["owner", "division", "sitehr"],
    a: "Transfers: pick the employee, the new site and the date. The Division Manager who looks after both sites, or the Super Admin, approves it.", links: [{ label: "Transfers", href: "/transfers" }] },
  { q: "How do I process an exit and full & final?", feature: "exits", words: ["exit", "resign", "full and final", "f&f", "fnf", "gratuity", "settlement"], roles: ["owner", "division", "sitehr"],
    a: "Exits and F&F: pick the worker and the last day, press Preview to see leave encashment, gratuity, bonus, advances and notice recovery, then start it. Approve it, mark the worker as exited, and print the service certificate and experience letter; the site HR can do every step.", links: [{ label: "Exits and F&F", href: "/exits" }] },
  { q: "What is waiting for my approval?", feature: "approvals", words: ["approve", "approval", "pending", "waiting"], roles: ["owner", "division", "sitehr"],
    a: "Approvals lists everything waiting for you: payroll, transfers, exits, leave and corrections, and new sites. The bell shows the count.", links: [{ label: "Approvals", href: "/approvals" }] },
  { q: "How do I add a site?", feature: "masters", words: ["site", "new site", "add site", "branch", "location"], roles: ["owner", "division"],
    a: "Clients and sites › Site list › Add. A site added by a Division Manager waits for the Super Admin's approval.", links: [{ label: "Site list", href: "/r/sites" }] },
  { q: "How do I add users and give roles?", words: ["user", "login", "role", "site hr", "division manager", "access"], roles: ["owner", "division"],
    a: "Settings › Users: add the person, pick the role (Site HR with their sites, Division Manager with their division, Employee with the Employee ID). They confirm their email with a 6-digit code at the first sign-in.", links: [{ label: "Users", href: "/settings/users" }] },
  { q: "How do I see what a site or division sees?", feature: "masters", words: ["view as", "site view", "division view", "employee view"], roles: ["owner", "division"],
    a: "Use View as in the top bar: pick a division, a site or an Employee ID. A dark strip shows what you are viewing; Back to my view returns.", links: [] },
  { q: "How do I build my own report?", feature: "report-builder", words: ["report", "custom report", "export", "csv"], roles: ["owner", "division", "sitehr"],
    a: "Custom reports: pick employees, payroll or attendance, tick the columns, filter by site and months, run it, download CSV or save it. Saved reports also show to your Super Admin.", links: [{ label: "Custom reports", href: "/reports/builder" }] },
  { q: "How do acts and documents work?", words: ["act", "acts", "statutory", "compliance", "law", "state"], roles: ["owner", "division", "sitehr"],
    a: "Statutory has four steps: 1 Setup (your states and sites, switch on the acts and documents you need), 2 Documents (what is due this month and what is done), 3 Generate, 4 Archive (every month's documents, made again any time).", links: [{ label: "Statutory", href: "/statutory" }] },
  { q: "How do I make documents from a sheet?", feature: "quick", words: ["quick", "upload", "sheet", "excel sheet", "generate"], roles: ["owner", "division", "sitehr"],
    a: "Quick Generate: download the sheet, fill one row per worker for the month, upload it and open or download every register and wage slip for your enabled acts.", links: [{ label: "Quick Generate", href: "/quick" }] },
  { q: "Where is the map of my steps?", feature: "payroll", words: ["map", "guide", "steps", "plan", "calendar", "due"], roles: ["owner", "division", "sitehr"],
    a: "The Guide map shows every step with due dates: this month, the 6-month map and the yearly map with the returns.", links: [{ label: "Guide map", href: "/guide" }, { label: "6-month map", href: "/guide?view=half" }, { label: "Yearly map", href: "/guide?view=year" }] },
  { q: "My licence or plan", words: ["licence", "license", "plan", "renew", "upgrade", "limit"], roles: ["owner"],
    a: "Settings › Licence shows the plan, the limits used and the renewal date. To renew or upgrade, write to the ComplyHub team in Chat with us.", links: [{ label: "Licence", href: "/settings/licence" }, { label: "Chat with us", href: "/chat" }] },
  { q: "I did not get the sign-in code", words: ["code", "otp", "email", "sign in", "password", "forgot"],
    a: "Check the spam folder. Codes work for 10 minutes; you can ask for a new one after a minute. To change your password: My account. Forgotten: Forgot password on the sign-in page.", links: [{ label: "My account", href: "/settings/account" }] },
  { q: "How do I check in?", feature: "mobile-checkin", words: ["check in", "checkin", "check out", "present today"], roles: ["employee"],
    a: "On your portal home press Check in when you start and Check out when you leave. Your phone may ask to share your location.", links: [{ label: "My portal", href: "/me" }] },
  { q: "Where are my payslips?", feature: "employee-portal", words: ["payslip", "salary slip", "pay slip", "salary"], roles: ["employee"],
    a: "Payslips lists every approved month; open one to view or print it.", links: [{ label: "My payslips", href: "/me/payslips" }] },
  { q: "How do I ask for leave?", feature: "employee-portal", words: ["leave", "holiday", "absent", "sick"], roles: ["employee"],
    a: "Leave in your portal: pick the leave type and the dates and send. Your HR approves it and you see the answer there.", links: [{ label: "Leave", href: "/me/requests" }] },
  { q: "My attendance is wrong", feature: "employee-portal", words: ["wrong", "correct", "attendance", "marked absent"], roles: ["employee"],
    a: "Leave › Correct a day: pick the day and what it should be, and send. Your HR checks and approves it.", links: [{ label: "Correct a day", href: "/me/requests" }] },
  { q: "How do I give my tax declaration?", feature: "employee-portal", words: ["tax", "80c", "declaration", "regime", "tds"], roles: ["employee"],
    a: "My details › Tax declaration: choose the old or new regime and enter your investments.", links: [{ label: "My details", href: "/me/profile" }] },
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9&\s]/g, " ").replace(/\s+/g, " ").trim();

const has = (features: string[] | undefined, f?: string) => !f || !features || features.includes(f);
const fits = (f: Faq, ctx: AssistantContext) => (!f.roles || f.roles.includes(ctx.role)) && has(ctx.features, f.feature);

export function quickChips(role: Role, features?: string[]): string[] {
  if (role === "employee") return ["What should I do today?", "Where are my payslips?", "How do I ask for leave?", "My attendance is wrong"];
  const base = [
    ...(has(features, "payroll") ? ["What's my next step?", "Where did I stop?"] : []),
    ...(has(features, "approvals") ? ["What is waiting for my approval?"] : []),
    has(features, "payroll") ? "How do I run payroll?" : "How do acts and documents work?",
    "Raise a bug",
  ];
  return role === "owner" ? [...base, "Talk to the ComplyHub team"] : base;
}

export function answer(question: string, ctx: AssistantContext): Reply {
  const q = norm(question);
  const p = ctx.progress;
  if (!q) return { text: `Hello ${ctx.name.split(" ")[0]}! Ask me anything about ComplyHub, or tap a question.`, chips: quickChips(ctx.role, ctx.features) };

  if (/\b(bug|error|not working|broken|issue|problem)\b/.test(q)) {
    if (ctx.role === "employee") return { text: "Please tell your HR what went wrong; they can report it to the ComplyHub team." };
    return { text: "Tell me what happened and on which screen, and I will send it to the ComplyHub team as a bug report. You will see their replies under Report a bug.", bugForm: true };
  }
  if (/\b(talk|team|human|support|contact|chat)\b/.test(q)) {
    return ctx.canChatTeam ? { text: "Write to the ComplyHub team in Chat with us; they reply there and by email.", links: [{ label: "Chat with us", href: "/chat" }] }
      : { text: "Your Super Admin talks to the ComplyHub team. Ask them, or raise a bug here if something does not work.", chips: ["Raise a bug"] };
  }

  if (ctx.role === "employee" && ctx.employee && /\b(today|what should i do|next|start)\b/.test(q)) {
    const e = ctx.employee;
    return { text: e.checkinOn ? (e.checkedIn ? "You have checked in today. Remember to check out when you leave." : "You have not checked in today. Press Check in on your portal home.") : "Your attendance is marked by your HR.",
      links: [{ label: "My portal", href: "/me" }, ...(e.lastPayslip ? [{ label: `Latest payslip (${e.lastPayslip})`, href: "/me/payslips" }] : [])] };
  }
  if (p && /\b(next|stop|stopped|where|stuck|progress|status|pending|done|complete|completed|left|remaining)\b/.test(q) && !/\bapprov/.test(q)) {
    const head = `${p.label} wages: ${p.done} of ${p.total} steps done (${p.pct}%).`;
    const late = p.overdue ? ` ${p.overdue} ${p.overdue === 1 ? "item is" : "items are"} late.` : " Nothing is late.";
    return p.next ? { text: `${head}${late} You stopped at: ${p.next.label}.`, links: [{ label: "Do it now", href: p.next.href }, { label: "Open the map", href: "/guide" }] }
      : { text: `${head} Everything for this month is done.`, links: [{ label: "Open the map", href: "/guide" }] };
  }
  if (/\bapprov/.test(q) && ctx.approvals !== undefined && has(ctx.features, "approvals")) {
    return { text: ctx.approvals ? `${ctx.approvals} ${ctx.approvals === 1 ? "item waits" : "items wait"} for your approval.` : "Nothing waits for your approval right now.", links: [{ label: "Approvals", href: "/approvals" }] };
  }

  // best FAQ match for this role: count matching words, phrases first
  let best: { f: Faq; score: number } | null = null;
  let outside: { f: Faq; score: number } | null = null;
  for (const f of FAQ) {
    if (f.roles && !f.roles.includes(ctx.role)) continue;
    if (!has(ctx.features, f.feature)) {
      // remember the best match outside the plan, to say so instead of guessing
      let sc = 0;
      for (const w of f.words) if (q.includes(w)) sc += w.includes(" ") ? 3 : 2;
      if (sc > (outside?.score ?? 0)) outside = { f, score: sc };
      continue;
    }
    let score = 0;
    for (const w of f.words) if (q.includes(w)) score += w.includes(" ") ? 3 : 2;
    for (const w of norm(f.q).split(" ")) if (w.length > 3 && q.split(" ").includes(w)) score += 1;
    if (score > (best?.score ?? 0)) best = { f, score };
  }
  if (best && best.score >= 2 && (!outside || best.score >= outside.score)) return { text: best.f.a, links: best.f.links };
  if (outside && outside.score >= 2) {
    return { text: `"${outside.f.q.replace(/\?$/, "")}" is not part of your plan.${ctx.role === "owner" ? " Settings › Licence shows what your plan includes; write to the ComplyHub team to upgrade." : " Ask your Super Admin."}`,
      links: ctx.role === "owner" ? [{ label: "Licence", href: "/settings/licence" }] : undefined };
  }
  return { text: "I am not sure about that one. Try one of these, or raise it as a question for the ComplyHub team.", chips: [...FAQ.filter((f) => fits(f, ctx)).slice(0, 4).map((f) => f.q), ...(ctx.role === "employee" ? [] : ["Raise a bug"])] };
}
