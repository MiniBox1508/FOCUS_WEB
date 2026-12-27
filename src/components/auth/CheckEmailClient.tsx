"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  MailCheck,
} from "lucide-react";
import {
  ALLOWED_EMAIL_SUMMARY,
  normalizeAndValidateEmail,
} from "@/lib/email-policy";
import { TurnstileWidget } from "./TurnstileWidget";

type CheckEmailStatus = "sent" | "failed" | "pending";

const RESEND_TIMEOUT_MS = 20_000;

function parseStatus(rawStatus: string | null): CheckEmailStatus {
  if (rawStatus === "failed") return "failed";
  if (rawStatus === "pending") return "pending";
  return "sent";
}

export interface CheckEmailClientProps {
  turnstileSiteKey?: string;
}

export function CheckEmailClient({ turnstileSiteKey }: CheckEmailClientProps) {
  const searchParams = useSearchParams();
  const queryEmail = searchParams.get("email")?.trim().toLowerCase() ?? "";
  const queryStatus = parseStatus(searchParams.get("status"));

  const [emailInput, setEmailInput] = useState(queryEmail);
  const [currentStatus, setCurrentStatus] =
    useState<CheckEmailStatus>(queryStatus);

  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);

  const [resendCooldown, setResendCooldown] = useState(
    queryEmail && queryStatus === "sent" ? 60 : 0,
  );
  const [isResending, setIsResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendNotice, setResendNotice] = useState<string | null>(null);

  useEffect(() => {
    if (queryEmail) {
      setEmailInput(queryEmail);
    }
    setCurrentStatus(queryStatus);
    setResendCooldown(queryEmail && queryStatus === "sent" ? 60 : 0);
    setError(null);
    setResendNotice(null);
  }, [queryEmail, queryStatus]);

  useEffect(() => {
    if (resendCooldown <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const sendResendRequest = async (targetEmail: string) => {
    setError(null);
    setResendNotice(null);

    const emailCheck = normalizeAndValidateEmail(targetEmail);
    if (!emailCheck.ok) {
      setError(emailCheck.error);
      return;
    }

    if (Boolean(turnstileSiteKey?.trim()) && !turnstileToken) {
      setError(
        "Vui lòng hoàn thành xác minh chống bot (Cloudflare Turnstile) trước khi gửi lại email.",
      );
      return;
    }

    setIsResending(true);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(
      () => controller.abort(),
      RESEND_TIMEOUT_MS,
    );

    try {
      const response = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: emailCheck.email,
          turnstileToken,
        }),
        signal: controller.signal,
      });

      const data = (await response.json().catch(() => null)) as {
        message?: string;
        error?: string;
      } | null;

      setTurnstileResetKey((prev) => prev + 1);

      if (!response.ok) {
        setError(data?.error ?? "Không thể gửi lại email xác thực.");
        return;
      }

      setEmailInput(emailCheck.email);
      setCurrentStatus("sent");
      setResendNotice(
        data?.message ??
          "Đã gửi lại email xác thực. Vui lòng kiểm tra hộp thư của bạn.",
      );
      setResendCooldown(60);
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        setError(
          "Yêu cầu gửi lại email quá thời gian chờ. Vui lòng thử lại sau ít phút.",
        );
      } else {
        setError("Không thể kết nối máy chủ để gửi lại email xác thực.");
      }
    } finally {
      window.clearTimeout(timeoutId);
      setIsResending(false);
    }
  };

  const handleDirectResend = async () => {
    if (!queryEmail || isResending || resendCooldown > 0) {
      return;
    }
    await sendResendRequest(queryEmail);
  };

  const handleFormSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isResending || resendCooldown > 0) {
      return;
    }
    await sendResendRequest(emailInput);
  };

  if (!queryEmail) {
    return (
      <div className="mx-auto w-full max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="space-y-1.5 text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <MailCheck className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Gửi lại email xác thực
          </h1>
          <p className="text-sm text-slate-600">
            Nhập email bạn đã dùng để đăng ký để nhận lại liên kết xác thực tài
            khoản.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
              aria-hidden="true"
            />
            <p>{error}</p>
          </div>
        )}

        {resendNotice && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800"
          >
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
              aria-hidden="true"
            />
            <p>{resendNotice}</p>
          </div>
        )}

        <form onSubmit={(e) => void handleFormSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="check-email-input"
              className="block text-sm font-medium text-slate-700"
            >
              Email đã đăng ký
            </label>
            <input
              id="check-email-input"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={emailInput}
              onChange={(event) => setEmailInput(event.target.value)}
              placeholder="ten@gmail.com"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            <p className="text-xs text-slate-500">
              Hỗ trợ: {ALLOWED_EMAIL_SUMMARY}.
            </p>
          </div>

          <TurnstileWidget
            siteKey={turnstileSiteKey}
            onTokenChange={setTurnstileToken}
            resetKey={turnstileResetKey}
          />

          <button
            type="submit"
            disabled={isResending || resendCooldown > 0}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:opacity-60"
          >
            {isResending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Đang gửi lại...</span>
              </>
            ) : resendCooldown > 0 ? (
              <span>Gửi lại email xác thực ({resendCooldown}s)</span>
            ) : (
              <span>Gửi lại email xác thực</span>
            )}
          </button>
        </form>

        <div className="flex items-center justify-center gap-4 text-sm text-slate-600">
          <Link
            href="/login"
            className="font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
          >
            Đăng nhập
          </Link>
          <span aria-hidden="true">•</span>
          <Link
            href="/register"
            className="font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
          >
            Đăng ký
          </Link>
        </div>
      </div>
    );
  }

  const isFailed = currentStatus === "failed";
  const isPending = currentStatus === "pending";

  return (
    <div className="mx-auto w-full max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
      <div
        className={`mx-auto flex h-12 w-12 items-center justify-center rounded-2xl ${
          isFailed
            ? "bg-amber-50 text-amber-600"
            : isPending
              ? "bg-indigo-50 text-indigo-600"
              : "bg-emerald-50 text-emerald-600"
        }`}
      >
        {isFailed ? (
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        ) : isPending ? (
          <Clock className="h-6 w-6" aria-hidden="true" />
        ) : (
          <MailCheck className="h-6 w-6" aria-hidden="true" />
        )}
      </div>

      <div className="space-y-2">
        <h1 className="text-2xl font-bold text-slate-900">
          {isFailed
            ? "Tài khoản đã được tạo — chưa gửi được email"
            : isPending
              ? "Tài khoản đang chờ xác thực email"
              : "Kiểm tra hộp thư của bạn"}
        </h1>

        {isFailed ? (
          <p className="text-sm text-slate-600">
            Tài khoản <strong className="text-slate-900">{queryEmail}</strong>{" "}
            đã được tạo trong hệ thống nhưng việc gửi email xác thực gặp sự cố
            tạm thời. Bạn có thể bấm nút bên dưới để gửi lại email xác thực.
          </p>
        ) : isPending ? (
          <p className="text-sm text-slate-600">
            Email <strong className="text-slate-900">{queryEmail}</strong> đã
            được đăng ký nhưng chưa xác thực. Vui lòng kiểm tra hộp thư (hoặc
            thư mục Spam/Quảng cáo) hoặc yêu cầu gửi lại liên kết mới.
          </p>
        ) : (
          <p className="text-sm text-slate-600">
            Chúng tôi đã gửi liên kết xác thực tới{" "}
            <strong className="text-slate-900">{queryEmail}</strong>. Liên kết
            có hiệu lực trong <strong>30 phút</strong>. Nếu chưa thấy email, hãy
            kiểm tra thêm mục <strong>Spam / Quảng cáo</strong>.
          </p>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-left text-xs text-rose-800"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
            aria-hidden="true"
          />
          <span>{error}</span>
        </div>
      )}

      {resendNotice && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-left text-xs text-emerald-800"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
            aria-hidden="true"
          />
          <span>{resendNotice}</span>
        </div>
      )}

      <TurnstileWidget
        siteKey={turnstileSiteKey}
        onTokenChange={setTurnstileToken}
        resetKey={turnstileResetKey}
      />

      <div className="space-y-2.5">
        <button
          type="button"
          onClick={() => void handleDirectResend()}
          disabled={isResending || resendCooldown > 0}
          className={`inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors disabled:opacity-60 ${
            isFailed
              ? "bg-amber-600 text-white hover:bg-amber-700"
              : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          }`}
        >
          {isResending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Đang gửi lại...</span>
            </>
          ) : resendCooldown > 0 ? (
            <span>Gửi lại email xác thực ({resendCooldown}s)</span>
          ) : (
            <span>Gửi lại email xác thực</span>
          )}
        </button>

        <Link
          href="/login"
          className="block w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
        >
          Đến trang đăng nhập
        </Link>

        <Link
          href="/register"
          className="block text-xs font-medium text-slate-500 hover:text-indigo-600 hover:underline"
        >
          Đăng ký bằng email khác
        </Link>
      </div>
    </div>
  );
}
