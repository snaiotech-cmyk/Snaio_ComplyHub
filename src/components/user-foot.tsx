import Link from "next/link";
import { swatch } from "./brand";
import { Icon } from "./icons";

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "?";

/** The signed-in person at the foot of the side menu, with sign out. */
export function UserFoot({ name, role, href, logout }: { name: string; role: string; href: string; logout: () => Promise<void> }) {
  return (
    <div className="user-foot">
      <Link href={href} className="user-foot-me">
        <span className="avatar" style={{ background: swatch(name) }}>{initials(name)}</span>
        <span className="user-foot-text"><b>{name}</b><span>{role}</span></span>
      </Link>
      <form action={logout}><button className="user-foot-out" title="Sign out" aria-label="Sign out"><Icon name="logout" size={17} /></button></form>
    </div>
  );
}
