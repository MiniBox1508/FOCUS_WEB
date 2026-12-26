import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TimerPage from "@/app/timer/page";
import { Navbar } from "@/components/Navbar";
import { SoundProvider } from "@/components/SoundProvider";
import * as soundModule from "@/lib/sound";
import {
  PENDING_INTERRUPT_STORAGE_KEY,
  type PendingInterruptRecord,
} from "@/hooks/useTimerSession";

vi.mock("next/navigation", () => ({
  usePathname: () => "/timer",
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
});
