"use client";

import { PieChart as PieChartIcon } from "lucide-react";
import {
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
} from "recharts";
import type {
  AdminCompletionDistribution,
  CompletionChartSegment,
} from "@/lib/admin-stats";

export interface AdminCompletionChartProps {
  distribution: AdminCompletionDistribution;
  isLoading?: boolean;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: CompletionChartSegment }>;
}

function CompletionTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  const item = payload[0].payload;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-md">
      <p className="font-semibold text-slate-900">{item.name}</p>
      <p className="mt-1 text-slate-600">
        Số lượng: <strong className="text-slate-900">{item.count} user</strong>
      </p>
      <p className="text-slate-600">
        Trên tổng user:{" "}
        <strong className="text-slate-900">{item.pctOfAll}%</strong>
      </p>
      {item.key !== "no_sessions" && (
        <p className="text-slate-600">
          Trên user đã có phiên:{" "}
          <strong className="text-slate-900">{item.pctOfActive}%</strong>
        </p>
      )}
    </div>
  );
}

export function AdminCompletionChart({
  distribution,
  isLoading = false,
}: AdminCompletionChartProps) {
  const nonZeroSegments = distribution.chartData.filter((seg) => seg.count > 0);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <PieChartIcon
              className="h-5 w-5 text-emerald-600"
              aria-hidden="true"
            />
            <h2 className="text-lg font-bold text-slate-900">
              Tỷ lệ người dùng hoàn thành ≥ 80%
            </h2>
          </div>
          <p className="text-sm text-slate-500">
            Phân bố phần trăm người dùng theo tỷ lệ phiên đã hoàn thành.
          </p>
        </div>

        <div className="rounded-xl bg-emerald-50 px-3.5 py-2 text-right">
          <p className="text-xs font-medium text-emerald-700">
            Đạt ≥ 80% (trên user có phiên)
          </p>
          <p className="text-xl font-bold tabular-nums text-emerald-800">
            {isLoading ? "—" : `${distribution.gte80PctOfActive}%`}
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="flex h-64 items-center justify-center rounded-xl bg-slate-50 text-sm text-slate-500">
          Đang tải biểu đồ...
        </div>
      ) : distribution.totalUsers === 0 ? (
        <div className="flex h-64 items-center justify-center rounded-xl bg-slate-50 text-sm text-slate-500">
          Chưa có người dùng nào trong hệ thống.
        </div>
      ) : (
        <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-12">
          <div className="h-64 w-full md:col-span-7">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={nonZeroSegments}
                  dataKey="count"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={58}
                  outerRadius={92}
                  paddingAngle={2}
                >
                  {nonZeroSegments.map((entry) => (
                    <Cell key={entry.key} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip content={<CompletionTooltip />} />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-3 md:col-span-5">
            {distribution.chartData.map((segment) => (
              <div
                key={segment.key}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: segment.color }}
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {segment.name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {segment.count} người dùng
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold tabular-nums text-slate-900">
                    {segment.pctOfAll}%
                  </p>
                  {segment.key !== "no_sessions" && (
                    <p className="text-[11px] text-slate-500">
                      {segment.pctOfActive}% có phiên
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
