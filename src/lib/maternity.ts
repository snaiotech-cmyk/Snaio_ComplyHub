/** Maternity Benefit Act: how long the leave is and how it falls in a month. Pure, so it is tested directly. */
const DAY = 86400000;
const ms = (iso: string) => Date.parse(iso + "T00:00:00Z");
const iso = (n: number) => new Date(n).toISOString().slice(0, 10);

export const PAID_BY = ["Automatic", "ESI", "Company"] as const;

/** Days of leave: 26 weeks (12 with two or more surviving children), 6 weeks after a miscarriage or termination, 2 weeks after a tubectomy, up to a month for illness. */
export function maternityDays(eventType: string, twoChildren = false): number {
  if (eventType === "Miscarriage" || eventType === "Medical termination") return 42;
  if (eventType === "Tubectomy") return 14;
  if (eventType === "Illness") return 30;
  return twoChildren ? 84 : 182;
}

export interface MaternityLeave { leaveFrom: string | null; leaveTo: string | null; eventType: string; twoChildren: boolean }
/** Last day of the leave: as entered, else the full leave the Act gives. */
export const maternityEnd = (m: MaternityLeave) => m.leaveTo ?? (m.leaveFrom ? iso(ms(m.leaveFrom) + (maternityDays(m.eventType, m.twoChildren) - 1) * DAY) : null);

/** Days of the leave between two dates, both counted. */
export function maternityOverlap(m: MaternityLeave, from: string, to: string): number {
  const end = maternityEnd(m);
  if (!m.leaveFrom || !end) return 0;
  return Math.max(0, Math.round((Math.min(ms(end), ms(to)) - Math.max(ms(m.leaveFrom), ms(from))) / DAY) + 1);
}
