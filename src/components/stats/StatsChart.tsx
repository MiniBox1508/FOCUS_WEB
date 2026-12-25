"use client";

import { useState } from "react";
import { BarChart3 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { StatsChartPoint, StatsPeriod } from "@/lib/stats";

export type ChartMetric = "minutes" | "sessions";

export interface StatsChartProps {
  period: StatsPeriod;
  chart: StatsChartPoint[];
  totalSessions: number;
  isLoading?: boolean;
}

const PERIOD_SUBTITLES: Record<StatsPeriod, string> = {
  day: "Theo từng giờ trong ngày (00:00 – 23:00)",
  week: "Theo từng ngày trong tuần (T2 – CN)",
  month: "Theo từng ngày trong tháng",
  year: "Theo từng tháng trong năm (T1 – T12)",
};

interface TooltipPayloadEntry {
  name?: string;
  value?: number;
  color?: string;
}

interface ChartTooltipProps {
  active?: boolean;
  label?: string;
  payload?: TooltipPayloadEntry[];
  metric: ChartMetric;
}

function ChartTooltip({ active, label, payload, metric }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  const unit = metric === "minutes" ? "phút" : "phiên";

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-md">
      <p className="mb-1.5 font-semibold text-slate-900">{label}</p>
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={`${entry.name ?? "series"}-${idx}`} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-600">
              <span
                className="inline-block h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: entry.color ?? "#64748b" }}
                aria-hidden="true"
              />
              {entry.name}
            </span>
            <span className="font-semibold text-slate-900">
              {entry.value ?? 0} {unit}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function StatsChart({
  period,
  chart,
  totalSessions,
  isLoading = false,
}: StatsChartProps) {
  const [metric, setMetric] = useState<ChartMetric>("minutes");

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <BarChart3
              className="h-5 w-5 text-indigo-600"
              aria-hidden="true"
            />
            <h2 className="text-lg font-bold text-slate-900">
              Biểu đồ thống kê
            </h2>
          </div>
          <p className="text-sm text-slate-500">{PERIOD_SUBTITLES[period]}</p>
        </div>

        <div
          role="group"
          aria-label="Chế độ hiển thị biểu đồ"
          className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1"
        >
          <button
            type="button"
            aria-pressed={metric === "minutes"}
            onClick={() => setMetric("minutes")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
              metric === "minutes"
                ? "bg-white text-indigo-700 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Thời gian (phút)
          </button>
          <button
            type="button"
            aria-pressed={metric === "sessions"}
            onClick={() => setMetric("sessions")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm ${
              metric === "sessions"
                ? "bg-white text-indigo-700 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Số phiên
          </button>
        </div>
      </div>

      {totalSessions === 0 && !isLoading ? (
        <div
          data-testid="stats-chart-empty"
          className="flex h-[240px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/70 px-4 text-center"
        >
          <BarChart3
            className="mb-2 h-8 w-8 text-slate-400"
            aria-hidden="true"
          />
          <p className="text-sm font-medium text-slate-600">
            Chưa có dữ liệu biểu đồ trong mốc thời gian này.
          </p>
        </div>
      ) : (
        <div
          className={`h-[300px] w-full transition-opacity ${
            isLoading ? "opacity-60" : ""
          }`}
        >
          <ResponsiveContainer width="100%" height={300} minWidth={0}>
            <BarChart
              data={chart}
              margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 12, fill: "#64748b" }}
                axisLine={{ stroke: "#cbd5e1" }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={metric === "minutes"}
                tick={{ fontSize: 12, fill: "#64748b" }}
                axisLine={false}
                tickLine={false}
                width={38}
              />
              <Tooltip content={<ChartTooltip metric={metric} />} />
              <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }} />
              {metric === "minutes" ? (
                <>
                  <Bar
                    dataKey="focusMinutes"
                    name="Tập trung (phút)"
                    fill="#4f46e5"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="relaxMinutes"
                    name="Thư giãn (phút)"
                    fill="#10b981"
                    radius={[4, 4, 0, 0]}
                  />
                </>
              ) : (
                <>
                  <Bar
                    dataKey="completedSessions"
                    name="Đã hoàn thành"
                    fill="#10b981"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="incompleteSessions"
                    name="Chưa hoàn thành"
                    fill="#f59e0b"
                    radius={[4, 4, 0, 0]}
                  />
                </>
              )}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
