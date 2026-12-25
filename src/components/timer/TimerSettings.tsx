"use client";

import { Brain, Coffee, Layers, Lock } from "lucide-react";
import {
  FOCUS_PRESETS,
  RELAX_PRESETS,
  type SessionMode,
} from "@/lib/timer";
import { MAX_DURATION_MINUTES } from "@/hooks/useTimerSession";

interface TimerSettingsProps {
  mode: SessionMode;
  focusMinutes: number;
  relaxMinutes: number;
  isFocusCustom: boolean;
  isRelaxCustom: boolean;
  customFocusInput: string;
  customRelaxInput: string;
  settingsError: string | null;
  disabled: boolean;
  onModeChange: (mode: SessionMode) => void;
  onSelectFocusPreset: (minutes: number) => void;
  onEnableFocusCustom: () => void;
  onCustomFocusInputChange: (value: string) => void;
  onSelectRelaxPreset: (minutes: number) => void;
  onEnableRelaxCustom: () => void;
  onCustomRelaxInputChange: (value: string) => void;
}

const MODE_OPTIONS: ReadonlyArray<{
  value: SessionMode;
  label: string;
  description: string;
  icon: typeof Brain;
}> = [
  {
    value: "FOCUS_ONLY",
    label: "Chỉ tập trung",
    description: "Một phiên làm việc sâu",
    icon: Brain,
  },
  {
    value: "RELAX_ONLY",
    label: "Chỉ thư giãn",
    description: "Nghỉ ngắn phục hồi năng lượng",
    icon: Coffee,
  },
  {
    value: "BOTH",
    label: "Cả tập trung & thư giãn",
    description: "Tự động chuyển sang thư giãn khi hết giờ",
    icon: Layers,
  },
];

export function TimerSettings({
  mode,
  focusMinutes,
  relaxMinutes,
  isFocusCustom,
  isRelaxCustom,
  customFocusInput,
  customRelaxInput,
  settingsError,
  disabled,
  onModeChange,
  onSelectFocusPreset,
  onEnableFocusCustom,
  onCustomFocusInputChange,
  onSelectRelaxPreset,
  onEnableRelaxCustom,
  onCustomRelaxInputChange,
}: TimerSettingsProps) {
  const showFocus = mode === "FOCUS_ONLY" || mode === "BOTH";
  const showRelax = mode === "RELAX_ONLY" || mode === "BOTH";

  return (
    <div className="space-y-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Thiết lập phiên
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Chọn chế độ và thời lượng trước khi bắt đầu.
          </p>
        </div>
        {disabled && (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            Đã khoá
          </span>
        )}
      </div>

      {disabled && (
        <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Đang trong phiên — kết thúc phiên để thay đổi cài đặt
        </p>
      )}

      {/* Chế độ phiên */}
      <div className="space-y-2.5">
        <span className="block text-sm font-medium text-slate-700">
          Chế độ phiên
        </span>
        <div
          role="radiogroup"
          aria-label="Chế độ phiên"
          className="grid grid-cols-1 gap-2"
        >
          {MODE_OPTIONS.map((option) => {
            const Icon = option.icon;
            const selected = mode === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={disabled}
                onClick={() => onModeChange(option.value)}
                className={`flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60 ${
                  selected
                    ? "border-indigo-600 bg-indigo-50 text-indigo-900"
                    : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                }`}
              >
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                    selected
                      ? "bg-indigo-600 text-white"
                      : "bg-slate-100 text-slate-500"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">
                    {option.label}
                  </span>
                  <span
                    className={`block text-xs ${
                      selected ? "text-indigo-700" : "text-slate-500"
                    }`}
                  >
                    {option.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Thời gian tập trung */}
      {showFocus && (
        <section
          data-testid="focus-settings-section"
          aria-labelledby="focus-duration-heading"
          className="space-y-3 border-t border-slate-100 pt-5"
        >
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" aria-hidden="true" />
            <h3
              id="focus-duration-heading"
              className="text-sm font-semibold text-slate-800"
            >
              Thời gian tập trung
            </h3>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {FOCUS_PRESETS.map((preset) => {
              const selected = !isFocusCustom && focusMinutes === preset.minutes;
              return (
                <button
                  key={preset.minutes}
                  type="button"
                  disabled={disabled}
                  aria-pressed={selected}
                  onClick={() => onSelectFocusPreset(preset.minutes)}
                  className={`rounded-xl border px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                    selected
                      ? "border-indigo-600 bg-indigo-600 text-white shadow-sm"
                      : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
            <button
              type="button"
              disabled={disabled}
              aria-pressed={isFocusCustom}
              onClick={onEnableFocusCustom}
              className={`rounded-xl border px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                isFocusCustom
                  ? "border-indigo-600 bg-indigo-600 text-white shadow-sm"
                  : "border-dashed border-slate-300 bg-slate-50 text-slate-700 hover:border-indigo-400 hover:bg-indigo-50"
              }`}
            >
              Tự chỉ định
            </button>
          </div>

          {isFocusCustom && (
            <div className="space-y-1.5 pt-1">
              <label
                htmlFor="custom-focus-minutes"
                className="block text-xs font-medium text-slate-600"
              >
                Số phút tập trung tự chỉ định
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="custom-focus-minutes"
                  type="number"
                  min={1}
                  max={MAX_DURATION_MINUTES}
                  step={1}
                  disabled={disabled}
                  value={customFocusInput}
                  onChange={(e) => onCustomFocusInputChange(e.target.value)}
                  className="w-32 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100 disabled:cursor-not-allowed disabled:bg-slate-100"
                />
                <span className="text-sm text-slate-500">
                  phút (1–{MAX_DURATION_MINUTES})
                </span>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Thời gian thư giãn */}
      {showRelax && (
        <section
          data-testid="relax-settings-section"
          aria-labelledby="relax-duration-heading"
          className="space-y-3 border-t border-slate-100 pt-5"
        >
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" aria-hidden="true" />
            <h3
              id="relax-duration-heading"
              className="text-sm font-semibold text-slate-800"
            >
              Thời gian thư giãn
            </h3>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {RELAX_PRESETS.map((preset) => {
              const selected = !isRelaxCustom && relaxMinutes === preset.minutes;
              return (
                <button
                  key={preset.minutes}
                  type="button"
                  disabled={disabled}
                  aria-pressed={selected}
                  onClick={() => onSelectRelaxPreset(preset.minutes)}
                  className={`rounded-xl border px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                    selected
                      ? "border-emerald-600 bg-emerald-600 text-white shadow-sm"
                      : "border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50"
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
            <button
              type="button"
              disabled={disabled}
              aria-pressed={isRelaxCustom}
              onClick={onEnableRelaxCustom}
              className={`rounded-xl border px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                isRelaxCustom
                  ? "border-emerald-600 bg-emerald-600 text-white shadow-sm"
                  : "border-dashed border-slate-300 bg-slate-50 text-slate-700 hover:border-emerald-400 hover:bg-emerald-50"
              }`}
            >
              Tự chỉ định
            </button>
          </div>

          {isRelaxCustom && (
            <div className="space-y-1.5 pt-1">
              <label
                htmlFor="custom-relax-minutes"
                className="block text-xs font-medium text-slate-600"
              >
                Số phút thư giãn tự chỉ định
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="custom-relax-minutes"
                  type="number"
                  min={1}
                  max={MAX_DURATION_MINUTES}
                  step={1}
                  disabled={disabled}
                  value={customRelaxInput}
                  onChange={(e) => onCustomRelaxInputChange(e.target.value)}
                  className="w-32 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-100 disabled:cursor-not-allowed disabled:bg-slate-100"
                />
                <span className="text-sm text-slate-500">
                  phút (1–{MAX_DURATION_MINUTES})
                </span>
              </div>
            </div>
          )}
        </section>
      )}

      {settingsError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm font-medium text-rose-700"
        >
          {settingsError}
        </div>
      )}
    </div>
  );
}
