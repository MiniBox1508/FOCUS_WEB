import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ForgotPasswordForm } from "../ForgotPasswordForm";
import { LoginForm } from "../LoginForm";
import { RegisterForm } from "../RegisterForm";
import { ResetPasswordForm } from "../ResetPasswordForm";
import { TurnstileWidget } from "../TurnstileWidget";

const mockPush = vi.fn();
const mockRefresh = vi.fn();
let mockSearchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, refresh: mockRefresh }),
  useSearchParams: () => mockSearchParams,
}));

describe("Auth UI forms", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockPush.mockReset();
    mockRefresh.mockReset();
    mockSearchParams = new URLSearchParams();
  });

  afterEach(() => {
    delete window.turnstile;
  });

  it("renders LoginForm and handles admin login redirect to /admin", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            user: {
              id: "admin-1",
              username: "imnothung",
              email: null,
              role: "ADMIN",
            },
          }),
          { status: 200 },
        ),
      ),
    );

    render(<LoginForm />);
    fireEvent.change(screen.getByLabelText("Email hoặc tên đăng nhập"), {
      target: { value: "imnothung" },
    });
    fireEvent.change(screen.getByLabelText("Mật khẩu"), {
      target: { value: "DemoPass1!@" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith("/admin");
    });
  });

  it("renders RegisterForm and rejects unsupported email domain client-side", async () => {
    render(<RegisterForm />);
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "user@example.org" },
    });
    fireEvent.change(screen.getByLabelText("Mật khẩu"), {
      target: { value: "Password123!" },
    });
    fireEvent.change(screen.getByLabelText("Xác nhận mật khẩu"), {
      target: { value: "Password123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Đăng ký" }));

    expect(
      await screen.findByText(/Chỉ chấp nhận email Gmail, Outlook, Yahoo/i),
    ).toBeInTheDocument();
  });

  it("renders ForgotPasswordForm and displays success confirmation", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            ok: true,
            message: "Đã gửi liên kết đặt lại mật khẩu nếu email tồn tại.",
          }),
          { status: 200 },
        ),
      ),
    );

    render(<ForgotPasswordForm />);
    fireEvent.change(screen.getByLabelText("Email tài khoản"), {
      target: { value: "alice@outlook.com.vn" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Gửi liên kết đặt lại mật khẩu" }),
    );

    expect(
      await screen.findByText(/Đã gửi liên kết đặt lại mật khẩu/i),
    ).toBeInTheDocument();
  });

  it("renders ResetPasswordForm when token is valid and submits new password", async () => {
    mockSearchParams = new URLSearchParams("token=valid-reset-token-123456");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.method === "POST") {
          return new Response(
            JSON.stringify({
              ok: true,
              message: "Đặt lại mật khẩu thành công!",
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ valid: true }), { status: 200 });
      }),
    );

    render(<ResetPasswordForm />);
    expect(
      await screen.findByRole("heading", { name: "Đặt lại mật khẩu" }),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Mật khẩu mới"), {
      target: { value: "NewPass123!@" },
    });
    fireEvent.change(screen.getByLabelText("Xác nhận mật khẩu mới"), {
      target: { value: "NewPass123!@" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cập nhật mật khẩu" }));

    expect(
      await screen.findByText(/Đặt lại mật khẩu thành công!/i),
    ).toBeInTheDocument();
  });
});

describe("TurnstileWidget runtime siteKey and error feedback", () => {
  it("renders widget using runtime siteKey prop and shows error banner on error-callback", async () => {
    const captured: {
      options: {
        sitekey: string;
        callback: (token: string) => void;
        "error-callback": () => void;
        "expired-callback": () => void;
      } | null;
    } = { options: null };

    window.turnstile = {
      render: vi.fn((_el, options) => {
        captured.options = options;
        return "widget-1";
      }),
      reset: vi.fn(),
      remove: vi.fn(),
    };

    const onTokenChange = vi.fn();
    render(
      <TurnstileWidget
        siteKey="0x4RUNTIME_SITE_KEY"
        onTokenChange={onTokenChange}
      />,
    );

    expect(screen.getByTestId("turnstile-widget")).toBeInTheDocument();
    expect(window.turnstile.render).toHaveBeenCalledTimes(1);
    expect(captured.options?.sitekey).toBe("0x4RUNTIME_SITE_KEY");

    // Simulate Cloudflare error callback (e.g., hostname not allowed)
    captured.options?.["error-callback"]();
    expect(
      await screen.findByText(/Không thể tải xác minh Cloudflare Turnstile/i),
    ).toBeInTheDocument();
    expect(onTokenChange).toHaveBeenCalledWith("");

    // Retry button re-renders the widget
    fireEvent.click(
      screen.getByRole("button", { name: /Thử tải lại xác minh/i }),
    );
    await waitFor(() => {
      expect(window.turnstile?.render).toHaveBeenCalledTimes(2);
    });
  });
});
