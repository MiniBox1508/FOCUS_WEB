"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import type { AdminOverviewPayload } from "@/lib/admin-stats";
import { AdminCompletionChart } from "./AdminCompletionChart";
import { AdminSummaryCards } from "./AdminSummaryCards";
import { AdminTopUsersLeaderboard } from "./AdminTopUsersLeaderboard";
import { AdminUsersTable } from "./AdminUsersTable";

const EMPTY_OVERVIEW: AdminOverviewPayload = {
  summary: {
    totalUsers: 0,
    activeUsers: 0,
    totalSessions: 0,
    completedSessions: 0,
    incompleteSessions: 0,
    inProgressSessions: 0,
    totalMinutes: 0,
    totalFocusMinutes: 0,
    totalRelaxMinutes: 0,
    gte80UsersCount: 0,
    gte80PctOfActive: 0,
    gte80PctOfAll: 0,
  },
  completionDistribution: {
    gte80Count: 0,
    lt80Count: 0,
    noSessionCount: 0,
    totalUsers: 0,
    activeUsers: 0,
    gte80PctOfActive: 0,
    gte80PctOfAll: 0,
    chartData: [],
  },
  topByTotalMinutes: [],
  topByFocusMinutes: [],
  topByRelaxMinutes: [],
  users: [],
};

export function AdminDashboardClient() {
  const [data, setData] = useState<AdminOverviewPayload>(EMPTY_OVERVIEW);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/admin/overview", {
        cache: "no-store",
      });
      const body = (await response.json().catch(() => null)) as
        | (AdminOverviewPayload & { error?: string })
        | null;

      if (!response.ok || !body?.summary) {
        setError(
          body?.error ?? "Không thể tải dữ liệu thống kê quản trị.",
        );
        return;
      }

      setData(body);
    } catch {
      setError("Không thể kết nối máy chủ để tải dữ liệu quản trị.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Bảng điều khiển thống kê Admin
          </h1>
          <p className="text-sm text-slate-600 sm:text-base">
            Theo dõi số phiên, tỷ lệ hoàn thành ≥ 80%, bảng xếp hạng Top 10 và
            tổng số phút (Tập trung + Thư giãn / Tập trung / Thư giãn) của từng
            người dùng.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadOverview()}
          disabled={isLoading}
          className="inline-flex w-fit items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm transition-colors hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw
            className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          Làm mới
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-rose-900 shadow-sm sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0 text-rose-600"
              aria-hidden="true"
            />
            <p className="text-sm font-medium">{error}</p>
          </div>
          <button
            type="button"
            onClick={() => void loadOverview()}
            className="inline-flex w-fit items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3.5 py-1.5 text-sm font-semibold text-rose-700 hover:bg-rose-100"
          >
            Thử lại
          </button>
        </div>
      )}

      <AdminSummaryCards summary={data.summary} isLoading={isLoading} />

      <AdminCompletionChart
        distribution={data.completionDistribution}
        isLoading={isLoading}
      />

      <AdminTopUsersLeaderboard
        topByTotalMinutes={data.topByTotalMinutes}
        topByFocusMinutes={data.topByFocusMinutes}
        topByRelaxMinutes={data.topByRelaxMinutes}
        isLoading={isLoading}
      />

      <AdminUsersTable users={data.users} isLoading={isLoading} />
    </div>
  );
}
