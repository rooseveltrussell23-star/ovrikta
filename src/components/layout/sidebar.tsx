"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const navItems = [
  { href: "/dashboard", label: "Dashboard", icon: "◎" },
  { href: "/contacts", label: "Contacts", icon: "◉" },
  { href: "/pipeline", label: "Pipeline", icon: "▦" },
  { href: "/tasks", label: "Tasks", icon: "☑" },
  { href: "/automations", label: "Automations", icon: "⚡" },
  { href: "/analytics", label: "Analytics", icon: "▲" },
  { href: "/team", label: "Team", icon: "◍" },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="border-b border-border bg-surface/60 backdrop-blur md:sticky md:top-0 md:h-dvh md:w-60 md:shrink-0 md:border-b-0 md:border-r">
      <div className="flex items-center gap-6 px-4 py-4 md:flex-col md:items-stretch md:gap-8 md:px-4 md:py-6">
        <Link href="/dashboard" className="text-gradient px-2 text-base font-bold tracking-[0.25em]">
          OVRIKTA
        </Link>

        <nav aria-label="Main" className="flex min-w-0 flex-1 gap-1 overflow-x-auto md:flex-col md:overflow-visible">
          {navItems.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex shrink-0 items-center gap-3 rounded-xl px-3 py-2 text-sm transition",
                  active
                    ? "bg-surface-3 text-foreground shadow-inner ring-1 ring-border-strong"
                    : "text-muted hover:bg-surface-2 hover:text-foreground",
                )}
              >
                <span aria-hidden className="text-accent">
                  {item.icon}
                </span>
                {item.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </aside>
  );
}
