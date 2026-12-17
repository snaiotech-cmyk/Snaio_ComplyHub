"use client";
/** An on/off switch that saves at once: posts on=1 or on=0 (and where to come back) to a server action. */
export function SwitchForm({ action, on, back, label, disabled }: { action: (fd: FormData) => void | Promise<void>; on: boolean; back: string; label: string; disabled?: boolean }) {
  return (
    <form action={action} style={{ display: "inline-flex" }}>
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="on" value={on ? "0" : "1"} />
      <input type="checkbox" className="switch" checked={on} disabled={disabled} aria-label={label} title={label}
        onChange={(e) => e.currentTarget.form?.requestSubmit()} />
    </form>
  );
}
