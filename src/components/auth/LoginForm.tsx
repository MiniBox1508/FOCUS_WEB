"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LogIn,
  MailCheck,
} from "lucide-react";
import type { ClientUser } from "@/components/AuthProvider";
import { useAuth } from "@/hooks/useAuth";
import { TurnstileWidget } from "./TurnstileWidget";

const RESEND_TIMEOUT_MS = 20_000;

function getSafeNextPath(rawNext: string | null, role: ClientUser["role"]): string {
  if (role === "ADMIN") {
    return "/admin";
  }
  if (rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//") && !rawNext.startsWith("/admin")) {
    return rawNext;
  }
  return "/timer";
}

export interface LoginFormProps {
  turnstileSiteKey?: string;
}

export function LoginForm({ turnstileSiteKey }: LoginFormProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setUser } = useAuth();

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [isResending, setIsResending] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);

  useEffect(() => {
    if (resendCooldown <= 0) {
      return;
    }
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldown]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setResendMessage(null);
    setUnverifiedEmail(null);

    if (!identifier.trim() || !password) {
      setError("Vui lòng nhập đầy đủ email/tên đăng nhập và mật khẩu");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
        }),
      });

      const data = (await response.json().catch(() => null)) as {
        user?: ClientUser;
        error?: string;
        code?: string;
        email?: string;
      } | null;

      if (!response.ok || !data?.user) {
        if (data?.code === "EMAIL_NOT_VERIFIED") {
          setUnverifiedEmail(data.email ?? identifier.trim().toLowerCase());
        }
        setError(
          data?.error ?? "Không thể đăng nhập. Vui lòng kiểm tra lại thông tin.",
        );
        return;
      }

      setUser(data.user);
      const target = getSafeNextPath(searchParams.get("next"), data.user.role);
      router.push(target);
      router.refresh();
    } catch {
      setError("Không thể kết nối máy chủ. Vui lòng thử lại.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    if (!unverifiedEmail || isResending || resendCooldown > 0) {
      return;
    }

    if (Boolean(turnstileSiteKey?.trim()) && !turnstileToken) {
      setError(
        "Vui lòng hoàn thành xác minh chống bot (Cloudflare Turnstile) trước khi gửi lại email.",
      );
      return;
    }

    setIsResending(true);
    setResendMessage(null);
    setError(null);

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
          email: unverifiedEmail,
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

      setResendMessage(
        data?.message ?? "Đã gửi lại email xác thực. Vui lòng kiểm tra hộp thư.",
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

  return (
    <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="mb-6 space-y-1.5 text-center">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Đăng nhập
        </h1>
        <p className="text-sm text-slate-600">
          Dùng email (tài khoản người dùng) hoặc tên đăng nhập quản trị.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          <p>{error}</p>
        </div>
      )}

      {resendMessage && (
        <div
          role="status"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
            aria-hidden="true"
          />
          <p>{resendMessage}</p>
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="login-identifier"
            className="block text-sm font-medium text-slate-700"
          >
            Email hoặc tên đăng nhập
          </label>
          <input
            id="login-identifier"
            name="identifier"
            type="text"
            autoComplete="username"
            required
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            placeholder="ban@gmail.com hoặc tên đăng nhập"
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="login-password"
              className="block text-sm font-medium text-slate-700"
            >
              Mật khẩu
            </label>
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700 hover:underline"
            >
              Quên mật khẩu?
            </Link>
          </div>
          <div className="relative">
            <input
              id="login-password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Nhập mật khẩu"
              className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Eye className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:opacity-60"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Đang đăng nhập...</span>
            </>
          ) : (
            <>
              <LogIn className="h-4 w-4" aria-hidden="true" />
              <span>Đăng nhập</span>
            </>
          )}
        </button>
      </form>

      {unverifiedEmail && (
        <div className="mt-5 space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <div className="flex items-start gap-2 text-sm text-amber-900">
            <MailCheck
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-600"
              aria-hidden="true"
            />
            <p>
              Chưa nhận được email xác thực gửi tới{" "}
              <strong>{unverifiedEmail}</strong>?
            </p>
          </div>
          <TurnstileWidget
            siteKey={turnstileSiteKey}
            onTokenChange={setTurnstileToken}
            resetKey={turnstileResetKey}
          />
          <button
            type="button"
            onClick={() => void handleResendVerification()}
            disabled={isResending || resendCooldown > 0}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100 disabled:opacity-60"
          >
            {isResending
              ? "Đang gửi lại..."
              : resendCooldown > 0
                ? `Gửi lại email xác thực (${resendCooldown}s)`
                : "Gửi lại email xác thực"}
          </button>
        </div>
      )}

      <p className="mt-6 text-center text-sm text-slate-600">
        Chưa có tài khoản?{" "}
        <Link
          href="/register"
          className="font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
        >
          Đăng ký ngay
        </Link>
      </p>
    </div>
  );
}
