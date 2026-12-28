"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useDesk } from "./DeskProvider.tsx";

const LINKS = [
  { href: "/", label: "Overview" },
  { href: "/desk", label: "Desk" },
  { href: "/attack", label: "Attack lab" },
  { href: "/audit", label: "Audit log" },
] as const;

export function Nav() {
  const pathname = usePathname();
  const { drafts } = useDesk();
  const pendingCount = drafts.filter((d) => d.status === "pending").length;

  const isCurrent = (href: string) => {
    const clean = pathname?.replace(/\/+$/, "") || "/";
    if (href === "/") return clean === "/" || clean === "";
    return clean === href || clean.startsWith(`${href}/`);
  };

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Link href="/" className="brand-wrap">
          <span className="brand-name">Signoff Desk</span>
          <span className="brand-org">Northquay Private Markets</span>
        </Link>

        <nav className="topnav" aria-label="Primary">
          {LINKS.map((item) => {
            const active = isCurrent(item.href);
            return (
              <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined}>
                <span>{item.label}</span>
                {item.href === "/desk" && pendingCount > 0 ? (
                  <span className="nav-badge" title={`${pendingCount} pending`}>
                    {pendingCount}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>

        <span className="topbar-meta mono">Synthetic data · Mon 2027-01-11</span>
      </div>
    </header>
  );
}
