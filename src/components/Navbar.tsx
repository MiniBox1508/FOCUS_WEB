"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Disc3, Sparkles, Timer } from "lucide-react";

export const NAV_ITEMS = [
  { href: "/timer", label: "Tập trung", icon: Timer },
  { href: "/wheel", label: "Vòng quay", icon: Disc3 },
  { href: "/stats", label: "Thống kê", icon: BarChart3 },
] as const;

export function Navbar() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
        <Link
          href="/timer"
          className="flex items-center gap-2 text-lg font-bold tracking-tight text-slate-900 transition-colors hover:text-indigo-600"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-sm">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </span>
          <span>FocusApp</span>
        </Link>

        <nav aria-label="Điều hướng chính" className="flex items-center gap-1 sm:gap-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              pathname === item.href || pathname.startsWith(`${item.href}/`);

            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
