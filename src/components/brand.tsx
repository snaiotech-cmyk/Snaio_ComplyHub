/**
 * The brand logo (public/brand/logo.png, transparent). `tile` sets it on a small white rounded square,
 * used on dark backgrounds such as the side menu.
 */
export function BrandMark({ size = 28, tile = false }: { size?: number; tile?: boolean; ring?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  const img = <img src="/brand/logo.png" alt="" width={tile ? Math.round(size * 0.78) : size} height={tile ? Math.round(size * 0.78) : size} className="brand-img" />;
  return tile ? <span className="brand-tile" style={{ width: size, height: size }}>{img}</span> : img;
}

/** Mark and name together. */
export function Brand({ product, size = 28, className = "", tile = false }: { product: string; size?: number; className?: string; tile?: boolean }) {
  const m = product.match(/^(.*?)(hub)$/i);
  return (
    <span className={`brand-lockup ${className}`}>
      <BrandMark size={size} tile={tile} />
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
