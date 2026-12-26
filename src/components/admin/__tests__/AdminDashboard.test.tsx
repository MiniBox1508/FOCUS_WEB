import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { aggregateAdminOverview } from "@/lib/admin-stats";
import { AdminDashboardClient } from "../AdminDashboardClient";

vi.mock("recharts", async () => {
  const actual = await vi.importActual<typeof import("recharts")>("recharts");
  return {
    ...actual,
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div style={{ width: 500, height: 300 }}>{children}</div>
    ),
  };
});

describe("AdminDashboardClient", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders summary 3 minute categories, >=80% chart, top 10 leaderboard, and user table", async () => {
    const payload = aggregateAdminOverview([
      {
        id: "u1",
        username: "alice@gmail.com",
        email: "alice@gmail.com",
        emailVerifiedAt: new Date("2026-12-01T00:00:00.000Z"),
        createdAt: new Date("2026-12-01T00:00:00.000Z"),
        sessions: [
          { status: "COMPLETED", focusElapsedSec: 1800, relaxElapsedSec: 300 },
          { status: "COMPLETED", focusElapsedSec: 1200, relaxElapsedSec: 300 },
        ],
      },
      {
        id: "u2",
        username: "bob@yahoo.com.vn",
        email: "bob@yahoo.com.vn",
        emailVerifiedAt: new Date("2026-12-02T00:00:00.000Z"),
        createdAt: new Date("2026-12-02T00:00:00.000Z"),
        sessions: [
          { status: "INCOMPLETE", focusElapsedSec: 600, relaxElapsedSec: 1200 },
        ],
      },
    ]);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(payload), { status: 200 })),
    );

    render(<AdminDashboardClient />);

    await waitFor(() => {
      expect(screen.getAllByText("alice@gmail.com").length).toBeGreaterThanOrEqual(
        2,
      );
    });

    // 3 minute summary cards
    expect(
      screen.getByText("Tổng phút (Tập trung + Thư giãn)"),
    ).toBeInTheDocument();
    expect(screen.getByText("Tổng phút tập trung")).toBeInTheDocument();
    expect(screen.getByText("Tổng phút thư giãn")).toBeInTheDocument();

    // >=80% chart section
    expect(
      screen.getByText("Tỷ lệ người dùng hoàn thành ≥ 80%"),
    ).toBeInTheDocument();
    expect(screen.getAllByText("50%").length).toBeGreaterThanOrEqual(1);

    // Top 10 leaderboard switching criteria
    expect(
      screen.getByText("Bảng xếp hạng Top 10 người dùng"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Chỉ thư giãn" }));
    expect(
      screen.getByRole("tab", { name: "Chỉ thư giãn" }),
    ).toHaveAttribute("aria-selected", "true");

    // Search in user table
    fireEvent.change(screen.getByLabelText("Tìm kiếm người dùng"), {
      target: { value: "bob" },
    });
    expect(screen.getByText("Hiển thị 1 / 2 tài khoản user.")).toBeInTheDocument();
  });
});
