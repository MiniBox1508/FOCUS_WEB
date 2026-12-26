export type SessionMode = "FOCUS_ONLY" | "RELAX_ONLY" | "BOTH";

export type SessionStatus = "IN_PROGRESS" | "COMPLETED" | "INCOMPLETE";

export type PhaseStatus =
  | "NOT_APPLICABLE"
  | "PENDING"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "INCOMPLETE";

export type ActivePhase = "FOCUS" | "RELAX" | null;

export interface TimerPreset {
  label: string;
  minutes: number;
  seconds: number;
}

export interface TimerState {
  mode: SessionMode;
  activePhase: ActivePhase;
  focusDurationSec: number;
  focusElapsedSec: number;
  relaxDurationSec: number;
  relaxElapsedSec: number;
}

export interface SeekResult {
  state: TimerState;
  phaseTransitioned: boolean;
  isFinished: boolean;
}

export interface SessionProgressInput {
  mode: SessionMode;
  focusDurationSec: number;
  focusElapsedSec: number;
  relaxDurationSec: number;
  relaxElapsedSec: number;
  finalizeAs?: SessionStatus;
}

export interface SessionProgressSnapshot {
  status: SessionStatus;
  focusDurationSec: number;
  focusElapsedSec: number;
  focusStatus: PhaseStatus;
  focusProgressPct: number;
  relaxDurationSec: number;
  relaxElapsedSec: number;
  relaxStatus: PhaseStatus;
  relaxProgressPct: number;
}

export const SESSION_MODES = ["FOCUS_ONLY", "RELAX_ONLY", "BOTH"] as const;

export const FOCUS_PRESETS: readonly TimerPreset[] = [
  { label: "25 phút", minutes: 25, seconds: 1500 },
  { label: "30 phút", minutes: 30, seconds: 1800 },
  { label: "45 phút", minutes: 45, seconds: 2700 },
  { label: "1 giờ (60p)", minutes: 60, seconds: 3600 },
  { label: "1 giờ 15p", minutes: 75, seconds: 4500 },
  { label: "1 giờ 30p", minutes: 90, seconds: 5400 },
] as const;

export const RELAX_PRESETS: readonly TimerPreset[] = [
  { label: "5 phút", minutes: 5, seconds: 300 },
  { label: "10 phút", minutes: 10, seconds: 600 },
  { label: "15 phút", minutes: 15, seconds: 900 },
] as const;

export const DEFAULT_STEP_MINUTES = 5;
export const DEFAULT_STEP_SECONDS = DEFAULT_STEP_MINUTES * 60;
export const MAX_DURATION_SEC = 21600;
export const MAX_BATCH_SESSIONS = 20;
export const DEFAULT_FOCUS_MINUTES = 25;
export const DEFAULT_RELAX_MINUTES = 5;

const DEFAULT_MAX_DURATION_MINUTES = MAX_DURATION_SEC / 60;

export interface SessionDraftItem {
  id: string;
  mode: SessionMode;
  focusMinutes: number;
  relaxMinutes: number;
  isFocusCustom: boolean;
  isRelaxCustom: boolean;
  customFocusInput: string;
  customRelaxInput: string;
  isConfigured: boolean;
  copyFromPrevious: boolean;
}

export interface SessionQueueConfigItem {
  id: string;
  mode: SessionMode;
  focusDurationSec: number;
  relaxDurationSec: number;
}

export type QueueItemRuntimeStatus =
  | "PENDING"
  | "RUNNING"
  | "COMPLETED"
  | "INCOMPLETE";

export interface PreviousSameModeMatch {
  item: SessionDraftItem;
  index: number;
}

let draftIdSequence = 1;

export function parseTimerMinutesValue(
  raw: string,
  maxMinutes: number = DEFAULT_MAX_DURATION_MINUTES,
): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return null;
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 1 || num > maxMinutes) {
    return null;
  }
  return num;
}

export function createDefaultSessionDraft(
  mode: SessionMode = "BOTH",
  id?: string,
): SessionDraftItem {
  return {
    id: id ?? `draft-${draftIdSequence++}`,
    mode,
    focusMinutes: DEFAULT_FOCUS_MINUTES,
    relaxMinutes: DEFAULT_RELAX_MINUTES,
    isFocusCustom: false,
    isRelaxCustom: false,
    customFocusInput: String(DEFAULT_FOCUS_MINUTES),
    customRelaxInput: String(DEFAULT_RELAX_MINUTES),
    isConfigured: false,
    copyFromPrevious: false,
  };
}

export function validateSingleSessionDraft(
  item: SessionDraftItem,
  maxMinutes: number = DEFAULT_MAX_DURATION_MINUTES,
):
  | { ok: true; focusMinutes: number; relaxMinutes: number }
  | { ok: false; error: string } {
  const needsFocus = item.mode === "FOCUS_ONLY" || item.mode === "BOTH";
  const needsRelax = item.mode === "RELAX_ONLY" || item.mode === "BOTH";

  let focusMinutes = 0;
  if (needsFocus) {
    const resolved = item.isFocusCustom
      ? parseTimerMinutesValue(item.customFocusInput, maxMinutes)
      : item.focusMinutes;
    if (
      resolved === null ||
      !Number.isFinite(resolved) ||
      resolved < 1 ||
      resolved > maxMinutes
    ) {
      return {
        ok: false,
        error: `Thời gian tập trung phải từ 1 đến ${maxMinutes} phút`,
      };
    }
    focusMinutes = resolved;
  }

  let relaxMinutes = 0;
  if (needsRelax) {
    const resolved = item.isRelaxCustom
      ? parseTimerMinutesValue(item.customRelaxInput, maxMinutes)
      : item.relaxMinutes;
    if (
      resolved === null ||
      !Number.isFinite(resolved) ||
      resolved < 1 ||
      resolved > maxMinutes
    ) {
      return {
        ok: false,
        error: `Thời gian thư giãn phải từ 1 đến ${maxMinutes} phút`,
      };
    }
    relaxMinutes = resolved;
  }

  return { ok: true, focusMinutes, relaxMinutes };
}

export function findPreviousConfiguredSameMode(
  items: readonly SessionDraftItem[],
  index: number,
  maxMinutes: number = DEFAULT_MAX_DURATION_MINUTES,
): PreviousSameModeMatch | null {
  if (index <= 0 || index >= items.length) {
    return null;
  }

  const target = items[index];
  for (let i = index - 1; i >= 0; i -= 1) {
    const candidate = items[i];
    if (candidate.mode !== target.mode || !candidate.isConfigured) {
      continue;
    }
    const validation = validateSingleSessionDraft(candidate, maxMinutes);
    if (validation.ok) {
      return { item: candidate, index: i };
    }
  }

  return null;
}

function copyDurationFields(
  target: SessionDraftItem,
  source: SessionDraftItem,
): SessionDraftItem {
  return {
    ...target,
    focusMinutes: source.focusMinutes,
    relaxMinutes: source.relaxMinutes,
    isFocusCustom: source.isFocusCustom,
    isRelaxCustom: source.isRelaxCustom,
    customFocusInput: source.customFocusInput,
    customRelaxInput: source.customRelaxInput,
  };
}

export function syncCopiedSessions(
  items: readonly SessionDraftItem[],
  maxMinutes: number = DEFAULT_MAX_DURATION_MINUTES,
): SessionDraftItem[] {
  const result = items.map((item) => ({ ...item }));

  for (let i = 0; i < result.length; i += 1) {
    const current = result[i];
    if (!current.copyFromPrevious) {
      continue;
    }

    const match = findPreviousConfiguredSameMode(result, i, maxMinutes);
    if (!match) {
      result[i] = { ...current, copyFromPrevious: false };
      continue;
    }

    result[i] = copyDurationFields(current, match.item);
  }

  return result;
}

export function applyCopyFromPrevious(
  items: readonly SessionDraftItem[],
  index: number,
  enabled: boolean,
  maxMinutes: number = DEFAULT_MAX_DURATION_MINUTES,
): SessionDraftItem[] {
  if (index < 0 || index >= items.length) {
    return items.map((item) => ({ ...item }));
  }

  if (!enabled) {
    return items.map((item, i) =>
      i === index ? { ...item, copyFromPrevious: false } : { ...item },
    );
  }

  const match = findPreviousConfiguredSameMode(items, index, maxMinutes);
  if (!match) {
    return items.map((item, i) =>
      i === index ? { ...item, copyFromPrevious: false } : { ...item },
    );
  }

  const updated = items.map((item, i) =>
    i === index
      ? { ...copyDurationFields(item, match.item), copyFromPrevious: true }
      : { ...item },
  );

  return syncCopiedSessions(updated, maxMinutes);
}

export function reorderSessionDrafts(
  items: readonly SessionDraftItem[],
  fromIndex: number,
  toIndex: number,
  maxMinutes: number = DEFAULT_MAX_DURATION_MINUTES,
): SessionDraftItem[] {
  if (
    fromIndex < 0 ||
    fromIndex >= items.length ||
    toIndex < 0 ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return items.map((item) => ({ ...item }));
  }

  const prevSourceIdByItemId = new Map<string, string>();
  for (let i = 0; i < items.length; i += 1) {
    if (items[i].copyFromPrevious) {
      const prevMatch = findPreviousConfiguredSameMode(items, i, maxMinutes);
      if (prevMatch) {
        prevSourceIdByItemId.set(items[i].id, prevMatch.item.id);
      }
    }
  }

  const next = items.map((item) => ({ ...item }));
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);

  for (let i = 0; i < next.length; i += 1) {
    if (!next[i].copyFromPrevious) {
      continue;
    }

    const prevSourceId = prevSourceIdByItemId.get(next[i].id);
    const newMatch = findPreviousConfiguredSameMode(next, i, maxMinutes);
    if (!newMatch || newMatch.item.id !== prevSourceId) {
      next[i] = { ...next[i], copyFromPrevious: false };
    }
  }

  return syncCopiedSessions(next, maxMinutes);
}

export function validateSessionDrafts(
  items: readonly SessionDraftItem[],
  maxMinutes: number = DEFAULT_MAX_DURATION_MINUTES,
):
  | { ok: true; configs: SessionQueueConfigItem[] }
  | { ok: false; itemIndex: number; error: string } {
  if (items.length === 0) {
    return {
      ok: false,
      itemIndex: 0,
      error: "Vui lòng thêm ít nhất 1 phiên để bắt đầu",
    };
  }

  if (items.length > MAX_BATCH_SESSIONS) {
    return {
      ok: false,
      itemIndex: 0,
      error: `Chỉ có thể thiết lập tối đa ${MAX_BATCH_SESSIONS} phiên mỗi đợt`,
    };
  }

  const configs: SessionQueueConfigItem[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    const validation = validateSingleSessionDraft(item, maxMinutes);
    if (!validation.ok) {
      return {
        ok: false,
        itemIndex: i,
        error: items.length > 1 ? `Phiên #${i + 1}: ${validation.error}` : validation.error,
      };
    }

    configs.push({
      id: item.id,
      mode: item.mode,
      focusDurationSec: Math.round(validation.focusMinutes * 60),
      relaxDurationSec: Math.round(validation.relaxMinutes * 60),
    });
  }

  return { ok: true, configs };
}

export function formatSessionDurationSummary(
  item: Pick<SessionDraftItem, "mode" | "focusMinutes" | "relaxMinutes">,
): string {
  if (item.mode === "FOCUS_ONLY") {
    return `${item.focusMinutes}p tập trung`;
  }
  if (item.mode === "RELAX_ONLY") {
    return `${item.relaxMinutes}p thư giãn`;
  }
  return `${item.focusMinutes}p tập trung · ${item.relaxMinutes}p thư giãn`;
}

export function clamp(value: number, min: number, max: number): number {
  if (min > max) {
    return min;
  }
  return Math.min(Math.max(value, min), max);
}

export function roundPct(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const rounded = Math.round(value * 10) / 10;
  return clamp(rounded, 0, 100);
}

export function calculateProgressPct(
  elapsedSec: number,
  durationSec: number,
): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return 0;
  }
  if (!Number.isFinite(elapsedSec) || elapsedSec <= 0) {
    return 0;
  }
  if (elapsedSec >= durationSec) {
    return 100;
  }
  return roundPct((clamp(elapsedSec, 0, durationSec) / durationSec) * 100);
}

export function formatSeconds(totalSec: number): string {
  const safe = Number.isFinite(totalSec) ? Math.max(0, Math.floor(totalSec)) : 0;
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");

  if (hours > 0) {
    return `${hours}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

function normalizeDuration(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.round(value));
}

export function createInitialTimerState(
  mode: SessionMode,
  focusDurationSec: number,
  relaxDurationSec: number,
): TimerState {
  const fDur = mode === "RELAX_ONLY" ? 0 : normalizeDuration(focusDurationSec);
  const rDur = mode === "FOCUS_ONLY" ? 0 : normalizeDuration(relaxDurationSec);

  let activePhase: ActivePhase = null;
  if (mode === "FOCUS_ONLY") {
    activePhase = fDur > 0 ? "FOCUS" : null;
  } else if (mode === "RELAX_ONLY") {
    activePhase = rDur > 0 ? "RELAX" : null;
  } else if (fDur > 0) {
    activePhase = "FOCUS";
  } else if (rDur > 0) {
    activePhase = "RELAX";
  }

  return {
    mode,
    activePhase,
    focusDurationSec: fDur,
    focusElapsedSec: 0,
    relaxDurationSec: rDur,
    relaxElapsedSec: 0,
  };
}

export function seekTimer(state: TimerState, deltaSec: number): SeekResult {
  if (state.activePhase === null || !Number.isFinite(deltaSec) || deltaSec === 0) {
    return {
      state,
      phaseTransitioned: false,
      isFinished: state.activePhase === null,
    };
  }

  if (state.activePhase === "FOCUS") {
    const next = state.focusElapsedSec + deltaSec;
    if (deltaSec < 0) {
      return {
        state: {
          ...state,
          focusElapsedSec: clamp(next, 0, state.focusDurationSec),
        },
        phaseTransitioned: false,
        isFinished: false,
      };
    }

    if (next >= state.focusDurationSec) {
      if (state.mode === "BOTH" && state.relaxDurationSec > 0) {
        return {
          state: {
            ...state,
            focusElapsedSec: state.focusDurationSec,
            activePhase: "RELAX",
          },
          phaseTransitioned: true,
          isFinished: false,
        };
      }

      return {
        state: {
          ...state,
          focusElapsedSec: state.focusDurationSec,
          activePhase: null,
        },
        phaseTransitioned: false,
        isFinished: true,
      };
    }

    return {
      state: {
        ...state,
        focusElapsedSec: next,
      },
      phaseTransitioned: false,
      isFinished: false,
    };
  }

  // activePhase === "RELAX"
  const next = state.relaxElapsedSec + deltaSec;
  if (deltaSec < 0) {
    return {
      state: {
        ...state,
        relaxElapsedSec: clamp(next, 0, state.relaxDurationSec),
      },
      phaseTransitioned: false,
      isFinished: false,
    };
  }

  if (next >= state.relaxDurationSec) {
    return {
      state: {
        ...state,
        relaxElapsedSec: state.relaxDurationSec,
        activePhase: null,
      },
      phaseTransitioned: false,
      isFinished: true,
    };
  }

  return {
    state: {
      ...state,
      relaxElapsedSec: next,
    },
    phaseTransitioned: false,
    isFinished: false,
  };
}

export function jumpTimer(
  state: TimerState,
  direction: "forward" | "backward",
  stepMinutes: number = DEFAULT_STEP_MINUTES,
): SeekResult {
  if (!Number.isFinite(stepMinutes) || stepMinutes <= 0) {
    return {
      state,
      phaseTransitioned: false,
      isFinished: state.activePhase === null,
    };
  }

  const deltaSec = Math.round(stepMinutes * 60) * (direction === "forward" ? 1 : -1);
  return seekTimer(state, deltaSec);
}

export function evaluateSessionProgress(
  input: SessionProgressInput,
): SessionProgressSnapshot {
  const { mode, finalizeAs } = input;
  const focusApplicable = mode === "FOCUS_ONLY" || mode === "BOTH";
  const relaxApplicable = mode === "RELAX_ONLY" || mode === "BOTH";

  const focusDurationSec = focusApplicable
    ? normalizeDuration(input.focusDurationSec)
    : 0;
  const relaxDurationSec = relaxApplicable
    ? normalizeDuration(input.relaxDurationSec)
    : 0;

  const focusElapsedSec = focusApplicable
    ? clamp(normalizeDuration(input.focusElapsedSec), 0, focusDurationSec)
    : 0;
  const relaxElapsedSec = relaxApplicable
    ? clamp(normalizeDuration(input.relaxElapsedSec), 0, relaxDurationSec)
    : 0;

  const focusDone = focusApplicable && focusDurationSec > 0 && focusElapsedSec >= focusDurationSec;
  const relaxDone = relaxApplicable && relaxDurationSec > 0 && relaxElapsedSec >= relaxDurationSec;

  const allDone =
    mode === "FOCUS_ONLY"
      ? focusDone
      : mode === "RELAX_ONLY"
        ? relaxDone
        : focusDone && relaxDone;

  if (finalizeAs === "COMPLETED" || allDone) {
    return {
      status: "COMPLETED",
      focusDurationSec,
      focusElapsedSec: focusApplicable ? focusDurationSec : 0,
      focusStatus: focusApplicable ? "COMPLETED" : "NOT_APPLICABLE",
      focusProgressPct: focusApplicable ? 100 : 0,
      relaxDurationSec,
      relaxElapsedSec: relaxApplicable ? relaxDurationSec : 0,
      relaxStatus: relaxApplicable ? "COMPLETED" : "NOT_APPLICABLE",
      relaxProgressPct: relaxApplicable ? 100 : 0,
    };
  }

  if (finalizeAs === "INCOMPLETE") {
    return {
      status: "INCOMPLETE",
      focusDurationSec,
      focusElapsedSec,
      focusStatus: focusApplicable
        ? focusDone
          ? "COMPLETED"
          : "INCOMPLETE"
        : "NOT_APPLICABLE",
      focusProgressPct: focusApplicable
        ? calculateProgressPct(focusElapsedSec, focusDurationSec)
        : 0,
      relaxDurationSec,
      relaxElapsedSec,
      relaxStatus: relaxApplicable
        ? relaxDone
          ? "COMPLETED"
          : "INCOMPLETE"
        : "NOT_APPLICABLE",
      relaxProgressPct: relaxApplicable
        ? calculateProgressPct(relaxElapsedSec, relaxDurationSec)
        : 0,
    };
  }

  let focusStatus: PhaseStatus = "NOT_APPLICABLE";
  let relaxStatus: PhaseStatus = "NOT_APPLICABLE";

  if (mode === "FOCUS_ONLY") {
    focusStatus = "IN_PROGRESS";
  } else if (mode === "RELAX_ONLY") {
    relaxStatus = "IN_PROGRESS";
  } else if (focusDone) {
    focusStatus = "COMPLETED";
    relaxStatus = "IN_PROGRESS";
  } else {
    focusStatus = "IN_PROGRESS";
    relaxStatus = "PENDING";
  }

  return {
    status: "IN_PROGRESS",
    focusDurationSec,
    focusElapsedSec,
    focusStatus,
    focusProgressPct: focusApplicable
      ? calculateProgressPct(focusElapsedSec, focusDurationSec)
      : 0,
    relaxDurationSec,
    relaxElapsedSec,
    relaxStatus,
    relaxProgressPct: relaxApplicable
      ? calculateProgressPct(relaxElapsedSec, relaxDurationSec)
      : 0,
  };
}
