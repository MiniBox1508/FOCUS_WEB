import { AlertTriangle, CheckCircle2, Clock, Layers } from "lucide-react";
import type { StatsSummary } from "@/lib/stats";

export interface StatsSummaryCardsProps {
  summary: StatsSummary;
  isLoading?: boolean;
}

export function StatsSummaryCards({
  summary,
  isLoading = false,
}: StatsSummaryCardsProps) {
  const totalMinutes =
    Math.round((summary.totalFocusMinutes + summary.totalRelaxMinutes) * 10) /
    10;

  return (
    <div
      className={`grid grid-cols-1 gap-4 transition-opacity sm:grid-cols-2 lg:grid-cols-4 ${
        isLoading ? "opacity-60" : ""
      }`}
    >
      {/* Tổng số phiên */}
      <div
        data-testid="summary-total-sessions"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-600">Tổng số phiên</p>
            <p className="text-3xl font-bold tracking-tight text-slate-900">
              {summary.totalSessions}
            </p>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <Layers className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Tỷ lệ hoàn thành: {summary.completionRatePct}%
          {summary.inProgressSessions > 0
            ? ` • ${summary.inProgressSessions} đang diễn ra`
            : ""}
        </p>
      </div>

      {/* Đã hoàn thành */}
      <div
        data-testid="summary-completed-sessions"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-600">Đã hoàn thành</p>
            <p className="text-3xl font-bold tracking-tight text-emerald-600">
              {summary.completedSessions}
            </p>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-3 text-xs text-slate-500">Hoàn thành đủ 100%</p>
      </div>

      {/* Chưa hoàn thành */}
      <div
        data-testid="summary-incomplete-sessions"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-600">
              Chưa hoàn thành
            </p>
            <p className="text-3xl font-bold tracking-tight text-amber-600">
              {summary.incompleteSessions}
            </p>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Dừng sớm hoặc tải lại trang
        </p>
      </div>

      {/* Tổng thời gian */}
      <div
        data-testid="summary-total-time"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-600">Tổng thời gian</p>
            <p className="text-3xl font-bold tracking-tight text-slate-900">
              {totalMinutes}{" "}
              <span className="text-base font-medium text-slate-500">phút</span>
            </p>
          </div>
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <Clock className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>
        <div className="mt-3 space-y-0.5 text-xs text-slate-600">
          <p>
            Tập trung:{" "}
            <span className="font-semibold text-indigo-700">
              {summary.totalFocusMinutes} phút
            </span>
          </p>
          <p>
            Thư giãn:{" "}
            <span className="font-semibold text-emerald-700">
              {summary.totalRelaxMinutes} phút
            </span>
          </p>
        </div>
      </div>
    </div>
  );
}
