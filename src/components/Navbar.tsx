"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Disc3, Sparkles, Timer, Volume2, VolumeX } from "lucide-react";
import { useSound } from "@/hooks/useSound";

export const NAV_ITEMS = [
  { href: "/timer", label: "Tập trung", icon: Timer },
  { href: "/wheel", label: "Vòng quay", icon: Disc3 },
  { href: "/stats", label: "Thống kê", icon: BarChart3 },
] as const;

export function Navbar() {
  const pathname = usePathname();
  const { soundEnabled, toggleSound } = useSound();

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

        <div className="flex items-center gap-1 sm:gap-2">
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

          <button
            type="button"
            onClick={toggleSound}
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? "Tắt âm thanh" : "Bật âm thanh"}
            title={
              soundEnabled
                ? "Âm thanh đang bật — Nhấn để tắt"
                : "Âm thanh đang tắt — Nhấn để bật"
            }
            className={`ml-1 flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-sm font-medium transition-colors ${
              soundEnabled
                ? "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                : "border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-700"
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4" aria-hidden="true" />
            ) : (
              <VolumeX className="h-4 w-4" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">
              {soundEnabled ? "Âm thanh" : "Đã tắt âm"}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
}
