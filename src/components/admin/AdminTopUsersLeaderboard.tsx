"use client";

import { useState } from "react";
import { Medal, Trophy } from "lucide-react";
import type { AdminUserMetrics } from "@/lib/admin-stats";

type RankingMetric = "total" | "focus" | "relax";

export interface AdminTopUsersLeaderboardProps {
  topByTotalMinutes: AdminUserMetrics[];
  topByFocusMinutes: AdminUserMetrics[];
  topByRelaxMinutes: AdminUserMetrics[];
  isLoading?: boolean;
}

const RANKING_OPTIONS: Array<{
  id: RankingMetric;
  label: string;
}> = [
  { id: "total", label: "Tổng (Tập trung + Thư giãn)" },
  { id: "focus", label: "Chỉ tập trung" },
  { id: "relax", label: "Chỉ thư giãn" },
];

function getRankBadgeClass(rank: number): string {
  if (rank === 1) return "bg-amber-100 text-amber-800 border-amber-300";
  if (rank === 2) return "bg-slate-100 text-slate-700 border-slate-300";
  if (rank === 3) return "bg-orange-100 text-orange-800 border-orange-300";
  return "bg-white text-slate-600 border-slate-200";
}

export function AdminTopUsersLeaderboard({
  topByTotalMinutes,
  topByFocusMinutes,
  topByRelaxMinutes,
  isLoading = false,
}: AdminTopUsersLeaderboardProps) {
  const [metric, setMetric] = useState<RankingMetric>("total");

  const rows =
    metric === "focus"
      ? topByFocusMinutes
      : metric === "relax"
        ? topByRelaxMinutes
        : topByTotalMinutes;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Trophy className="h-5 w-5 text-amber-500" aria-hidden="true" />
            <h2 className="text-lg font-bold text-slate-900">
              Bảng xếp hạng Top 10 người dùng
            </h2>
          </div>
          <p className="text-sm text-slate-500">
            Xếp hạng theo tổng thời gian sử dụng cao nhất.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Tiêu chí xếp hạng Top 10"
          className="flex flex-wrap gap-1.5"
        >
          {RANKING_OPTIONS.map((option) => {
            const active = metric === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMetric(option.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      {isLoading ? (
        <div className="rounded-xl bg-slate-50 p-8 text-center text-sm text-slate-500">
          Đang tải bảng xếp hạng...
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-xl bg-slate-50 p-8 text-center text-sm text-slate-500">
          Chưa có dữ liệu người dùng để xếp hạng.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <th className="py-2.5 pr-3">Hạng</th>
                <th className="px-3 py-2.5">Tên tài khoản user</th>
                <th className="px-3 py-2.5 text-right">Tổng (phút)</th>
                <th className="px-3 py-2.5 text-right">Tập trung (phút)</th>
                <th className="px-3 py-2.5 text-right">Thư giãn (phút)</th>
                <th className="px-3 py-2.5 text-right">Hoàn thành</th>
                <th className="py-2.5 pl-3 text-right">Tỷ lệ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((user, index) => {
                const rank = index + 1;
                return (
                  <tr key={user.id} className="hover:bg-slate-50/70">
                    <td className="py-3 pr-3">
                      <span
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-full border text-xs font-bold ${getRankBadgeClass(rank)}`}
                      >
                        {rank <= 3 ? (
                          <Medal className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          rank
                        )}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-medium text-slate-900">
                      {user.username}
                    </td>
                    <td
                      className={`px-3 py-3 text-right tabular-nums ${
                        metric === "total"
                          ? "font-bold text-indigo-700"
                          : "text-slate-700"
                      }`}
                    >
                      {user.totalMinutes}
                    </td>
                    <td
                      className={`px-3 py-3 text-right tabular-nums ${
                        metric === "focus"
                          ? "font-bold text-indigo-700"
                          : "text-slate-700"
                      }`}
                    >
                      {user.focusMinutes}
                    </td>
                    <td
                      className={`px-3 py-3 text-right tabular-nums ${
                        metric === "relax"
                          ? "font-bold text-indigo-700"
                          : "text-slate-700"
                      }`}
                    >
                      {user.relaxMinutes}
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                      {user.completedSessions}/{user.totalSessions}
                    </td>
                    <td className="py-3 pl-3 text-right tabular-nums">
                      <span
                        className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                          user.totalSessions === 0
                            ? "bg-slate-100 text-slate-500"
                            : user.completionRatePct >= 80
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {user.completionRatePct}%
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
