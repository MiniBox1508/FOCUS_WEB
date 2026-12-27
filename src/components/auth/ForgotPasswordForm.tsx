"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
} from "lucide-react";
import {
  ALLOWED_EMAIL_SUMMARY,
  normalizeAndValidateEmail,
} from "@/lib/email-policy";
import { TurnstileWidget } from "./TurnstileWidget";

const FORGOT_TIMEOUT_MS = 20_000;

export interface ForgotPasswordFormProps {
  turnstileSiteKey?: string;
}

export function ForgotPasswordForm({
  turnstileSiteKey,
}: ForgotPasswordFormProps) {
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccessMessage(null);

    const emailCheck = normalizeAndValidateEmail(email);
    if (!emailCheck.ok) {
      setError(emailCheck.error);
      return;
    }

    if (Boolean(turnstileSiteKey?.trim()) && !turnstileToken) {
      setError(
        "Vui lòng hoàn thành xác minh chống bot (Cloudflare Turnstile) trước khi gửi yêu cầu.",
      );
      return;
    }

    setIsSubmitting(true);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(
      () => controller.abort(),
      FORGOT_TIMEOUT_MS,
    );

    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: emailCheck.email,
          turnstileToken,
          website,
        }),
        signal: controller.signal,
      });

      const data = (await response.json().catch(() => null)) as {
        message?: string;
        error?: string;
      } | null;

      setTurnstileResetKey((prev) => prev + 1);

      if (!response.ok) {
        setError(
          data?.error ?? "Không thể xử lý yêu cầu lúc này. Vui lòng thử lại.",
        );
        return;
      }

      setSuccessMessage(
        data?.message ??
          "Nếu email đã đăng ký và xác thực trong hệ thống, liên kết đặt lại mật khẩu đã được gửi.",
      );
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        setError(
          "Yêu cầu đặt lại mật khẩu quá thời gian chờ. Vui lòng thử lại sau ít phút.",
        );
      } else {
        setError("Không thể kết nối máy chủ. Vui lòng thử lại.");
      }
    } finally {
      window.clearTimeout(timeoutId);
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="mb-6 space-y-1.5 text-center">
        <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
          <KeyRound className="h-5 w-5" aria-hidden="true" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Quên mật khẩu
        </h1>
        <p className="text-sm text-slate-600">
          Nhập email đã đăng ký để nhận liên kết đặt lại mật khẩu.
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

      {successMessage && (
        <div
          role="status"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm text-emerald-800"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
            aria-hidden="true"
          />
          <p>{successMessage}</p>
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div aria-hidden="true" className="hidden">
          <label htmlFor="forgot-website">Website</label>
          <input
            id="forgot-website"
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="forgot-email"
            className="block text-sm font-medium text-slate-700"
          >
            Email tài khoản
          </label>
          <input
            id="forgot-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="ten@gmail.com"
            className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
          <p className="text-xs text-slate-500">Hỗ trợ: {ALLOWED_EMAIL_SUMMARY}.</p>
        </div>

        <TurnstileWidget
          siteKey={turnstileSiteKey}
          onTokenChange={setTurnstileToken}
          resetKey={turnstileResetKey}
        />

        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:opacity-60"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Đang gửi yêu cầu...</span>
            </>
          ) : (
            <>
              <Mail className="h-4 w-4" aria-hidden="true" />
              <span>Gửi liên kết đặt lại mật khẩu</span>
            </>
          )}
        </button>
      </form>

      <p className="mt-6 text-center text-sm text-slate-600">
        Nhớ lại mật khẩu?{" "}
        <Link
          href="/login"
          className="font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
        >
          Quay lại đăng nhập
        </Link>
      </p>
    </div>
  );
}
