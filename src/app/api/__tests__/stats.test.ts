// @vitest-environment node

import type { FocusSession } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockPrisma } = vi.hoisted(() => {
  const sessionsData: FocusSession[] = [
    {
      id: "s1",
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
      startedAt: new Date("2026-12-25T08:00:00.000Z"),
      endedAt: new Date("2026-12-25T08:25:00.000Z"),
      batchId: null,
      batchOrder: null,
      batchSize: null,
      createdAt: new Date("2026-12-25T08:00:00.000Z"),
      updatedAt: new Date("2026-12-25T08:25:00.000Z"),
    },
    {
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
      startedAt: new Date("2026-12-25T15:00:00.000Z"),
      endedAt: new Date("2026-12-25T15:35:00.000Z"),
      batchId: null,
      batchOrder: null,
      batchSize: null,
      createdAt: new Date("2026-12-25T15:00:00.000Z"),
      updatedAt: new Date("2026-12-25T15:35:00.000Z"),
    },
    {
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
      startedAt: new Date("2026-12-26T10:00:00.000Z"),
      endedAt: new Date("2026-12-26T10:10:00.000Z"),
      batchId: null,
      batchOrder: null,
      batchSize: null,
      createdAt: new Date("2026-12-26T10:00:00.000Z"),
      updatedAt: new Date("2026-12-26T10:10:00.000Z"),
    },
  ];

  const prisma = {
    focusSession: {
      findMany: vi.fn(
        async ({
          where,
        }: {
          where: { startedAt: { gte: Date; lt: Date } };
        }) => {
          return sessionsData.filter(
            (row) =>
              row.startedAt.getTime() >= where.startedAt.gte.getTime() &&
              row.startedAt.getTime() < where.startedAt.lt.getTime(),
          );
        },
      ),
    },
  };

  return { mockPrisma: prisma };
});

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}));

import { GET as getStats } from "@/app/api/stats/route";

describe("stats API route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects invalid period or date query parameters with 400", async () => {
    const badPeriodRes = await getStats(
      new Request("http://localhost/api/stats?period=quarter"),
    );
    expect(badPeriodRes.status).toBe(400);

    const badDateRes = await getStats(
      new Request("http://localhost/api/stats?period=day&date=2026-02-31"),
    );
    expect(badDateRes.status).toBe(400);
  });

  it("returns aggregated stats for day, week, month, and year and defaults to day", async () => {
    const defaultRes = await getStats(
      new Request("http://localhost/api/stats?date=2026-12-25"),
    );
    expect(defaultRes.status).toBe(200);
    const defaultBody = await defaultRes.json();
    expect(defaultBody.period).toBe("day");
    expect(defaultBody.summary.totalSessions).toBe(2);
    expect(defaultBody.chart).toHaveLength(24);
    expect(mockPrisma.focusSession.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          startedAt: {
            gte: new Date("2026-12-25T00:00:00.000Z"),
            lt: new Date("2026-12-26T00:00:00.000Z"),
          },
        },
      }),
    );

    const weekRes = await getStats(
      new Request("http://localhost/api/stats?period=week&date=2026-12-25"),
    );
    expect(weekRes.status).toBe(200);
    const weekBody = await weekRes.json();
    expect(weekBody.summary.totalSessions).toBe(3);
    expect(weekBody.chart).toHaveLength(7);

    const monthRes = await getStats(
      new Request("http://localhost/api/stats?period=month&date=2026-12-25"),
    );
    expect(monthRes.status).toBe(200);
    const monthBody = await monthRes.json();
    expect(monthBody.chart).toHaveLength(31);
    expect(monthBody.summary.totalSessions).toBe(3);

    const yearRes = await getStats(
      new Request("http://localhost/api/stats?period=year&date=2026-12-25"),
    );
    expect(yearRes.status).toBe(200);
    const yearBody = await yearRes.json();
    expect(yearBody.chart).toHaveLength(12);
    expect(yearBody.summary.totalSessions).toBe(3);
  });
});
