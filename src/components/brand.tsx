/**
 * The ComplyHub mark: an open "C" ring (compliance) around a solid hub, flat colours, no gradients.
 * `tile` puts it on the dark navy square used for the favicon and small badges.
 */
export function BrandMark({ size = 28, tile = false, ring = "currentColor" }: { size?: number; tile?: boolean; ring?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="brand-mark">
      {tile ? <rect width="32" height="32" rx="8" fill="#0b1020" /> : null}
      <path d="M23.4 8.6A10.5 10.5 0 1 0 23.4 23.4" fill="none" stroke={tile ? "#2dd4bf" : ring} strokeWidth="4.2" strokeLinecap="round" />
      <circle cx="16" cy="16" r="3.6" fill="#f59e0b" />
      <circle cx="23.4" cy="8.6" r="2.1" fill={tile ? "#2dd4bf" : ring} />
    </svg>
  );
}

/** Mark and name together. */
export function Brand({ product, size = 28, className = "" }: { product: string; size?: number; className?: string }) {
  const m = product.match(/^(.*?)(hub)$/i);
  return (
    <span className={`brand-lockup ${className}`}>
      <BrandMark size={size} />
      <span className="wordmark">{m ? <><b>{m[1]}</b>{m[2]}</> : <b>{product}</b>}</span>
    </span>
  );
}

/** A steady colour per name, for initials avatars. */
const SWATCH = ["#0f766e", "#1d4ed8", "#7c2d12", "#6d28d9", "#be123c", "#0e7490", "#4d7c0f", "#a16207", "#334155"];
export function swatch(name: string) {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return SWATCH[h % SWATCH.length];
}
