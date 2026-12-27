import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CheckEmailClient } from "../CheckEmailClient";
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

  it("redirects RegisterForm to /check-email?status=sent on successful registration", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            ok: true,
            email: "newuser@gmail.com",
          }),
          { status: 201 },
        ),
      ),
    );

    render(<RegisterForm />);
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "newuser@gmail.com" },
    });
    fireEvent.change(screen.getByLabelText("Mật khẩu"), {
      target: { value: "Password123!" },
    });
    fireEvent.change(screen.getByLabelText("Xác nhận mật khẩu"), {
      target: { value: "Password123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Đăng ký" }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith(
        "/check-email?email=newuser%40gmail.com&status=sent",
      );
    });
  });

  it("redirects RegisterForm to /check-email?status=failed when email sending fails with EMAIL_SEND_FAILED", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            code: "EMAIL_SEND_FAILED",
            email: "failmail@gmail.com",
            error: "Không thể gửi email xác thực lúc này.",
          }),
          { status: 502 },
        ),
      ),
    );

    render(<RegisterForm />);
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "failmail@gmail.com" },
    });
    fireEvent.change(screen.getByLabelText("Mật khẩu"), {
      target: { value: "Password123!" },
    });
    fireEvent.change(screen.getByLabelText("Xác nhận mật khẩu"), {
      target: { value: "Password123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Đăng ký" }));

    await waitFor(() => {
      expect(mockPush).toHaveBeenCalledWith(
        "/check-email?email=failmail%40gmail.com&status=failed",
      );
    });
  });

  it("renders CheckEmailClient sent state with email and 60s resend cooldown", () => {
    mockSearchParams = new URLSearchParams(
      "email=newuser%40gmail.com&status=sent",
    );

    render(<CheckEmailClient />);

    expect(
      screen.getByRole("heading", { name: "Kiểm tra hộp thư của bạn" }),
    ).toBeInTheDocument();
    expect(screen.getByText("newuser@gmail.com")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Gửi lại email xác thực \(60s\)/i }),
    ).toBeDisabled();
  });

  it("renders CheckEmailClient failed state and allows immediate resend", async () => {
    mockSearchParams = new URLSearchParams(
      "email=failmail%40gmail.com&status=failed",
    );

    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          message: "Đã gửi lại email xác thực mới.",
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", mockFetch);

    render(<CheckEmailClient />);

    expect(
      screen.getByRole("heading", {
        name: /Tài khoản đã được tạo — chưa gửi được email/i,
      }),
    ).toBeInTheDocument();

    const resendBtn = screen.getByRole("button", {
      name: "Gửi lại email xác thực",
    });
    expect(resendBtn).not.toBeDisabled();
    fireEvent.click(resendBtn);

    expect(
      await screen.findByText("Đã gửi lại email xác thực mới."),
    ).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/auth/resend-verification",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          email: "failmail@gmail.com",
          turnstileToken: "",
        }),
      }),
    );
  });

  it("renders CheckEmailClient resend form when accessed without email query param", async () => {
    mockSearchParams = new URLSearchParams();

    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          ok: true,
          message: "Đã gửi lại liên kết xác thực.",
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", mockFetch);

    render(<CheckEmailClient />);

    expect(
      screen.getByRole("heading", { name: "Gửi lại email xác thực" }),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Email đã đăng ký"), {
      target: { value: "direct@gmail.com" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Gửi lại email xác thực" }),
    );

    expect(
      await screen.findByText("Đã gửi lại liên kết xác thực."),
    ).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith(
      "/api/auth/resend-verification",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          email: "direct@gmail.com",
          turnstileToken: "",
        }),
      }),
    );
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

  it("blocks submit client-side when turnstileSiteKey is set and token is empty", async () => {
    const mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);

    // 1. RegisterForm
    const { unmount: unmountRegister } = render(
      <RegisterForm turnstileSiteKey="0x4TEST_SITE_KEY" />,
    );
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "alice@gmail.com" },
    });
    fireEvent.change(screen.getByLabelText("Mật khẩu"), {
      target: { value: "Password123!" },
    });
    fireEvent.change(screen.getByLabelText("Xác nhận mật khẩu"), {
      target: { value: "Password123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Đăng ký" }));
    expect(
      await screen.findByText(/hoàn thành xác minh chống bot/i),
    ).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
    unmountRegister();

    // 2. CheckEmailClient
    mockSearchParams = new URLSearchParams(
      "email=alice%40gmail.com&status=failed",
    );
    const { unmount: unmountCheck } = render(
      <CheckEmailClient turnstileSiteKey="0x4TEST_SITE_KEY" />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Gửi lại email xác thực" }),
    );
    expect(
      await screen.findByText(/hoàn thành xác minh chống bot/i),
    ).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
    unmountCheck();

    // 3. ForgotPasswordForm
    render(<ForgotPasswordForm turnstileSiteKey="0x4TEST_SITE_KEY" />);
    fireEvent.change(screen.getByLabelText("Email tài khoản"), {
      target: { value: "alice@gmail.com" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Gửi liên kết đặt lại mật khẩu" }),
    );
    expect(
      await screen.findByText(/hoàn thành xác minh chống bot/i),
    ).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("shows timeout error message when ForgotPasswordForm or LoginForm resend aborts", async () => {
    const abortError = new Error("Aborted");
    abortError.name = "AbortError";

    // ForgotPasswordForm timeout
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw abortError;
      }),
    );
    const { unmount } = render(<ForgotPasswordForm />);
    fireEvent.change(screen.getByLabelText("Email tài khoản"), {
      target: { value: "alice@gmail.com" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Gửi liên kết đặt lại mật khẩu" }),
    );
    expect(
      await screen.findByText(/Yêu cầu đặt lại mật khẩu quá thời gian chờ/i),
    ).toBeInTheDocument();
    unmount();

    // LoginForm resend verification timeout
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/auth/login") {
          return new Response(
            JSON.stringify({
              error: "Email chưa được xác thực.",
              code: "EMAIL_NOT_VERIFIED",
              email: "unverified@gmail.com",
            }),
            { status: 403 },
          );
        }
        throw abortError;
      }),
    );
    render(<LoginForm />);
    fireEvent.change(screen.getByLabelText("Email hoặc tên đăng nhập"), {
      target: { value: "unverified@gmail.com" },
    });
    fireEvent.change(screen.getByLabelText("Mật khẩu"), {
      target: { value: "Password123!" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Đăng nhập" }));

    const resendBtn = await screen.findByRole("button", {
      name: "Gửi lại email xác thực",
    });
    fireEvent.click(resendBtn);
    expect(
      await screen.findByText(/Yêu cầu gửi lại email quá thời gian chờ/i),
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
