"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
  XCircle,
} from "lucide-react";
import { formatSeconds } from "@/lib/timer";
import { useTimerSession, type TimerNotice } from "@/hooks/useTimerSession";
import { TimerSettings } from "./TimerSettings";
import { TimerDisplay } from "./TimerDisplay";

function getNoticeStyles(type: TimerNotice["type"]) {
  switch (type) {
    case "success":
      return {
        container: "border-emerald-200 bg-emerald-50 text-emerald-900",
        icon: CheckCircle2,
        iconClass: "text-emerald-600",
      };
    case "warning":
      return {
        container: "border-amber-200 bg-amber-50 text-amber-900",
        icon: AlertTriangle,
        iconClass: "text-amber-600",
      };
    case "error":
      return {
        container: "border-rose-200 bg-rose-50 text-rose-900",
        icon: XCircle,
        iconClass: "text-rose-600",
      };
    default:
      return {
        container: "border-indigo-200 bg-indigo-50 text-indigo-900",
        icon: Info,
        iconClass: "text-indigo-600",
      };
  }
}

export function TimerPageClient() {
  const timer = useTimerSession();
  const initialTitleRef = useRef<string | null>(null);

  useEffect(() => {
    if (initialTitleRef.current === null) {
      initialTitleRef.current = document.title;
    }

    if (timer.runStatus === "RUNNING" || timer.runStatus === "PAUSED") {
      const phase =
        timer.timerState.activePhase === "RELAX" ? "Thư giãn" : "Tập trung";
      const prefix = timer.runStatus === "PAUSED" ? "[Tạm dừng] " : "";
      const queueSuffix =
        timer.activeQueue.length > 1
          ? ` (${timer.currentQueueIndex + 1}/${timer.activeQueue.length})`
          : "";
      document.title = `${prefix}${formatSeconds(timer.remainingSec)} • ${phase}${queueSuffix} — FocusApp`;
    } else if (initialTitleRef.current) {
      document.title = initialTitleRef.current;
    }
  }, [
    timer.activeQueue.length,
    timer.currentQueueIndex,
    timer.remainingSec,
    timer.runStatus,
    timer.timerState.activePhase,
  ]);

  useEffect(() => {
    return () => {
      if (initialTitleRef.current) {
        document.title = initialTitleRef.current;
      }
    };
  }, []);

  const noticeStyles = timer.notice ? getNoticeStyles(timer.notice.type) : null;
  const NoticeIcon = noticeStyles?.icon ?? null;

  return (
    <div className="space-y-6">
      {timer.isGuestMode && (
        <div
          role="note"
          className="flex flex-col gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/80 px-4 py-3 text-sm text-indigo-900 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600"
              aria-hidden="true"
            />
            <p>
              Bạn đang dùng ở <strong>chế độ khách</strong>. Các phiên tập trung{" "}
              <strong>sẽ không được lưu</strong> vào cơ sở dữ liệu.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Link
              href="/login"
              className="rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 transition-colors hover:bg-indigo-100"
            >
              Đăng nhập
            </Link>
            <Link
              href="/register"
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-indigo-700"
            >
              Đăng ký
            </Link>
          </div>
        </div>
      )}

      {timer.notice && noticeStyles && NoticeIcon && (
        <div
          role={timer.notice.type === "error" ? "alert" : "status"}
          className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3.5 shadow-sm ${noticeStyles.container}`}
        >
          <div className="flex items-start gap-3">
            <NoticeIcon
              className={`mt-0.5 h-5 w-5 shrink-0 ${noticeStyles.iconClass}`}
              aria-hidden="true"
            />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold">{timer.notice.title}</p>
              <p className="text-sm opacity-90">{timer.notice.message}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={timer.dismissNotice}
            aria-label="Đóng thông báo"
            className="rounded-lg p-1 opacity-70 transition-opacity hover:opacity-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5">
          <TimerSettings
            draftSessions={timer.draftSessions}
            expandedSessionId={timer.expandedSessionId}
            settingsError={timer.settingsError}
            disabled={timer.isActiveSession}
            onAddSession={timer.addSession}
            onRemoveSession={timer.removeSession}
            onToggleExpand={timer.selectSessionForEdit}
            onConfirmSession={timer.confirmSessionConfig}
            onModeChange={timer.updateSessionMode}
            onSelectFocusPreset={timer.selectSessionFocusPreset}
            onEnableFocusCustom={timer.enableSessionFocusCustom}
            onCustomFocusInputChange={timer.setSessionCustomFocusInput}
            onSelectRelaxPreset={timer.selectSessionRelaxPreset}
            onEnableRelaxCustom={timer.enableSessionRelaxCustom}
            onCustomRelaxInputChange={timer.setSessionCustomRelaxInput}
            onToggleCopyFromPrevious={timer.toggleCopyFromPrevious}
            onReorderSessions={timer.reorderSessions}
          />
        </div>

        <div className="lg:col-span-7">
          <TimerDisplay
            timerState={timer.timerState}
            runStatus={timer.runStatus}
            isActiveSession={timer.isActiveSession}
            snapshot={timer.snapshot}
            remainingSec={timer.remainingSec}
            activePhaseDurationSec={timer.activePhaseDurationSec}
            activePhaseElapsedSec={timer.activePhaseElapsedSec}
            activePhasePct={timer.activePhasePct}
            activeQueue={timer.activeQueue}
            currentQueueIndex={timer.currentQueueIndex}
            stepMinutes={timer.stepMinutes}
            stepMinutesInput={timer.stepMinutesInput}
            isStepValid={timer.isStepValid}
            onStepMinutesInputChange={timer.setStepMinutesInput}
            onStart={timer.startSession}
            onPause={timer.pauseSession}
            onResume={timer.resumeSession}
            onJumpBackward={timer.jumpBackward}
            onJumpForward={timer.jumpForward}
            onEndEarly={timer.endSessionEarly}
          />
        </div>
      </div>
    </div>
  );
}
