import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "@/components/AuthProvider";
import { WheelPageClient } from "@/components/wheel/WheelPageClient";
import { Navbar } from "@/components/Navbar";
import { SoundProvider } from "@/components/SoundProvider";
import * as soundModule from "@/lib/sound";
import { DEFAULT_SPIN_DURATION_MS } from "@/components/wheel/SpinWheel";
import type { WheelOptionItem } from "@/components/wheel/WheelOptionManager";

const TEST_USER = {
  id: "user-1",
  username: "user1@gmail.com",
  email: "user1@gmail.com",
  role: "USER" as const,
};

function WheelPage() {
  return (
    <AuthProvider initialUser={TEST_USER}>
      <WheelPageClient />
    </AuthProvider>
  );
}

vi.mock("next/navigation", () => ({
  usePathname: () => "/wheel",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

function createJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function createDefaultOptions(): WheelOptionItem[] {
  return [
    {
      id: "opt-1",
      label: "Uống cà phê",
      color: "#f59e0b",
      isDefault: true,
      createdAt: "2026-12-25T10:00:00.000Z",
    },
    {
      id: "opt-2",
      label: "Gọi điện về nhà",
      color: "#10b981",
      isDefault: true,
      createdAt: "2026-12-25T10:01:00.000Z",
    },
    {
      id: "opt-3",
      label: "Nhắn tin với bạn bè",
      color: "#6366f1",
      isDefault: true,
      createdAt: "2026-12-25T10:02:00.000Z",
    },
  ];
}

function mockWheelFetch(initialOptions: WheelOptionItem[] = createDefaultOptions()) {
  const store: WheelOptionItem[] = initialOptions.map((item) => ({ ...item }));
  let nextId = store.length + 1;

  const fetchMock = vi.fn(
    async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = typeof input === "string" ? input : input.toString();
      const method = init?.method ?? "GET";

      if (url === "/api/wheel-options" && method === "GET") {
        return createJsonResponse({ options: store }, 200);
      }

      if (url === "/api/wheel-options" && method === "POST") {
        const body =
          typeof init?.body === "string"
            ? (JSON.parse(init.body) as { label?: string; color?: string })
            : {};
        const label = (body.label ?? "").trim();
        if (!label) {
          return createJsonResponse(
            { error: "Tên lựa chọn không được để trống" },
            400,
          );
        }
        const exists = store.some(
          (item) => item.label.toLowerCase() === label.toLowerCase(),
        );
        if (exists) {
          return createJsonResponse(
            { error: "Lựa chọn này đã tồn tại" },
            409,
          );
        }
        const created: WheelOptionItem = {
          id: `opt-${nextId++}`,
          label,
          color: body.color ?? "#ec4899",
          isDefault: false,
          createdAt: "2026-12-25T10:10:00.000Z",
        };
        store.push(created);
        return createJsonResponse({ option: created }, 201);
      }

      if (url.startsWith("/api/wheel-options/") && method === "DELETE") {
        const id = url.slice("/api/wheel-options/".length);
        const index = store.findIndex((item) => item.id === id);
        if (index === -1) {
          return createJsonResponse(
            { error: "Không tìm thấy lựa chọn vòng quay" },
            404,
          );
        }
        if (store.length <= 1) {
          return createJsonResponse(
            { error: "Cần giữ lại ít nhất 1 lựa chọn cho vòng quay" },
            400,
          );
        }
        const [deleted] = store.splice(index, 1);
        return createJsonResponse({ deleted }, 200);
      }

      return createJsonResponse({}, 404);
    },
  );

  vi.stubGlobal("fetch", fetchMock);
  return { fetchMock, store };
}

async function flushMicrotasks() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

function parseFetchBody(call: [input: RequestInfo | URL, init?: RequestInit]) {
  const body = call[1]?.body;
  return typeof body === "string" ? JSON.parse(body) : null;
}

function mockCryptoValues(values: number[]) {
  let index = 0;
  return vi
    .spyOn(globalThis.crypto, "getRandomValues")
    .mockImplementation(<T extends ArrayBufferView | null>(array: T): T => {
      if (array instanceof Uint32Array) {
        array[0] = values[index++] ?? 0;
      }
      return array;
    });
}

describe("WheelPage", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("mặc định hiển thị Vòng quay 1, tải danh sách tuỳ chọn và chưa hiển thị Vòng quay 2", async () => {
    const { fetchMock } = mockWheelFetch();
    render(<WheelPage />);
    await flushMicrotasks();

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/wheel-options",
      expect.objectContaining({ cache: "no-store" }),
    );

    const primaryWheel = screen.getByTestId("primary-wheel-section");
    expect(
      within(primaryWheel).getAllByText("Thắng lớn", { selector: "text" }),
    ).toHaveLength(3);
    expect(
      within(primaryWheel).getAllByText("Xung", { selector: "text" }),
    ).toHaveLength(3);
    expect(
      within(primaryWheel).getByRole("button", { name: "Quay Vòng 1" }),
    ).toBeEnabled();

    expect(
      screen.queryByTestId("secondary-wheel-section"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Quay Vòng 2" }),
    ).not.toBeInTheDocument();

    const list = screen.getByRole("list", {
      name: "Danh sách lựa chọn vòng quay 2",
    });
    expect(within(list).getByText("Uống cà phê")).toBeInTheDocument();
    expect(within(list).getByText("Gọi điện về nhà")).toBeInTheDocument();
    expect(within(list).getByText("Nhắn tin với bạn bè")).toBeInTheDocument();
  });

  it("khi Vòng quay 1 dừng ở Xung thì Vòng quay 2 vẫn ẩn", async () => {
    vi.useFakeTimers();
    const cryptoSpy = mockCryptoValues([1, 0x8000_0000]);
    mockWheelFetch();

    render(<WheelPage />);
    await flushMicrotasks();

    fireEvent.click(screen.getByRole("button", { name: "Quay Vòng 1" }));
    expect(cryptoSpy).toHaveBeenCalledTimes(2);
    expect(
      screen.getByRole("button", { name: "Đang quay..." }),
    ).toBeDisabled();

    act(() => {
      vi.advanceTimersByTime(DEFAULT_SPIN_DURATION_MS);
    });

    expect(
      screen.getByTestId("primary-wheel-section-result"),
    ).toHaveTextContent("Xung");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Kết quả Vòng 1: Xung",
    );
    expect(
      screen.queryByTestId("secondary-wheel-section"),
    ).not.toBeInTheDocument();
  });

  it("mở khoá Vòng quay 2 khi trúng Thắng lớn, quay nhận thưởng và ẩn lại nếu quay lại vào Xung", async () => {
    vi.useFakeTimers();
    // Lượt 1: Vòng 1 -> index 2 ("Thắng lớn")
    // Lượt 2: Vòng 2 (3 mục nhân bản thành 6) -> index 4 ("Gọi điện về nhà")
    // Lượt 3: Vòng 1 -> index 5 ("Xung")
    const cryptoSpy = mockCryptoValues([
      2,
      0x8000_0000,
      4,
      0x8000_0000,
      5,
      0x8000_0000,
    ]);
    mockWheelFetch();

    render(<WheelPage />);
    await flushMicrotasks();

    // Lượt 1: Vòng 1 -> Thắng lớn
    fireEvent.click(screen.getByRole("button", { name: "Quay Vòng 1" }));
    act(() => {
      vi.advanceTimersByTime(DEFAULT_SPIN_DURATION_MS);
    });

    expect(
      screen.getByTestId("primary-wheel-section-result"),
    ).toHaveTextContent("Thắng lớn");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Chúc mừng! Thắng lớn!",
    );

    const secondaryWheel = screen.getByTestId("secondary-wheel-section");
    expect(
      within(secondaryWheel).getAllByText("Uống cà phê", { selector: "text" }),
    ).toHaveLength(2);
    expect(
      within(secondaryWheel).getAllByText("Gọi điện về nhà", {
        selector: "text",
      }),
    ).toHaveLength(2);
    expect(
      within(secondaryWheel).getAllByText("Nhắn tin với bạn bè", {
        selector: "text",
      }),
    ).toHaveLength(2);

    // Quay Vòng 2 -> index 4 ("Gọi điện về nhà")
    fireEvent.click(
      within(secondaryWheel).getByRole("button", { name: "Quay Vòng 2" }),
    );
    act(() => {
      vi.advanceTimersByTime(DEFAULT_SPIN_DURATION_MS);
    });

    expect(
      screen.getByTestId("secondary-wheel-section-result"),
    ).toHaveTextContent("Gọi điện về nhà");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Phần thưởng của bạn là: Gọi điện về nhà",
    );

    // Quay lại Vòng 1 -> index 5 ("Xung") -> ẩn lại Vòng 2
    fireEvent.click(screen.getByRole("button", { name: "Quay Vòng 1" }));
    expect(cryptoSpy).toHaveBeenCalledTimes(6);
    expect(
      screen.queryByTestId("secondary-wheel-section"),
    ).not.toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(DEFAULT_SPIN_DURATION_MS);
    });

    expect(
      screen.getByTestId("primary-wheel-section-result"),
    ).toHaveTextContent("Xung");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Kết quả Vòng 1: Xung",
    );
    expect(
      screen.queryByTestId("secondary-wheel-section"),
    ).not.toBeInTheDocument();
  });

  it("thêm mới, báo lỗi trùng/rỗng, xoá tuỳ chọn và chặn xoá lựa chọn cuối cùng", async () => {
    vi.useFakeTimers();
    mockCryptoValues([0, 0x8000_0000]);
    const { fetchMock } = mockWheelFetch([
      {
        id: "opt-1",
        label: "Uống cà phê",
        color: "#f59e0b",
        isDefault: true,
        createdAt: "2026-12-25T10:00:00.000Z",
      },
      {
        id: "opt-2",
        label: "Đi dạo",
        color: "#10b981",
        isDefault: false,
        createdAt: "2026-12-25T10:01:00.000Z",
      },
    ]);

    render(<WheelPage />);
    await flushMicrotasks();

    // Mở khoá Vòng quay 2 để xác minh danh sách cập nhật và nhân bản đều trên vòng quay
    fireEvent.click(screen.getByRole("button", { name: "Quay Vòng 1" }));
    act(() => {
      vi.advanceTimersByTime(DEFAULT_SPIN_DURATION_MS);
    });

    expect(
      within(screen.getByTestId("secondary-wheel-section")).getAllByText(
        "Uống cà phê",
        { selector: "text" },
      ),
    ).toHaveLength(3);
    expect(
      within(screen.getByTestId("secondary-wheel-section")).getAllByText(
        "Đi dạo",
        { selector: "text" },
      ),
    ).toHaveLength(3);

    const input = screen.getByLabelText("Tên lựa chọn mới");
    const submitBtn = screen.getByRole("button", { name: "Thêm lựa chọn" });

    // Submit rỗng -> hiển thị lỗi cục bộ, không gọi POST
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.click(submitBtn);
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Tên lựa chọn không được để trống",
    );
    expect(
      fetchMock.mock.calls.some((call) => call[1]?.method === "POST"),
    ).toBe(false);

    // Thêm lựa chọn trùng -> API trả 409, hiển thị alert
    fireEvent.change(input, { target: { value: "uống cà phê" } });
    fireEvent.click(submitBtn);
    await flushMicrotasks();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Lựa chọn này đã tồn tại",
    );

    // Thêm lựa chọn hợp lệ -> gọi POST { label: "Đọc 10 trang sách" } (3 mục -> mỗi mục 2 lát)
    fireEvent.change(input, { target: { value: "Đọc 10 trang sách" } });
    fireEvent.click(submitBtn);
    await flushMicrotasks();

    const createCall = fetchMock.mock.calls.find(
      (call) =>
        call[0] === "/api/wheel-options" &&
        call[1]?.method === "POST" &&
        parseFetchBody(call)?.label === "Đọc 10 trang sách",
    );
    expect(createCall).toBeDefined();
    expect(parseFetchBody(createCall!)).toEqual({ label: "Đọc 10 trang sách" });
    expect(input).toHaveValue("");

    const list = screen.getByRole("list", {
      name: "Danh sách lựa chọn vòng quay 2",
    });
    expect(within(list).getByText("Đọc 10 trang sách")).toBeInTheDocument();
    expect(
      within(screen.getByTestId("secondary-wheel-section")).getAllByText(
        "Đọc 10 trang sách",
        { selector: "text" },
      ),
    ).toHaveLength(2);

    // Xoá "Đi dạo" và "Đọc 10 trang sách"
    fireEvent.click(screen.getByRole("button", { name: "Xoá Đi dạo" }));
    await flushMicrotasks();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/wheel-options/opt-2",
      expect.objectContaining({ method: "DELETE" }),
    );
    expect(within(list).queryByText("Đi dạo")).not.toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Xoá Đọc 10 trang sách" }),
    );
    await flushMicrotasks();
    expect(
      within(list).queryByText("Đọc 10 trang sách"),
    ).not.toBeInTheDocument();

    // Còn 1 lựa chọn cuối cùng -> nhân bản thành 6 lát, nút xoá bị disabled và có cảnh báo
    expect(
      within(screen.getByTestId("secondary-wheel-section")).getAllByText(
        "Uống cà phê",
        { selector: "text" },
      ),
    ).toHaveLength(6);
    expect(
      screen.getByRole("button", { name: "Xoá Uống cà phê" }),
    ).toBeDisabled();
    expect(
      screen.getByText("Cần giữ lại ít nhất 1 lựa chọn cho vòng quay."),
    ).toBeInTheDocument();
  });

  it("phát âm quay và âm thắng/thua đúng cho cả 2 vòng quay", async () => {
    vi.useFakeTimers();
    // Lượt 1: Vòng 1 -> index 0 ("Thắng lớn")
    // Lượt 2: Vòng 2 -> index 2 ("Nhắn tin với bạn bè")
    // Lượt 3: Vòng 1 -> index 1 ("Xung")
    mockCryptoValues([0, 0x8000_0000, 2, 0x8000_0000, 1, 0x8000_0000]);
    mockWheelFetch();

    const stopHandles: Array<ReturnType<typeof vi.fn>> = [];
    const spinSpy = vi
      .spyOn(soundModule, "startWheelSpinSound")
      .mockImplementation(() => {
        const stop = vi.fn();
        stopHandles.push(stop);
        return { stop };
      });
    const winSpy = vi
      .spyOn(soundModule, "playWheelWinSound")
      .mockImplementation(() => {});
    const loseSpy = vi
      .spyOn(soundModule, "playWheelLoseSound")
      .mockImplementation(() => {});

    render(<WheelPage />);
    await flushMicrotasks();

    // Vòng 1 -> Thắng lớn
    fireEvent.click(screen.getByRole("button", { name: "Quay Vòng 1" }));
    expect(spinSpy).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        durationMs: DEFAULT_SPIN_DURATION_MS,
        segmentCount: 6,
      }),
    );

    act(() => {
      vi.advanceTimersByTime(DEFAULT_SPIN_DURATION_MS);
    });
    expect(stopHandles[0]).toHaveBeenCalledTimes(1);
    expect(winSpy).toHaveBeenCalledTimes(1);
    expect(loseSpy).not.toHaveBeenCalled();

    // Vòng 2 -> phần thưởng
    fireEvent.click(screen.getByRole("button", { name: "Quay Vòng 2" }));
    expect(spinSpy).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        durationMs: DEFAULT_SPIN_DURATION_MS,
        segmentCount: 6,
      }),
    );

    act(() => {
      vi.advanceTimersByTime(DEFAULT_SPIN_DURATION_MS);
    });
    expect(stopHandles[1]).toHaveBeenCalledTimes(1);
    expect(winSpy).toHaveBeenCalledTimes(2);
    expect(loseSpy).not.toHaveBeenCalled();

    // Vòng 1 -> Xung
    fireEvent.click(screen.getByRole("button", { name: "Quay Vòng 1" }));
    act(() => {
      vi.advanceTimersByTime(DEFAULT_SPIN_DURATION_MS);
    });
    expect(stopHandles[2]).toHaveBeenCalledTimes(1);
    expect(loseSpy).toHaveBeenCalledTimes(1);
    expect(winSpy).toHaveBeenCalledTimes(2);
  });

  it("dừng âm quay khi unmount giữa chừng", async () => {
    vi.useFakeTimers();
    mockCryptoValues([0, 0x8000_0000]);
    mockWheelFetch();

    const stop = vi.fn();
    vi.spyOn(soundModule, "startWheelSpinSound").mockReturnValue({ stop });
    const winSpy = vi
      .spyOn(soundModule, "playWheelWinSound")
      .mockImplementation(() => {});

    const { unmount } = render(<WheelPage />);
    await flushMicrotasks();

    fireEvent.click(screen.getByRole("button", { name: "Quay Vòng 1" }));
    expect(stop).not.toHaveBeenCalled();

    unmount();
    expect(stop).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(DEFAULT_SPIN_DURATION_MS);
    });
    expect(winSpy).not.toHaveBeenCalled();
  });

  it("tắt âm trước khi quay hoặc giữa chừng khi đang quay sẽ chặn âm hiệu ứng", async () => {
    vi.useFakeTimers();
    mockCryptoValues([0, 0x8000_0000, 1, 0x8000_0000]);
    mockWheelFetch();

    const stopSpin = vi.fn();
    const spinSpy = vi
      .spyOn(soundModule, "startWheelSpinSound")
      .mockReturnValue({ stop: stopSpin });
    const winSpy = vi
      .spyOn(soundModule, "playWheelWinSound")
      .mockImplementation(() => {});
    const loseSpy = vi
      .spyOn(soundModule, "playWheelLoseSound")
      .mockImplementation(() => {});
    const stopAllSpy = vi
      .spyOn(soundModule, "stopAllSounds")
      .mockImplementation(() => {});

    render(
      <SoundProvider>
        <Navbar />
        <WheelPage />
      </SoundProvider>,
    );
    await flushMicrotasks();

    // Tắt âm trước khi quay (mở popover âm thanh rồi bấm tắt)
    fireEvent.click(
      screen.getByRole("button", { name: "Điều chỉnh âm thanh" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Tắt âm thanh" }));
    expect(stopAllSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Quay Vòng 1" }));
    act(() => {
      vi.advanceTimersByTime(DEFAULT_SPIN_DURATION_MS);
    });
    expect(spinSpy).not.toHaveBeenCalled();
    expect(winSpy).not.toHaveBeenCalled();
    expect(loseSpy).not.toHaveBeenCalled();

    // Bật lại âm thanh -> bắt đầu quay -> tắt tiếng giữa chừng
    fireEvent.click(screen.getByRole("button", { name: "Bật âm thanh" }));
    fireEvent.click(screen.getByRole("button", { name: "Quay Vòng 1" }));
    expect(spinSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Tắt âm thanh" }));
    expect(stopAllSpy).toHaveBeenCalledTimes(2);

    act(() => {
      vi.advanceTimersByTime(DEFAULT_SPIN_DURATION_MS);
    });
    expect(winSpy).not.toHaveBeenCalled();
    expect(loseSpy).not.toHaveBeenCalled();
  });
});

describe("WheelPage guest mode", () => {
  it("uses localStorage and never calls /api/wheel-options when unauthenticated", async () => {
    window.localStorage.clear();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    render(
      <AuthProvider initialUser={null}>
        <WheelPageClient />
      </AuthProvider>,
    );

    expect(screen.getAllByText(/chế độ khách/i).length).toBeGreaterThanOrEqual(
      1,
    );
    expect(screen.getByText("Uống cà phê")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Tên lựa chọn/i), {
      target: { value: "Xem phim ngắn" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Thêm lựa chọn/i }));

    expect(await screen.findByText("Xem phim ngắn")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
