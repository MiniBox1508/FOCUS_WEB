"use client";

import {
  Activity,
  Award,
  Brain,
  Clock,
  Coffee,
  Users,
} from "lucide-react";
import type { AdminSummaryMetrics } from "@/lib/admin-stats";

export interface AdminSummaryCardsProps {
  summary: AdminSummaryMetrics;
  isLoading?: boolean;
}

export function AdminSummaryCards({
  summary,
  isLoading = false,
}: AdminSummaryCardsProps) {
  const statCards = [
    {
      label: "Tổng người dùng",
      value: `${summary.totalUsers}`,
      sub: `${summary.activeUsers} đã có phiên sử dụng`,
      icon: Users,
      tone: "bg-indigo-50 text-indigo-600",
    },
    {
      label: "Tổng số phiên",
      value: `${summary.totalSessions}`,
      sub: `${summary.completedSessions} hoàn thành · ${summary.incompleteSessions} chưa hoàn thành`,
      icon: Activity,
      tone: "bg-sky-50 text-sky-600",
    },
    {
      label: "Tỷ lệ user đạt ≥ 80%",
      value: `${summary.gte80PctOfActive}%`,
      sub: `${summary.gte80UsersCount}/${summary.activeUsers} user có phiên (${summary.gte80PctOfAll}% tổng user)`,
      icon: Award,
      tone: "bg-emerald-50 text-emerald-600",
    },
  ];

  const timeCards = [
    {
      label: "Tổng phút (Tập trung + Thư giãn)",
      value: `${summary.totalMinutes}`,
      unit: "phút",
      icon: Clock,
      tone: "bg-violet-50 text-violet-600",
    },
    {
      label: "Tổng phút tập trung",
      value: `${summary.totalFocusMinutes}`,
      unit: "phút",
      icon: Brain,
      tone: "bg-indigo-50 text-indigo-600",
    },
    {
      label: "Tổng phút thư giãn",
      value: `${summary.totalRelaxMinutes}`,
      unit: "phút",
      icon: Coffee,
      tone: "bg-emerald-50 text-emerald-600",
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-slate-600">
                  {card.label}
                </p>
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-xl ${card.tone}`}
                >
                  <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-3 text-3xl font-bold tabular-nums text-slate-900">
                {isLoading ? "—" : card.value}
              </p>
              <p className="mt-1 text-xs text-slate-500">{card.sub}</p>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {timeCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-slate-600">
                  {card.label}
                </p>
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-xl ${card.tone}`}
                >
                  <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
              </div>
              <p className="mt-3 text-2xl font-bold tabular-nums text-slate-900">
                {isLoading ? "—" : card.value}{" "}
                <span className="text-sm font-medium text-slate-500">
                  {card.unit}
                </span>
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
