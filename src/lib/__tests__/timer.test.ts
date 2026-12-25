// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  calculateProgressPct,
  createInitialTimerState,
  DEFAULT_STEP_MINUTES,
  evaluateSessionProgress,
  FOCUS_PRESETS,
  formatSeconds,
  jumpTimer,
  RELAX_PRESETS,
  seekTimer,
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
