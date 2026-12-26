"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useSound } from "@/hooks/useSound";
import {
  DEFAULT_STEP_MINUTES,
  MAX_BATCH_SESSIONS,
  MAX_DURATION_SEC,
  applyCopyFromPrevious,
  calculateProgressPct,
  createDefaultSessionDraft,
  createInitialTimerState,
  evaluateSessionProgress,
  jumpTimer,
  parseTimerMinutesValue,
  reorderSessionDrafts,
  syncCopiedSessions,
  validateSessionDrafts,
  validateSingleSessionDraft,
  type PhaseStatus,
  type QueueItemRuntimeStatus,
  type SessionDraftItem,
  type SessionMode,
  type SessionProgressSnapshot,
  type TimerState,
} from "@/lib/timer";

export const PENDING_INTERRUPT_STORAGE_KEY = "focus_app_pending_interrupt_v1";
export const SESSION_QUEUE_DRAFT_STORAGE_KEY = "focus_app_session_queue_draft_v1";
export const HEARTBEAT_INTERVAL_MS = 15_000;
export const TICK_INTERVAL_MS = 250;
export const MAX_DURATION_MINUTES = MAX_DURATION_SEC / 60;
const MAX_STEP_MINUTES = 180;
const INITIAL_DRAFT_ID = "draft-1";

export type TimerRunStatus =
  | "IDLE"
  | "RUNNING"
  | "PAUSED"
  | "COMPLETED"
  | "ENDED_EARLY";

export interface TimerNotice {
  type: "info" | "success" | "warning" | "error";
  title: string;
  message: string;
}

export interface PendingInterruptRecord {
  sessionId: string | null;
  mode: SessionMode;
  focusDurationSec: number;
  focusElapsedSec: number;
  relaxDurationSec: number;
  relaxElapsedSec: number;
  status: "INCOMPLETE";
  focusStatus: PhaseStatus;
  focusProgressPct: number;
  relaxStatus: PhaseStatus;
  relaxProgressPct: number;
  endedAt: string;
  beaconSent: boolean;
  batchOrder?: number | null;
  batchSize?: number | null;
}

export interface ActiveQueueItem {
  id: string;
  mode: SessionMode;
  focusDurationSec: number;
  relaxDurationSec: number;
  status: QueueItemRuntimeStatus;
}

interface FinalizedRunPayload {
  focusElapsedSec: number;
  relaxElapsedSec: number;
  status: "COMPLETED" | "INCOMPLETE";
  endedAt: string;
}

interface RunningClockAnchor {
  phase: "FOCUS" | "RELAX";
  baseElapsedSec: number;
  anchorMs: number;
}

interface TimeComputationResult {
  state: TimerState;
  nextAnchor: RunningClockAnchor | null;
  phaseTransitioned: boolean;
  isFinished: boolean;
}

function isSameTimerState(a: TimerState, b: TimerState): boolean {
  return (
    a.mode === b.mode &&
    a.activePhase === b.activePhase &&
    a.focusDurationSec === b.focusDurationSec &&
    a.focusElapsedSec === b.focusElapsedSec &&
    a.relaxDurationSec === b.relaxDurationSec &&
    a.relaxElapsedSec === b.relaxElapsedSec
  );
}

function computeStateAtTime(
  baseState: TimerState,
  anchor: RunningClockAnchor | null,
  nowMs: number,
): TimeComputationResult {
  if (!anchor || baseState.activePhase === null) {
    return {
      state: baseState,
      nextAnchor: anchor,
      phaseTransitioned: false,
      isFinished: baseState.activePhase === null,
    };
  }

  const deltaSec = Math.max(0, Math.floor((nowMs - anchor.anchorMs) / 1000));
  const nextElapsed = anchor.baseElapsedSec + deltaSec;

  if (anchor.phase === "FOCUS") {
    if (nextElapsed < baseState.focusDurationSec) {
      if (nextElapsed === baseState.focusElapsedSec) {
        return {
          state: baseState,
          nextAnchor: anchor,
          phaseTransitioned: false,
          isFinished: false,
        };
      }
      return {
        state: {
          ...baseState,
          focusElapsedSec: nextElapsed,
        },
        nextAnchor: anchor,
        phaseTransitioned: false,
        isFinished: false,
      };
    }

    // Focus phase completed
    if (baseState.mode === "BOTH" && baseState.relaxDurationSec > 0) {
      const overflowSec = nextElapsed - baseState.focusDurationSec;
      if (overflowSec >= baseState.relaxDurationSec) {
        return {
          state: {
            ...baseState,
            focusElapsedSec: baseState.focusDurationSec,
            relaxElapsedSec: baseState.relaxDurationSec,
            activePhase: null,
          },
          nextAnchor: null,
          phaseTransitioned: true,
          isFinished: true,
        };
      }

      return {
        state: {
          ...baseState,
          focusElapsedSec: baseState.focusDurationSec,
          relaxElapsedSec: overflowSec,
          activePhase: "RELAX",
        },
        nextAnchor: {
          phase: "RELAX",
          baseElapsedSec: overflowSec,
          anchorMs: nowMs,
        },
        phaseTransitioned: true,
        isFinished: false,
      };
    }

    return {
      state: {
        ...baseState,
        focusElapsedSec: baseState.focusDurationSec,
        activePhase: null,
      },
      nextAnchor: null,
      phaseTransitioned: false,
      isFinished: true,
    };
  }

  // anchor.phase === "RELAX"
  if (nextElapsed < baseState.relaxDurationSec) {
    if (nextElapsed === baseState.relaxElapsedSec) {
      return {
        state: baseState,
        nextAnchor: anchor,
        phaseTransitioned: false,
        isFinished: false,
      };
    }
    return {
      state: {
        ...baseState,
        relaxElapsedSec: nextElapsed,
      },
      nextAnchor: anchor,
      phaseTransitioned: false,
      isFinished: false,
    };
  }

  return {
    state: {
      ...baseState,
      relaxElapsedSec: baseState.relaxDurationSec,
      activePhase: null,
    },
    nextAnchor: null,
    phaseTransitioned: false,
    isFinished: true,
  };
}

function formatPhaseStatusLabel(status: PhaseStatus): string {
  switch (status) {
    case "COMPLETED":
      return "Đã hoàn thành";
    case "INCOMPLETE":
      return "Chưa hoàn thành";
    case "IN_PROGRESS":
      return "Đang thực hiện";
    case "PENDING":
      return "Chờ bắt đầu";
    default:
      return "Không áp dụng";
  }
}

export function buildProgressSummary(record: {
  mode: SessionMode;
  focusStatus: PhaseStatus;
  focusProgressPct: number;
  relaxStatus: PhaseStatus;
  relaxProgressPct: number;
}): string {
  const parts: string[] = [];
  if (record.mode === "FOCUS_ONLY" || record.mode === "BOTH") {
    parts.push(
      `Tập trung: ${record.focusProgressPct}% (${formatPhaseStatusLabel(record.focusStatus)})`,
    );
  }
  if (record.mode === "RELAX_ONLY" || record.mode === "BOTH") {
    parts.push(
      `Thư giãn: ${record.relaxProgressPct}% (${formatPhaseStatusLabel(record.relaxStatus)})`,
    );
  }
  return parts.join(" • ");
}

function isValidSessionMode(value: unknown): value is SessionMode {
  return value === "FOCUS_ONLY" || value === "RELAX_ONLY" || value === "BOTH";
}

function isValidSessionDraftItem(value: unknown): value is SessionDraftItem {
  if (!value || typeof value !== "object") {
    return false;
  }
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === "string" &&
    item.id.trim() !== "" &&
    isValidSessionMode(item.mode) &&
    typeof item.focusMinutes === "number" &&
    Number.isFinite(item.focusMinutes) &&
    typeof item.relaxMinutes === "number" &&
    Number.isFinite(item.relaxMinutes) &&
    typeof item.isFocusCustom === "boolean" &&
    typeof item.isRelaxCustom === "boolean" &&
    typeof item.customFocusInput === "string" &&
    typeof item.customRelaxInput === "string" &&
    typeof item.isConfigured === "boolean" &&
    typeof item.copyFromPrevious === "boolean"
  );
}

function isValidPendingInterruptRecord(
  value: unknown,
): value is PendingInterruptRecord {
  if (!value || typeof value !== "object") {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    isValidSessionMode(record.mode) &&
    record.status === "INCOMPLETE" &&
    typeof record.focusDurationSec === "number" &&
    typeof record.focusElapsedSec === "number" &&
    typeof record.relaxDurationSec === "number" &&
    typeof record.relaxElapsedSec === "number" &&
    typeof record.focusProgressPct === "number" &&
    typeof record.relaxProgressPct === "number" &&
    typeof record.focusStatus === "string" &&
    typeof record.relaxStatus === "string" &&
    typeof record.endedAt === "string" &&
    (record.sessionId === null || typeof record.sessionId === "string")
  );
}

function createBatchId(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID();
  }
  return `batch-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function createPreviewStateFromDraft(draft: SessionDraftItem): TimerState {
  const effectiveFocus = draft.isFocusCustom
    ? parseTimerMinutesValue(draft.customFocusInput, MAX_DURATION_MINUTES) ??
      draft.focusMinutes
    : draft.focusMinutes;
  const effectiveRelax = draft.isRelaxCustom
    ? parseTimerMinutesValue(draft.customRelaxInput, MAX_DURATION_MINUTES) ??
      draft.relaxMinutes
    : draft.relaxMinutes;

  return createInitialTimerState(
    draft.mode,
    Math.round(effectiveFocus * 60),
    Math.round(effectiveRelax * 60),
  );
}

function createInitialDraftList(): SessionDraftItem[] {
  return [createDefaultSessionDraft("BOTH", INITIAL_DRAFT_ID)];
}

export interface UseTimerSessionReturn {
  // Draft queue settings
  draftSessions: SessionDraftItem[];
  expandedSessionId: string | null;
  stepMinutesInput: string;
  stepMinutes: number;
  isStepValid: boolean;
  settingsError: string | null;

  // Runtime & active queue
  runStatus: TimerRunStatus;
  isActiveSession: boolean;
  isGuestMode: boolean;
  timerState: TimerState;
  sessionId: string | null;
  notice: TimerNotice | null;
  activeQueue: ActiveQueueItem[];
  currentQueueIndex: number;
  activeBatchId: string | null;

  // Derived display values
  snapshot: SessionProgressSnapshot;
  remainingSec: number;
  activePhaseDurationSec: number;
  activePhaseElapsedSec: number;
  activePhasePct: number;

  // Draft setting actions
  addSession: (mode: SessionMode) => void;
  removeSession: (id: string) => void;
  selectSessionForEdit: (id: string) => void;
  confirmSessionConfig: (id: string) => void;
  updateSessionMode: (id: string, nextMode: SessionMode) => void;
  selectSessionFocusPreset: (id: string, minutes: number) => void;
  enableSessionFocusCustom: (id: string) => void;
  setSessionCustomFocusInput: (id: string, value: string) => void;
  selectSessionRelaxPreset: (id: string, minutes: number) => void;
  enableSessionRelaxCustom: (id: string) => void;
  setSessionCustomRelaxInput: (id: string, value: string) => void;
  toggleCopyFromPrevious: (id: string, checked: boolean) => void;
  reorderSessions: (fromIndex: number, toIndex: number) => void;
  setStepMinutesInput: (value: string) => void;
  dismissNotice: () => void;

  // Session actions
  startSession: () => void;
  pauseSession: () => void;
  resumeSession: () => void;
  jumpBackward: () => void;
  jumpForward: () => void;
  endSessionEarly: () => void;
}

export function useTimerSession(): UseTimerSessionReturn {
  const [draftSessions, setDraftSessions] = useState<SessionDraftItem[]>(
    createInitialDraftList,
  );
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(
    INITIAL_DRAFT_ID,
  );
  const [stepMinutesInput, setStepMinutesInput] = useState<string>(
    String(DEFAULT_STEP_MINUTES),
  );
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const [runStatus, setRunStatus] = useState<TimerRunStatus>("IDLE");
  const [timerState, setTimerState] = useState<TimerState>(() =>
    createPreviewStateFromDraft(createDefaultSessionDraft("BOTH", INITIAL_DRAFT_ID)),
  );
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [notice, setNotice] = useState<TimerNotice | null>(null);
  const [activeQueue, setActiveQueue] = useState<ActiveQueueItem[]>([]);
  const [currentQueueIndex, setCurrentQueueIndex] = useState<number>(0);
  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);

  const isActiveSession = runStatus === "RUNNING" || runStatus === "PAUSED";

  const parsedStepMinutes = parseTimerMinutesValue(
    stepMinutesInput,
    MAX_STEP_MINUTES,
  );
  const isStepValid = parsedStepMinutes !== null;
  const stepMinutes = parsedStepMinutes ?? DEFAULT_STEP_MINUTES;

  const { isUser } = useAuth();
  const isGuestMode = !isUser;
  const canPersistSessionsRef = useRef<boolean>(isUser);

  useEffect(() => {
    canPersistSessionsRef.current = isUser;
  }, [isUser]);

  const sound = useSound();
  const soundRef = useRef(sound);

  useEffect(() => {
    soundRef.current = sound;
  }, [sound]);

  // Refs to prevent stale closures in intervals, async responses and page exit handlers
  const draftSessionsRef = useRef<SessionDraftItem[]>(draftSessions);
  const draftIdCounterRef = useRef<number>(2);
  const hasHydratedDraftsRef = useRef<boolean>(false);

  const timerStateRef = useRef<TimerState>(timerState);
  const runStatusRef = useRef<TimerRunStatus>(runStatus);
  const sessionIdRef = useRef<string | null>(sessionId);
  const activeQueueRef = useRef<ActiveQueueItem[]>(activeQueue);
  const currentQueueIndexRef = useRef<number>(currentQueueIndex);
  const activeBatchIdRef = useRef<string | null>(activeBatchId);
  const clockRef = useRef<RunningClockAnchor | null>(null);
  const interruptDispatchedRef = useRef<boolean>(false);
  const lastSyncedRef = useRef<{ focusElapsedSec: number; relaxElapsedSec: number }>({
    focusElapsedSec: 0,
    relaxElapsedSec: 0,
  });
  const activeRunTokenRef = useRef<number>(0);
  const finalizedRunTokensRef = useRef<Map<number, FinalizedRunPayload>>(
    new Map(),
  );

  useEffect(() => {
    draftSessionsRef.current = draftSessions;
  }, [draftSessions]);

  useEffect(() => {
    timerStateRef.current = timerState;
  }, [timerState]);

  useEffect(() => {
    runStatusRef.current = runStatus;
  }, [runStatus]);

  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);

  useEffect(() => {
    activeQueueRef.current = activeQueue;
  }, [activeQueue]);

  useEffect(() => {
    currentQueueIndexRef.current = currentQueueIndex;
  }, [currentQueueIndex]);

  useEffect(() => {
    activeBatchIdRef.current = activeBatchId;
  }, [activeBatchId]);

  const nextDraftId = useCallback((existing: readonly SessionDraftItem[]) => {
    const existingIds = new Set(existing.map((item) => item.id));
    let candidate = `draft-${draftIdCounterRef.current++}`;
    while (existingIds.has(candidate)) {
      candidate = `draft-${draftIdCounterRef.current++}`;
    }
    return candidate;
  }, []);

  const syncPreviewToFirstDraft = useCallback(
    (items: readonly SessionDraftItem[]) => {
      const first = items[0];
      if (!first) {
        return;
      }
      if (
        runStatusRef.current === "RUNNING" ||
        runStatusRef.current === "PAUSED"
      ) {
        return;
      }
      if (
        runStatusRef.current === "COMPLETED" ||
        runStatusRef.current === "ENDED_EARLY"
      ) {
        runStatusRef.current = "IDLE";
        setRunStatus("IDLE");
      }
      const nextState = createPreviewStateFromDraft(first);
      timerStateRef.current = nextState;
      setTimerState(nextState);
    },
    [],
  );

  // Restore saved draft queue from localStorage after mount
  useEffect(() => {
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(SESSION_QUEUE_DRAFT_STORAGE_KEY);
    } catch {
      hasHydratedDraftsRef.current = true;
      return;
    }

    if (raw) {
      try {
        const parsed: unknown = JSON.parse(raw);
        if (
          Array.isArray(parsed) &&
          parsed.length >= 1 &&
          parsed.length <= MAX_BATCH_SESSIONS &&
          parsed.every(isValidSessionDraftItem)
        ) {
          const restored = syncCopiedSessions(parsed, MAX_DURATION_MINUTES);
          draftSessionsRef.current = restored;
          setDraftSessions(restored);

          // Advance id sequence past any numeric draft-N IDs
          let maxSeq = 1;
          for (const item of restored) {
            const match = /^draft-(\d+)$/.exec(item.id);
            if (match) {
              maxSeq = Math.max(maxSeq, Number(match[1]));
            }
          }
          draftIdCounterRef.current = maxSeq + 1;

          const firstUnconfigured = restored.find((item) => !item.isConfigured);
          setExpandedSessionId(
            restored.length === 1
              ? restored[0].id
              : firstUnconfigured?.id ?? null,
          );
          syncPreviewToFirstDraft(restored);
        }
      } catch {
        // Ignore corrupted draft payload
      }
    }

    hasHydratedDraftsRef.current = true;
  }, [syncPreviewToFirstDraft]);

  // Persist draft queue changes to localStorage
  useEffect(() => {
    if (!hasHydratedDraftsRef.current) {
      return;
    }
    try {
      window.localStorage.setItem(
        SESSION_QUEUE_DRAFT_STORAGE_KEY,
        JSON.stringify(draftSessions),
      );
    } catch {
      // Ignore storage quota / privacy errors
    }
  }, [draftSessions]);

  const patchSession = useCallback(
    async (
      id: string,
      payload: {
        focusElapsedSec: number;
        relaxElapsedSec: number;
        status: "IN_PROGRESS" | "COMPLETED" | "INCOMPLETE";
        endedAt?: string;
      },
    ) => {
      if (!canPersistSessionsRef.current) {
        return;
      }
      try {
        if (payload.status === "IN_PROGRESS") {
          lastSyncedRef.current = {
            focusElapsedSec: payload.focusElapsedSec,
            relaxElapsedSec: payload.relaxElapsedSec,
          };
        }
        await fetch(`/api/sessions/${id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } catch {
        // Non-blocking sync failure; periodic heartbeat or interrupt fallback will retry
      }
    },
    [],
  );

  const startQueueItem = useCallback(
    (index: number, queue: ActiveQueueItem[], batchId: string | null) => {
      const target = queue[index];
      if (!target) {
        return;
      }

      const initialState = createInitialTimerState(
        target.mode,
        target.focusDurationSec,
        target.relaxDurationSec,
      );
      if (initialState.activePhase === null) {
        return;
      }

      const updatedQueue = queue.map((item, i) =>
        i === index ? { ...item, status: "RUNNING" as const } : item,
      );

      activeRunTokenRef.current += 1;
      const runToken = activeRunTokenRef.current;

      interruptDispatchedRef.current = false;
      activeQueueRef.current = updatedQueue;
      currentQueueIndexRef.current = index;
      activeBatchIdRef.current = batchId;
      setActiveQueue(updatedQueue);
      setCurrentQueueIndex(index);
      setActiveBatchId(batchId);

      sessionIdRef.current = null;
      setSessionId(null);

      clockRef.current = {
        phase: initialState.activePhase,
        baseElapsedSec: 0,
        anchorMs: Date.now(),
      };
      lastSyncedRef.current = { focusElapsedSec: 0, relaxElapsedSec: 0 };

      timerStateRef.current = initialState;
      runStatusRef.current = "RUNNING";
      setTimerState(initialState);
      setRunStatus("RUNNING");

      soundRef.current.playSessionStart(target.mode);

      if (!canPersistSessionsRef.current) {
        return;
      }

      const startedAt = new Date().toISOString();
      const postBody: Record<string, unknown> = {
        mode: target.mode,
        focusDurationSec: initialState.focusDurationSec,
        relaxDurationSec: initialState.relaxDurationSec,
        startedAt,
      };
      if (batchId && updatedQueue.length > 1) {
        postBody.batchId = batchId;
        postBody.batchOrder = index + 1;
        postBody.batchSize = updatedQueue.length;
      }

      void (async () => {
        try {
          const res = await fetch("/api/sessions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(postBody),
          });

          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }

          const data = (await res.json()) as { session?: { id?: string } };
          const createdId = data.session?.id;
          if (!createdId) {
            return;
          }

          const finalized = finalizedRunTokensRef.current.get(runToken);
          if (finalized) {
            finalizedRunTokensRef.current.delete(runToken);
            await patchSession(createdId, finalized);
            return;
          }

          if (activeRunTokenRef.current !== runToken) {
            return;
          }

          sessionIdRef.current = createdId;
          setSessionId(createdId);

          const currentStatus = runStatusRef.current;
          const latestState =
            currentStatus === "RUNNING"
              ? computeStateAtTime(
                  timerStateRef.current,
                  clockRef.current,
                  Date.now(),
                ).state
              : timerStateRef.current;

          if (
            latestState.focusElapsedSec > 0 ||
            latestState.relaxElapsedSec > 0
          ) {
            await patchSession(createdId, {
              focusElapsedSec: latestState.focusElapsedSec,
              relaxElapsedSec: latestState.relaxElapsedSec,
              status: "IN_PROGRESS",
            });
          }
        } catch {
          if (activeRunTokenRef.current === runToken) {
            setNotice({
              type: "warning",
              title: "Không thể đồng bộ phiên lên máy chủ",
              message:
                "Bộ đếm vẫn tiếp tục chạy cục bộ. Vui lòng kiểm tra kết nối cơ sở dữ liệu nếu cần lưu lịch sử.",
            });
          }
        }
      })();
    },
    [patchSession],
  );

  const finalizeCompleted = useCallback(
    (finalState: TimerState) => {
      const completedRunToken = activeRunTokenRef.current;
      const queue = activeQueueRef.current;
      const currentIndex = currentQueueIndexRef.current;
      const batchId = activeBatchIdRef.current;

      const snapshot = evaluateSessionProgress({
        mode: finalState.mode,
        focusDurationSec: finalState.focusDurationSec,
        focusElapsedSec: finalState.focusElapsedSec,
        relaxDurationSec: finalState.relaxDurationSec,
        relaxElapsedSec: finalState.relaxElapsedSec,
        finalizeAs: "COMPLETED",
      });

      const endedAt = new Date().toISOString();
      const patchPayload: FinalizedRunPayload = {
        focusElapsedSec: snapshot.focusElapsedSec,
        relaxElapsedSec: snapshot.relaxElapsedSec,
        status: "COMPLETED",
        endedAt,
      };

      const activeId = sessionIdRef.current;
      sessionIdRef.current = null;
      setSessionId(null);

      if (activeId) {
        void patchSession(activeId, patchPayload);
      } else if (canPersistSessionsRef.current) {
        finalizedRunTokensRef.current.set(completedRunToken, patchPayload);
      }

      const nextQueue = queue.map((item, i) =>
        i === currentIndex ? { ...item, status: "COMPLETED" as const } : item,
      );
      activeQueueRef.current = nextQueue;
      setActiveQueue(nextQueue);

      if (currentIndex + 1 < nextQueue.length) {
        const total = nextQueue.length;
        setNotice({
          type: "info",
          title: `Hoàn thành Phiên ${currentIndex + 1}/${total}`,
          message: `Tự động chuyển sang Phiên ${currentIndex + 2}/${total}...`,
        });
        startQueueItem(currentIndex + 1, nextQueue, batchId);
        return;
      }

      clockRef.current = null;
      timerStateRef.current = finalState;
      runStatusRef.current = "COMPLETED";
      setTimerState(finalState);
      setRunStatus("COMPLETED");
      soundRef.current.playSessionEnd(finalState.mode, "completed");

      const isBatch = nextQueue.length > 1;
      setNotice({
        type: "success",
        title: isBatch
          ? `Chúc mừng! Bạn đã hoàn thành toàn bộ ${nextQueue.length}/${nextQueue.length} phiên`
          : "Chúc mừng! Bạn đã hoàn thành phiên",
        message: buildProgressSummary({
          mode: finalState.mode,
          focusStatus: snapshot.focusStatus,
          focusProgressPct: snapshot.focusProgressPct,
          relaxStatus: snapshot.relaxStatus,
          relaxProgressPct: snapshot.relaxProgressPct,
        }),
      });
    },
    [patchSession, startQueueItem],
  );

  // Draft mutation helper that updates state + ref + preview cleanly
  const commitDrafts = useCallback(
    (
      updater: (prev: SessionDraftItem[]) => SessionDraftItem[],
      options?: { syncPreview?: boolean },
    ) => {
      const next = updater(draftSessionsRef.current);
      draftSessionsRef.current = next;
      setDraftSessions(next);
      if (options?.syncPreview !== false) {
        syncPreviewToFirstDraft(next);
      }
      return next;
    },
    [syncPreviewToFirstDraft],
  );

  const addSession = useCallback(
    (mode: SessionMode) => {
      if (
        runStatusRef.current === "RUNNING" ||
        runStatusRef.current === "PAUSED"
      ) {
        return;
      }

      const prev = draftSessionsRef.current;
      if (prev.length >= MAX_BATCH_SESSIONS) {
        setSettingsError(
          `Chỉ có thể thiết lập tối đa ${MAX_BATCH_SESSIONS} phiên mỗi đợt`,
        );
        return;
      }

      const createdId = nextDraftId(prev);
      const createdItem = createDefaultSessionDraft(mode, createdId);
      setSettingsError(null);
      commitDrafts((list) => [...list, createdItem]);
      setExpandedSessionId((currentExpanded) => currentExpanded ?? createdId);
    },
    [commitDrafts, nextDraftId],
  );

  const removeSession = useCallback(
    (id: string) => {
      if (
        runStatusRef.current === "RUNNING" ||
        runStatusRef.current === "PAUSED"
      ) {
        return;
      }

      const prev = draftSessionsRef.current;
      if (prev.length <= 1) {
        return;
      }

      const removedIndex = prev.findIndex((item) => item.id === id);
      if (removedIndex === -1) {
        return;
      }

      setSettingsError(null);
      const next = commitDrafts((list) =>
        syncCopiedSessions(
          list.filter((item) => item.id !== id),
          MAX_DURATION_MINUTES,
        ),
      );

      setExpandedSessionId((currentExpanded) => {
        if (currentExpanded !== id) {
          return currentExpanded;
        }
        const fallback = next[Math.min(removedIndex, next.length - 1)];
        return fallback ? fallback.id : null;
      });
    },
    [commitDrafts],
  );

  const selectSessionForEdit = useCallback((id: string) => {
    if (
      runStatusRef.current === "RUNNING" ||
      runStatusRef.current === "PAUSED"
    ) {
      return;
    }
    setSettingsError(null);
    setExpandedSessionId((current) => (current === id ? null : id));
  }, []);

  const confirmSessionConfig = useCallback(
    (id: string) => {
      if (
        runStatusRef.current === "RUNNING" ||
        runStatusRef.current === "PAUSED"
      ) {
        return;
      }

      const currentList = draftSessionsRef.current;
      const targetIndex = currentList.findIndex((item) => item.id === id);
      if (targetIndex === -1) {
        return;
      }

      const validation = validateSingleSessionDraft(
        currentList[targetIndex],
        MAX_DURATION_MINUTES,
      );
      if (!validation.ok) {
        setSettingsError(validation.error);
        setExpandedSessionId(id);
        return;
      }

      setSettingsError(null);
      const next = commitDrafts((list) =>
        syncCopiedSessions(
          list.map((item) =>
            item.id === id
              ? {
                  ...item,
                  focusMinutes:
                    item.mode === "RELAX_ONLY"
                      ? item.focusMinutes
                      : validation.focusMinutes,
                  relaxMinutes:
                    item.mode === "FOCUS_ONLY"
                      ? item.relaxMinutes
                      : validation.relaxMinutes,
                  isConfigured: true,
                }
              : item,
          ),
          MAX_DURATION_MINUTES,
        ),
      );

      if (next.length === 1) {
        setExpandedSessionId(next[0].id);
        return;
      }

      const afterIndex = next.findIndex(
        (item, idx) => idx > targetIndex && !item.isConfigured,
      );
      if (afterIndex !== -1) {
        setExpandedSessionId(next[afterIndex].id);
        return;
      }

      const beforeIndex = next.findIndex(
        (item, idx) => idx < targetIndex && !item.isConfigured,
      );
      if (beforeIndex !== -1) {
        setExpandedSessionId(next[beforeIndex].id);
        return;
      }

      setExpandedSessionId(null);
    },
    [commitDrafts],
  );

  const updateSessionMode = useCallback(
    (id: string, nextMode: SessionMode) => {
      if (
        runStatusRef.current === "RUNNING" ||
        runStatusRef.current === "PAUSED"
      ) {
        return;
      }
      setSettingsError(null);
      commitDrafts((list) =>
        syncCopiedSessions(
          list.map((item) =>
            item.id === id
              ? {
                  ...item,
                  mode: nextMode,
                  copyFromPrevious: false,
                  isConfigured: false,
                }
              : item,
          ),
          MAX_DURATION_MINUTES,
        ),
      );
    },
    [commitDrafts],
  );

  const selectSessionFocusPreset = useCallback(
    (id: string, minutes: number) => {
      if (
        runStatusRef.current === "RUNNING" ||
        runStatusRef.current === "PAUSED"
      ) {
        return;
      }
      setSettingsError(null);
      commitDrafts((list) =>
        syncCopiedSessions(
          list.map((item) =>
            item.id === id
              ? {
                  ...item,
                  isFocusCustom: false,
                  focusMinutes: minutes,
                  customFocusInput: String(minutes),
                  copyFromPrevious: false,
                }
              : item,
          ),
          MAX_DURATION_MINUTES,
        ),
      );
    },
    [commitDrafts],
  );

  const enableSessionFocusCustom = useCallback(
    (id: string) => {
      if (
        runStatusRef.current === "RUNNING" ||
        runStatusRef.current === "PAUSED"
      ) {
        return;
      }
      setSettingsError(null);
      commitDrafts(
        (list) =>
          list.map((item) =>
            item.id === id
              ? {
                  ...item,
                  isFocusCustom: true,
                  customFocusInput:
                    item.customFocusInput.trim() === ""
                      ? String(item.focusMinutes)
                      : item.customFocusInput,
                  copyFromPrevious: false,
                }
              : item,
          ),
        { syncPreview: false },
      );
    },
    [commitDrafts],
  );

  const setSessionCustomFocusInput = useCallback(
    (id: string, value: string) => {
      if (
        runStatusRef.current === "RUNNING" ||
        runStatusRef.current === "PAUSED"
      ) {
        return;
      }
      setSettingsError(null);
      const parsed = parseTimerMinutesValue(value, MAX_DURATION_MINUTES);
      commitDrafts(
        (list) => {
          const updated = list.map((item) =>
            item.id === id
              ? {
                  ...item,
                  customFocusInput: value,
                  focusMinutes: parsed ?? item.focusMinutes,
                  copyFromPrevious: false,
                }
              : item,
          );
          return parsed !== null
            ? syncCopiedSessions(updated, MAX_DURATION_MINUTES)
            : updated;
        },
        { syncPreview: parsed !== null },
      );
    },
    [commitDrafts],
  );

  const selectSessionRelaxPreset = useCallback(
    (id: string, minutes: number) => {
      if (
        runStatusRef.current === "RUNNING" ||
        runStatusRef.current === "PAUSED"
      ) {
        return;
      }
      setSettingsError(null);
      commitDrafts((list) =>
        syncCopiedSessions(
          list.map((item) =>
            item.id === id
              ? {
                  ...item,
                  isRelaxCustom: false,
                  relaxMinutes: minutes,
                  customRelaxInput: String(minutes),
                  copyFromPrevious: false,
                }
              : item,
          ),
          MAX_DURATION_MINUTES,
        ),
      );
    },
    [commitDrafts],
  );

  const enableSessionRelaxCustom = useCallback(
    (id: string) => {
      if (
        runStatusRef.current === "RUNNING" ||
        runStatusRef.current === "PAUSED"
      ) {
        return;
      }
      setSettingsError(null);
      commitDrafts(
        (list) =>
          list.map((item) =>
            item.id === id
              ? {
                  ...item,
                  isRelaxCustom: true,
                  customRelaxInput:
                    item.customRelaxInput.trim() === ""
                      ? String(item.relaxMinutes)
                      : item.customRelaxInput,
                  copyFromPrevious: false,
                }
              : item,
          ),
        { syncPreview: false },
      );
    },
    [commitDrafts],
  );

  const setSessionCustomRelaxInput = useCallback(
    (id: string, value: string) => {
      if (
        runStatusRef.current === "RUNNING" ||
        runStatusRef.current === "PAUSED"
      ) {
        return;
      }
      setSettingsError(null);
      const parsed = parseTimerMinutesValue(value, MAX_DURATION_MINUTES);
      commitDrafts(
        (list) => {
          const updated = list.map((item) =>
            item.id === id
              ? {
                  ...item,
                  customRelaxInput: value,
                  relaxMinutes: parsed ?? item.relaxMinutes,
                  copyFromPrevious: false,
                }
              : item,
          );
          return parsed !== null
            ? syncCopiedSessions(updated, MAX_DURATION_MINUTES)
            : updated;
        },
        { syncPreview: parsed !== null },
      );
    },
    [commitDrafts],
  );

  const toggleCopyFromPrevious = useCallback(
    (id: string, checked: boolean) => {
      if (
        runStatusRef.current === "RUNNING" ||
        runStatusRef.current === "PAUSED"
      ) {
        return;
      }
      setSettingsError(null);
      commitDrafts((list) => {
        const index = list.findIndex((item) => item.id === id);
        if (index === -1) {
          return list;
        }
        return applyCopyFromPrevious(list, index, checked, MAX_DURATION_MINUTES);
      });
    },
    [commitDrafts],
  );

  const reorderSessions = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (
        runStatusRef.current === "RUNNING" ||
        runStatusRef.current === "PAUSED"
      ) {
        return;
      }
      setSettingsError(null);
      commitDrafts((list) =>
        reorderSessionDrafts(list, fromIndex, toIndex, MAX_DURATION_MINUTES),
      );
    },
    [commitDrafts],
  );

  const dismissNotice = useCallback(() => {
    setNotice(null);
  }, []);

  // Recover any pending interrupt record on initial mount
  useEffect(() => {
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(PENDING_INTERRUPT_STORAGE_KEY);
      if (raw !== null) {
        window.localStorage.removeItem(PENDING_INTERRUPT_STORAGE_KEY);
      }
    } catch {
      return;
    }

    if (!raw) {
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return;
    }

    if (!isValidPendingInterruptRecord(parsed)) {
      return;
    }

    const batchSuffix =
      typeof parsed.batchSize === "number" &&
      parsed.batchSize > 1 &&
      typeof parsed.batchOrder === "number"
        ? ` · Phiên ${parsed.batchOrder}/${parsed.batchSize}`
        : "";

    setNotice({
      type: "warning",
      title: `Phiên trước đã được ghi nhận (Chưa hoàn thành${batchSuffix})`,
      message: `${buildProgressSummary(parsed)}. Bạn đã sẵn sàng cho phiên mới.`,
    });

    if (parsed.sessionId && canPersistSessionsRef.current) {
      void fetch(`/api/sessions/${parsed.sessionId}/interrupt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          focusElapsedSec: parsed.focusElapsedSec,
          relaxElapsedSec: parsed.relaxElapsedSec,
          endedAt: parsed.endedAt,
        }),
      }).catch(() => {
        // Best-effort recovery; swallow network error
      });
    }
  }, []);

  // Anti-drift countdown tick
  useEffect(() => {
    if (runStatus !== "RUNNING") {
      return;
    }

    const intervalId = window.setInterval(() => {
      const result = computeStateAtTime(
        timerStateRef.current,
        clockRef.current,
        Date.now(),
      );

      clockRef.current = result.nextAnchor;

      if (result.isFinished) {
        finalizeCompleted(result.state);
        return;
      }

      if (!isSameTimerState(timerStateRef.current, result.state)) {
        timerStateRef.current = result.state;
        setTimerState(result.state);
      }

      if (result.phaseTransitioned && !result.isFinished) {
        soundRef.current.playPhaseTransition();
      }

      if (result.phaseTransitioned && sessionIdRef.current) {
        void patchSession(sessionIdRef.current, {
          focusElapsedSec: result.state.focusElapsedSec,
          relaxElapsedSec: result.state.relaxElapsedSec,
          status: "IN_PROGRESS",
        });
      }
    }, TICK_INTERVAL_MS);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [finalizeCompleted, patchSession, runStatus]);

  // Periodic heartbeat sync to backend
  useEffect(() => {
    if (runStatus !== "RUNNING") {
      return;
    }

    const heartbeatId = window.setInterval(() => {
      const activeId = sessionIdRef.current;
      if (!activeId) {
        return;
      }

      const result = computeStateAtTime(
        timerStateRef.current,
        clockRef.current,
        Date.now(),
      );
      const { focusElapsedSec, relaxElapsedSec } = result.state;

      if (
        focusElapsedSec !== lastSyncedRef.current.focusElapsedSec ||
        relaxElapsedSec !== lastSyncedRef.current.relaxElapsedSec
      ) {
        void patchSession(activeId, {
          focusElapsedSec,
          relaxElapsedSec,
          status: "IN_PROGRESS",
        });
      }
    }, HEARTBEAT_INTERVAL_MS);

    return () => {
      window.clearInterval(heartbeatId);
    };
  }, [patchSession, runStatus]);

  // Reload / tab close interrupt handler (pagehide + beforeunload)
  useEffect(() => {
    const handlePageExit = () => {
      if (interruptDispatchedRef.current) {
        return;
      }
      if (
        runStatusRef.current !== "RUNNING" &&
        runStatusRef.current !== "PAUSED"
      ) {
        return;
      }

      interruptDispatchedRef.current = true;

      const liveState =
        runStatusRef.current === "RUNNING"
          ? computeStateAtTime(
              timerStateRef.current,
              clockRef.current,
              Date.now(),
            ).state
          : timerStateRef.current;

      const snapshot = evaluateSessionProgress({
        mode: liveState.mode,
        focusDurationSec: liveState.focusDurationSec,
        focusElapsedSec: liveState.focusElapsedSec,
        relaxDurationSec: liveState.relaxDurationSec,
        relaxElapsedSec: liveState.relaxElapsedSec,
        finalizeAs: "INCOMPLETE",
      });

      const queue = activeQueueRef.current;
      const isBatch = queue.length > 1;
      const batchOrder = isBatch ? currentQueueIndexRef.current + 1 : null;
      const batchSize = isBatch ? queue.length : null;

      const endedAt = new Date().toISOString();
      const payload = {
        status: snapshot.status,
        mode: liveState.mode,
        focusDurationSec: snapshot.focusDurationSec,
        focusElapsedSec: snapshot.focusElapsedSec,
        focusStatus: snapshot.focusStatus,
        focusProgressPct: snapshot.focusProgressPct,
        relaxDurationSec: snapshot.relaxDurationSec,
        relaxElapsedSec: snapshot.relaxElapsedSec,
        relaxStatus: snapshot.relaxStatus,
        relaxProgressPct: snapshot.relaxProgressPct,
        endedAt,
      };

      const activeId = sessionIdRef.current;
      let beaconSent = false;

      if (activeId && canPersistSessionsRef.current) {
        const url = `/api/sessions/${activeId}/interrupt`;
        const serialized = JSON.stringify(payload);
        if (
          typeof navigator !== "undefined" &&
          typeof navigator.sendBeacon === "function"
        ) {
          beaconSent = navigator.sendBeacon(url, serialized);
        } else {
          try {
            void fetch(url, {
              method: "POST",
              body: serialized,
              headers: { "Content-Type": "application/json" },
              keepalive: true,
            });
          } catch {
            beaconSent = false;
          }
        }
      }

      const backupRecord: PendingInterruptRecord = {
        sessionId: activeId,
        mode: payload.mode,
        focusDurationSec: payload.focusDurationSec,
        focusElapsedSec: payload.focusElapsedSec,
        relaxDurationSec: payload.relaxDurationSec,
        relaxElapsedSec: payload.relaxElapsedSec,
        status: "INCOMPLETE",
        focusStatus: payload.focusStatus,
        focusProgressPct: payload.focusProgressPct,
        relaxStatus: payload.relaxStatus,
        relaxProgressPct: payload.relaxProgressPct,
        endedAt: payload.endedAt,
        beaconSent,
        batchOrder,
        batchSize,
      };

      try {
        window.localStorage.setItem(
          PENDING_INTERRUPT_STORAGE_KEY,
          JSON.stringify(backupRecord),
        );
      } catch {
        // Ignore storage quota/availability errors
      }
    };

    window.addEventListener("pagehide", handlePageExit);
    window.addEventListener("beforeunload", handlePageExit);

    return () => {
      window.removeEventListener("pagehide", handlePageExit);
      window.removeEventListener("beforeunload", handlePageExit);
    };
  }, []);

  const startSession = useCallback(() => {
    const currentDrafts = draftSessionsRef.current;
    const validation = validateSessionDrafts(
      currentDrafts,
      MAX_DURATION_MINUTES,
    );
    if (!validation.ok) {
      setSettingsError(validation.error);
      const invalidItem = currentDrafts[validation.itemIndex];
      if (invalidItem) {
        setExpandedSessionId(invalidItem.id);
      }
      return;
    }

    const queue: ActiveQueueItem[] = validation.configs.map((config) => ({
      ...config,
      status: "PENDING",
    }));

    const batchId = queue.length > 1 ? createBatchId() : null;
    setSettingsError(null);
    setNotice(null);
    startQueueItem(0, queue, batchId);
  }, [startQueueItem]);

  const pauseSession = useCallback(() => {
    if (runStatusRef.current !== "RUNNING") {
      return;
    }

    const result = computeStateAtTime(
      timerStateRef.current,
      clockRef.current,
      Date.now(),
    );

    if (result.isFinished) {
      finalizeCompleted(result.state);
      return;
    }

    clockRef.current = null;
    timerStateRef.current = result.state;
    runStatusRef.current = "PAUSED";
    setTimerState(result.state);
    setRunStatus("PAUSED");

    if (sessionIdRef.current) {
      void patchSession(sessionIdRef.current, {
        focusElapsedSec: result.state.focusElapsedSec,
        relaxElapsedSec: result.state.relaxElapsedSec,
        status: "IN_PROGRESS",
      });
    }
  }, [finalizeCompleted, patchSession]);

  const resumeSession = useCallback(() => {
    if (runStatusRef.current !== "PAUSED") {
      return;
    }
    const current = timerStateRef.current;
    if (current.activePhase === null) {
      return;
    }

    clockRef.current = {
      phase: current.activePhase,
      baseElapsedSec:
        current.activePhase === "FOCUS"
          ? current.focusElapsedSec
          : current.relaxElapsedSec,
      anchorMs: Date.now(),
    };
    runStatusRef.current = "RUNNING";
    setRunStatus("RUNNING");
  }, []);

  const performJump = useCallback(
    (direction: "forward" | "backward") => {
      if (
        runStatusRef.current !== "RUNNING" &&
        runStatusRef.current !== "PAUSED"
      ) {
        return;
      }

      const activeStep = parseTimerMinutesValue(
        stepMinutesInput,
        MAX_STEP_MINUTES,
      );
      if (activeStep === null) {
        return;
      }

      const nowMs = Date.now();
      const baseState =
        runStatusRef.current === "RUNNING"
          ? computeStateAtTime(timerStateRef.current, clockRef.current, nowMs)
              .state
          : timerStateRef.current;

      const jumped = jumpTimer(baseState, direction, activeStep);

      if (jumped.isFinished) {
        finalizeCompleted(jumped.state);
        return;
      }

      timerStateRef.current = jumped.state;
      setTimerState(jumped.state);

      if (
        baseState.activePhase === "FOCUS" &&
        jumped.state.activePhase === "RELAX"
      ) {
        soundRef.current.playPhaseTransition();
      }

      if (
        runStatusRef.current === "RUNNING" &&
        jumped.state.activePhase !== null
      ) {
        clockRef.current = {
          phase: jumped.state.activePhase,
          baseElapsedSec:
            jumped.state.activePhase === "FOCUS"
              ? jumped.state.focusElapsedSec
              : jumped.state.relaxElapsedSec,
          anchorMs: nowMs,
        };
      }

      if (sessionIdRef.current) {
        void patchSession(sessionIdRef.current, {
          focusElapsedSec: jumped.state.focusElapsedSec,
          relaxElapsedSec: jumped.state.relaxElapsedSec,
          status: "IN_PROGRESS",
        });
      }
    },
    [finalizeCompleted, patchSession, stepMinutesInput],
  );

  const jumpBackward = useCallback(() => {
    performJump("backward");
  }, [performJump]);

  const jumpForward = useCallback(() => {
    performJump("forward");
  }, [performJump]);

  const endSessionEarly = useCallback(() => {
    if (
      runStatusRef.current !== "RUNNING" &&
      runStatusRef.current !== "PAUSED"
    ) {
      return;
    }

    const endingRunToken = activeRunTokenRef.current;
    const liveState =
      runStatusRef.current === "RUNNING"
        ? computeStateAtTime(timerStateRef.current, clockRef.current, Date.now())
            .state
        : timerStateRef.current;

    clockRef.current = null;
    timerStateRef.current = liveState;
    runStatusRef.current = "ENDED_EARLY";
    setTimerState(liveState);
    setRunStatus("ENDED_EARLY");
    soundRef.current.playSessionEnd(liveState.mode, "early");

    const snap = evaluateSessionProgress({
      mode: liveState.mode,
      focusDurationSec: liveState.focusDurationSec,
      focusElapsedSec: liveState.focusElapsedSec,
      relaxDurationSec: liveState.relaxDurationSec,
      relaxElapsedSec: liveState.relaxElapsedSec,
      finalizeAs: "INCOMPLETE",
    });

    const queue = activeQueueRef.current;
    const currentIndex = currentQueueIndexRef.current;
    const nextQueue = queue.map((item, i) =>
      i === currentIndex ? { ...item, status: "INCOMPLETE" as const } : item,
    );
    activeQueueRef.current = nextQueue;
    setActiveQueue(nextQueue);

    const patchPayload: FinalizedRunPayload = {
      focusElapsedSec: snap.focusElapsedSec,
      relaxElapsedSec: snap.relaxElapsedSec,
      status: "INCOMPLETE",
      endedAt: new Date().toISOString(),
    };

    const activeId = sessionIdRef.current;
    sessionIdRef.current = null;
    setSessionId(null);

    if (activeId) {
      void patchSession(activeId, patchPayload);
    } else if (canPersistSessionsRef.current) {
      finalizedRunTokensRef.current.set(endingRunToken, patchPayload);
    }

    const isBatch = nextQueue.length > 1;
    setNotice({
      type: "info",
      title: isBatch
        ? `Đã kết thúc phiên sớm (Phiên ${currentIndex + 1}/${nextQueue.length})`
        : "Đã kết thúc phiên sớm",
      message: buildProgressSummary({
        mode: liveState.mode,
        focusStatus: snap.focusStatus,
        focusProgressPct: snap.focusProgressPct,
        relaxStatus: snap.relaxStatus,
        relaxProgressPct: snap.relaxProgressPct,
      }),
    });
  }, [patchSession]);

  // Derived display values
  const snapshot = useMemo(
    () =>
      evaluateSessionProgress({
        mode: timerState.mode,
        focusDurationSec: timerState.focusDurationSec,
        focusElapsedSec: timerState.focusElapsedSec,
        relaxDurationSec: timerState.relaxDurationSec,
        relaxElapsedSec: timerState.relaxElapsedSec,
        finalizeAs:
          runStatus === "COMPLETED"
            ? "COMPLETED"
            : runStatus === "ENDED_EARLY"
              ? "INCOMPLETE"
              : undefined,
      }),
    [runStatus, timerState],
  );

  let activePhaseDurationSec = 0;
  let activePhaseElapsedSec = 0;

  if (timerState.activePhase === "FOCUS") {
    activePhaseDurationSec = timerState.focusDurationSec;
    activePhaseElapsedSec = timerState.focusElapsedSec;
  } else if (timerState.activePhase === "RELAX") {
    activePhaseDurationSec = timerState.relaxDurationSec;
    activePhaseElapsedSec = timerState.relaxElapsedSec;
  } else if (timerState.mode === "RELAX_ONLY") {
    activePhaseDurationSec = timerState.relaxDurationSec;
    activePhaseElapsedSec = timerState.relaxElapsedSec;
  } else if (timerState.mode === "BOTH" && timerState.relaxDurationSec > 0) {
    activePhaseDurationSec = timerState.relaxDurationSec;
    activePhaseElapsedSec = timerState.relaxElapsedSec;
  } else {
    activePhaseDurationSec = timerState.focusDurationSec;
    activePhaseElapsedSec = timerState.focusElapsedSec;
  }

  const remainingSec =
    timerState.activePhase === null
      ? 0
      : Math.max(0, activePhaseDurationSec - activePhaseElapsedSec);

  const activePhasePct =
    timerState.activePhase === null && runStatus === "COMPLETED"
      ? 100
      : calculateProgressPct(activePhaseElapsedSec, activePhaseDurationSec);

  return {
    draftSessions,
    expandedSessionId,
    stepMinutesInput,
    stepMinutes,
    isStepValid,
    settingsError,
    runStatus,
    isActiveSession,
    isGuestMode,
    timerState,
    sessionId,
    notice,
    activeQueue,
    currentQueueIndex,
    activeBatchId,
    snapshot,
    remainingSec,
    activePhaseDurationSec,
    activePhaseElapsedSec,
    activePhasePct,
    addSession,
    removeSession,
    selectSessionForEdit,
    confirmSessionConfig,
    updateSessionMode,
    selectSessionFocusPreset,
    enableSessionFocusCustom,
    setSessionCustomFocusInput,
    selectSessionRelaxPreset,
    enableSessionRelaxCustom,
    setSessionCustomRelaxInput,
    toggleCopyFromPrevious,
    reorderSessions,
    setStepMinutesInput,
    dismissNotice,
    startSession,
    pauseSession,
    resumeSession,
    jumpBackward,
    jumpForward,
    endSessionEarly,
  };
}
