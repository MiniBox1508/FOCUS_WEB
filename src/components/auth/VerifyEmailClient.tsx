"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

type VerifyState = "loading" | "success" | "error";

export function VerifyEmailClient() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";

  const [state, setState] = useState<VerifyState>(token ? "loading" : "error");
  const [message, setMessage] = useState<string>(
    token ? "" : "Thiếu mã xác thực trong đường dẫn.",
  );
  const hasCalledRef = useRef(false);

  useEffect(() => {
    if (!token || hasCalledRef.current) {
      return;
    }
    hasCalledRef.current = true;

    void (async () => {
      try {
        const response = await fetch("/api/auth/verify-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });

        const data = (await response.json().catch(() => null)) as {
          message?: string;
          error?: string;
        } | null;

        if (!response.ok) {
          setState("error");
          setMessage(
            data?.error ?? "Liên kết xác thực không hợp lệ hoặc đã hết hạn.",
          );
          return;
        }

        setState("success");
        setMessage(
          data?.message ??
            "Xác thực email thành công! Bạn có thể đăng nhập ngay bây giờ.",
        );
      } catch {
        setState("error");
        setMessage("Không thể kết nối máy chủ để xác thực email.");
      }
    })();
  }, [token]);

  return (
    <div className="mx-auto w-full max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm sm:p-8">
      {state === "loading" && (
        <>
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
            <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">
            Đang xác thực email...
          </h1>
          <p className="text-sm text-slate-600">Vui lòng đợi trong giây lát.</p>
        </>
      )}

      {state === "success" && (
        <>
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            Xác thực thành công
          </h1>
          <p className="text-sm text-slate-600">{message}</p>
          <Link
            href="/login"
            className="inline-flex w-full items-center justify-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
          >
            Đăng nhập ngay
          </Link>
        </>
      )}

      {state === "error" && (
        <>
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <AlertCircle className="h-6 w-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">
            Xác thực thất bại
          </h1>
          <p className="text-sm text-slate-600">{message}</p>
          <div className="space-y-2.5">
            <Link
              href="/login"
              className="inline-flex w-full items-center justify-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
            >
              Về trang đăng nhập (gửi lại mail)
            </Link>
            <Link
              href="/register"
              className="inline-flex w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              Quay lại đăng ký
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
