// @vitest-environment node

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const { mockRequireAuth, mockPrisma } = vi.hoisted(() => {
  return {
    mockRequireAuth: vi.fn(),
    mockPrisma: {
      user: {
        findMany: vi.fn(),
      },
    },
  };
});

vi.mock("@/lib/auth", () => ({
  requireAuth: mockRequireAuth,
}));

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}));

import { GET } from "@/app/api/admin/overview/route";

describe("GET /api/admin/overview", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when unauthenticated", async () => {
    mockRequireAuth.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    });

    const res = await GET();
    expect(res.status).toBe(401);
  });

  it("returns 403 when authenticated as USER", async () => {
    mockRequireAuth.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    });

    const res = await GET();
    expect(res.status).toBe(403);
  });

  it("returns aggregated user stats for ADMIN", async () => {
    mockRequireAuth.mockResolvedValue({
      ok: true,
      user: { id: "admin-1", username: "imnothung", email: null, role: "ADMIN" },
    });

    mockPrisma.user.findMany.mockResolvedValue([
      {
        id: "u1",
        username: "alice@gmail.com",
        email: "alice@gmail.com",
        emailVerifiedAt: new Date("2026-12-01T00:00:00.000Z"),
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
        sessions: [
          { status: "COMPLETED", focusElapsedSec: 1200, relaxElapsedSec: 300 },
        ],
      },
    ]);

    const res = await GET();
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      summary: {
        totalUsers: number;
        totalMinutes: number;
        totalFocusMinutes: number;
        totalRelaxMinutes: number;
      };
      topByTotalMinutes: Array<{ username: string }>;
    };

    expect(body.summary.totalUsers).toBe(1);
    expect(body.summary.totalFocusMinutes).toBe(20);
    expect(body.summary.totalRelaxMinutes).toBe(5);
    expect(body.summary.totalMinutes).toBe(25);
    expect(body.topByTotalMinutes[0].username).toBe("alice@gmail.com");
  });
});
