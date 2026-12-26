// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  applyCopyFromPrevious,
  calculateProgressPct,
  createDefaultSessionDraft,
  createInitialTimerState,
  DEFAULT_STEP_MINUTES,
  evaluateSessionProgress,
  findPreviousConfiguredSameMode,
  FOCUS_PRESETS,
  formatSeconds,
  formatSessionDurationSummary,
  jumpTimer,
  RELAX_PRESETS,
  reorderSessionDrafts,
  seekTimer,
  syncCopiedSessions,
  validateSessionDrafts,
} from "@/lib/timer";

describe("timer core logic", () => {
  it("exposes expected focus and relax presets", () => {
    expect(FOCUS_PRESETS.map((preset) => preset.minutes)).toEqual([
      25, 30, 45, 60, 75, 90,
    ]);
    expect(RELAX_PRESETS.map((preset) => preset.minutes)).toEqual([5, 10, 15]);
    expect(DEFAULT_STEP_MINUTES).toBe(5);
  });

  it("formats seconds as MM:SS or H:MM:SS", () => {
    expect(formatSeconds(0)).toBe("00:00");
    expect(formatSeconds(65)).toBe("01:05");
    expect(formatSeconds(1500)).toBe("25:00");
    expect(formatSeconds(3600)).toBe("1:00:00");
    expect(formatSeconds(5405)).toBe("1:30:05");
    expect(formatSeconds(-10)).toBe("00:00");
  });

  it("calculates progress percentage with clamping and rounding", () => {
    expect(calculateProgressPct(0, 0)).toBe(0);
    expect(calculateProgressPct(0, 1500)).toBe(0);
    expect(calculateProgressPct(-50, 1500)).toBe(0);
    expect(calculateProgressPct(750, 1500)).toBe(50);
    expect(calculateProgressPct(500, 1500)).toBe(33.3);
    expect(calculateProgressPct(1800, 1500)).toBe(100);
  });

  it("initializes all 3 session modes and normalizes unused durations", () => {
    const focusOnly = createInitialTimerState("FOCUS_ONLY", 1500, 300);
    expect(focusOnly).toMatchObject({
      mode: "FOCUS_ONLY",
      activePhase: "FOCUS",
      focusDurationSec: 1500,
      relaxDurationSec: 0,
    });

    const relaxOnly = createInitialTimerState("RELAX_ONLY", 1500, 600);
    expect(relaxOnly).toMatchObject({
      mode: "RELAX_ONLY",
      activePhase: "RELAX",
      focusDurationSec: 0,
      relaxDurationSec: 600,
    });

    const both = createInitialTimerState("BOTH", 1800, 300);
    expect(both).toMatchObject({
      mode: "BOTH",
      activePhase: "FOCUS",
      focusDurationSec: 1800,
      relaxDurationSec: 300,
    });
  });

  it("jumps forward and backward with default 5-minute step and custom step", () => {
    const initial = createInitialTimerState("FOCUS_ONLY", 1500, 0);

    const forwardDefault = jumpTimer(initial, "forward");
    expect(forwardDefault.state.focusElapsedSec).toBe(300);
    expect(forwardDefault.phaseTransitioned).toBe(false);
    expect(forwardDefault.isFinished).toBe(false);

    const forwardCustom = jumpTimer(forwardDefault.state, "forward", 10);
    expect(forwardCustom.state.focusElapsedSec).toBe(900);

    const backwardDefault = jumpTimer(forwardCustom.state, "backward");
    expect(backwardDefault.state.focusElapsedSec).toBe(600);

    const invalidStep = jumpTimer(backwardDefault.state, "forward", 0);
    expect(invalidStep.state.focusElapsedSec).toBe(600);
  });

  it("clamps rewind at 0 and finishes single-phase sessions on forward overshoot", () => {
    const focusState = createInitialTimerState("FOCUS_ONLY", 1500, 0);

    const rewound = seekTimer({ ...focusState, focusElapsedSec: 120 }, -300);
    expect(rewound.state.focusElapsedSec).toBe(0);
    expect(rewound.state.activePhase).toBe("FOCUS");
    expect(rewound.isFinished).toBe(false);

    const finished = seekTimer({ ...focusState, focusElapsedSec: 1400 }, 300);
    expect(finished.state.focusElapsedSec).toBe(1500);
    expect(finished.state.activePhase).toBeNull();
    expect(finished.phaseTransitioned).toBe(false);
    expect(finished.isFinished).toBe(true);
  });

  it("transitions from FOCUS to RELAX in BOTH mode and clamps RELAX rewind at 0", () => {
    const both = createInitialTimerState("BOTH", 1500, 300);

    const transitioned = seekTimer({ ...both, focusElapsedSec: 1400 }, 300);
    expect(transitioned.phaseTransitioned).toBe(true);
    expect(transitioned.isFinished).toBe(false);
    expect(transitioned.state.activePhase).toBe("RELAX");
    expect(transitioned.state.focusElapsedSec).toBe(1500);
    expect(transitioned.state.relaxElapsedSec).toBe(0);

    const rewindInRelax = seekTimer(
      { ...transitioned.state, relaxElapsedSec: 60 },
      -300,
    );
    expect(rewindInRelax.state.activePhase).toBe("RELAX");
    expect(rewindInRelax.state.relaxElapsedSec).toBe(0);
    expect(rewindInRelax.state.focusElapsedSec).toBe(1500);

    const completedBoth = seekTimer(
      { ...transitioned.state, relaxElapsedSec: 200 },
      300,
    );
    expect(completedBoth.isFinished).toBe(true);
    expect(completedBoth.state.activePhase).toBeNull();
    expect(completedBoth.state.relaxElapsedSec).toBe(300);
  });

  it("evaluates session progress across running, completed, and interrupted states", () => {
    // FOCUS_ONLY interrupted mid-way
    expect(
      evaluateSessionProgress({
        mode: "FOCUS_ONLY",
        focusDurationSec: 1500,
        focusElapsedSec: 600,
        relaxDurationSec: 300,
        relaxElapsedSec: 120,
        finalizeAs: "INCOMPLETE",
      }),
    ).toEqual({
      status: "INCOMPLETE",
      focusDurationSec: 1500,
      focusElapsedSec: 600,
      focusStatus: "INCOMPLETE",
      focusProgressPct: 40,
      relaxDurationSec: 0,
      relaxElapsedSec: 0,
      relaxStatus: "NOT_APPLICABLE",
      relaxProgressPct: 0,
    });

    // RELAX_ONLY in progress
    expect(
      evaluateSessionProgress({
        mode: "RELAX_ONLY",
        focusDurationSec: 1500,
        focusElapsedSec: 500,
        relaxDurationSec: 600,
        relaxElapsedSec: 150,
      }),
    ).toEqual({
      status: "IN_PROGRESS",
      focusDurationSec: 0,
      focusElapsedSec: 0,
      focusStatus: "NOT_APPLICABLE",
      focusProgressPct: 0,
      relaxDurationSec: 600,
      relaxElapsedSec: 150,
      relaxStatus: "IN_PROGRESS",
      relaxProgressPct: 25,
    });

    // BOTH interrupted during focus
    expect(
      evaluateSessionProgress({
        mode: "BOTH",
        focusDurationSec: 1800,
        focusElapsedSec: 900,
        relaxDurationSec: 300,
        relaxElapsedSec: 0,
        finalizeAs: "INCOMPLETE",
      }),
    ).toEqual({
      status: "INCOMPLETE",
      focusDurationSec: 1800,
      focusElapsedSec: 900,
      focusStatus: "INCOMPLETE",
      focusProgressPct: 50,
      relaxDurationSec: 300,
      relaxElapsedSec: 0,
      relaxStatus: "INCOMPLETE",
      relaxProgressPct: 0,
    });

    // BOTH interrupted during relax (focus already completed)
    expect(
      evaluateSessionProgress({
        mode: "BOTH",
        focusDurationSec: 1800,
        focusElapsedSec: 1800,
        relaxDurationSec: 300,
        relaxElapsedSec: 180,
        finalizeAs: "INCOMPLETE",
      }),
    ).toEqual({
      status: "INCOMPLETE",
      focusDurationSec: 1800,
      focusElapsedSec: 1800,
      focusStatus: "COMPLETED",
      focusProgressPct: 100,
      relaxDurationSec: 300,
      relaxElapsedSec: 180,
      relaxStatus: "INCOMPLETE",
      relaxProgressPct: 60,
    });

    // BOTH auto-completes when both phases reach duration
    expect(
      evaluateSessionProgress({
        mode: "BOTH",
        focusDurationSec: 1800,
        focusElapsedSec: 1800,
        relaxDurationSec: 300,
        relaxElapsedSec: 300,
      }),
    ).toEqual({
      status: "COMPLETED",
      focusDurationSec: 1800,
      focusElapsedSec: 1800,
      focusStatus: "COMPLETED",
      focusProgressPct: 100,
      relaxDurationSec: 300,
      relaxElapsedSec: 300,
      relaxStatus: "COMPLETED",
      relaxProgressPct: 100,
    });
  });
});

describe("multi-session draft queue logic", () => {
  it("finds previous configured same-mode session (Example 1: BOTH + BOTH)", () => {
    const s1 = {
      ...createDefaultSessionDraft("BOTH", "s1"),
      focusMinutes: 45,
      relaxMinutes: 10,
      isConfigured: false,
    };
    const s2 = createDefaultSessionDraft("BOTH", "s2");

    // Before #1 is confirmed with OK, #2 cannot copy
    expect(findPreviousConfiguredSameMode([s1, s2], 1)).toBeNull();

    // After #1 is confirmed, #2 sees #1 as copy source
    const confirmedList = [{ ...s1, isConfigured: true }, s2];
    const match = findPreviousConfiguredSameMode(confirmedList, 1);
    expect(match).not.toBeNull();
    expect(match?.index).toBe(0);
    expect(match?.item.id).toBe("s1");
  });

  it("finds previous configured same-mode session across mixed modes (Example 2: BOTH + RELAX_ONLY + BOTH)", () => {
    const s1 = {
      ...createDefaultSessionDraft("BOTH", "s1"),
      focusMinutes: 45,
      relaxMinutes: 10,
      isConfigured: true,
    };
    const s2 = {
      ...createDefaultSessionDraft("RELAX_ONLY", "s2"),
      relaxMinutes: 15,
      isConfigured: true,
    };
    const s3 = createDefaultSessionDraft("BOTH", "s3");
    const items = [s1, s2, s3];

    // #1 has nothing above it
    expect(findPreviousConfiguredSameMode(items, 0)).toBeNull();
    // #2 (RELAX_ONLY) is first of its mode -> no checkbox
    expect(findPreviousConfiguredSameMode(items, 1)).toBeNull();
    // #3 (BOTH) finds #1 (BOTH) skipping #2
    const matchForS3 = findPreviousConfiguredSameMode(items, 2);
    expect(matchForS3?.index).toBe(0);
    expect(matchForS3?.item.id).toBe("s1");
  });

  it("applies copy from previous, syncs edits from source, and disables copy independently", () => {
    const s1 = {
      ...createDefaultSessionDraft("BOTH", "s1"),
      focusMinutes: 50,
      relaxMinutes: 12,
      isFocusCustom: true,
      isRelaxCustom: true,
      customFocusInput: "50",
      customRelaxInput: "12",
      isConfigured: true,
    };
    const s2 = createDefaultSessionDraft("RELAX_ONLY", "s2");
    const s3 = createDefaultSessionDraft("BOTH", "s3");

    const copied = applyCopyFromPrevious([s1, s2, s3], 2, true);
    expect(copied[2]).toMatchObject({
      copyFromPrevious: true,
      focusMinutes: 50,
      relaxMinutes: 12,
      isFocusCustom: true,
      isRelaxCustom: true,
      customFocusInput: "50",
      customRelaxInput: "12",
    });

    // Editing source propagates to copied session below
    const editedSource = copied.map((item, idx) =>
      idx === 0
        ? {
            ...item,
            focusMinutes: 60,
            isFocusCustom: false,
            customFocusInput: "60",
          }
        : item,
    );
    const synced = syncCopiedSessions(editedSource);
    expect(synced[2]).toMatchObject({
      copyFromPrevious: true,
      focusMinutes: 60,
      isFocusCustom: false,
      customFocusInput: "60",
      relaxMinutes: 12,
    });

    // Unchecking preserves values for independent editing
    const unchecked = applyCopyFromPrevious(synced, 2, false);
    expect(unchecked[2]).toMatchObject({
      copyFromPrevious: false,
      focusMinutes: 60,
      relaxMinutes: 12,
    });
  });

  it("reorders items vertically and clears copy flag without losing durations when reference changes", () => {
    const s1 = {
      ...createDefaultSessionDraft("BOTH", "s1"),
      focusMinutes: 45,
      relaxMinutes: 10,
      isConfigured: true,
    };
    const s2 = {
      ...createDefaultSessionDraft("BOTH", "s2"),
      focusMinutes: 45,
      relaxMinutes: 10,
      copyFromPrevious: true,
    };
    const s3 = {
      ...createDefaultSessionDraft("RELAX_ONLY", "s3"),
      relaxMinutes: 15,
      isConfigured: true,
    };

    // Move copied s2 to the top (index 0) -> no longer has a BOTH above it
    const movedTop = reorderSessionDrafts([s1, s2, s3], 1, 0);
    expect(movedTop.map((item) => item.id)).toEqual(["s2", "s1", "s3"]);
    expect(movedTop[0]).toMatchObject({
      copyFromPrevious: false,
      focusMinutes: 45,
      relaxMinutes: 10,
    });

    // Move s3 (RELAX_ONLY) between s1 and s2 -> s2 still points to s1, keeps copyFromPrevious
    const insertedMiddle = reorderSessionDrafts([s1, s2, s3], 2, 1);
    expect(insertedMiddle.map((item) => item.id)).toEqual(["s1", "s3", "s2"]);
    expect(insertedMiddle[2].copyFromPrevious).toBe(true);

    // Move a different configured BOTH (s4) between s1 and s2 -> source changed so s2 unchecks safely
    const s4 = {
      ...createDefaultSessionDraft("BOTH", "s4"),
      focusMinutes: 30,
      relaxMinutes: 5,
      isConfigured: true,
    };
    const changedRef = reorderSessionDrafts([s1, s2, s4], 2, 1);
    expect(changedRef.map((item) => item.id)).toEqual(["s1", "s4", "s2"]);
    expect(changedRef[2]).toMatchObject({
      copyFromPrevious: false,
      focusMinutes: 45,
      relaxMinutes: 10,
    });
  });

  it("validates draft list and formats duration summaries", () => {
    const valid = validateSessionDrafts(
      [
        { ...createDefaultSessionDraft("FOCUS_ONLY", "a"), focusMinutes: 30 },
        { ...createDefaultSessionDraft("RELAX_ONLY", "b"), relaxMinutes: 10 },
      ],
      360,
    );
    expect(valid).toEqual({
      ok: true,
      configs: [
        {
          id: "a",
          mode: "FOCUS_ONLY",
          focusDurationSec: 1800,
          relaxDurationSec: 0,
        },
        {
          id: "b",
          mode: "RELAX_ONLY",
          focusDurationSec: 0,
          relaxDurationSec: 600,
        },
      ],
    });

    const invalidSingle = validateSessionDrafts(
      [
        {
          ...createDefaultSessionDraft("FOCUS_ONLY", "a"),
          isFocusCustom: true,
          customFocusInput: "0",
        },
      ],
      360,
    );
    expect(invalidSingle).toEqual({
      ok: false,
      itemIndex: 0,
      error: "Thời gian tập trung phải từ 1 đến 360 phút",
    });

    const invalidBatch = validateSessionDrafts(
      [
        createDefaultSessionDraft("BOTH", "a"),
        {
          ...createDefaultSessionDraft("RELAX_ONLY", "b"),
          isRelaxCustom: true,
          customRelaxInput: "500",
        },
      ],
      360,
    );
    expect(invalidBatch).toEqual({
      ok: false,
      itemIndex: 1,
      error: "Phiên #2: Thời gian thư giãn phải từ 1 đến 360 phút",
    });

    expect(
      formatSessionDurationSummary({
        mode: "FOCUS_ONLY",
        focusMinutes: 30,
        relaxMinutes: 5,
      }),
    ).toBe("30p tập trung");
    expect(
      formatSessionDurationSummary({
        mode: "RELAX_ONLY",
        focusMinutes: 25,
        relaxMinutes: 10,
      }),
    ).toBe("10p thư giãn");
    expect(
      formatSessionDurationSummary({
        mode: "BOTH",
        focusMinutes: 45,
        relaxMinutes: 15,
      }),
    ).toBe("45p tập trung · 15p thư giãn");
  });
});
