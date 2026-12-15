"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export interface NavGroup { title: string; items: { href: string; label: string; badge?: number }[] }

export function SideNav({ groups, product, company, licence }: { groups: NavGroup[]; product: string; company: string; licence: string }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setOpen(false);
  }, [path]);
  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  const active = (href: string) => path === href || (href !== "/dashboard" && path.startsWith(href + "/")) || path === href.split("?")[0];
  return (
    <>
      <button className="btn menu-toggle" onClick={() => setOpen(!open)} aria-label="Menu">Menu</button>
      <nav className={`side${open ? " open" : ""}`}>
        <div className="brand"><span className="dot">✓</span>{product}</div>
        <div className="company">{company}<br /><span>{licence}</span></div>
        {groups.map((g) => (
          <div key={g.title}>
            <div className="group">{g.title}</div>
            {g.items.map((i) => (
              <Link key={i.href} href={i.href} className={active(i.href) ? "active" : ""}>{i.label}{i.badge ? <span className="nav-badge">{i.badge}</span> : null}</Link>
            ))}
          </div>
        ))}
      </nav>
    </>
  );
}
