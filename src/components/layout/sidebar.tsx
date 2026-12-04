"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const navItems = [
  { href: "/dashboard", label: "Dashboard", icon: "◎" },
  { href: "/contacts", label: "Contacts", icon: "◉" },
];

const upcomingItems = [
  { label: "Pipelines", icon: "▦", note: "Milestone 2" },
  { label: "Tasks", icon: "☑", note: "Milestone 3" },
  { label: "Messages", icon: "✉", note: "Milestone 4" },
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

          <div className="hidden space-y-1 pt-4 md:block">
            <p className="px-3 pb-1 text-[11px] font-medium uppercase tracking-wider text-muted/70">Coming up</p>
            {upcomingItems.map((item) => (
              <div
                key={item.label}
                className="flex items-center justify-between rounded-xl px-3 py-2 text-sm text-muted/60"
              >
                <span className="flex items-center gap-3">
                  <span aria-hidden>{item.icon}</span>
                  {item.label}
                </span>
                <span className="text-[10px] uppercase tracking-wide">{item.note}</span>
              </div>
            ))}
          </div>
        </nav>
      </div>
    </aside>
  );
}
