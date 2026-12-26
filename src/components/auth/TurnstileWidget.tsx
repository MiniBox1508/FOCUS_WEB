"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

interface TurnstileApi {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      theme?: "light" | "dark" | "auto";
      callback: (token: string) => void;
      "expired-callback": () => void;
      "error-callback": () => void;
    },
  ) => string;
  reset: (widgetId: string) => void;
  remove: (widgetId: string) => void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const TURNSTILE_SCRIPT_ID = "cloudflare-turnstile-script";
const TURNSTILE_SCRIPT_SRC =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

export interface TurnstileWidgetProps {
  siteKey?: string;
  onTokenChange: (token: string) => void;
  resetKey?: number;
}

export function TurnstileWidget({
  siteKey,
  onTokenChange,
  resetKey = 0,
}: TurnstileWidgetProps) {
  const resolvedSiteKey =
    siteKey?.trim() || process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || "";
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const callbackRef = useRef(onTokenChange);

  const [widgetError, setWidgetError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    callbackRef.current = onTokenChange;
  }, [onTokenChange]);

  useEffect(() => {
    if (!resolvedSiteKey) {
      return;
    }

    let cancelled = false;

    const removeExistingWidget = () => {
      if (widgetIdRef.current !== null && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore cleanup errors if DOM already unmounted
        }
        widgetIdRef.current = null;
      }
    };

    const renderWidget = () => {
      if (cancelled || !containerRef.current || !window.turnstile) {
        return;
      }
      if (widgetIdRef.current !== null) {
        return;
      }

      setWidgetError(null);
      widgetIdRef.current = window.turnstile.render(containerRef.current, {
        sitekey: resolvedSiteKey,
        theme: "light",
        callback: (token) => {
          setWidgetError(null);
          callbackRef.current(token);
        },
        "expired-callback": () => {
          setWidgetError(
            "Phiên xác minh chống bot đã hết hạn. Vui lòng xác minh lại.",
          );
          callbackRef.current("");
        },
        "error-callback": () => {
          setWidgetError(
            "Không thể tải xác minh Cloudflare Turnstile. Hãy kiểm tra lại kết nối hoặc cấu hình tên miền.",
          );
          callbackRef.current("");
        },
      });
    };

    const handleScriptError = () => {
      if (cancelled) return;
      setWidgetError(
        "Không thể tải script Cloudflare Turnstile. Vui lòng kiểm tra trình chặn quảng cáo hoặc thử tải lại.",
      );
      callbackRef.current("");
    };

    if (window.turnstile) {
      renderWidget();
      return () => {
        cancelled = true;
        removeExistingWidget();
      };
    }

    let script = document.getElementById(
      TURNSTILE_SCRIPT_ID,
    ) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement("script");
      script.id = TURNSTILE_SCRIPT_ID;
      script.src = TURNSTILE_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      document.head.appendChild(script);
    }

    script.addEventListener("load", renderWidget);
    script.addEventListener("error", handleScriptError);

    return () => {
      cancelled = true;
      script?.removeEventListener("load", renderWidget);
      script?.removeEventListener("error", handleScriptError);
      removeExistingWidget();
    };
  }, [resolvedSiteKey, retryNonce]);

  useEffect(() => {
    if (resetKey > 0 && widgetIdRef.current !== null && window.turnstile) {
      setWidgetError(null);
      window.turnstile.reset(widgetIdRef.current);
      callbackRef.current("");
    }
  }, [resetKey]);

  const handleRetry = () => {
    setWidgetError(null);
    callbackRef.current("");
    if (widgetIdRef.current !== null && window.turnstile) {
      try {
        window.turnstile.remove(widgetIdRef.current);
      } catch {
        // ignore
      }
      widgetIdRef.current = null;
    }
    setRetryNonce((prev) => prev + 1);
  };

  if (!resolvedSiteKey) {
    return null;
  }

  return (
    <div className="space-y-2">
      <div ref={containerRef} data-testid="turnstile-widget" />
      {widgetError && (
        <div
          role="alert"
          className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600"
              aria-hidden="true"
            />
            <span>{widgetError}</span>
          </div>
          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex w-fit items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
          >
            <RefreshCw className="h-3 w-3" aria-hidden="true" />
            Thử tải lại xác minh
          </button>
        </div>
      )}
    </div>
  );
}
