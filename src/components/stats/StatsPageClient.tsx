"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import {
  formatDateKeyUTC,
  getPeriodRange,
  parseDateParam,
  shiftAnchorDate,
  type StatsPayload,
  type StatsPeriod,
  type StatsSummary,
} from "@/lib/stats";
import { PeriodFilter } from "./PeriodFilter";
import { SessionHistoryList } from "./SessionHistoryList";
import { StatsChart } from "./StatsChart";
import { StatsSummaryCards } from "./StatsSummaryCards";

const EMPTY_SUMMARY: StatsSummary = {
  totalSessions: 0,
  completedSessions: 0,
  incompleteSessions: 0,
  inProgressSessions: 0,
  completionRatePct: 0,
  totalFocusSeconds: 0,
  totalRelaxSeconds: 0,
  totalFocusMinutes: 0,
  totalRelaxMinutes: 0,
};

export function StatsPageClient() {
  const [period, setPeriod] = useState<StatsPeriod>("day");
  const [dateKey, setDateKey] = useState<string>(() =>
    formatDateKeyUTC(new Date()),
  );
  const [data, setData] = useState<StatsPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const requestIdRef = useRef(0);
  const isMountedRef = useRef(true);

  const loadStats = useCallback(
    async (targetPeriod: StatsPeriod, targetDate: string) => {
      const currentRequestId = ++requestIdRef.current;
      setIsLoading(true);
      setError(null);

      try {
        const params = new URLSearchParams({
          period: targetPeriod,
          date: targetDate,
        });
        const response = await fetch(`/api/stats?${params.toString()}`, {
          cache: "no-store",
        });
        const body = (await response.json().catch(() => null)) as
          | (StatsPayload & { error?: string })
          | null;

        if (!isMountedRef.current || currentRequestId !== requestIdRef.current) {
          return;
        }

        if (!response.ok || !body || !body.summary) {
          setError(
            body?.error ?? "Không thể tải dữ liệu thống kê. Vui lòng thử lại.",
          );
          return;
        }

        setData(body);
      } catch {
        if (!isMountedRef.current || currentRequestId !== requestIdRef.current) {
          return;
        }
        setError("Không thể kết nối máy chủ để tải dữ liệu thống kê.");
      } finally {
        if (isMountedRef.current && currentRequestId === requestIdRef.current) {
          setIsLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    void loadStats(period, dateKey);
  }, [loadStats, period, dateKey]);

  const handlePeriodChange = (nextPeriod: StatsPeriod) => {
    setPeriod(nextPeriod);
  };

  const handlePrev = () => {
    setDateKey((prev) => shiftAnchorDate(period, prev, -1));
  };

  const handleNext = () => {
    setDateKey((prev) => shiftAnchorDate(period, prev, 1));
  };

  const handleResetToday = () => {
    setDateKey(formatDateKeyUTC(new Date()));
  };

  const anchorDate = parseDateParam(dateKey) ?? new Date();
  const todayAnchor = parseDateParam(formatDateKeyUTC(new Date())) ?? new Date();
  const currentRange = getPeriodRange(period, anchorDate);
  const todayRange = getPeriodRange(period, todayAnchor);

  const rangeLabel =
    data && data.period === period && data.date === dateKey
      ? data.range.label
      : currentRange.label;
  const isCurrentPeriod = currentRange.start.getTime() === todayRange.start.getTime();

  const summary = data?.summary ?? EMPTY_SUMMARY;
  const chart = data?.chart ?? [];
  const sessions = data?.sessions ?? [];

  return (
    <div className="space-y-6">
      <PeriodFilter
        period={period}
        rangeLabel={rangeLabel}
        isLoading={isLoading}
        isCurrentPeriod={isCurrentPeriod}
        onPeriodChange={handlePeriodChange}
        onPrev={handlePrev}
        onNext={handleNext}
        onResetToday={handleResetToday}
      />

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
            onClick={() => void loadStats(period, dateKey)}
            className="inline-flex w-fit items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3.5 py-1.5 text-sm font-semibold text-rose-700 transition-colors hover:bg-rose-100"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Thử lại
          </button>
        </div>
      )}

      <StatsSummaryCards summary={summary} isLoading={isLoading} />

      <StatsChart
        period={period}
        chart={chart}
        totalSessions={summary.totalSessions}
        isLoading={isLoading}
      />

      <SessionHistoryList
        sessions={sessions}
        rangeLabel={rangeLabel}
        isLoading={isLoading}
      />
    </div>
  );
}
