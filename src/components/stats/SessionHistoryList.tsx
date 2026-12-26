import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Coffee,
  History,
  Target,
  Timer,
} from "lucide-react";
import type { StatsSessionRecord } from "@/lib/stats";
import {
  formatSeconds,
  type PhaseStatus,
  type SessionMode,
  type SessionStatus,
} from "@/lib/timer";

export interface SessionHistoryListProps {
  sessions: StatsSessionRecord[];
  rangeLabel: string;
  isLoading?: boolean;
}

const MODE_LABELS: Record<SessionMode, string> = {
  FOCUS_ONLY: "Chỉ tập trung",
  RELAX_ONLY: "Chỉ thư giãn",
  BOTH: "Cả hai",
};

const MODE_STYLES: Record<SessionMode, string> = {
  FOCUS_ONLY: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  RELAX_ONLY: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  BOTH: "bg-violet-50 text-violet-700 ring-violet-200",
};

const STATUS_META: Record<
  SessionStatus,
  { label: string; badgeClass: string; icon: typeof CheckCircle2 }
> = {
  COMPLETED: {
    label: "Đã hoàn thành",
    badgeClass: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    icon: CheckCircle2,
  },
  INCOMPLETE: {
    label: "Chưa hoàn thành",
    badgeClass: "bg-amber-50 text-amber-800 ring-amber-200",
    icon: AlertTriangle,
  },
  IN_PROGRESS: {
    label: "Đang diễn ra",
    badgeClass: "bg-indigo-50 text-indigo-700 ring-indigo-200",
    icon: Clock,
  },
};

const PHASE_STATUS_LABELS: Record<Exclude<PhaseStatus, "NOT_APPLICABLE">, string> = {
  COMPLETED: "Đã hoàn thành",
  INCOMPLETE: "Chưa hoàn thành",
  IN_PROGRESS: "Đang diễn ra",
  PENDING: "Chưa bắt đầu",
};

const PHASE_BAR_COLORS: Record<Exclude<PhaseStatus, "NOT_APPLICABLE">, string> = {
  COMPLETED: "bg-emerald-500",
  INCOMPLETE: "bg-amber-500",
  IN_PROGRESS: "bg-indigo-500",
  PENDING: "bg-slate-300",
};

const PHASE_TEXT_COLORS: Record<Exclude<PhaseStatus, "NOT_APPLICABLE">, string> = {
  COMPLETED: "text-emerald-700",
  INCOMPLETE: "text-amber-700",
  IN_PROGRESS: "text-indigo-700",
  PENDING: "text-slate-500",
};

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function formatDateTime(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

function formatTimeOnly(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

interface PhaseDetailCardProps {
  testId: string;
  label: string;
  kind: "focus" | "relax";
  status: Exclude<PhaseStatus, "NOT_APPLICABLE">;
  progressPct: number;
  elapsedSec: number;
  durationSec: number;
}

function PhaseDetailCard({
  testId,
  label,
  kind,
  status,
  progressPct,
  elapsedSec,
  durationSec,
}: PhaseDetailCardProps) {
  const Icon = kind === "focus" ? Target : Coffee;
  const clampedPct = Math.min(100, Math.max(0, progressPct));

  return (
    <div
      data-testid={testId}
      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
          <Icon
            className={`h-4 w-4 ${
              kind === "focus" ? "text-indigo-600" : "text-emerald-600"
            }`}
            aria-hidden="true"
          />
          <span>{label}</span>
        </div>
        <span className={`text-xs font-semibold ${PHASE_TEXT_COLORS[status]}`}>
          {PHASE_STATUS_LABELS[status]} · {progressPct}%
        </span>
      </div>

      <div
        role="progressbar"
        aria-label={`Tiến độ ${label.toLowerCase()}`}
        aria-valuenow={clampedPct}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2 w-full overflow-hidden rounded-full bg-slate-200"
      >
        <div
          className={`h-full rounded-full transition-all ${PHASE_BAR_COLORS[status]}`}
          style={{ width: `${clampedPct}%` }}
        />
      </div>

      <p className="mt-1.5 text-xs text-slate-500">
        {formatSeconds(elapsedSec)} / {formatSeconds(durationSec)}
      </p>
    </div>
  );
}

export function SessionHistoryList({
  sessions,
  rangeLabel,
  isLoading = false,
}: SessionHistoryListProps) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4 sm:px-6">
        <div className="flex items-center gap-2">
          <History className="h-5 w-5 text-indigo-600" aria-hidden="true" />
          <h2 className="text-lg font-bold text-slate-900">
            Lịch sử chi tiết các phiên
          </h2>
          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
            {sessions.length} phiên
          </span>
        </div>
        <span className="text-sm text-slate-500">{rangeLabel}</span>
      </div>

      {sessions.length === 0 && !isLoading ? (
        <div
          data-testid="session-history-empty"
          className="flex flex-col items-center justify-center px-6 py-12 text-center"
        >
          <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
            <Timer className="h-6 w-6" aria-hidden="true" />
          </span>
          <p className="text-base font-semibold text-slate-800">
            Chưa có phiên nào trong mốc thời gian này
          </p>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            Hãy bắt đầu một phiên tập trung hoặc thư giãn để theo dõi tiến độ
            của bạn tại đây.
          </p>
          <Link
            href="/timer"
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-indigo-700"
          >
            Bắt đầu phiên mới
          </Link>
        </div>
      ) : (
        <ul
          aria-label="Lịch sử chi tiết các phiên"
          className={`divide-y divide-slate-200 transition-opacity ${
            isLoading ? "opacity-60" : ""
          }`}
        >
          {sessions.map((session) => {
            const statusMeta = STATUS_META[session.status];
            const StatusIcon = statusMeta.icon;
            const showFocus = session.focusStatus !== "NOT_APPLICABLE";
            const showRelax = session.relaxStatus !== "NOT_APPLICABLE";

            return (
              <li
                key={session.id}
                data-testid={`session-item-${session.id}`}
                className="space-y-3 px-5 py-4 sm:px-6"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {formatDateTime(session.startedAt)}
                    </span>
                    {session.endedAt && (
                      <span className="text-xs text-slate-500">
                        → {formatTimeOnly(session.endedAt)}
                      </span>
                    )}
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${MODE_STYLES[session.mode]}`}
                    >
                      {MODE_LABELS[session.mode]}
                    </span>
                    {typeof session.batchSize === "number" &&
                      session.batchSize > 1 &&
                      typeof session.batchOrder === "number" && (
                        <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-inset ring-slate-200 tabular-nums">
                          Đợt · Phiên {session.batchOrder}/{session.batchSize}
                        </span>
                      )}
                  </div>

                  <span
                    className={`inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${statusMeta.badgeClass}`}
                  >
                    <StatusIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    {statusMeta.label}
                  </span>
                </div>

                {(showFocus || showRelax) && (
                  <div
                    className={`grid grid-cols-1 gap-3 ${
                      showFocus && showRelax ? "sm:grid-cols-2" : ""
                    }`}
                  >
                    {showFocus && session.focusStatus !== "NOT_APPLICABLE" && (
                      <PhaseDetailCard
                        testId={`session-${session.id}-focus`}
                        label="Tập trung"
                        kind="focus"
                        status={session.focusStatus}
                        progressPct={session.focusProgressPct}
                        elapsedSec={session.focusElapsedSec}
                        durationSec={session.focusDurationSec}
                      />
                    )}
                    {showRelax && session.relaxStatus !== "NOT_APPLICABLE" && (
                      <PhaseDetailCard
                        testId={`session-${session.id}-relax`}
                        label="Thư giãn"
                        kind="relax"
                        status={session.relaxStatus}
                        progressPct={session.relaxProgressPct}
                        elapsedSec={session.relaxElapsedSec}
                        durationSec={session.relaxDurationSec}
                      />
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
