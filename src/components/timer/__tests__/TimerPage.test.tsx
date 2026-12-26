import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/AuthProvider";
import { TimerPageClient } from "@/components/timer/TimerPageClient";
import { Navbar } from "@/components/Navbar";
import { SoundProvider } from "@/components/SoundProvider";
import * as soundModule from "@/lib/sound";
import {
  PENDING_INTERRUPT_STORAGE_KEY,
  type PendingInterruptRecord,
} from "@/hooks/useTimerSession";

const TEST_USER = {
  id: "user-1",
  username: "user1@gmail.com",
  email: "user1@gmail.com",
  role: "USER" as const,
};

function TimerPage() {
  return (
    <AuthProvider initialUser={TEST_USER}>
      <TimerPageClient />
    </AuthProvider>
  );
}

vi.mock("next/navigation", () => ({
  usePathname: () => "/timer",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

function createJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockSessionFetch(sessionId = "sess-1") {
  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";

      if (url === "/api/sessions" && method === "POST") {
        return createJsonResponse({ session: { id: sessionId } }, 201);
      }

      if (url.startsWith("/api/sessions/") && method === "PATCH") {
        return createJsonResponse({ session: { id: sessionId } }, 200);
      }

      if (url.endsWith("/interrupt") && method === "POST") {
        return createJsonResponse({ session: { id: sessionId, status: "INCOMPLETE" } }, 200);
      }

      return createJsonResponse({}, 200);
    },
  );

  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

function parseFetchBody(call: [input: RequestInfo | URL, init?: RequestInit]) {
  const body = call[1]?.body;
  return typeof body === "string" ? JSON.parse(body) : null;
}

describe("TimerPage", () => {
  const originalSendBeacon = navigator.sendBeacon;

  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      writable: true,
      value: vi.fn(() => true),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      writable: true,
      value: originalSendBeacon,
    });
  });

  it("chọn đủ 3 chế độ phiên và ẩn/hiện phần cài đặt thời gian tương ứng", () => {
    render(<TimerPage />);

    // Mặc định: BOTH hiển thị cả hai phần
    expect(screen.getByTestId("focus-settings-section")).toBeInTheDocument();
    expect(screen.getByTestId("relax-settings-section")).toBeInTheDocument();
    expect(screen.getByTestId("timer-countdown")).toHaveTextContent("25:00");

    // Chỉ tập trung
    fireEvent.click(screen.getByRole("radio", { name: /Chỉ tập trung/i }));
    expect(screen.getByTestId("focus-settings-section")).toBeInTheDocument();
    expect(screen.queryByTestId("relax-settings-section")).not.toBeInTheDocument();
    expect(screen.getByTestId("timer-countdown")).toHaveTextContent("25:00");

    // Chỉ thư giãn
    fireEvent.click(screen.getByRole("radio", { name: /Chỉ thư giãn/i }));
    expect(screen.queryByTestId("focus-settings-section")).not.toBeInTheDocument();
    expect(screen.getByTestId("relax-settings-section")).toBeInTheDocument();
    expect(screen.getByTestId("timer-countdown")).toHaveTextContent("05:00");

    // Quay lại Cả tập trung & thư giãn
    fireEvent.click(
      screen.getByRole("radio", { name: /Cả tập trung & thư giãn/i }),
    );
    expect(screen.getByTestId("focus-settings-section")).toBeInTheDocument();
    expect(screen.getByTestId("relax-settings-section")).toBeInTheDocument();
  });

  it("chọn mốc thời gian có sẵn, nhập thời gian tự chỉ định và kiểm tra lỗi validate", () => {
    const fetchMock = mockSessionFetch();
    render(<TimerPage />);

    const focusSection = screen.getByTestId("focus-settings-section");

    // Chọn mốc Focus có sẵn
    fireEvent.click(within(focusSection).getByRole("button", { name: "45 phút" }));
    expect(screen.getByTestId("timer-countdown")).toHaveTextContent("45:00");

    fireEvent.click(
      within(focusSection).getByRole("button", { name: "1 giờ 30p" }),
    );
    expect(screen.getByTestId("timer-countdown")).toHaveTextContent("1:30:00");

    // Tự chỉ định Focus
    fireEvent.click(within(focusSection).getByRole("button", { name: "Tự chỉ định" }));
    const customFocusInput = screen.getByLabelText("Số phút tập trung tự chỉ định");
    fireEvent.change(customFocusInput, { target: { value: "50" } });
    expect(screen.getByTestId("timer-countdown")).toHaveTextContent("50:00");

    // Kiểm tra validate khi nhập 0
    fireEvent.change(customFocusInput, { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu" }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Thời gian tập trung phải từ 1 đến 360 phút",
    );
    expect(fetchMock).not.toHaveBeenCalled();

    // Chuyển sang Chỉ thư giãn và chọn mốc + tự chỉ định
    fireEvent.click(screen.getByRole("radio", { name: /Chỉ thư giãn/i }));
    const relaxSection = screen.getByTestId("relax-settings-section");
    fireEvent.click(within(relaxSection).getByRole("button", { name: "15 phút" }));
    expect(screen.getByTestId("timer-countdown")).toHaveTextContent("15:00");

    fireEvent.click(within(relaxSection).getByRole("button", { name: "Tự chỉ định" }));
    const customRelaxInput = screen.getByLabelText("Số phút thư giãn tự chỉ định");
    fireEvent.change(customRelaxInput, { target: { value: "12" } });
    expect(screen.getByTestId("timer-countdown")).toHaveTextContent("12:00");
  });

  it("hỗ trợ Bắt đầu, đếm ngược theo Date.now(), Tạm dừng và Tiếp tục", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-25T10:00:00.000Z"));
    const fetchMock = mockSessionFetch("sess-1");

    render(<TimerPage />);

    fireEvent.click(screen.getByRole("radio", { name: /Chỉ tập trung/i }));
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu" }));
    await flushMicrotasks();

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/sessions",
      expect.objectContaining({ method: "POST" }),
    );
    expect(parseFetchBody(fetchMock.mock.calls[0])).toMatchObject({
      mode: "FOCUS_ONLY",
      focusDurationSec: 1500,
      relaxDurationSec: 0,
    });

    // Tiến 60 giây -> còn 24:00
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByTestId("timer-countdown")).toHaveTextContent("24:00");

    // Tạm dừng -> gửi PATCH focusElapsedSec: 60
    fireEvent.click(screen.getByRole("button", { name: "Tạm dừng" }));
    await flushMicrotasks();

    const pauseCall = fetchMock.mock.calls.find(
      (call) =>
        call[0] === "/api/sessions/sess-1" &&
        call[1]?.method === "PATCH" &&
        parseFetchBody(call)?.focusElapsedSec === 60,
    );
    expect(pauseCall).toBeDefined();

    // Khi đang tạm dừng, thời gian trôi thêm không làm giảm đồng hồ
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByTestId("timer-countdown")).toHaveTextContent("24:00");

    // Tiếp tục -> tiến 30 giây -> còn 23:30
    fireEvent.click(screen.getByRole("button", { name: "Tiếp tục" }));
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(screen.getByTestId("timer-countdown")).toHaveTextContent("23:30");
  });

  it("hỗ trợ Tua nhanh / Tua lùi mặc định 5 phút, bước nhảy tuỳ chỉnh, chuyển phase và Kết thúc sớm", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-25T10:00:00.000Z"));
    const fetchMock = mockSessionFetch("sess-1");

    render(<TimerPage />);

    // Cấu hình BOTH: 25p tập trung, 10p thư giãn
    const relaxSection = screen.getByTestId("relax-settings-section");
    fireEvent.click(within(relaxSection).getByRole("button", { name: "10 phút" }));

    // Nút mặc định hiển thị 5 phút
    expect(
      screen.getByRole("button", { name: "Tua lùi (-5 phút)" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Tua nhanh (+5 phút)" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu" }));
    await flushMicrotasks();

    // Tua nhanh +5p -> 20:00
    fireEvent.click(screen.getByRole("button", { name: "Tua nhanh (+5 phút)" }));
    await flushMicrotasks();
    expect(screen.getByTestId("timer-countdown")).toHaveTextContent("20:00");
    expect(
      fetchMock.mock.calls.some(
        (call) =>
          call[0] === "/api/sessions/sess-1" &&
          call[1]?.method === "PATCH" &&
          parseFetchBody(call)?.focusElapsedSec === 300,
      ),
    ).toBe(true);

    // Tua lùi -5p -> 25:00
    fireEvent.click(screen.getByRole("button", { name: "Tua lùi (-5 phút)" }));
    await flushMicrotasks();
    expect(screen.getByTestId("timer-countdown")).toHaveTextContent("25:00");

    // Đổi bước nhảy sang 10 phút -> Tua nhanh -> 15:00
    const stepInput = screen.getByLabelText("Bước nhảy (phút)");
    fireEvent.change(stepInput, { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: "Tua nhanh (+10 phút)" }));
    await flushMicrotasks();
    expect(screen.getByTestId("timer-countdown")).toHaveTextContent("15:00");
    expect(
      fetchMock.mock.calls.some(
        (call) =>
          call[0] === "/api/sessions/sess-1" &&
          call[1]?.method === "PATCH" &&
          parseFetchBody(call)?.focusElapsedSec === 600,
      ),
    ).toBe(true);

    // Đổi bước nhảy sang 20 phút -> Tua nhanh vượt hết Tập trung -> chuyển sang Thư giãn (10:00)
    fireEvent.change(stepInput, { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Tua nhanh (+20 phút)" }));
    await flushMicrotasks();
    expect(screen.getByTestId("timer-countdown")).toHaveTextContent("10:00");
    expect(screen.getByLabelText("Tiến độ 2 giai đoạn")).toHaveTextContent(
      "1. Tập trung100%",
    );

    // Kết thúc sớm -> PATCH status INCOMPLETE, mở khoá cài đặt và hiện thông báo
    fireEvent.click(screen.getByRole("button", { name: "Kết thúc sớm" }));
    await flushMicrotasks();

    const endEarlyCall = fetchMock.mock.calls.find(
      (call) =>
        call[0] === "/api/sessions/sess-1" &&
        call[1]?.method === "PATCH" &&
        parseFetchBody(call)?.status === "INCOMPLETE",
    );
    expect(endEarlyCall).toBeDefined();
    expect(screen.getByRole("status")).toHaveTextContent(
      "Đã kết thúc phiên sớm",
    );
    expect(screen.getByRole("button", { name: "Bắt đầu" })).toBeEnabled();
    expect(
      screen.getByRole("radio", { name: /Chỉ tập trung/i }),
    ).toBeEnabled();
  });

  it("gửi sendBeacon INCOMPLETE đúng % khi kích hoạt pagehide (và khử trùng trước beforeunload) trong chế độ BOTH", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-25T10:00:00.000Z"));
    mockSessionFetch("sess-1");
    const sendBeaconMock = navigator.sendBeacon as ReturnType<typeof vi.fn>;

    render(<TimerPage />);

    // BOTH: Focus 25p (1500s), Relax 10p (600s)
    const relaxSection = screen.getByTestId("relax-settings-section");
    fireEvent.click(within(relaxSection).getByRole("button", { name: "10 phút" }));

    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu" }));
    await flushMicrotasks();

    // Tua vượt hết Focus (100%)
    const stepInput = screen.getByLabelText("Bước nhảy (phút)");
    fireEvent.change(stepInput, { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: "Tua nhanh (+25 phút)" }));
    await flushMicrotasks();

    // Tiến 180s trong Relax (180 / 600 = 30%)
    act(() => {
      vi.advanceTimersByTime(180_000);
    });

    // Bắn pagehide rồi beforeunload liên tiếp
    fireEvent(window, new Event("pagehide"));
    fireEvent(window, new Event("beforeunload"));

    expect(sendBeaconMock).toHaveBeenCalledTimes(1);
    const [url, rawPayload] = sendBeaconMock.mock.calls[0];
    expect(url).toBe("/api/sessions/sess-1/interrupt");
    expect(JSON.parse(rawPayload)).toMatchObject({
      status: "INCOMPLETE",
      mode: "BOTH",
      focusDurationSec: 1500,
      focusElapsedSec: 1500,
      focusStatus: "COMPLETED",
      focusProgressPct: 100,
      relaxDurationSec: 600,
      relaxElapsedSec: 180,
      relaxStatus: "INCOMPLETE",
      relaxProgressPct: 30,
    });

    // Kiểm tra bản dự phòng localStorage
    const savedRaw = window.localStorage.getItem(PENDING_INTERRUPT_STORAGE_KEY);
    expect(savedRaw).not.toBeNull();
    const saved = JSON.parse(savedRaw as string) as PendingInterruptRecord;
    expect(saved).toMatchObject({
      sessionId: "sess-1",
      status: "INCOMPLETE",
      focusProgressPct: 100,
      relaxProgressPct: 30,
      beaconSent: true,
    });
  });

  it("gửi sendBeacon INCOMPLETE đúng % khi kích hoạt beforeunload trong chế độ FOCUS_ONLY", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-25T10:00:00.000Z"));
    mockSessionFetch("sess-focus");
    const sendBeaconMock = navigator.sendBeacon as ReturnType<typeof vi.fn>;

    render(<TimerPage />);

    fireEvent.click(screen.getByRole("radio", { name: /Chỉ tập trung/i }));
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu" }));
    await flushMicrotasks();

    // Tiến 300s / 1500s = 20%
    act(() => {
      vi.advanceTimersByTime(300_000);
    });

    fireEvent(window, new Event("beforeunload"));

    expect(sendBeaconMock).toHaveBeenCalledTimes(1);
    const [url, rawPayload] = sendBeaconMock.mock.calls[0];
    expect(url).toBe("/api/sessions/sess-focus/interrupt");
    expect(JSON.parse(rawPayload)).toMatchObject({
      status: "INCOMPLETE",
      mode: "FOCUS_ONLY",
      focusDurationSec: 1500,
      focusElapsedSec: 300,
      focusStatus: "INCOMPLETE",
      focusProgressPct: 20,
      relaxStatus: "NOT_APPLICABLE",
      relaxProgressPct: 0,
    });
  });

  it("khôi phục phiên bị gián đoạn từ localStorage khi tải lại trang và đồng bộ lại qua API interrupt", async () => {
    const fetchMock = mockSessionFetch("sess-prev");
    const pendingRecord: PendingInterruptRecord = {
      sessionId: "sess-prev",
      mode: "BOTH",
      focusDurationSec: 1500,
      focusElapsedSec: 1500,
      relaxDurationSec: 600,
      relaxElapsedSec: 180,
      status: "INCOMPLETE",
      focusStatus: "COMPLETED",
      focusProgressPct: 100,
      relaxStatus: "INCOMPLETE",
      relaxProgressPct: 30,
      endedAt: "2026-12-25T10:28:00.000Z",
      beaconSent: false,
    };
    window.localStorage.setItem(
      PENDING_INTERRUPT_STORAGE_KEY,
      JSON.stringify(pendingRecord),
    );

    render(<TimerPage />);
    await flushMicrotasks();

    // Gọi API interrupt đồng bộ bù
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/sessions/sess-prev/interrupt",
      expect.objectContaining({
        method: "POST",
        headers: { "Content-Type": "application/json" },
      }),
    );
    expect(parseFetchBody(fetchMock.mock.calls[0])).toEqual({
      focusElapsedSec: 1500,
      relaxElapsedSec: 180,
      endedAt: "2026-12-25T10:28:00.000Z",
    });

    // Đã xoá bản ghi khỏi localStorage
    expect(
      window.localStorage.getItem(PENDING_INTERRUPT_STORAGE_KEY),
    ).toBeNull();

    // Hiển thị thông báo kèm % và sẵn sàng cho phiên mới
    const statusNotice = screen.getByRole("status");
    expect(statusNotice).toHaveTextContent(
      "Phiên trước đã được ghi nhận (Chưa hoàn thành)",
    );
    expect(statusNotice).toHaveTextContent("Tập trung: 100%");
    expect(statusNotice).toHaveTextContent("Thư giãn: 30%");
    expect(screen.getByRole("button", { name: "Bắt đầu" })).toBeEnabled();
  });

  it("phát đúng âm thanh khi bắt đầu, chuyển giai đoạn, hoàn thành và kết thúc sớm", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-25T10:00:00.000Z"));
    mockSessionFetch("sess-sound");

    const startSpy = vi
      .spyOn(soundModule, "playSessionStartSound")
      .mockImplementation(() => {});
    const transitionSpy = vi
      .spyOn(soundModule, "playPhaseTransitionSound")
      .mockImplementation(() => {});
    const endSpy = vi
      .spyOn(soundModule, "playSessionEndSound")
      .mockImplementation(() => {});

    render(<TimerPage />);

    // Phiên 1: BOTH (25p focus, 5p relax) -> tua qua focus (transition) -> hoàn thành
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu" }));
    await flushMicrotasks();
    expect(startSpy).toHaveBeenCalledTimes(1);
    expect(startSpy).toHaveBeenLastCalledWith("BOTH");

    const stepInput = screen.getByLabelText("Bước nhảy (phút)");
    fireEvent.change(stepInput, { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: "Tua nhanh (+25 phút)" }));
    await flushMicrotasks();
    expect(transitionSpy).toHaveBeenCalledTimes(1);

    // Tua hết 5p thư giãn -> hoàn thành
    fireEvent.change(stepInput, { target: { value: "5" } });
    fireEvent.click(screen.getByRole("button", { name: "Tua nhanh (+5 phút)" }));
    await flushMicrotasks();
    expect(endSpy).toHaveBeenCalledTimes(1);
    expect(endSpy).toHaveBeenLastCalledWith("BOTH", "completed");

    // Phiên 2: tự động chuyển pha theo đồng hồ thật (advanceTimersByTime) rồi kết thúc sớm
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu" }));
    await flushMicrotasks();
    expect(startSpy).toHaveBeenCalledTimes(2);
    expect(startSpy).toHaveBeenLastCalledWith("BOTH");

    act(() => {
      vi.advanceTimersByTime(25 * 60 * 1000);
    });
    expect(transitionSpy).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole("button", { name: "Kết thúc sớm" }));
    await flushMicrotasks();
    expect(endSpy).toHaveBeenCalledTimes(2);
    expect(endSpy).toHaveBeenLastCalledWith("BOTH", "early");

    // Phiên 3: FOCUS_ONLY -> bắt đầu & hoàn thành truyền đúng mode FOCUS_ONLY
    fireEvent.click(screen.getByRole("radio", { name: /Chỉ tập trung/i }));
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu" }));
    await flushMicrotasks();
    expect(startSpy).toHaveBeenLastCalledWith("FOCUS_ONLY");
    act(() => {
      vi.advanceTimersByTime(25 * 60 * 1000);
    });
    expect(endSpy).toHaveBeenLastCalledWith("FOCUS_ONLY", "completed");

    // Phiên 4: RELAX_ONLY -> bắt đầu & hoàn thành truyền đúng mode RELAX_ONLY
    fireEvent.click(screen.getByRole("radio", { name: /Chỉ thư giãn/i }));
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu" }));
    await flushMicrotasks();
    expect(startSpy).toHaveBeenLastCalledWith("RELAX_ONLY");
    act(() => {
      vi.advanceTimersByTime(5 * 60 * 1000);
    });
    expect(endSpy).toHaveBeenLastCalledWith("RELAX_ONLY", "completed");
  });

  it("không phát âm thanh khi khôi phục phiên bị gián đoạn từ localStorage", async () => {
    mockSessionFetch("sess-prev");
    const startSpy = vi
      .spyOn(soundModule, "playSessionStartSound")
      .mockImplementation(() => {});
    const transitionSpy = vi
      .spyOn(soundModule, "playPhaseTransitionSound")
      .mockImplementation(() => {});
    const endSpy = vi
      .spyOn(soundModule, "playSessionEndSound")
      .mockImplementation(() => {});

    const pendingRecord: PendingInterruptRecord = {
      sessionId: "sess-prev",
      mode: "FOCUS_ONLY",
      focusDurationSec: 1500,
      focusElapsedSec: 600,
      relaxDurationSec: 0,
      relaxElapsedSec: 0,
      status: "INCOMPLETE",
      focusStatus: "INCOMPLETE",
      focusProgressPct: 40,
      relaxStatus: "NOT_APPLICABLE",
      relaxProgressPct: 0,
      endedAt: "2026-12-25T10:10:00.000Z",
      beaconSent: false,
    };
    window.localStorage.setItem(
      PENDING_INTERRUPT_STORAGE_KEY,
      JSON.stringify(pendingRecord),
    );

    render(<TimerPage />);
    await flushMicrotasks();

    expect(startSpy).not.toHaveBeenCalled();
    expect(transitionSpy).not.toHaveBeenCalled();
    expect(endSpy).not.toHaveBeenCalled();
  });

  it("không phát âm thanh khi đã tắt tiếng qua Navbar", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-25T10:00:00.000Z"));
    mockSessionFetch("sess-muted");

    const startSpy = vi
      .spyOn(soundModule, "playSessionStartSound")
      .mockImplementation(() => {});
    const transitionSpy = vi
      .spyOn(soundModule, "playPhaseTransitionSound")
      .mockImplementation(() => {});
    const endSpy = vi
      .spyOn(soundModule, "playSessionEndSound")
      .mockImplementation(() => {});

    render(
      <SoundProvider>
        <Navbar />
        <TimerPage />
      </SoundProvider>,
    );

    fireEvent.click(
      screen.getByRole("button", { name: "Điều chỉnh âm thanh" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Tắt âm thanh" }));

    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu" }));
    await flushMicrotasks();

    const stepInput = screen.getByLabelText("Bước nhảy (phút)");
    fireEvent.change(stepInput, { target: { value: "25" } });
    fireEvent.click(screen.getByRole("button", { name: "Tua nhanh (+25 phút)" }));
    await flushMicrotasks();

    fireEvent.click(screen.getByRole("button", { name: "Kết thúc sớm" }));
    await flushMicrotasks();

    // Bật lại rồi kéo slider về 0 cũng chặn toàn bộ âm thanh
    fireEvent.click(screen.getByRole("button", { name: "Bật âm thanh" }));
    fireEvent.change(screen.getByRole("slider", { name: "Âm lượng" }), {
      target: { value: "0" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu" }));
    await flushMicrotasks();

    expect(startSpy).not.toHaveBeenCalled();
    expect(transitionSpy).not.toHaveBeenCalled();
    expect(endSpy).not.toHaveBeenCalled();
  });

  it("cho phép tạo nhiều phiên trộn chế độ và xoá phiên", () => {
    render(<TimerPage />);

    // Mặc định có 1 phiên BOTH
    expect(screen.getByTestId("session-draft-card-0")).toHaveTextContent(
      "Cả tập trung & thư giãn",
    );

    // Thêm 1 phiên Chỉ thư giãn và 1 phiên Chỉ tập trung
    fireEvent.click(screen.getByRole("button", { name: /^Chỉ thư giãn$/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Chỉ tập trung$/i }));

    expect(screen.getByTestId("session-draft-card-0")).toHaveTextContent("#1");
    expect(screen.getByTestId("session-draft-card-1")).toHaveTextContent(
      "Chỉ thư giãn",
    );
    expect(screen.getByTestId("session-draft-card-2")).toHaveTextContent(
      "Chỉ tập trung",
    );
    expect(screen.getByText("3 phiên · Tổng dự kiến")).toBeInTheDocument();

    // Xoá phiên #2
    fireEvent.click(screen.getByRole("button", { name: "Xoá Phiên #2" }));
    expect(screen.queryByTestId("session-draft-card-2")).not.toBeInTheDocument();
    expect(screen.getByTestId("session-draft-card-1")).toHaveTextContent(
      "Chỉ tập trung",
    );
  });

  it("Ví dụ 1: 2 phiên BOTH — chỉ hiện ô tích sao chép ở phiên #2 sau khi bấm OK ở phiên #1", () => {
    render(<TimerPage />);

    // Thêm phiên #2 cùng loại BOTH
    fireEvent.click(
      screen.getByRole("button", { name: /^Cả tập trung & thư giãn$/i }),
    );

    // Mở phiên #2 khi phiên #1 CHƯA bấm OK -> không hiện ô tích sao chép
    fireEvent.click(screen.getByRole("button", { name: "Mở thiết lập Phiên #2" }));
    expect(
      screen.queryByRole("checkbox", { name: /Sao chép thời gian/i }),
    ).not.toBeInTheDocument();

    // Quay lại phiên #1, chọn 45p tập trung + 10p thư giãn rồi bấm OK
    fireEvent.click(screen.getByRole("button", { name: "Mở thiết lập Phiên #1" }));
    fireEvent.click(
      within(screen.getByTestId("focus-settings-section")).getByRole("button", {
        name: "45 phút",
      }),
    );
    fireEvent.click(
      within(screen.getByTestId("relax-settings-section")).getByRole("button", {
        name: "10 phút",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "OK" }));

    // Tự mở phiên #2 và hiển thị ô tích sao chép từ Phiên #1
    const copyCheckbox = screen.getByRole("checkbox", {
      name: /Sao chép thời gian từ Phiên #1 ở trên \(45p tập trung · 10p thư giãn\)/i,
    });
    expect(copyCheckbox).not.toBeChecked();

    // Tích vào -> sao chép đúng 45p / 10p
    fireEvent.click(copyCheckbox);
    expect(copyCheckbox).toBeChecked();
    expect(screen.getByTestId("session-draft-card-1")).toHaveTextContent(
      "45p tập trung · 10p thư giãn",
    );

    // Bỏ tích và chỉnh độc lập -> giữ nguyên hoặc đổi sang 30p
    fireEvent.click(copyCheckbox);
    expect(copyCheckbox).not.toBeChecked();
    fireEvent.click(
      within(screen.getByTestId("focus-settings-section")).getByRole("button", {
        name: "30 phút",
      }),
    );
    expect(screen.getByTestId("session-draft-card-1")).toHaveTextContent(
      "30p tập trung · 10p thư giãn",
    );
    expect(screen.getByTestId("session-draft-card-0")).toHaveTextContent(
      "45p tập trung · 10p thư giãn",
    );
  });

  it("Ví dụ 2: 3 phiên BOTH + RELAX_ONLY + BOTH — không hiện ô tích cho RELAX_ONLY đầu tiên, hiện cho BOTH thứ hai", () => {
    render(<TimerPage />);

    // Phiên #1 (BOTH): chọn 45p/10p rồi bấm OK
    fireEvent.click(screen.getByRole("button", { name: /^Chỉ thư giãn$/i }));
    fireEvent.click(
      screen.getByRole("button", { name: /^Cả tập trung & thư giãn$/i }),
    );

    fireEvent.click(
      within(screen.getByTestId("focus-settings-section")).getByRole("button", {
        name: "45 phút",
      }),
    );
    fireEvent.click(
      within(screen.getByTestId("relax-settings-section")).getByRole("button", {
        name: "10 phút",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "OK" }));

    // Đang tự mở Phiên #2 (RELAX_ONLY) -> không có ô tích sao chép
    expect(
      screen.getByRole("radio", { name: /Chỉ thư giãn/i }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      screen.queryByRole("checkbox", { name: /Sao chép thời gian/i }),
    ).not.toBeInTheDocument();

    // Bấm OK cho Phiên #2 -> tự mở Phiên #3 (BOTH) -> hiện ô tích sao chép từ Phiên #1
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    const copyCheckbox = screen.getByRole("checkbox", {
      name: /Sao chép thời gian từ Phiên #1 ở trên \(45p tập trung · 10p thư giãn\)/i,
    });
    expect(copyCheckbox).toBeInTheDocument();
  });

  it("kéo thả đổi thứ tự dọc cập nhật đồng hồ xem trước và khởi chạy đúng thứ tự mới", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T10:00:00.000Z"));
    const fetchMock = mockSessionFetch("sess-drag");

    render(<TimerPage />);

    // Phiên #1: BOTH (25p/5p), Phiên #2: RELAX_ONLY (10p)
    fireEvent.click(screen.getByRole("button", { name: /^Chỉ thư giãn$/i }));
    fireEvent.click(screen.getByRole("button", { name: "OK" })); // xác nhận #1 -> mở #2
    fireEvent.click(
      within(screen.getByTestId("relax-settings-section")).getByRole("button", {
        name: "10 phút",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "OK" }));

    expect(screen.getByTestId("timer-countdown")).toHaveTextContent("25:00");

    // Kéo Phiên #2 lên vị trí #1
    const card0 = screen.getByTestId("session-draft-card-0");
    const card1 = screen.getByTestId("session-draft-card-1");
    fireEvent.dragStart(card1);
    fireEvent.dragOver(card0);
    fireEvent.drop(card0);
    fireEvent.dragEnd(card1);

    // Đồng hồ xem trước cập nhật sang RELAX_ONLY 10:00
    expect(screen.getByTestId("session-draft-card-0")).toHaveTextContent(
      "Chỉ thư giãn",
    );
    expect(screen.getByTestId("session-draft-card-1")).toHaveTextContent(
      "Cả tập trung & thư giãn",
    );
    expect(screen.getByTestId("timer-countdown")).toHaveTextContent("10:00");

    // Bắt đầu -> gửi POST phiên #1 là RELAX_ONLY 600s, batchOrder 1, batchSize 2
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu" }));
    await flushMicrotasks();

    const firstPost = fetchMock.mock.calls.find(
      (call) => call[0] === "/api/sessions" && call[1]?.method === "POST",
    );
    expect(firstPost).toBeDefined();
    expect(parseFetchBody(firstPost!)).toMatchObject({
      mode: "RELAX_ONLY",
      relaxDurationSec: 600,
      batchOrder: 1,
      batchSize: 2,
    });
  });

  it("chạy nối tiếp nhiều phiên chỉ ghi DB khi từng phiên bắt đầu, dừng sớm không tạo bản ghi cho phiên chưa chạy", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T10:00:00.000Z"));
    let createdCount = 0;
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
        const url = typeof input === "string" ? input : input.toString();
        const method = init?.method ?? "GET";
        if (url === "/api/sessions" && method === "POST") {
          createdCount += 1;
          return createJsonResponse({ session: { id: `batch-sess-${createdCount}` } }, 201);
        }
        return createJsonResponse({ session: { id: `batch-sess-${createdCount}` } }, 200);
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<TimerPage />);

    // Đợt 2 phiên: FOCUS_ONLY (25p) + RELAX_ONLY (5p)
    fireEvent.click(screen.getByRole("radio", { name: /Chỉ tập trung/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Chỉ thư giãn$/i }));

    // Bắt đầu -> CHỈ tạo 1 bản ghi cho Phiên #1
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu" }));
    await flushMicrotasks();

    const postCallsAfterStart = fetchMock.mock.calls.filter(
      (call) => call[0] === "/api/sessions" && call[1]?.method === "POST",
    );
    expect(postCallsAfterStart).toHaveLength(1);
    const firstBody = parseFetchBody(postCallsAfterStart[0]);
    expect(firstBody).toMatchObject({
      mode: "FOCUS_ONLY",
      focusDurationSec: 1500,
      batchOrder: 1,
      batchSize: 2,
    });
    expect(typeof firstBody.batchId).toBe("string");
    expect(screen.getByTestId("timer-queue-strip")).toBeInTheDocument();
    expect(screen.getByText("Phiên 1 / 2")).toBeInTheDocument();

    // Tua hết Phiên #1 -> chốt COMPLETED cho #1 và tự động POST Phiên #2 cùng batchId
    fireEvent.change(screen.getByLabelText("Bước nhảy (phút)"), {
      target: { value: "25" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tua nhanh (+25 phút)" }));
    await flushMicrotasks();

    const patchCompleted1 = fetchMock.mock.calls.find(
      (call) =>
        call[0] === "/api/sessions/batch-sess-1" &&
        call[1]?.method === "PATCH" &&
        parseFetchBody(call)?.status === "COMPLETED",
    );
    expect(patchCompleted1).toBeDefined();

    const postCallsAfterSecond = fetchMock.mock.calls.filter(
      (call) => call[0] === "/api/sessions" && call[1]?.method === "POST",
    );
    expect(postCallsAfterSecond).toHaveLength(2);
    expect(parseFetchBody(postCallsAfterSecond[1])).toMatchObject({
      mode: "RELAX_ONLY",
      relaxDurationSec: 300,
      batchId: firstBody.batchId,
      batchOrder: 2,
      batchSize: 2,
    });
    expect(screen.getByText("Phiên 2 / 2")).toBeInTheDocument();

    // Tua hết Phiên #2 -> hoàn thành cả đợt
    fireEvent.change(screen.getByLabelText("Bước nhảy (phút)"), {
      target: { value: "5" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Tua nhanh (+5 phút)" }));
    await flushMicrotasks();

    expect(screen.getByRole("status")).toHaveTextContent(
      "Chúc mừng! Bạn đã hoàn thành toàn bộ 2/2 phiên",
    );

    // Chạy lại đợt 2 phiên và dừng sớm ở Phiên #1 -> chỉ POST 1 bản ghi mới (không tạo Phiên #2)
    const callsBeforeEarly = fetchMock.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu" }));
    await flushMicrotasks();
    fireEvent.click(screen.getByRole("button", { name: "Kết thúc sớm" }));
    await flushMicrotasks();

    const newPostCalls = fetchMock.mock.calls
      .slice(callsBeforeEarly)
      .filter((call) => call[0] === "/api/sessions" && call[1]?.method === "POST");
    expect(newPostCalls).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Đã kết thúc phiên sớm (Phiên 1/2)",
    );
  });

  it("sendBeacon khi reload giữa đợt lưu kèm batchOrder/batchSize vào localStorage", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-27T10:00:00.000Z"));
    mockSessionFetch("sess-batch-reload");
    const sendBeaconMock = navigator.sendBeacon as ReturnType<typeof vi.fn>;

    render(<TimerPage />);
    fireEvent.click(screen.getByRole("button", { name: /^Chỉ thư giãn$/i }));
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu" }));
    await flushMicrotasks();

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    fireEvent(window, new Event("pagehide"));

    expect(sendBeaconMock).toHaveBeenCalledTimes(1);
    const saved = JSON.parse(
      window.localStorage.getItem(PENDING_INTERRUPT_STORAGE_KEY) as string,
    ) as PendingInterruptRecord;
    expect(saved).toMatchObject({
      sessionId: "sess-batch-reload",
      status: "INCOMPLETE",
      batchOrder: 1,
      batchSize: 2,
    });
  });
});

describe("TimerPage guest mode", () => {
  it("runs timer without calling any session database API when unauthenticated", async () => {
    window.localStorage.clear();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(
      <AuthProvider initialUser={null}>
        <TimerPageClient />
      </AuthProvider>,
    );

    expect(screen.getByText(/chế độ khách/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Bắt đầu" }));
    await flushMicrotasks();

    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Kết thúc sớm" }));
    await flushMicrotasks();

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
