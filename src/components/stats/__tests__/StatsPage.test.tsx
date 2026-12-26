import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  aggregateSessionStats,
  isStatsPeriod,
  parseDateParam,
  type StatsSessionRecord,
} from "@/lib/stats";

vi.mock("recharts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("recharts")>();
  return {
    ...actual,
    ResponsiveContainer: ({
      children,
      height,
    }: {
      children: React.ReactElement<{ width?: number; height?: number }>;
      height?: number;
    }) => (
      <div data-testid="recharts-responsive-container">
        {React.isValidElement(children)
          ? React.cloneElement(children, {
              width: 600,
              height: typeof height === "number" ? height : 280,
            })
          : children}
      </div>
    ),
  };
});

import { AuthProvider } from "@/components/AuthProvider";
import { StatsPageClient } from "@/components/stats/StatsPageClient";

const TEST_USER = {
  id: "user-1",
  username: "user1@gmail.com",
  email: "user1@gmail.com",
  role: "USER" as const,
};

function StatsPage() {
  return (
    <AuthProvider initialUser={TEST_USER}>
      <StatsPageClient />
    </AuthProvider>
  );
}

function createJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function createSampleSessions(): StatsSessionRecord[] {
  return [
    {
      id: "sess-focus-done",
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
      startedAt: "2026-12-25T08:00:00.000Z",
      endedAt: "2026-12-25T08:25:00.000Z",
    },
    {
      id: "sess-both-incomplete",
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
      startedAt: "2026-12-25T09:00:00.000Z",
      endedAt: "2026-12-25T09:35:00.000Z",
      batchId: "batch-xyz",
      batchOrder: 1,
      batchSize: 2,
    },
    {
      id: "sess-relax-incomplete",
      mode: "RELAX_ONLY",
      status: "INCOMPLETE",
      focusDurationSec: 0,
      focusElapsedSec: 0,
      focusStatus: "NOT_APPLICABLE",
      focusProgressPct: 0,
      relaxDurationSec: 600,
      relaxElapsedSec: 180,
      relaxStatus: "INCOMPLETE",
      relaxProgressPct: 30,
      startedAt: "2026-12-24T14:00:00.000Z",
      endedAt: "2026-12-24T14:03:00.000Z",
    },
  ];
}

function mockStatsFetch(sessions: StatsSessionRecord[]) {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL): Promise<Response> => {
      const rawUrl = typeof input === "string" ? input : input.toString();
      const url = new URL(rawUrl, "http://localhost");

      if (url.pathname === "/api/stats") {
        const rawPeriod = url.searchParams.get("period") ?? "day";
        const rawDate = url.searchParams.get("date");
        const period = isStatsPeriod(rawPeriod) ? rawPeriod : "day";
        const anchorDate = parseDateParam(rawDate) ?? new Date("2026-12-25T00:00:00.000Z");
        const payload = aggregateSessionStats(sessions, period, anchorDate);
        return createJsonResponse(payload, 200);
      }

      return createJsonResponse({ error: "Not found" }, 404);
    },
  );

  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("StatsPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-25T10:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("hiển thị dropdown đủ 4 mốc (Ngày/Tuần/Tháng/Năm) và gọi lại API đúng tham số khi đổi mốc hoặc điều hướng", async () => {
    const fetchMock = mockStatsFetch(createSampleSessions());
    render(<StatsPage />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/stats?period=day&date=2026-12-25",
        expect.objectContaining({ cache: "no-store" }),
      );
    });

    const select = screen.getByRole("combobox", { name: "Chọn mốc thống kê" });
    const options = within(select).getAllByRole("option");
    expect(options.map((opt) => opt.textContent)).toEqual([
      "Ngày",
      "Tuần",
      "Tháng",
      "Năm",
    ]);

    expect(screen.getByTestId("stats-range-label")).toHaveTextContent(
      "25/12/2026",
    );
    expect(screen.getByRole("button", { name: "Hiện tại" })).toBeDisabled();

    // Đổi sang Tuần
    fireEvent.change(select, { target: { value: "week" } });
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/stats?period=week&date=2026-12-25",
        expect.objectContaining({ cache: "no-store" }),
      );
    });
    expect(screen.getByTestId("stats-range-label")).toHaveTextContent(
      "21/12 - 27/12/2026",
    );

    // Đổi sang Tháng
    fireEvent.change(select, { target: { value: "month" } });
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/stats?period=month&date=2026-12-25",
        expect.objectContaining({ cache: "no-store" }),
      );
    });
    expect(screen.getByTestId("stats-range-label")).toHaveTextContent(
      "Tháng 12/2026",
    );

    // Đổi sang Năm
    fireEvent.change(select, { target: { value: "year" } });
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/stats?period=year&date=2026-12-25",
        expect.objectContaining({ cache: "no-store" }),
      );
    });
    expect(screen.getByTestId("stats-range-label")).toHaveTextContent(
      "Năm 2026",
    );

    // Quay về Ngày rồi nhấn Mốc trước / Mốc sau
    fireEvent.change(select, { target: { value: "day" } });
    await waitFor(() => {
      expect(screen.getByTestId("stats-range-label")).toHaveTextContent(
        "25/12/2026",
      );
    });

    fireEvent.click(screen.getByRole("button", { name: "Mốc trước" }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/stats?period=day&date=2026-12-24",
        expect.objectContaining({ cache: "no-store" }),
      );
    });
    expect(screen.getByTestId("stats-range-label")).toHaveTextContent(
      "24/12/2026",
    );
    expect(screen.getByRole("button", { name: "Hiện tại" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Mốc sau" }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/stats?period=day&date=2026-12-25",
        expect.objectContaining({ cache: "no-store" }),
      );
    });
    expect(screen.getByRole("button", { name: "Hiện tại" })).toBeDisabled();
  });

  it("hiển thị chính xác thẻ tổng quan, biểu đồ và chi tiết phiên Đã hoàn thành / Chưa hoàn thành kèm %", async () => {
    mockStatsFetch(createSampleSessions());
    render(<StatsPage />);

    // Đợi dữ liệu tuần (có đủ cả 3 phiên FOCUS_ONLY, BOTH, RELAX_ONLY)
    const select = screen.getByRole("combobox", { name: "Chọn mốc thống kê" });
    fireEvent.change(select, { target: { value: "week" } });

    await waitFor(() => {
      expect(screen.getByTestId("summary-total-sessions")).toHaveTextContent("3");
    });

    expect(screen.getByTestId("summary-total-sessions")).toHaveTextContent(
      "Tỷ lệ hoàn thành: 33.3%",
    );
    expect(screen.getByTestId("summary-completed-sessions")).toHaveTextContent(
      "1",
    );
    expect(screen.getByTestId("summary-incomplete-sessions")).toHaveTextContent(
      "2",
    );
    expect(screen.getByTestId("summary-total-time")).toHaveTextContent(
      "Tập trung: 55 phút",
    );
    expect(screen.getByTestId("summary-total-time")).toHaveTextContent(
      "Thư giãn: 8 phút",
    );

    // Chuyển đổi tab biểu đồ giữa Thời gian (phút) và Số phiên
    const minutesBtn = screen.getByRole("button", { name: "Thời gian (phút)" });
    const sessionsBtn = screen.getByRole("button", { name: "Số phiên" });
    expect(minutesBtn).toHaveAttribute("aria-pressed", "true");
    expect(sessionsBtn).toHaveAttribute("aria-pressed", "false");
    expect(
      screen.getByTestId("recharts-responsive-container"),
    ).toBeInTheDocument();

    fireEvent.click(sessionsBtn);
    expect(minutesBtn).toHaveAttribute("aria-pressed", "false");
    expect(sessionsBtn).toHaveAttribute("aria-pressed", "true");

    // Kiểm tra từng item chi tiết trong lịch sử
    const focusDoneItem = screen.getByTestId("session-item-sess-focus-done");
    expect(focusDoneItem).toHaveTextContent("Chỉ tập trung");
    expect(focusDoneItem).toHaveTextContent("Đã hoàn thành");
    expect(
      within(focusDoneItem).getByTestId("session-sess-focus-done-focus"),
    ).toHaveTextContent("100%");
    expect(
      within(focusDoneItem).queryByTestId("session-sess-focus-done-relax"),
    ).not.toBeInTheDocument();

    const bothIncompleteItem = screen.getByTestId(
      "session-item-sess-both-incomplete",
    );
    expect(bothIncompleteItem).toHaveTextContent("Cả hai");
    expect(bothIncompleteItem).toHaveTextContent("Đợt · Phiên 1/2");
    expect(bothIncompleteItem).toHaveTextContent("Chưa hoàn thành");
    expect(focusDoneItem).not.toHaveTextContent("Đợt · Phiên");
    expect(
      within(bothIncompleteItem).getByTestId(
        "session-sess-both-incomplete-focus",
      ),
    ).toHaveTextContent("Đã hoàn thành · 100%");
    expect(
      within(bothIncompleteItem).getByTestId(
        "session-sess-both-incomplete-relax",
      ),
    ).toHaveTextContent("Chưa hoàn thành · 50%");

    const relaxIncompleteItem = screen.getByTestId(
      "session-item-sess-relax-incomplete",
    );
    expect(relaxIncompleteItem).toHaveTextContent("Chỉ thư giãn");
    expect(relaxIncompleteItem).toHaveTextContent("Chưa hoàn thành");
    expect(
      within(relaxIncompleteItem).queryByTestId(
        "session-sess-relax-incomplete-focus",
      ),
    ).not.toBeInTheDocument();
    expect(
      within(relaxIncompleteItem).getByTestId(
        "session-sess-relax-incomplete-relax",
      ),
    ).toHaveTextContent("Chưa hoàn thành · 30%");
  });

  it("hiển thị trạng thái rỗng khi chưa có phiên nào trong mốc chọn", async () => {
    mockStatsFetch([]);
    render(<StatsPage />);

    await waitFor(() => {
      expect(screen.getByTestId("session-history-empty")).toBeInTheDocument();
    });

    expect(screen.getByTestId("summary-total-sessions")).toHaveTextContent("0");
    expect(screen.getByTestId("summary-completed-sessions")).toHaveTextContent(
      "0",
    );
    expect(screen.getByTestId("summary-incomplete-sessions")).toHaveTextContent(
      "0",
    );
    expect(screen.getByTestId("stats-chart-empty")).toHaveTextContent(
      "Chưa có dữ liệu biểu đồ trong mốc thời gian này.",
    );
    expect(screen.getByTestId("session-history-empty")).toHaveTextContent(
      "Chưa có phiên nào trong mốc thời gian này",
    );
    expect(
      screen.getByRole("link", { name: "Bắt đầu phiên mới" }),
    ).toHaveAttribute("href", "/timer");
  });

  it("hiển thị thông báo lỗi khi API thất bại và tải lại thành công khi nhấn Thử lại", async () => {
    let callCount = 0;
    const fetchMock = vi.fn(async (): Promise<Response> => {
      callCount += 1;
      if (callCount === 1) {
        return createJsonResponse({ error: "Lỗi máy chủ nội bộ" }, 500);
      }
      const payload = aggregateSessionStats(
        createSampleSessions(),
        "day",
        new Date("2026-12-25T00:00:00.000Z"),
      );
      return createJsonResponse(payload, 200);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<StatsPage />);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("Lỗi máy chủ nội bộ");
    });

    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));

    await waitFor(() => {
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.getByTestId("summary-total-sessions")).toHaveTextContent(
        "2",
      );
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

describe("StatsPage guest mode", () => {
  it("prompts guest to sign in and does not call /api/stats", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(
      <AuthProvider initialUser={null}>
        <StatsPageClient />
      </AuthProvider>,
    );

    expect(
      screen.getByText("Đăng nhập để xem thống kê cá nhân"),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
