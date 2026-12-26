"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Disc3,
  Sparkles,
  Timer,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useSound } from "@/hooks/useSound";

export const NAV_ITEMS = [
  { href: "/timer", label: "Tập trung", icon: Timer },
  { href: "/wheel", label: "Vòng quay", icon: Disc3 },
  { href: "/stats", label: "Thống kê", icon: BarChart3 },
] as const;

export function Navbar() {
  const pathname = usePathname();
  const { soundEnabled, volume, toggleSound, setVolume } = useSound();
  const [isSoundMenuOpen, setIsSoundMenuOpen] = useState(false);
  const soundMenuRef = useRef<HTMLDivElement | null>(null);

  const isMuted = !soundEnabled || volume === 0;
  const displayVolume = isMuted ? 0 : volume;
  const VolumeIcon = isMuted ? VolumeX : volume <= 50 ? Volume1 : Volume2;

  useEffect(() => {
    if (!isSoundMenuOpen) {
      return;
    }

    const handlePointerDown = (event: MouseEvent) => {
      if (
        soundMenuRef.current &&
        event.target instanceof Node &&
        !soundMenuRef.current.contains(event.target)
      ) {
        setIsSoundMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsSoundMenuOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isSoundMenuOpen]);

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
          <nav
            aria-label="Điều hướng chính"
            className="flex items-center gap-1 sm:gap-2"
          >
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

          <div ref={soundMenuRef} className="relative ml-1">
            <button
              type="button"
              onClick={() => setIsSoundMenuOpen((prev) => !prev)}
              aria-expanded={isSoundMenuOpen}
              aria-controls="navbar-sound-popover"
              aria-label="Điều chỉnh âm thanh"
              title="Nhấn để điều chỉnh âm thanh"
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-sm font-medium transition-colors ${
                isMuted
                  ? "border-slate-200 bg-slate-100 text-slate-500 hover:bg-slate-200 hover:text-slate-700"
                  : "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
              }`}
            >
              <VolumeIcon className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">
                {isMuted ? "Đã tắt âm" : "Âm thanh"}
              </span>
            </button>

            {isSoundMenuOpen && (
              <div
                id="navbar-sound-popover"
                role="region"
                aria-label="Điều chỉnh âm lượng"
                className="absolute right-0 top-full z-50 mt-2 w-64 rounded-xl border border-slate-200 bg-white p-3.5 shadow-lg"
              >
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      Âm lượng
                    </span>
                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-medium tabular-nums text-slate-700">
                      {displayVolume}%
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={toggleSound}
                    aria-pressed={!isMuted}
                    aria-label={isMuted ? "Bật âm thanh" : "Tắt âm thanh"}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-xs font-medium transition-colors ${
                      isMuted
                        ? "border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200"
                        : "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                    }`}
                  >
                    {isMuted ? (
                      <>
                        <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Bật</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Tắt</span>
                      </>
                    )}
                  </button>
                </div>

                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={displayVolume}
                  onChange={(event) => setVolume(Number(event.target.value))}
                  aria-label="Âm lượng"
                  className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-indigo-600"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
