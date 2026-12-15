/** Small charts drawn with CSS (no chart library): horizontal bars, a pie with legend, and month bars. */
import type { ReactNode } from "react";

export const CHART_COLORS = ["#4f46e5", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6", "#14b8a6", "#ec4899", "#64748b"];

export interface Slice { label: string; value: number; color?: string }

export function HBarList({ data, format = (n: number) => n.toLocaleString("en-IN") }: { data: Slice[]; format?: (n: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  if (!data.length) return <p className="small muted">Nothing yet.</p>;
  return (
    <div>{data.map((d, i) => (
      <div className="hbar" key={d.label}><span>{d.label}</span>
        <span className="track"><span style={{ width: `${(d.value / max) * 100}%`, background: d.color ?? CHART_COLORS[i % CHART_COLORS.length] }} /></span>
        <span className="num">{format(d.value)}</span></div>
    ))}</div>
  );
}

export function Pie({ data, center }: { data: Slice[]; center?: ReactNode }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  let at = 0;
  const stops = data.filter((d) => d.value > 0).map((d, i) => {
    const from = at;
    at += (d.value / (total || 1)) * 360;
    return `${d.color ?? CHART_COLORS[i % CHART_COLORS.length]} ${from}deg ${at}deg`;
  });
  return (
    <div className="pie-wrap">
      <div className="pie" style={{ background: total ? `conic-gradient(${stops.join(", ")})` : "#eef0f6" }}><div className="pie-hole">{center ?? total}</div></div>
      <ul className="pie-legend">{data.map((d, i) => (
        <li key={d.label}><span className="dot" style={{ background: d.color ?? CHART_COLORS[i % CHART_COLORS.length] }} />{d.label} <b>{d.value}</b></li>
      ))}</ul>
    </div>
  );
}

export function MonthBars({ data, format = (n: number) => n.toLocaleString("en-IN") }: { data: { label: string; value: number }[]; format?: (n: number) => string }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  if (!data.length) return <p className="small muted">Nothing yet.</p>;
  return (
    <div className="bars">{data.map((d) => (
      <div className="bar" key={d.label} title={format(d.value)}>
        <span className="fill" style={{ height: `${(d.value / max) * 100}%` }} />
        <span>{d.label}</span>
      </div>
    ))}</div>
  );
}
