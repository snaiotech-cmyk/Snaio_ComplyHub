/** Licence rules: 1 month free demo, then a fixed yearly licence. An expired company is read-only. */
export interface TenantLike {
  status: string;
  trialEndsAt: string | null;
  validTill: string | null;
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function daysUntil(isoDate: string, from = today()): number {
  return Math.round((Date.parse(isoDate) - Date.parse(from)) / 86400000);
}

export function licenceState(t: TenantLike | null | undefined) {
  if (!t) return { label: "Platform", canWrite: true, daysLeft: null as number | null, message: "" };
  if (t.status === "suspended") {
    return { label: "Suspended", canWrite: false, daysLeft: 0, message: "This account is suspended. Please contact ComplyHub support." };
  }
  const end = t.status === "trial" ? t.trialEndsAt : t.validTill;
  if (!end) return { label: t.status === "trial" ? "Free demo" : "Active", canWrite: true, daysLeft: null, message: "" };
  const left = daysUntil(end);
  if (left < 0) {
    return {
      label: t.status === "trial" ? "Demo ended" : "Licence expired",
      canWrite: false,
      daysLeft: left,
      message: t.status === "trial"
        ? "Your free month has ended. Data is read-only until the yearly licence is activated."
        : "Your yearly licence has expired. Data is read-only until it is renewed.",
    };
  }
  return { label: t.status === "trial" ? `Free demo: ${left} days left` : `Licensed till ${end}`, canWrite: true, daysLeft: left, message: "" };
}
