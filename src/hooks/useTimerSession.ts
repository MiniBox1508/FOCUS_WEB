"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSound } from "@/hooks/useSound";
import {
  DEFAULT_STEP_MINUTES,
  MAX_DURATION_SEC,
  calculateProgressPct,
  createInitialTimerState,
  evaluateSessionProgress,
  jumpTimer,
  type PhaseStatus,
  type SessionMode,
  type SessionProgressSnapshot,
  type TimerState,
} from "@/lib/timer";

export const PENDING_INTERRUPT_STORAGE_KEY = "focus_app_pending_interrupt_v1";
export const HEARTBEAT_INTERVAL_MS = 15_000;
export const TICK_INTERVAL_MS = 250;
export const MAX_DURATION_MINUTES = MAX_DURATION_SEC / 60;
const MAX_STEP_MINUTES = 180;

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

function parseMinutesValue(raw: string, max: number): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return null;
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 1 || num > max) {
    return null;
  }
  return num;
}

function isValidPendingInterruptRecord(
  value: unknown,
): value is PendingInterruptRecord {
  if (!value || typeof value !== "object") {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    (record.mode === "FOCUS_ONLY" ||
      record.mode === "RELAX_ONLY" ||
      record.mode === "BOTH") &&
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

const DEFAULT_FOCUS_MINUTES = 25;
const DEFAULT_RELAX_MINUTES = 5;

export interface UseTimerSessionReturn {
  // Settings
  mode: SessionMode;
  focusMinutes: number;
  relaxMinutes: number;
  isFocusCustom: boolean;
  isRelaxCustom: boolean;
  customFocusInput: string;
  customRelaxInput: string;
  stepMinutesInput: string;
  stepMinutes: number;
  isStepValid: boolean;
  settingsError: string | null;

  // Runtime
  runStatus: TimerRunStatus;
  isActiveSession: boolean;
  timerState: TimerState;
  sessionId: string | null;
  notice: TimerNotice | null;

  // Derived display values
  snapshot: SessionProgressSnapshot;
  remainingSec: number;
  activePhaseDurationSec: number;
  activePhaseElapsedSec: number;
  activePhasePct: number;

  // Setting actions
  setMode: (nextMode: SessionMode) => void;
  selectFocusPreset: (minutes: number) => void;
  enableFocusCustom: () => void;
  setCustomFocusInput: (value: string) => void;
  selectRelaxPreset: (minutes: number) => void;
  enableRelaxCustom: () => void;
  setCustomRelaxInput: (value: string) => void;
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
  const [mode, setModeState] = useState<SessionMode>("BOTH");
  const [focusMinutes, setFocusMinutes] = useState<number>(DEFAULT_FOCUS_MINUTES);
  const [relaxMinutes, setRelaxMinutes] = useState<number>(DEFAULT_RELAX_MINUTES);
  const [isFocusCustom, setIsFocusCustom] = useState<boolean>(false);
  const [isRelaxCustom, setIsRelaxCustom] = useState<boolean>(false);
  const [customFocusInput, setCustomFocusInputState] = useState<string>(
    String(DEFAULT_FOCUS_MINUTES),
  );
  const [customRelaxInput, setCustomRelaxInputState] = useState<string>(
    String(DEFAULT_RELAX_MINUTES),
  );
  const [stepMinutesInput, setStepMinutesInput] = useState<string>(
    String(DEFAULT_STEP_MINUTES),
  );
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const [runStatus, setRunStatus] = useState<TimerRunStatus>("IDLE");
  const [timerState, setTimerState] = useState<TimerState>(() =>
    createInitialTimerState(
      "BOTH",
      DEFAULT_FOCUS_MINUTES * 60,
      DEFAULT_RELAX_MINUTES * 60,
    ),
  );
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [notice, setNotice] = useState<TimerNotice | null>(null);

  const isActiveSession = runStatus === "RUNNING" || runStatus === "PAUSED";

  const parsedStepMinutes = parseMinutesValue(stepMinutesInput, MAX_STEP_MINUTES);
  const isStepValid = parsedStepMinutes !== null;
  const stepMinutes = parsedStepMinutes ?? DEFAULT_STEP_MINUTES;

  const sound = useSound();
  const soundRef = useRef(sound);

  useEffect(() => {
    soundRef.current = sound;
  }, [sound]);

  // Refs to prevent stale closures in intervals and page exit handlers
  const timerStateRef = useRef<TimerState>(timerState);
  const runStatusRef = useRef<TimerRunStatus>(runStatus);
  const sessionIdRef = useRef<string | null>(sessionId);
  const clockRef = useRef<RunningClockAnchor | null>(null);
  const interruptDispatchedRef = useRef<boolean>(false);
  const lastSyncedRef = useRef<{ focusElapsedSec: number; relaxElapsedSec: number }>({
    focusElapsedSec: 0,
    relaxElapsedSec: 0,
  });
  const sessionVersionRef = useRef<number>(0);

  useEffect(() => {
    timerStateRef.current = timerState;
  }, [timerState]);

  useEffect(() => {
    runStatusRef.current = runStatus;
  }, [runStatus]);

  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);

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
      try {
        lastSyncedRef.current = {
          focusElapsedSec: payload.focusElapsedSec,
          relaxElapsedSec: payload.relaxElapsedSec,
        };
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

  const finalizeCompleted = useCallback(
    (finalState: TimerState) => {
      const versionAtComplete = sessionVersionRef.current;
      clockRef.current = null;
      timerStateRef.current = finalState;
      runStatusRef.current = "COMPLETED";
      setTimerState(finalState);
      setRunStatus("COMPLETED");
      soundRef.current.playSessionEnd(finalState.mode, "completed");

      const snapshot = evaluateSessionProgress({
        mode: finalState.mode,
        focusDurationSec: finalState.focusDurationSec,
        focusElapsedSec: finalState.focusElapsedSec,
        relaxDurationSec: finalState.relaxDurationSec,
        relaxElapsedSec: finalState.relaxElapsedSec,
        finalizeAs: "COMPLETED",
      });

      const activeId = sessionIdRef.current;
      sessionIdRef.current = null;
      setSessionId(null);

      if (activeId && sessionVersionRef.current === versionAtComplete) {
        void patchSession(activeId, {
          focusElapsedSec: snapshot.focusElapsedSec,
          relaxElapsedSec: snapshot.relaxElapsedSec,
          status: "COMPLETED",
          endedAt: new Date().toISOString(),
        });
      }

      setNotice({
        type: "success",
        title: "Chúc mừng! Bạn đã hoàn thành phiên",
        message: buildProgressSummary({
          mode: finalState.mode,
          focusStatus: snapshot.focusStatus,
          focusProgressPct: snapshot.focusProgressPct,
          relaxStatus: snapshot.relaxStatus,
          relaxProgressPct: snapshot.relaxProgressPct,
        }),
      });
    },
    [patchSession],
  );

  // Sync preview timerState when settings change while not in an active session
  const updatePreviewState = useCallback(
    (
      nextMode: SessionMode,
      nextFocusMinutes: number,
      nextRelaxMinutes: number,
    ) => {
      if (runStatusRef.current === "COMPLETED" || runStatusRef.current === "ENDED_EARLY") {
        runStatusRef.current = "IDLE";
        setRunStatus("IDLE");
      }
      const nextState = createInitialTimerState(
        nextMode,
        Math.round(nextFocusMinutes * 60),
        Math.round(nextRelaxMinutes * 60),
      );
      timerStateRef.current = nextState;
      setTimerState(nextState);
    },
    [],
  );

  const setMode = useCallback(
    (nextMode: SessionMode) => {
      if (runStatusRef.current === "RUNNING" || runStatusRef.current === "PAUSED") {
        return;
      }
      setModeState(nextMode);
      setSettingsError(null);
      const effectiveFocus = isFocusCustom
        ? parseMinutesValue(customFocusInput, MAX_DURATION_MINUTES) ?? focusMinutes
        : focusMinutes;
      const effectiveRelax = isRelaxCustom
        ? parseMinutesValue(customRelaxInput, MAX_DURATION_MINUTES) ?? relaxMinutes
        : relaxMinutes;
      updatePreviewState(nextMode, effectiveFocus, effectiveRelax);
    },
    [
      customFocusInput,
      customRelaxInput,
      focusMinutes,
      isFocusCustom,
      isRelaxCustom,
      relaxMinutes,
      updatePreviewState,
    ],
  );

  const selectFocusPreset = useCallback(
    (minutes: number) => {
      if (runStatusRef.current === "RUNNING" || runStatusRef.current === "PAUSED") {
        return;
      }
      setIsFocusCustom(false);
      setFocusMinutes(minutes);
      setCustomFocusInputState(String(minutes));
      setSettingsError(null);
      const effectiveRelax = isRelaxCustom
        ? parseMinutesValue(customRelaxInput, MAX_DURATION_MINUTES) ?? relaxMinutes
        : relaxMinutes;
      updatePreviewState(mode, minutes, effectiveRelax);
    },
    [customRelaxInput, isRelaxCustom, mode, relaxMinutes, updatePreviewState],
  );

  const enableFocusCustom = useCallback(() => {
    if (runStatusRef.current === "RUNNING" || runStatusRef.current === "PAUSED") {
      return;
    }
    setIsFocusCustom(true);
    setCustomFocusInputState((prev) => (prev.trim() === "" ? String(focusMinutes) : prev));
    setSettingsError(null);
  }, [focusMinutes]);

  const setCustomFocusInput = useCallback(
    (value: string) => {
      if (runStatusRef.current === "RUNNING" || runStatusRef.current === "PAUSED") {
        return;
      }
      setCustomFocusInputState(value);
      setSettingsError(null);
      const parsed = parseMinutesValue(value, MAX_DURATION_MINUTES);
      if (parsed !== null) {
        setFocusMinutes(parsed);
        const effectiveRelax = isRelaxCustom
          ? parseMinutesValue(customRelaxInput, MAX_DURATION_MINUTES) ?? relaxMinutes
          : relaxMinutes;
        updatePreviewState(mode, parsed, effectiveRelax);
      }
    },
    [customRelaxInput, isRelaxCustom, mode, relaxMinutes, updatePreviewState],
  );

  const selectRelaxPreset = useCallback(
    (minutes: number) => {
      if (runStatusRef.current === "RUNNING" || runStatusRef.current === "PAUSED") {
        return;
      }
      setIsRelaxCustom(false);
      setRelaxMinutes(minutes);
      setCustomRelaxInputState(String(minutes));
      setSettingsError(null);
      const effectiveFocus = isFocusCustom
        ? parseMinutesValue(customFocusInput, MAX_DURATION_MINUTES) ?? focusMinutes
        : focusMinutes;
      updatePreviewState(mode, effectiveFocus, minutes);
    },
    [customFocusInput, focusMinutes, isFocusCustom, mode, updatePreviewState],
  );

  const enableRelaxCustom = useCallback(() => {
    if (runStatusRef.current === "RUNNING" || runStatusRef.current === "PAUSED") {
      return;
    }
    setIsRelaxCustom(true);
    setCustomRelaxInputState((prev) => (prev.trim() === "" ? String(relaxMinutes) : prev));
    setSettingsError(null);
  }, [relaxMinutes]);

  const setCustomRelaxInput = useCallback(
    (value: string) => {
      if (runStatusRef.current === "RUNNING" || runStatusRef.current === "PAUSED") {
        return;
      }
      setCustomRelaxInputState(value);
      setSettingsError(null);
      const parsed = parseMinutesValue(value, MAX_DURATION_MINUTES);
      if (parsed !== null) {
        setRelaxMinutes(parsed);
        const effectiveFocus = isFocusCustom
          ? parseMinutesValue(customFocusInput, MAX_DURATION_MINUTES) ?? focusMinutes
          : focusMinutes;
        updatePreviewState(mode, effectiveFocus, parsed);
      }
    },
    [customFocusInput, focusMinutes, isFocusCustom, mode, updatePreviewState],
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

    setNotice({
      type: "warning",
      title: "Phiên trước đã được ghi nhận (Chưa hoàn thành)",
      message: `${buildProgressSummary(parsed)}. Bạn đã sẵn sàng cho phiên mới.`,
    });

    if (parsed.sessionId) {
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

      if (activeId) {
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
    const needsFocus = mode === "FOCUS_ONLY" || mode === "BOTH";
    const needsRelax = mode === "RELAX_ONLY" || mode === "BOTH";

    let focusDurMinutes = 0;
    if (needsFocus) {
      const resolved = isFocusCustom
        ? parseMinutesValue(customFocusInput, MAX_DURATION_MINUTES)
        : focusMinutes;
      if (resolved === null || resolved < 1 || resolved > MAX_DURATION_MINUTES) {
        setSettingsError(
          `Thời gian tập trung phải từ 1 đến ${MAX_DURATION_MINUTES} phút`,
        );
        return;
      }
      focusDurMinutes = resolved;
    }

    let relaxDurMinutes = 0;
    if (needsRelax) {
      const resolved = isRelaxCustom
        ? parseMinutesValue(customRelaxInput, MAX_DURATION_MINUTES)
        : relaxMinutes;
      if (resolved === null || resolved < 1 || resolved > MAX_DURATION_MINUTES) {
        setSettingsError(
          `Thời gian thư giãn phải từ 1 đến ${MAX_DURATION_MINUTES} phút`,
        );
        return;
      }
      relaxDurMinutes = resolved;
    }

    const focusDurationSec = Math.round(focusDurMinutes * 60);
    const relaxDurationSec = Math.round(relaxDurMinutes * 60);

    const initialState = createInitialTimerState(
      mode,
      focusDurationSec,
      relaxDurationSec,
    );

    if (initialState.activePhase === null) {
      setSettingsError("Vui lòng chọn thời gian lớn hơn 0 phút");
      return;
    }

    sessionVersionRef.current += 1;
    const currentVersion = sessionVersionRef.current;

    interruptDispatchedRef.current = false;
    setSettingsError(null);
    setNotice(null);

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
    soundRef.current.playSessionStart(mode);

    const startedAt = new Date().toISOString();

    void (async () => {
      try {
        const res = await fetch("/api/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            mode,
            focusDurationSec: initialState.focusDurationSec,
            relaxDurationSec: initialState.relaxDurationSec,
            startedAt,
          }),
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        const data = (await res.json()) as { session?: { id?: string } };
        const createdId = data.session?.id;
        if (!createdId || sessionVersionRef.current !== currentVersion) {
          return;
        }

        const currentStatus = runStatusRef.current;
        const latestState =
          currentStatus === "RUNNING"
            ? computeStateAtTime(
                timerStateRef.current,
                clockRef.current,
                Date.now(),
              ).state
            : timerStateRef.current;

        if (currentStatus === "COMPLETED" || currentStatus === "ENDED_EARLY") {
          const finalSnap = evaluateSessionProgress({
            mode: latestState.mode,
            focusDurationSec: latestState.focusDurationSec,
            focusElapsedSec: latestState.focusElapsedSec,
            relaxDurationSec: latestState.relaxDurationSec,
            relaxElapsedSec: latestState.relaxElapsedSec,
            finalizeAs: currentStatus === "COMPLETED" ? "COMPLETED" : "INCOMPLETE",
          });
          await patchSession(createdId, {
            focusElapsedSec: finalSnap.focusElapsedSec,
            relaxElapsedSec: finalSnap.relaxElapsedSec,
            status: finalSnap.status === "COMPLETED" ? "COMPLETED" : "INCOMPLETE",
            endedAt: new Date().toISOString(),
          });
          return;
        }

        sessionIdRef.current = createdId;
        setSessionId(createdId);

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
        if (sessionVersionRef.current === currentVersion) {
          setNotice({
            type: "warning",
            title: "Không thể đồng bộ phiên lên máy chủ",
            message:
              "Bộ đếm vẫn tiếp tục chạy cục bộ. Vui lòng kiểm tra kết nối cơ sở dữ liệu nếu cần lưu lịch sử.",
          });
        }
      }
    })();
  }, [
    customFocusInput,
    customRelaxInput,
    focusMinutes,
    isFocusCustom,
    isRelaxCustom,
    mode,
    patchSession,
    relaxMinutes,
  ]);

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

      const activeStep = parseMinutesValue(stepMinutesInput, MAX_STEP_MINUTES);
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

      if (runStatusRef.current === "RUNNING" && jumped.state.activePhase !== null) {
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

    const activeId = sessionIdRef.current;
    sessionIdRef.current = null;
    setSessionId(null);

    if (activeId) {
      void patchSession(activeId, {
        focusElapsedSec: snap.focusElapsedSec,
        relaxElapsedSec: snap.relaxElapsedSec,
        status: "INCOMPLETE",
        endedAt: new Date().toISOString(),
      });
    }

    setNotice({
      type: "info",
      title: "Đã kết thúc phiên sớm",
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
    mode,
    focusMinutes,
    relaxMinutes,
    isFocusCustom,
    isRelaxCustom,
    customFocusInput,
    customRelaxInput,
    stepMinutesInput,
    stepMinutes,
    isStepValid,
    settingsError,
    runStatus,
    isActiveSession,
    timerState,
    sessionId,
    notice,
    snapshot,
    remainingSec,
    activePhaseDurationSec,
    activePhaseElapsedSec,
    activePhasePct,
    setMode,
    selectFocusPreset,
    enableFocusCustom,
    setCustomFocusInput,
    selectRelaxPreset,
    enableRelaxCustom,
    setCustomRelaxInput,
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
