/** Light colours that mark each site in the banner, cards and lists. Stored on the site by name. */
export const SITE_COLORS = {
  Sky: { bg: "#e6f1ff", border: "#7fb0f0", ink: "#164a8a" },
  Mint: { bg: "#e5f7ee", border: "#73c79a", ink: "#155c37" },
  Peach: { bg: "#fff0e5", border: "#f0a674", ink: "#8a3f10" },
  Lavender: { bg: "#f0ebff", border: "#a893e8", ink: "#45308a" },
  Lemon: { bg: "#fffbe0", border: "#e3cf5a", ink: "#6b5a00" },
  Rose: { bg: "#ffeaf0", border: "#ee8fab", ink: "#8a1f43" },
  Teal: { bg: "#e2f6f6", border: "#5fbcbc", ink: "#0f5757" },
  Sand: { bg: "#f6f0e6", border: "#c9ad85", ink: "#5f4421" },
} as const;

export type SiteColorName = keyof typeof SITE_COLORS;
export const SITE_COLOR_NAMES = Object.keys(SITE_COLORS) as SiteColorName[];

/** The site's chosen colour, or one picked from its id so every site still looks different. */
export function siteColor(site: { id: number; color?: string | null }) {
  const name = (site.color && site.color in SITE_COLORS ? site.color : SITE_COLOR_NAMES[(Math.abs(site.id) - 1 + SITE_COLOR_NAMES.length) % SITE_COLOR_NAMES.length]) as SiteColorName;
  return { name, ...SITE_COLORS[name] };
}
