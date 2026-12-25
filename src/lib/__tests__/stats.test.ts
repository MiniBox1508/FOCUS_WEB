// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  aggregateSessionStats,
  getPeriodRange,
  parseDateParam,
  shiftAnchorDate,
  type StatsSessionRecord,
} from "@/lib/stats";

function makeSession(
  overrides: Partial<StatsSessionRecord> & Pick<StatsSessionRecord, "id" | "startedAt">,
): StatsSessionRecord {
  return {
    mode: "FOCUS_ONLY",
    status: "COMPLETED",
    focusDurationSec: 1500,
    focusElapsedSec: 1500,
    focusStatus: "COMPLETED",
    focusProgressPct: 100,
    relaxDurationSec: 0,
    relaxElapsedSec: 0,
    relaxStatus: "NOT_APPLICABLE",
    relaxProgressPct: 0,
    endedAt: null,
    ...overrides,
  };
}

describe("stats core logic", () => {
  it("parses valid YYYY-MM-DD dates strictly and rejects impossible dates", () => {
    const parsed = parseDateParam("2026-12-25");
    expect(parsed?.toISOString()).toBe("2026-12-25T00:00:00.000Z");

    const fallback = parseDateParam(null, new Date("2026-05-03T18:45:10.000Z"));
    expect(fallback?.toISOString()).toBe("2026-05-03T00:00:00.000Z");

    expect(parseDateParam("2026-02-30")).toBeNull();
    expect(parseDateParam("2026-13-01")).toBeNull();
    expect(parseDateParam("25-12-2026")).toBeNull();
    expect(parseDateParam("not-a-date")).toBeNull();
  });

  it("computes UTC period ranges for day, week (including Sunday), month, and year", () => {
    // 2026-12-27 is a Sunday
    const sunday = new Date("2026-12-27T00:00:00.000Z");

    const dayRange = getPeriodRange("day", sunday);
    expect(dayRange.start.toISOString()).toBe("2026-12-27T00:00:00.000Z");
    expect(dayRange.end.toISOString()).toBe("2026-12-28T00:00:00.000Z");
    expect(dayRange.label).toBe("27/12/2026");

    const weekRange = getPeriodRange("week", sunday);
    expect(weekRange.start.toISOString()).toBe("2026-12-21T00:00:00.000Z");
    expect(weekRange.end.toISOString()).toBe("2026-12-28T00:00:00.000Z");
    expect(weekRange.label).toBe("21/12 - 27/12/2026");

    const monthRange = getPeriodRange("month", sunday);
    expect(monthRange.start.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(monthRange.end.toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(monthRange.label).toBe("Tháng 12/2026");

    const yearRange = getPeriodRange("year", sunday);
    expect(yearRange.start.toISOString()).toBe("2026-01-01T00:00:00.000Z");
    expect(yearRange.end.toISOString()).toBe("2027-01-01T00:00:00.000Z");
    expect(yearRange.label).toBe("Năm 2026");
  });

  it("shifts anchor dates across day, week, month, and year clamping month ends", () => {
    expect(shiftAnchorDate("day", "2026-12-25", 1)).toBe("2026-12-26");
    expect(shiftAnchorDate("week", "2026-12-25", -1)).toBe("2026-12-18");
    expect(shiftAnchorDate("month", "2026-01-31", 1)).toBe("2026-02-28");
    expect(shiftAnchorDate("year", "2024-02-29", 1)).toBe("2025-02-28");
  });

  it("aggregates sessions accurately for day, week, month, and year and handles empty lists", () => {
    const sampleSessions: StatsSessionRecord[] = [
      makeSession({
        id: "s1",
        mode: "FOCUS_ONLY",
        status: "COMPLETED",
        focusDurationSec: 1500,
        focusElapsedSec: 1500,
        startedAt: "2026-12-25T08:15:00.000Z",
      }),
      makeSession({
        id: "s2",
        mode: "BOTH",
        status: "INCOMPLETE",
        focusDurationSec: 1800,
        focusElapsedSec: 1800,
        focusStatus: "COMPLETED",
        focusProgressPct: 100,
        relaxDurationSec: 600,
        relaxElapsedSec: 300,
        relaxStatus: "INCOMPLETE",
        relaxProgressPct: 50,
        startedAt: "2026-12-25T14:30:00.000Z",
      }),
      makeSession({
        id: "s3",
        mode: "RELAX_ONLY",
        status: "COMPLETED",
        focusDurationSec: 0,
        focusElapsedSec: 0,
        focusStatus: "NOT_APPLICABLE",
        focusProgressPct: 0,
        relaxDurationSec: 600,
        relaxElapsedSec: 600,
        relaxStatus: "COMPLETED",
        relaxProgressPct: 100,
        startedAt: "2026-12-26T09:00:00.000Z",
      }),
      makeSession({
        id: "s4-outside-year",
        mode: "FOCUS_ONLY",
        status: "COMPLETED",
        focusDurationSec: 1500,
        focusElapsedSec: 1500,
        startedAt: "2025-12-31T23:59:59.000Z",
      }),
    ];

    const dayAnchor = new Date("2026-12-25T00:00:00.000Z");
    const dayStats = aggregateSessionStats(sampleSessions, "day", dayAnchor);
    expect(dayStats.chart).toHaveLength(24);
    expect(dayStats.summary).toEqual({
      totalSessions: 2,
      completedSessions: 1,
      incompleteSessions: 1,
      inProgressSessions: 0,
      completionRatePct: 50,
      totalFocusSeconds: 3300,
      totalRelaxSeconds: 300,
      totalFocusMinutes: 55,
      totalRelaxMinutes: 5,
    });
    expect(dayStats.sessions.map((s) => s.id)).toEqual(["s2", "s1"]);
    expect(dayStats.chart[8]?.focusMinutes).toBe(25);
    expect(dayStats.chart[14]?.focusMinutes).toBe(30);
    expect(dayStats.chart[14]?.relaxMinutes).toBe(5);

    const weekStats = aggregateSessionStats(sampleSessions, "week", dayAnchor);
    expect(weekStats.chart).toHaveLength(7);
    expect(weekStats.summary.totalSessions).toBe(3);
    expect(weekStats.summary.completedSessions).toBe(2);
    expect(weekStats.summary.completionRatePct).toBe(66.7);
    expect(weekStats.summary.totalRelaxMinutes).toBe(15);

    const monthStats = aggregateSessionStats(sampleSessions, "month", dayAnchor);
    expect(monthStats.chart).toHaveLength(31);
    expect(monthStats.summary.totalSessions).toBe(3);

    const yearStats = aggregateSessionStats(sampleSessions, "year", dayAnchor);
    expect(yearStats.chart).toHaveLength(12);
    expect(yearStats.summary.totalSessions).toBe(3);
    expect(yearStats.chart[11]?.totalSessions).toBe(3);

    const emptyStats = aggregateSessionStats([], "day", dayAnchor);
    expect(emptyStats.summary.totalSessions).toBe(0);
    expect(emptyStats.summary.completionRatePct).toBe(0);
    expect(emptyStats.sessions).toEqual([]);
  });
});
