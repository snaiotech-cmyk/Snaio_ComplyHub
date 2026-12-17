"use client";
import { useState } from "react";

/**
 * Check-in / check-out button. Asks the phone for its location first (the worker may refuse; the check-in
 * still works without it), then submits the server action with lat/lng in hidden fields.
 */
export function CheckForm({ action, label, tone }: { action: (fd: FormData) => Promise<void>; label: string; tone: "ok" | "danger" }) {
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const form = e.currentTarget;
    const fd = new FormData(form);
    const pos = await new Promise<GeolocationPosition | null>((res) => {
      if (!("geolocation" in navigator)) return res(null);
      navigator.geolocation.getCurrentPosition(res, () => res(null), { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 });
    });
    if (pos) { fd.set("lat", String(pos.coords.latitude)); fd.set("lng", String(pos.coords.longitude)); }
    try { await action(fd); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit}>
      <button className={`btn checkin ${tone}`} disabled={busy}>{busy ? "Please wait…" : label}</button>
      <div className="small muted" style={{ marginTop: 6 }}>Your phone may ask to share your location. It is saved with the check-in.</div>
    </form>
  );
}
