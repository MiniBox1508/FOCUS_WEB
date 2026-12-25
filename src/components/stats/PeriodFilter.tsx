"use client";

import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import type { StatsPeriod } from "@/lib/stats";

export interface PeriodFilterProps {
  period: StatsPeriod;
  rangeLabel: string;
  isLoading?: boolean;
  isCurrentPeriod?: boolean;
  onPeriodChange: (period: StatsPeriod) => void;
  onPrev: () => void;
  onNext: () => void;
  onResetToday: () => void;
}

const PERIOD_OPTIONS: ReadonlyArray<{ value: StatsPeriod; label: string }> = [
  { value: "day", label: "Ngày" },
  { value: "week", label: "Tuần" },
  { value: "month", label: "Tháng" },
  { value: "year", label: "Năm" },
];

export function PeriodFilter({
  period,
  rangeLabel,
  isLoading = false,
  isCurrentPeriod = false,
  onPeriodChange,
  onPrev,
  onNext,
  onResetToday,
}: PeriodFilterProps) {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <label
          htmlFor="stats-period-select"
          className="text-sm font-semibold text-slate-700"
        >
          Mốc thống kê
        </label>
        <select
          id="stats-period-select"
          aria-label="Chọn mốc thống kê"
          value={period}
          onChange={(event) =>
            onPeriodChange(event.target.value as StatsPeriod)
          }
          className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-900 shadow-xs outline-none transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
        >
          {PERIOD_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1">
          <button
            type="button"
            onClick={onPrev}
            aria-label="Mốc trước"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-white hover:text-slate-900 hover:shadow-xs"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>

          <div
            className={`flex min-w-[148px] items-center justify-center gap-1.5 px-3 text-sm font-semibold text-slate-900 transition-opacity ${
              isLoading ? "opacity-60" : ""
            }`}
          >
            <Calendar
              className="h-4 w-4 shrink-0 text-indigo-600"
              aria-hidden="true"
            />
            <span data-testid="stats-range-label">{rangeLabel}</span>
          </div>

          <button
            type="button"
            onClick={onNext}
            aria-label="Mốc sau"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-white hover:text-slate-900 hover:shadow-xs"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={onResetToday}
          disabled={isCurrentPeriod}
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-45"
        >
          Hiện tại
        </button>
      </div>
    </div>
  );
}
