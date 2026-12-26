"use client";

import {
  CheckCircle2,
  FastForward,
  Pause,
  Play,
  Rewind,
  Square,
} from "lucide-react";
import {
  formatSeconds,
  type SessionMode,
  type SessionProgressSnapshot,
  type TimerState,
} from "@/lib/timer";
import type { ActiveQueueItem, TimerRunStatus } from "@/hooks/useTimerSession";

interface TimerDisplayProps {
  timerState: TimerState;
  runStatus: TimerRunStatus;
  isActiveSession: boolean;
  snapshot: SessionProgressSnapshot;
  remainingSec: number;
  activePhaseDurationSec: number;
  activePhaseElapsedSec: number;
  activePhasePct: number;
  activeQueue: ActiveQueueItem[];
  currentQueueIndex: number;
  stepMinutes: number;
  stepMinutesInput: string;
  isStepValid: boolean;
  onStepMinutesInputChange: (value: string) => void;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onJumpBackward: () => void;
  onJumpForward: () => void;
  onEndEarly: () => void;
}

const QUEUE_MODE_LABELS: Record<SessionMode, string> = {
  FOCUS_ONLY: "Tập trung",
  RELAX_ONLY: "Thư giãn",
  BOTH: "Cả hai",
};

const RING_RADIUS = 96;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function getRunStatusLabel(runStatus: TimerRunStatus): string {
  switch (runStatus) {
    case "RUNNING":
      return "Đang chạy";
    case "PAUSED":
      return "Tạm dừng";
    case "COMPLETED":
      return "Hoàn thành";
    case "ENDED_EARLY":
      return "Kết thúc sớm";
    default:
      return "Sẵn sàng";
  }
}

export function TimerDisplay({
  timerState,
  runStatus,
  isActiveSession,
  snapshot,
  remainingSec,
  activePhaseDurationSec,
  activePhaseElapsedSec,
  activePhasePct,
  activeQueue,
  currentQueueIndex,
  stepMinutes,
  stepMinutesInput,
  isStepValid,
  onStepMinutesInputChange,
  onStart,
  onPause,
  onResume,
  onJumpBackward,
  onJumpForward,
  onEndEarly,
}: TimerDisplayProps) {
  const isRelaxPhase =
    timerState.activePhase === "RELAX" ||
    (timerState.activePhase === null && timerState.mode === "RELAX_ONLY");

  const phaseLabel = isRelaxPhase ? "Thư giãn" : "Tập trung";
  const statusLabel = getRunStatusLabel(runStatus);

  const clampedPct = Math.min(Math.max(activePhasePct, 0), 100);
  const strokeDashoffset =
    RING_CIRCUMFERENCE * (1 - clampedPct / 100);

  const displayStep = stepMinutesInput.trim() !== "" && isStepValid
    ? stepMinutesInput.trim()
    : String(stepMinutes);

  const accentBadgeClass = isRelaxPhase
    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
    : "bg-indigo-50 text-indigo-700 border-indigo-200";
  const accentDotClass = isRelaxPhase ? "bg-emerald-500" : "bg-indigo-600";
  const accentStrokeClass = isRelaxPhase ? "stroke-emerald-500" : "stroke-indigo-600";
  const accentBarClass = isRelaxPhase ? "bg-emerald-500" : "bg-indigo-600";
  const accentBtnClass = isRelaxPhase
    ? "bg-emerald-600 hover:bg-emerald-700 focus-visible:outline-emerald-600"
    : "bg-indigo-600 hover:bg-indigo-700 focus-visible:outline-indigo-600";

  return (
    <div className="flex flex-col items-center justify-between space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      {/* Header badge & phase status */}
      <div className="flex w-full flex-col items-center gap-3">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span
            className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-sm font-semibold ${accentBadgeClass}`}
          >
            <span
              className={`h-2 w-2 rounded-full ${accentDotClass} ${
                runStatus === "RUNNING" ? "animate-pulse" : ""
              }`}
              aria-hidden="true"
            />
            {phaseLabel}
          </span>
          <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-600">
            {statusLabel}
          </span>
          {activeQueue.length > 1 && (
            <span className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 tabular-nums">
              Phiên {currentQueueIndex + 1} / {activeQueue.length}
            </span>
          )}
        </div>

        {/* Batch queue strip when > 1 session in run */}
        {activeQueue.length > 1 && (
          <div
            data-testid="timer-queue-strip"
            aria-label="Tiến độ chuỗi phiên"
            className="w-full max-w-md space-y-1.5 pt-1"
          >
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {activeQueue.map((queueItem, idx) => {
                const statusClass =
                  queueItem.status === "COMPLETED"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                    : queueItem.status === "RUNNING"
                      ? "border-indigo-400 bg-indigo-50 text-indigo-800 ring-1 ring-indigo-200"
                      : queueItem.status === "INCOMPLETE"
                        ? "border-amber-200 bg-amber-50 text-amber-800"
                        : "border-slate-200 bg-slate-50 text-slate-500";
                return (
                  <span
                    key={queueItem.id}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${statusClass}`}
                  >
                    {queueItem.status === "COMPLETED" && (
                      <CheckCircle2
                        className="h-3 w-3 text-emerald-600"
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      #{idx + 1} {QUEUE_MODE_LABELS[queueItem.mode]}
                    </span>
                  </span>
                );
              })}
            </div>
            {currentQueueIndex + 1 < activeQueue.length && (
              <p className="text-center text-xs text-slate-500">
                Tiếp theo: Phiên #{currentQueueIndex + 2} (
                {QUEUE_MODE_LABELS[activeQueue[currentQueueIndex + 1].mode]})
              </p>
            )}
          </div>
        )}

        {/* Two-step strip when BOTH mode */}
        {timerState.mode === "BOTH" && (
          <div
            aria-label="Tiến độ 2 giai đoạn"
            className="grid w-full max-w-md grid-cols-2 gap-2 pt-1"
          >
            <div
              className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-medium ${
                timerState.activePhase === "FOCUS"
                  ? "border-indigo-300 bg-indigo-50 text-indigo-800"
                  : snapshot.focusStatus === "COMPLETED"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 bg-slate-50 text-slate-600"
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                {snapshot.focusStatus === "COMPLETED" && (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                )}
                1. Tập trung
              </span>
              <span className="tabular-nums font-semibold">
                {snapshot.focusProgressPct}%
              </span>
            </div>

            <div
              className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-medium ${
                timerState.activePhase === "RELAX"
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                  : snapshot.relaxStatus === "COMPLETED"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-slate-200 bg-slate-50 text-slate-600"
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                {snapshot.relaxStatus === "COMPLETED" && (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                )}
                2. Thư giãn
              </span>
              <span className="tabular-nums font-semibold">
                {snapshot.relaxProgressPct}%
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Circular progress ring & countdown */}
      <div className="relative flex h-60 w-60 items-center justify-center sm:h-64 sm:w-64">
        <svg
          className="h-full w-full -rotate-90"
          viewBox="0 0 220 220"
          aria-hidden="true"
        >
          <circle
            cx="110"
            cy="110"
            r={RING_RADIUS}
            fill="none"
            className="stroke-slate-100"
            strokeWidth="12"
          />
          <circle
            cx="110"
            cy="110"
            r={RING_RADIUS}
            fill="none"
            className={`${accentStrokeClass} transition-all duration-300 ease-out`}
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={strokeDashoffset}
          />
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <div
            data-testid="timer-countdown"
            className="text-4xl font-bold tracking-tight text-slate-900 tabular-nums sm:text-5xl"
          >
            {formatSeconds(remainingSec)}
          </div>
          <div
            data-testid="timer-progress-pct"
            className={`mt-1.5 text-sm font-semibold tabular-nums ${
              isRelaxPhase ? "text-emerald-600" : "text-indigo-600"
            }`}
          >
            {activePhasePct}%
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {formatSeconds(activePhaseElapsedSec)} / {formatSeconds(activePhaseDurationSec)}
          </div>
        </div>
      </div>

      {/* Horizontal progress bar */}
      <div className="w-full max-w-md space-y-1.5">
        <div
          role="progressbar"
          aria-valuenow={activePhasePct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Tiến độ giai đoạn hiện tại"
          className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ease-out ${accentBarClass}`}
            style={{ width: `${clampedPct}%` }}
          />
        </div>
      </div>

      {/* Primary controls */}
      <div className="flex flex-wrap items-center justify-center gap-3">
        {!isActiveSession && (
          <button
            type="button"
            onClick={onStart}
            className={`inline-flex items-center gap-2 rounded-xl px-7 py-3 text-base font-semibold text-white shadow-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${accentBtnClass}`}
          >
            <Play className="h-5 w-5" aria-hidden="true" />
            Bắt đầu
          </button>
        )}

        {runStatus === "RUNNING" && (
          <>
            <button
              type="button"
              onClick={onPause}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-6 py-3 text-base font-semibold text-white shadow-sm transition-colors hover:bg-amber-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-500"
            >
              <Pause className="h-5 w-5" aria-hidden="true" />
              Tạm dừng
            </button>
            <button
              type="button"
              onClick={onEndEarly}
              className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-5 py-3 text-sm font-semibold text-rose-700 transition-colors hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500"
            >
              <Square className="h-4 w-4" aria-hidden="true" />
              Kết thúc sớm
            </button>
          </>
        )}

        {runStatus === "PAUSED" && (
          <>
            <button
              type="button"
              onClick={onResume}
              className={`inline-flex items-center gap-2 rounded-xl px-6 py-3 text-base font-semibold text-white shadow-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${accentBtnClass}`}
            >
              <Play className="h-5 w-5" aria-hidden="true" />
              Tiếp tục
            </button>
            <button
              type="button"
              onClick={onEndEarly}
              className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-5 py-3 text-sm font-semibold text-rose-700 transition-colors hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500"
            >
              <Square className="h-4 w-4" aria-hidden="true" />
              Kết thúc sớm
            </button>
          </>
        )}
      </div>

      {/* Seek / Jump controls */}
      <div className="w-full rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
          <button
            type="button"
            disabled={!isActiveSession || !isStepValid}
            onClick={onJumpBackward}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            <Rewind className="h-4 w-4" aria-hidden="true" />
            <span>Tua lùi (-{displayStep} phút)</span>
          </button>

          <div className="flex items-center gap-2">
            <label
              htmlFor="timer-step-minutes"
              className="text-xs font-medium whitespace-nowrap text-slate-600"
            >
              Bước nhảy (phút)
            </label>
            <input
              id="timer-step-minutes"
              type="number"
              min={1}
              max={180}
              step={1}
              value={stepMinutesInput}
              onChange={(e) => onStepMinutesInputChange(e.target.value)}
              className="w-20 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-center text-sm font-semibold text-slate-900 tabular-nums focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <button
            type="button"
            disabled={!isActiveSession || !isStepValid}
            onClick={onJumpForward}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            <span>Tua nhanh (+{displayStep} phút)</span>
            <FastForward className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {!isStepValid && (
          <p className="mt-2 text-center text-xs text-rose-600">
            Bước nhảy phải từ 1 đến 180 phút.
          </p>
        )}
      </div>
    </div>
  );
}
