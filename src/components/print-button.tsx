"use client";
export function PrintButton({ label = "Print / save as PDF" }: { label?: string }) {
  return <button className="btn no-print" onClick={() => window.print()}>{label}</button>;
}
