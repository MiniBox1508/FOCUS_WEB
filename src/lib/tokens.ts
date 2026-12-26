import crypto from "node:crypto";
import { readCleanEnv } from "./env";

export const EMAIL_VERIFY_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes
export const PASSWORD_RESET_TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutes

export function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

export function hashOpaqueToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function getAppBaseUrl(request?: Request): string {
  const configured = readCleanEnv("APP_URL");
  if (configured) {
    return configured.replace(/\/+$/, "");
  }

  const renderExternalUrl = readCleanEnv("RENDER_EXTERNAL_URL");
  if (renderExternalUrl) {
    return renderExternalUrl.replace(/\/+$/, "");
  }

  if (request) {
    const forwardedHost = request.headers
      .get("x-forwarded-host")
      ?.split(",")[0]
      ?.trim();
    if (forwardedHost) {
      const forwardedProto =
        request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
        "https";
      return `${forwardedProto}://${forwardedHost}`;
    }

    try {
      const url = new URL(request.url);
      return `${url.protocol}//${url.host}`;
    } catch {
      // fall through
    }
  }

  return "http://localhost:3000";
}
