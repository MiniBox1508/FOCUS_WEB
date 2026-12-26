import { describe, expect, it } from "vitest";
import { aggregateAdminOverview } from "@/lib/admin-stats";

describe("aggregateAdminOverview", () => {
  it("computes per-user session metrics, 3 minute categories, >=80% chart, and top 10 leaderboard", () => {
    const users = [
      {
        id: "u1",
        username: "alice@gmail.com",
        email: "alice@gmail.com",
        emailVerifiedAt: new Date("2026-12-01T00:00:00.000Z"),
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
        sessions: [
          { status: "COMPLETED" as const, focusElapsedSec: 1800, relaxElapsedSec: 300 },
          { status: "COMPLETED" as const, focusElapsedSec: 1500, relaxElapsedSec: 300 },
          { status: "COMPLETED" as const, focusElapsedSec: 1200, relaxElapsedSec: 300 },
          { status: "COMPLETED" as const, focusElapsedSec: 900, relaxElapsedSec: 300 },
          { status: "INCOMPLETE" as const, focusElapsedSec: 600, relaxElapsedSec: 0 },
        ],
      },
      {
        id: "u2",
        username: "bob@outlook.com",
        email: "bob@outlook.com",
        emailVerifiedAt: new Date("2026-12-02T00:00:00.000Z"),
        createdAt: new Date("2026-12-02T00:00:00.000Z"),
        sessions: [
          { status: "COMPLETED" as const, focusElapsedSec: 600, relaxElapsedSec: 1200 },
          { status: "INCOMPLETE" as const, focusElapsedSec: 300, relaxElapsedSec: 600 },
        ],
      },
      {
        id: "u3",
        username: "newuser@yahoo.com.vn",
        email: "newuser@yahoo.com.vn",
        emailVerifiedAt: null,
        createdAt: new Date("2026-12-03T00:00:00.000Z"),
        sessions: [],
      },
    ];

    const result = aggregateAdminOverview(users);

    expect(result.summary.totalUsers).toBe(3);
    expect(result.summary.activeUsers).toBe(2);
    expect(result.summary.totalSessions).toBe(7);
    expect(result.summary.completedSessions).toBe(5);
    expect(result.summary.incompleteSessions).toBe(2);

    // Alice: focus=6000s (100m), relax=1200s (20m), total=7200s (120m), rate=80%
    const alice = result.users.find((u) => u.id === "u1");
    expect(alice).toBeDefined();
    expect(alice?.focusMinutes).toBe(100);
    expect(alice?.relaxMinutes).toBe(20);
    expect(alice?.totalMinutes).toBe(120);
    expect(alice?.completionRatePct).toBe(80);

    // Bob: focus=900s (15m), relax=1800s (30m), total=2700s (45m), rate=50%
    const bob = result.users.find((u) => u.id === "u2");
    expect(bob?.focusMinutes).toBe(15);
    expect(bob?.relaxMinutes).toBe(30);
    expect(bob?.totalMinutes).toBe(45);
    expect(bob?.completionRatePct).toBe(50);

    // 3 minute totals across all users
    expect(result.summary.totalFocusMinutes).toBe(115);
    expect(result.summary.totalRelaxMinutes).toBe(50);
    expect(result.summary.totalMinutes).toBe(165);

    // >=80% distribution
    expect(result.completionDistribution.gte80Count).toBe(1);
    expect(result.completionDistribution.lt80Count).toBe(1);
    expect(result.completionDistribution.noSessionCount).toBe(1);
    expect(result.completionDistribution.gte80PctOfActive).toBe(50);
    expect(result.completionDistribution.gte80PctOfAll).toBe(33.3);

    // Top 10 sorting by each metric
    expect(result.topByTotalMinutes[0].id).toBe("u1");
    expect(result.topByFocusMinutes[0].id).toBe("u1");
    expect(result.topByRelaxMinutes[0].id).toBe("u2");
  });

  it("caps top leaderboard lists at 10 users", () => {
    const users = Array.from({ length: 15 }, (_, idx) => ({
      id: `u-${idx}`,
      username: `user${idx}@gmail.com`,
      email: `user${idx}@gmail.com`,
      emailVerifiedAt: new Date(),
      createdAt: new Date(),
      sessions: [
        {
          status: "COMPLETED" as const,
          focusElapsedSec: (idx + 1) * 600,
          relaxElapsedSec: 0,
        },
      ],
    }));

    const result = aggregateAdminOverview(users);
    expect(result.users).toHaveLength(15);
    expect(result.topByTotalMinutes).toHaveLength(10);
    expect(result.topByTotalMinutes[0].id).toBe("u-14");
    expect(result.topByTotalMinutes[9].id).toBe("u-5");
  });
});
