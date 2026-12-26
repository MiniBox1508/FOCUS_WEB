import { readCleanEnv } from "./env";

export interface BotVerificationResult {
  ok: boolean;
  error?: string;
}

export function getTurnstileSiteKey(): string {
  return (
    readCleanEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY") ||
    readCleanEnv("TURNSTILE_SITE_KEY")
  );
}

export function verifyOrigin(request: Request): BotVerificationResult {
  const origin = request.headers.get("origin");
  if (!origin) {
    return { ok: true };
  }

  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return { ok: false, error: "Nguồn yêu cầu (Origin) không hợp lệ" };
  }

  const allowedHosts = new Set<string>();
  const requestHost =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ??
    request.headers.get("host")?.trim();
  if (requestHost) {
    allowedHosts.add(requestHost.toLowerCase());
  }

  const appUrl = readCleanEnv("APP_URL");
  if (appUrl) {
    try {
      allowedHosts.add(new URL(appUrl).host.toLowerCase());
    } catch {
      // ignore invalid APP_URL here
    }
  }

  const renderExternalUrl = readCleanEnv("RENDER_EXTERNAL_URL");
  if (renderExternalUrl) {
    try {
      allowedHosts.add(new URL(renderExternalUrl).host.toLowerCase());
    } catch {
      // ignore invalid RENDER_EXTERNAL_URL here
    }
  }

  if (allowedHosts.size > 0 && !allowedHosts.has(originHost)) {
    return { ok: false, error: "Yêu cầu bị từ chối do khác nguồn (Origin)" };
  }

  return { ok: true };
}

export function checkHoneypot(value: unknown): BotVerificationResult {
  if (typeof value === "string" && value.trim().length > 0) {
    return { ok: false, error: "Yêu cầu không hợp lệ" };
  }
  return { ok: true };
}

export async function verifyTurnstileToken(input: {
  token?: string | null;
  remoteIp?: string;
}): Promise<BotVerificationResult> {
  const secretKey = readCleanEnv("TURNSTILE_SECRET_KEY");

  if (!secretKey) {
    if (process.env.NODE_ENV === "production") {
      return {
        ok: false,
        error: "Hệ thống chưa cấu hình khóa xác minh chống bot (Turnstile)",
      };
    }
    return { ok: true };
  }

  const token = input.token?.trim() ?? "";
  if (!token) {
    return {
      ok: false,
      error: "Vui lòng hoàn thành xác minh chống bot (Cloudflare Turnstile)",
    };
  }

  const form = new URLSearchParams();
  form.set("secret", secretKey);
  form.set("response", token);
  if (input.remoteIp && input.remoteIp !== "unknown") {
    form.set("remoteip", input.remoteIp);
  }

  try {
    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: form.toString(),
      },
    );

    if (!res.ok) {
      return {
        ok: false,
        error: "Không thể xác minh Turnstile lúc này. Vui lòng thử lại.",
      };
    }

    const data = (await res.json()) as { success?: boolean };
    if (!data.success) {
      return {
        ok: false,
        error: "Xác minh chống bot không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.",
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      error: "Không thể kết nối dịch vụ xác minh chống bot. Vui lòng thử lại.",
    };
  }
}
