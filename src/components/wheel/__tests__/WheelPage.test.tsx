import {
  act,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import WheelPage from "@/app/wheel/page";
import { DEFAULT_SPIN_DURATION_MS } from "@/components/wheel/SpinWheel";
import type { WheelOptionItem } from "@/components/wheel/WheelOptionManager";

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

describe("WheelPage", () => {
  beforeEach(() => {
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
      within(primaryWheel).getByText("Thắng lớn", { selector: "text" }),
    ).toBeInTheDocument();
    expect(
      within(primaryWheel).getByText("Xung", { selector: "text" }),
    ).toBeInTheDocument();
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
    vi.spyOn(Math, "random").mockReturnValue(0.8);
    mockWheelFetch();

    render(<WheelPage />);
    await flushMicrotasks();

    fireEvent.click(screen.getByRole("button", { name: "Quay Vòng 1" }));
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
    const randomSpy = vi.spyOn(Math, "random").mockReturnValue(0.1);
    mockWheelFetch();

    render(<WheelPage />);
    await flushMicrotasks();

    // Lượt 1: Vòng 1 -> Thắng lớn (0.1)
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
      within(secondaryWheel).getByText("Uống cà phê", { selector: "text" }),
    ).toBeInTheDocument();
    expect(
      within(secondaryWheel).getByText("Gọi điện về nhà", { selector: "text" }),
    ).toBeInTheDocument();
    expect(
      within(secondaryWheel).getByText("Nhắn tin với bạn bè", {
        selector: "text",
      }),
    ).toBeInTheDocument();

    // Quay Vòng 2 -> Math.random() = 0.4 => index 1 ("Gọi điện về nhà")
    randomSpy.mockReturnValue(0.4);
    fireEvent.click(within(secondaryWheel).getByRole("button", { name: "Quay Vòng 2" }));
    act(() => {
      vi.advanceTimersByTime(DEFAULT_SPIN_DURATION_MS);
    });

    expect(
      screen.getByTestId("secondary-wheel-section-result"),
    ).toHaveTextContent("Gọi điện về nhà");
    expect(screen.getByRole("status")).toHaveTextContent(
      "Phần thưởng của bạn là: Gọi điện về nhà",
    );

    // Quay lại Vòng 1 -> Xung (0.85) -> ẩn lại Vòng 2
    randomSpy.mockReturnValue(0.85);
    fireEvent.click(screen.getByRole("button", { name: "Quay Vòng 1" }));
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
    vi.spyOn(Math, "random").mockReturnValue(0.1);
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

    // Mở khoá Vòng quay 2 để xác minh danh sách cập nhật cả trên vòng quay
    fireEvent.click(screen.getByRole("button", { name: "Quay Vòng 1" }));
    act(() => {
      vi.advanceTimersByTime(DEFAULT_SPIN_DURATION_MS);
    });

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

    // Thêm lựa chọn hợp lệ -> gọi POST { label: "Đọc 10 trang sách" }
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
      within(screen.getByTestId("secondary-wheel-section")).getByText(
        "Đọc 10 trang sách",
        { selector: "text" },
      ),
    ).toBeInTheDocument();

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

    // Còn 1 lựa chọn cuối cùng -> nút xoá bị disabled và có cảnh báo
    expect(
      screen.getByRole("button", { name: "Xoá Uống cà phê" }),
    ).toBeDisabled();
    expect(
      screen.getByText("Cần giữ lại ít nhất 1 lựa chọn cho vòng quay."),
    ).toBeInTheDocument();
  });
});
