"use client";

import type { DragEvent } from "react";
import {
  ArrowDown,
  ArrowUp,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coffee,
  Copy,
  GripVertical,
  Layers,
  Trash2,
} from "lucide-react";
import {
  FOCUS_PRESETS,
  RELAX_PRESETS,
  formatSessionDurationSummary,
  type PreviousSameModeMatch,
  type SessionDraftItem,
  type SessionMode,
} from "@/lib/timer";
import { MAX_DURATION_MINUTES } from "@/hooks/useTimerSession";

export const MODE_OPTIONS: ReadonlyArray<{
  value: SessionMode;
  label: string;
  shortLabel: string;
  description: string;
  icon: typeof Brain;
  badgeClass: string;
}> = [
  {
    value: "FOCUS_ONLY",
    label: "Chỉ tập trung",
    shortLabel: "Tập trung",
    description: "Một phiên làm việc sâu",
    icon: Brain,
    badgeClass: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  },
  {
    value: "RELAX_ONLY",
    label: "Chỉ thư giãn",
    shortLabel: "Thư giãn",
    description: "Nghỉ ngắn phục hồi năng lượng",
    icon: Coffee,
    badgeClass: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  },
  {
    value: "BOTH",
    label: "Cả tập trung & thư giãn",
    shortLabel: "Cả hai",
    description: "Tự động chuyển sang thư giãn khi hết giờ",
    icon: Layers,
    badgeClass: "bg-violet-50 text-violet-700 ring-violet-200",
  },
];

function getModeMeta(mode: SessionMode) {
  return MODE_OPTIONS.find((opt) => opt.value === mode) ?? MODE_OPTIONS[2];
}

interface SessionDraftCardProps {
  item: SessionDraftItem;
  index: number;
  totalCount: number;
  isExpanded: boolean;
  disabled: boolean;
  previousSameMode: PreviousSameModeMatch | null;
  isDragging: boolean;
  isDragOver: boolean;
  onDragStart: (e: DragEvent<HTMLDivElement>) => void;
  onDragOver: (e: DragEvent<HTMLDivElement>) => void;
  onDragLeave: () => void;
  onDrop: (e: DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
  onToggleExpand: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
  onModeChange: (mode: SessionMode) => void;
  onSelectFocusPreset: (minutes: number) => void;
  onEnableFocusCustom: () => void;
  onCustomFocusInputChange: (value: string) => void;
  onSelectRelaxPreset: (minutes: number) => void;
  onEnableRelaxCustom: () => void;
  onCustomRelaxInputChange: (value: string) => void;
  onToggleCopyFromPrevious: (checked: boolean) => void;
  onConfirm: () => void;
}

export function SessionDraftCard({
  item,
  index,
  totalCount,
  isExpanded,
  disabled,
  previousSameMode,
  isDragging,
  isDragOver,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  onToggleExpand,
  onMoveUp,
  onMoveDown,
  onRemove,
  onModeChange,
  onSelectFocusPreset,
  onEnableFocusCustom,
  onCustomFocusInputChange,
  onSelectRelaxPreset,
  onEnableRelaxCustom,
  onCustomRelaxInputChange,
  onToggleCopyFromPrevious,
  onConfirm,
}: SessionDraftCardProps) {
  const modeMeta = getModeMeta(item.mode);
  const showFocus = item.mode === "FOCUS_ONLY" || item.mode === "BOTH";
  const showRelax = item.mode === "RELAX_ONLY" || item.mode === "BOTH";
  const durationSummary = formatSessionDurationSummary(item);

  return (
    <div
      data-testid={`session-draft-card-${index}`}
      draggable={!disabled}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={`rounded-xl border transition-all ${
        isDragOver
          ? "border-indigo-500 ring-2 ring-indigo-200"
          : isExpanded
            ? "border-indigo-300 bg-white shadow-sm"
            : "border-slate-200 bg-slate-50/70 hover:border-slate-300"
      } ${isDragging ? "opacity-50" : ""}`}
    >
      {/* Header row */}
      <div className="flex items-center gap-2 px-3 py-2.5">
        <span
          aria-hidden="true"
          title={disabled ? undefined : "Kéo để đổi thứ tự khởi chạy"}
          className={`flex h-7 w-5 shrink-0 items-center justify-center rounded text-slate-400 ${
            disabled ? "cursor-not-allowed opacity-40" : "cursor-grab active:cursor-grabbing hover:text-slate-600"
          }`}
        >
          <GripVertical className="h-4 w-4" />
        </span>

        <button
          type="button"
          disabled={disabled}
          aria-expanded={isExpanded}
          onClick={onToggleExpand}
          className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1 text-left disabled:cursor-not-allowed"
        >
          <span className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-md bg-slate-900 px-1.5 text-xs font-bold text-white tabular-nums">
            #{index + 1}
          </span>
          <span
            className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${modeMeta.badgeClass}`}
          >
            {modeMeta.label}
          </span>
          <span className="truncate text-xs font-medium text-slate-600">
            {durationSummary}
          </span>
          {item.isConfigured ? (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              Đã xong
            </span>
          ) : (
            <span className="inline-flex shrink-0 items-center rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 ring-1 ring-inset ring-amber-200">
              Chưa xác nhận
            </span>
          )}
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {totalCount > 1 && (
            <>
              <button
                type="button"
                disabled={disabled || index === 0}
                onClick={onMoveUp}
                aria-label={`Di chuyển Phiên #${index + 1} lên`}
                className="rounded-lg p-1 text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={disabled || index === totalCount - 1}
                onClick={onMoveDown}
                aria-label={`Di chuyển Phiên #${index + 1} xuống`}
                className="rounded-lg p-1 text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={onRemove}
                aria-label={`Xoá Phiên #${index + 1}`}
                className="rounded-lg p-1 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-30"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </>
          )}
          <button
            type="button"
            disabled={disabled}
            onClick={onToggleExpand}
            aria-label={
              isExpanded
                ? `Thu gọn Phiên #${index + 1}`
                : `Mở thiết lập Phiên #${index + 1}`
            }
            className="rounded-lg p-1 text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-800 disabled:cursor-not-allowed disabled:opacity-30"
          >
            {isExpanded ? (
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Expanded editor */}
      {isExpanded && (
        <div className="space-y-5 border-t border-slate-100 px-3.5 py-4">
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
                const selected = item.mode === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={disabled}
                    onClick={() => onModeChange(option.value)}
                    className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60 ${
                      selected
                        ? "border-indigo-600 bg-indigo-50 text-indigo-900"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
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

          {/* Ô tích sao chép phiên cùng loại ở phía trên */}
          {previousSameMode !== null && (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2.5 text-xs text-indigo-900 transition-colors hover:bg-indigo-50">
              <input
                type="checkbox"
                checked={item.copyFromPrevious}
                disabled={disabled}
                onChange={(e) => onToggleCopyFromPrevious(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500 disabled:cursor-not-allowed"
              />
              <span className="flex items-start gap-1.5 leading-relaxed">
                <Copy
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600"
                  aria-hidden="true"
                />
                <span>
                  Sao chép thời gian từ{" "}
                  <strong>Phiên #{previousSameMode.index + 1}</strong> ở trên (
                  {formatSessionDurationSummary(previousSameMode.item)})
                </span>
              </span>
            </label>
          )}

          {/* Thời gian tập trung */}
          {showFocus && (
            <section
              data-testid="focus-settings-section"
              aria-labelledby={`focus-duration-heading-${item.id}`}
              className="space-y-3 border-t border-slate-100 pt-4"
            >
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full bg-indigo-600"
                  aria-hidden="true"
                />
                <h3
                  id={`focus-duration-heading-${item.id}`}
                  className="text-sm font-semibold text-slate-800"
                >
                  Thời gian tập trung
                </h3>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {FOCUS_PRESETS.map((preset) => {
                  const selected =
                    !item.isFocusCustom && item.focusMinutes === preset.minutes;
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
                  aria-pressed={item.isFocusCustom}
                  onClick={onEnableFocusCustom}
                  className={`rounded-xl border px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                    item.isFocusCustom
                      ? "border-indigo-600 bg-indigo-600 text-white shadow-sm"
                      : "border-dashed border-slate-300 bg-slate-50 text-slate-700 hover:border-indigo-400 hover:bg-indigo-50"
                  }`}
                >
                  Tự chỉ định
                </button>
              </div>

              {item.isFocusCustom && (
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
                      value={item.customFocusInput}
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
              aria-labelledby={`relax-duration-heading-${item.id}`}
              className="space-y-3 border-t border-slate-100 pt-4"
            >
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-full bg-emerald-500"
                  aria-hidden="true"
                />
                <h3
                  id={`relax-duration-heading-${item.id}`}
                  className="text-sm font-semibold text-slate-800"
                >
                  Thời gian thư giãn
                </h3>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {RELAX_PRESETS.map((preset) => {
                  const selected =
                    !item.isRelaxCustom && item.relaxMinutes === preset.minutes;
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
                  aria-pressed={item.isRelaxCustom}
                  onClick={onEnableRelaxCustom}
                  className={`rounded-xl border px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                    item.isRelaxCustom
                      ? "border-emerald-600 bg-emerald-600 text-white shadow-sm"
                      : "border-dashed border-slate-300 bg-slate-50 text-slate-700 hover:border-emerald-400 hover:bg-emerald-50"
                  }`}
                >
                  Tự chỉ định
                </button>
              </div>

              {item.isRelaxCustom && (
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
                      value={item.customRelaxInput}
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

          {/* Nút OK xác nhận thiết lập xong */}
          <div className="flex items-center justify-end border-t border-slate-100 pt-3">
            <button
              type="button"
              disabled={disabled}
              onClick={onConfirm}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
