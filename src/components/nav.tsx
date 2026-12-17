"use client";
/**
 * The side menu. The first group's screens are always listed. Every other group is one row with an icon:
 * hovering (or focusing, or clicking) it opens a short menu of its screens to the right of the menu bar.
 * On phones the row opens its screens in place instead. Ctrl+K (or the search box) jumps to any screen by name.
 */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Brand, swatch } from "./brand";
import { Icon } from "./icons";

export interface NavItem { href: string; label: string; icon?: string; badge?: number }
export interface NavGroup { title: string; icon?: string; items: NavItem[] }

const isActive = (path: string, href: string) => {
  const h = href.split("?")[0];
  return path === h || (h !== "/dashboard" && h !== "/admin" && path.startsWith(h + "/"));
};
const narrow = () => typeof window !== "undefined" && window.innerWidth <= 900;

function ItemLink({ i, path, onGo }: { i: NavItem; path: string; onGo?: () => void }) {
  return (
    <Link href={i.href} className={isActive(path, i.href) ? "active" : ""} onClick={onGo}>
      <Icon name={i.icon ?? "grid"} size={17} />
      <span className="lbl">{i.label}</span>
      {i.badge ? <span className="nav-badge">{i.badge}</span> : null}
    </Link>
  );
}

export function SideNav({ groups, product, company, licence, footer, coIcon }: { groups: NavGroup[]; product: string; company: string; licence: string; footer?: ReactNode; coIcon?: ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [palette, setPalette] = useState(false);
  // the group whose short menu is showing, and where its row is on screen
  const [fly, setFly] = useState<{ title: string; top: number; left: number } | null>(null);
  const [phoneOpen, setPhoneOpen] = useState<string | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { setOpen(false); setFly(null); }, [path]);
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((p) => !p); }
      if (e.key === "Escape") setFly(null);
    };
    const onOpen = () => setPalette(true);
    const onScroll = () => setFly(null);
    window.addEventListener("keydown", onKey);
    window.addEventListener("open-palette", onOpen);
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("keydown", onKey); window.removeEventListener("open-palette", onOpen); window.removeEventListener("resize", onScroll); };
  }, []);

  const keep = () => { if (closeTimer.current) clearTimeout(closeTimer.current); };
  const later = () => { keep(); closeTimer.current = setTimeout(() => setFly(null), 180); };
  const show = useCallback((title: string, el: HTMLElement) => {
    if (narrow()) return;
    keep();
    const r = el.getBoundingClientRect();
    const navRight = navRef.current?.getBoundingClientRect().right ?? r.right;
    setFly({ title, top: r.top, left: navRight + 6 });
  }, []);

  const flyGroup = fly ? groups.find((g) => g.title === fly.title) : null;
  const [first, ...rest] = groups;

  return (
    <>
      <button className="menu-toggle" onClick={() => setOpen(!open)} aria-label="Menu"><Icon name="list" size={20} /></button>
      <nav ref={navRef} className={`side${open ? " open" : ""}`}>
        <div className="side-glow" aria-hidden="true" />
        <div className="brand"><Brand product={product} size={34} tile /></div>
        <div className="side-co">
          {coIcon ?? <span className="side-co-avatar" style={{ background: swatch(company) }}>{(company || "?").slice(0, 1).toUpperCase()}</span>}
          <span className="side-co-text"><b>{company}</b><span>{licence}</span></span>
        </div>
        <button className="side-search" onClick={() => setPalette(true)}>
          <Icon name="search" size={15} /><span>Search</span><kbd>Ctrl K</kbd>
        </button>
        <div className="side-scroll" onScroll={() => setFly(null)}>
          {first ? <div className="side-items">{first.items.map((i) => <ItemLink key={i.href} i={i} path={path} />)}</div> : null}
          {rest.length ? <div className="side-label">Menu</div> : null}
          {rest.map((g) => {
            const here = g.items.some((i) => isActive(path, i.href));
            const badge = g.items.reduce((n, i) => n + (i.badge ?? 0), 0);
            const isOpen = fly?.title === g.title;
            const inPlace = phoneOpen === g.title;
            return (
              <div key={g.title} className="side-sec-wrap">
                <button type="button" className={`side-sec${here ? " here" : ""}${isOpen || inPlace ? " open" : ""}`} aria-haspopup="menu" aria-expanded={isOpen || inPlace}
                  onMouseEnter={(e) => show(g.title, e.currentTarget)} onMouseLeave={later} onFocus={(e) => show(g.title, e.currentTarget)}
                  onClick={(e) => { if (narrow()) setPhoneOpen(inPlace ? null : g.title); else if (isOpen) setFly(null); else show(g.title, e.currentTarget); }}>
                  <Icon name={g.icon ?? "grid"} size={17} />
                  <span className="lbl">{g.title}</span>
                  {badge ? <span className="nav-badge">{badge}</span> : null}
                  <Icon name="chevron" size={14} className="chev" />
                </button>
                {inPlace ? <div className="side-items side-inplace">{g.items.map((i) => <ItemLink key={i.href} i={i} path={path} />)}</div> : null}
              </div>
            );
          })}
        </div>
        {footer ? <div className="side-foot">{footer}</div> : null}
      </nav>
      {flyGroup && fly ? <Flyout group={flyGroup} at={fly} path={path} onEnter={keep} onLeave={later} onGo={() => setFly(null)} /> : null}
      {open ? <div className="side-scrim" onClick={() => setOpen(false)} /> : null}
      {palette ? <Palette groups={groups} onClose={() => setPalette(false)} /> : null}
    </>
  );
}

/** The short menu beside the menu bar; it moves up when it would run off the bottom of the window. */
function Flyout({ group, at, path, onEnter, onLeave, onGo }: { group: NavGroup; at: { top: number; left: number }; path: string; onEnter: () => void; onLeave: () => void; onGo: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(at.top - 6);
  useLayoutEffect(() => {
    const h = ref.current?.offsetHeight ?? 0;
    setTop(Math.max(8, Math.min(at.top - 6, window.innerHeight - h - 8)));
  }, [at.top, group.title]);
  return (
    <div ref={ref} className="flyout" role="menu" aria-label={group.title} style={{ top, left: at.left }} onMouseEnter={onEnter} onMouseLeave={onLeave}>
      <div className="flyout-head"><Icon name={group.icon ?? "grid"} size={15} />{group.title}</div>
      <div className="flyout-items">{group.items.map((i) => <ItemLink key={i.href} i={i} path={path} onGo={onGo} />)}</div>
    </div>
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
