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

export interface Series { label: string; values: number[]; color?: string }

/** A line graph (SVG) of one or more series over the same labels, with a legend. */
export function Lines({ labels, series, format = (n: number) => n.toLocaleString("en-IN"), height = 160 }: { labels: string[]; series: Series[]; format?: (n: number) => string; height?: number }) {
  const all = series.flatMap((s) => s.values);
  if (!labels.length || !all.some((v) => v)) return <p className="small muted">Nothing yet.</p>;
  const max = Math.max(1, ...all);
  const w = 600, pad = 24, step = labels.length > 1 ? (w - pad * 2) / (labels.length - 1) : 0;
  const y = (v: number) => height - pad - (v / max) * (height - pad * 2);
  const x = (i: number) => pad + i * step;
  return (
    <div className="lines">
      <svg viewBox={`0 0 ${w} ${height}`} role="img" aria-label={series.map((s) => s.label).join(", ")} style={{ width: "100%", height }}>
        {[0, 0.5, 1].map((f) => <line key={f} x1={pad} x2={w - pad} y1={y(max * f)} y2={y(max * f)} stroke="#e5e7eb" />)}
        <text x={pad} y={y(max) - 6} fontSize="10" fill="#64748b">{format(max)}</text>
        {series.map((s, si) => {
          const c = s.color ?? CHART_COLORS[si % CHART_COLORS.length];
          return (
            <g key={s.label}>
              <polyline fill="none" stroke={c} strokeWidth="2.5" points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
              {s.values.map((v, i) => <circle key={i} cx={x(i)} cy={y(v)} r="3" fill={c}><title>{`${s.label} ${labels[i]}: ${format(v)}`}</title></circle>)}
            </g>
          );
        })}
        {labels.map((l, i) => (labels.length <= 12 || i % 2 === 0 ? <text key={l} x={x(i)} y={height - 6} fontSize="10" textAnchor="middle" fill="#64748b">{l}</text> : null))}
      </svg>
      <ul className="pie-legend" style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>{series.map((s, i) => <li key={s.label}><span className="dot" style={{ background: s.color ?? CHART_COLORS[i % CHART_COLORS.length] }} />{s.label}</li>)}</ul>
    </div>
  );
}

/** Two bars per label (e.g. joiners and leavers). */
export function PairBars({ labels, a, b }: { labels: string[]; a: Series; b: Series }) {
  const max = Math.max(1, ...a.values, ...b.values);
  if (!a.values.some((v) => v) && !b.values.some((v) => v)) return <p className="small muted">Nothing yet.</p>;
  const ca = a.color ?? CHART_COLORS[2], cb = b.color ?? CHART_COLORS[4];
  return (
    <div>
      <div className="bars">{labels.map((l, i) => (
        <div className="bar" key={l} title={`${a.label} ${a.values[i]} · ${b.label} ${b.values[i]}`} style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ flex: 1, display: "flex", alignItems: "flex-end", gap: 2, width: "100%" }}>
            <span style={{ flex: 1, height: `${(a.values[i] / max) * 100}%`, background: ca, borderRadius: "3px 3px 0 0", minHeight: a.values[i] ? 2 : 0 }} />
            <span style={{ flex: 1, height: `${(b.values[i] / max) * 100}%`, background: cb, borderRadius: "3px 3px 0 0", minHeight: b.values[i] ? 2 : 0 }} />
          </div>
          <span>{l}</span>
        </div>
      ))}</div>
      <ul className="pie-legend" style={{ display: "flex", gap: 12 }}><li><span className="dot" style={{ background: ca }} />{a.label}</li><li><span className="dot" style={{ background: cb }} />{b.label}</li></ul>
    </div>
  );
}

/** Used against allowed (green, amber at 80%, red when full). max null = no limit. */
export function UsageBar({ label, used, max }: { label: string; used: number; max: number | null }) {
  const pct = max ? Math.min(100, (used / max) * 100) : 0;
  const color = !max ? CHART_COLORS[2] : pct >= 100 ? CHART_COLORS[4] : pct >= 80 ? CHART_COLORS[3] : CHART_COLORS[2];
  return (
    <div className="hbar"><span>{label}</span>
      <span className="track"><span style={{ width: max ? `${pct}%` : "100%", background: color, opacity: max ? 1 : 0.25 }} /></span>
      <span className="num nowrap">{used.toLocaleString("en-IN")} / {max == null ? "no limit" : max.toLocaleString("en-IN")}</span></div>
  );
}
