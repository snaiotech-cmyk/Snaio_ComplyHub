"use client";
/**
 * The side menu: icon on every item, sections that fold away (remembered per browser), the open section
 * follows the page you are on, and Ctrl+K (or the search box) jumps to any screen by name.
 */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Brand, swatch } from "./brand";
import { Icon } from "./icons";

export interface NavItem { href: string; label: string; icon?: string; badge?: number }
export interface NavGroup { title: string; icon?: string; items: NavItem[] }

const isActive = (path: string, href: string) => {
  const h = href.split("?")[0];
  return path === h || (h !== "/dashboard" && h !== "/admin" && path.startsWith(h + "/"));
};

export function SideNav({ groups, product, company, licence, footer, coIcon }: { groups: NavGroup[]; product: string; company: string; licence: string; footer?: ReactNode; coIcon?: ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [shut, setShut] = useState<Record<string, boolean>>({});
  const [palette, setPalette] = useState(false);

  useEffect(() => { setOpen(false); }, [path]);
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    try { setShut(JSON.parse(localStorage.getItem("nav-shut") ?? "{}")); } catch { /* ignore */ }
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); }
    };
    const onOpen = () => setPalette(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("open-palette", onOpen);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("open-palette", onOpen); };
  }, []);

  const toggle = (t: string) => setShut((s) => {
    const next = { ...s, [t]: !s[t] };
    try { localStorage.setItem("nav-shut", JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });

  return (
    <>
      <button className="menu-toggle" onClick={() => setOpen(!open)} aria-label="Menu"><Icon name="list" size={20} /></button>
      <nav className={`side${open ? " open" : ""}`}>
        <div className="side-glow" aria-hidden="true" />
        <div className="brand"><Brand product={product} size={34} tile /></div>
        <div className="side-co">
          {coIcon ?? <span className="side-co-avatar" style={{ background: swatch(company) }}>{(company || "?").slice(0, 1).toUpperCase()}</span>}
          <span className="side-co-text"><b>{company}</b><span>{licence}</span></span>
        </div>
        <button className="side-search" onClick={() => setPalette(true)}>
          <Icon name="search" size={15} /><span>Search</span><kbd>Ctrl K</kbd>
        </button>
        <div className="side-scroll">
          {groups.map((g, gi) => {
            const here = g.items.some((i) => isActive(path, i.href));
            const closed = gi > 0 && !here && (shut[g.title] ?? gi > 2);
            const badge = g.items.reduce((n, i) => n + (i.badge ?? 0), 0);
            return (
              <div key={g.title} className={`side-group${closed ? " closed" : ""}`}>
                {gi > 0 ? (
                  <button className="side-head" onClick={() => toggle(g.title)} aria-expanded={!closed}>
                    <span>{g.title}</span>
                    {closed && badge ? <span className="nav-badge">{badge}</span> : null}
                    <Icon name="chevron" size={14} className="chev" />
                  </button>
                ) : null}
                <div className="side-items">
                  {g.items.map((i) => (
                    <Link key={i.href} href={i.href} className={isActive(path, i.href) ? "active" : ""}>
                      <Icon name={i.icon ?? "grid"} size={17} />
                      <span className="lbl">{i.label}</span>
                      {i.badge ? <span className="nav-badge">{i.badge}</span> : null}
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        {footer ? <div className="side-foot">{footer}</div> : null}
      </nav>
      {open ? <div className="side-scrim" onClick={() => setOpen(false)} /> : null}
      {palette ? <Palette groups={groups} onClose={() => setPalette(false)} /> : null}
    </>
  );
}

function Palette({ groups, onClose }: { groups: NavGroup[]; onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const all = useMemo(() => groups.flatMap((g) => g.items.map((i) => ({ ...i, group: g.title }))), [groups]);
  const hits = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return all.filter((i) => words.every((w) => `${i.label} ${i.group}`.toLowerCase().includes(w))).slice(0, 12);
  }, [all, q]);
  useEffect(() => { input.current?.focus(); }, []);
  useEffect(() => { setSel(0); }, [q]);
  const go = (href: string) => { onClose(); router.push(href); };
  return (
    <div className="palette-scrim" onMouseDown={onClose}>
      <div className="palette" role="dialog" aria-label="Go to a screen" onMouseDown={(e) => e.stopPropagation()}>
        <div className="palette-in">
          <Icon name="search" size={18} />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Go to… (employees, attendance, PF, licence)"
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, hits.length - 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
              else if (e.key === "Enter" && hits[sel]) go(hits[sel].href);
            }} />
          <kbd>Esc</kbd>
        </div>
        <ul className="palette-list">
          {hits.length ? hits.map((h, i) => (
            <li key={h.href}>
              <button className={i === sel ? "on" : ""} onMouseEnter={() => setSel(i)} onClick={() => go(h.href)}>
                <Icon name={h.icon ?? "grid"} size={17} /><span>{h.label}</span><small>{h.group}</small>
              </button>
            </li>
          )) : <li className="palette-none">Nothing matches “{q}”.</li>}
        </ul>
      </div>
    </div>
  );
}

/** A button anywhere on the page that opens the search. */
export function SearchButton() {
  return (
    <button className="top-search" onClick={() => window.dispatchEvent(new Event("open-palette"))}>
      <Icon name="search" size={15} /><span>Search screens</span><kbd>Ctrl K</kbd>
    </button>
  );
}
