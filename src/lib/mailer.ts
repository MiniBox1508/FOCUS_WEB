import crypto from "node:crypto";
import nodemailer from "nodemailer";
import { readCleanEnv } from "./env";
import { prisma } from "./prisma";

export type MailProviderName = "gmail-api" | "smtp" | "console";

export type MailErrorCode =
  | "NO_PROVIDER_CONFIGURED"
  | "OAUTH_INVALID_GRANT"
  | "PROVIDER_CONFIG_ERROR"
  | "PROVIDER_QUOTA_EXCEEDED"
  | "PROVIDER_TIMEOUT"
  | "PROVIDER_UNAVAILABLE";

export class MailDeliveryError extends Error {
  readonly code: MailErrorCode;
  readonly provider?: MailProviderName;
  readonly statusCode?: number;

  constructor(
    message: string,
    code: MailErrorCode,
    provider?: MailProviderName,
    statusCode?: number,
  ) {
    super(message);
    this.name = "MailDeliveryError";
    this.code = code;
    this.provider = provider;
    this.statusCode = statusCode;
  }
}

export function getMailErrorCode(error: unknown): MailErrorCode {
  if (error instanceof MailDeliveryError) {
    return error.code;
  }
  return "PROVIDER_UNAVAILABLE";
}

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface SendEmailResult {
  provider: MailProviderName;
  failoverUsed: boolean;
}

export const GMAIL_API_TIMEOUT_MS = 10_000;
export const SMTP_CONNECTION_TIMEOUT_MS = 8_000;
export const SMTP_GREETING_TIMEOUT_MS = 8_000;
export const SMTP_SOCKET_TIMEOUT_MS = 10_000;

const GOOGLE_OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GMAIL_SEND_URL =
  "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const TOKEN_EXPIRY_BUFFER_MS = 60_000;

interface CachedAccessToken {
  token: string;
  expiresAtMs: number;
}

const gmailTokenCache = new Map<string, CachedAccessToken>();

const ROUND_ROBIN_KEY = "mailer:rr:index";
let inMemoryRoundRobinIndex = 0;

function getGmailCredentials(): {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
} | null {
  const clientId = readCleanEnv("GMAIL_CLIENT_ID");
  const clientSecret = readCleanEnv("GMAIL_CLIENT_SECRET");
  const refreshToken = readCleanEnv("GMAIL_REFRESH_TOKEN");

  if (!clientId || !clientSecret || !refreshToken) {
    return null;
  }

  return { clientId, clientSecret, refreshToken };
}

function getConfiguredProviders(): Array<"gmail-api" | "smtp"> {
  const providers: Array<"gmail-api" | "smtp"> = [];

  const hasGmailApi = Boolean(getGmailCredentials());
  if (hasGmailApi) {
    providers.push("gmail-api");
  }

  const hasSmtpCreds = Boolean(
    readCleanEnv("SMTP_HOST") &&
      readCleanEnv("SMTP_USER") &&
      readCleanEnv("SMTP_PASS"),
  );
  const smtpEnabledRaw = readCleanEnv("SMTP_ENABLED").toLowerCase();
  const isRender = readCleanEnv("RENDER").toLowerCase() === "true";

  const shouldEnableSmtp =
    smtpEnabledRaw === "false" || smtpEnabledRaw === "0"
      ? false
      : smtpEnabledRaw === "true" || smtpEnabledRaw === "1"
        ? true
        : !(hasGmailApi && isRender);

  if (shouldEnableSmtp && hasSmtpCreds) {
    providers.push("smtp");
  }

  return providers;
}

export function resetMailerStateForTests(): void {
  inMemoryRoundRobinIndex = 0;
  gmailTokenCache.clear();
}

export function resetMailerRoundRobinForTests(): void {
  resetMailerStateForTests();
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function encodeRfc2047(value: string): string {
  const sanitized = sanitizeHeaderValue(value);
  if (/^[\x20-\x7E]*$/.test(sanitized)) {
    return sanitized;
  }
  return `=?UTF-8?B?${Buffer.from(sanitized, "utf8").toString("base64")}?=`;
}

function formatFromHeader(rawFrom: string): string {
  const sanitized = sanitizeHeaderValue(rawFrom);
  const match = sanitized.match(/^(.+?)\s*<([^<>]+)>$/);
  if (!match) {
    return sanitized;
  }
  const displayName = match[1].trim().replace(/^"(.*)"$/, "$1");
  const address = match[2].trim();
  if (!displayName) {
    return address;
  }
  return `${encodeRfc2047(displayName)} <${address}>`;
}

function toBase64Url(input: string): string {
  return Buffer.from(input, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function buildRawMimeMessage(input: {
  from?: string;
  to: string;
  subject: string;
  text: string;
  html: string;
}): string {
  const boundary = `focusapp_${crypto.randomBytes(12).toString("hex")}`;
  const headers: string[] = [];

  if (input.from) {
    headers.push(`From: ${formatFromHeader(input.from)}`);
  }
  headers.push(`To: ${sanitizeHeaderValue(input.to)}`);
  headers.push(`Subject: ${encodeRfc2047(input.subject)}`);
  headers.push(`Date: ${new Date().toUTCString()}`);
  headers.push("MIME-Version: 1.0");
  headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);

  const textBase64 = Buffer.from(input.text, "utf8").toString("base64");
  const htmlBase64 = Buffer.from(input.html, "utf8").toString("base64");

  const mimeLines = [
    ...headers,
    "",
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    textBase64,
    "",
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    htmlBase64,
    "",
    `--${boundary}--`,
  ];

  return toBase64Url(mimeLines.join("\r\n"));
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  provider: MailProviderName,
  label: string,
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new MailDeliveryError(
        `${label} timed out after ${timeoutMs}ms`,
        "PROVIDER_TIMEOUT",
        provider,
      );
    }
    const detail = error instanceof Error ? error.message : String(error);
    throw new MailDeliveryError(
      `${label} request failed: ${detail}`,
      "PROVIDER_UNAVAILABLE",
      provider,
    );
  } finally {
    clearTimeout(timeoutId);
  }
}

async function getGmailAccessToken(
  creds: { clientId: string; clientSecret: string; refreshToken: string },
  forceRefresh = false,
): Promise<string> {
  const cacheKey = `${creds.clientId}:${creds.refreshToken}`;
  const now = Date.now();

  if (!forceRefresh) {
    const cached = gmailTokenCache.get(cacheKey);
    if (cached && cached.expiresAtMs > now) {
      return cached.token;
    }
  } else {
    gmailTokenCache.delete(cacheKey);
  }

  const body = new URLSearchParams({
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    refresh_token: creds.refreshToken,
    grant_type: "refresh_token",
  });

  const response = await fetchWithTimeout(
    GOOGLE_OAUTH_TOKEN_URL,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: body.toString(),
    },
    GMAIL_API_TIMEOUT_MS,
    "gmail-api",
    "Google OAuth token exchange",
  );

  const rawBody = await response.text().catch(() => "");
  let parsed: {
    access_token?: unknown;
    expires_in?: unknown;
    error?: unknown;
    error_description?: unknown;
  } | null = null;

  if (rawBody) {
    try {
      parsed = JSON.parse(rawBody) as {
        access_token?: unknown;
        expires_in?: unknown;
        error?: unknown;
        error_description?: unknown;
      };
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const oauthError =
      typeof parsed?.error === "string" ? parsed.error : "";
    const oauthDescription =
      typeof parsed?.error_description === "string"
        ? parsed.error_description
        : rawBody;

    if (oauthError === "invalid_grant") {
      throw new MailDeliveryError(
        "Gmail OAuth refresh token invalid or expired (invalid_grant). Verify GMAIL_REFRESH_TOKEN and ensure Google OAuth consent screen is set to In production.",
        "OAUTH_INVALID_GRANT",
        "gmail-api",
        response.status,
      );
    }
    if (response.status === 429) {
      throw new MailDeliveryError(
        `Google OAuth rate limit exceeded (${response.status}): ${oauthDescription}`,
        "PROVIDER_QUOTA_EXCEEDED",
        "gmail-api",
        response.status,
      );
    }
    if (
      response.status === 400 ||
      response.status === 401 ||
      response.status === 403
    ) {
      throw new MailDeliveryError(
        `Google OAuth configuration error (${response.status}): ${oauthError || oauthDescription}`,
        "PROVIDER_CONFIG_ERROR",
        "gmail-api",
        response.status,
      );
    }
    throw new MailDeliveryError(
      `Google OAuth failed (${response.status}): ${oauthDescription}`,
      "PROVIDER_UNAVAILABLE",
      "gmail-api",
      response.status,
    );
  }

  const accessToken =
    typeof parsed?.access_token === "string" ? parsed.access_token.trim() : "";
  if (!accessToken) {
    throw new MailDeliveryError(
      "Google OAuth response did not include an access_token",
      "PROVIDER_UNAVAILABLE",
      "gmail-api",
      response.status,
    );
  }

  const expiresInSec =
    typeof parsed?.expires_in === "number" &&
    Number.isFinite(parsed.expires_in) &&
    parsed.expires_in > 0
      ? parsed.expires_in
      : 3600;

  gmailTokenCache.set(cacheKey, {
    token: accessToken,
    expiresAtMs: now + Math.max(0, expiresInSec * 1000 - TOKEN_EXPIRY_BUFFER_MS),
  });

  return accessToken;
}

async function getNextRoundRobinIndex(): Promise<number> {
  try {
    const rateLimitModel = prisma?.authRateLimit;
    if (
      rateLimitModel &&
      typeof rateLimitModel.upsert === "function" &&
      typeof rateLimitModel.findUnique === "function"
    ) {
      const now = new Date();
      const farFuture = new Date("2099-01-01T00:00:00.000Z");
      const record = await rateLimitModel.upsert({
        where: { key: ROUND_ROBIN_KEY },
        create: {
          key: ROUND_ROBIN_KEY,
          count: 1,
          windowStart: now,
          expiresAt: farFuture,
        },
        update: {
          count: { increment: 1 },
        },
      });
      return Math.max(0, record.count - 1);
    }
  } catch {
    // Fallback to in-memory counter if database counter is unavailable
  }

  const current = inMemoryRoundRobinIndex;
  inMemoryRoundRobinIndex += 1;
  return current;
}

async function sendViaGmailApi(message: EmailMessage): Promise<void> {
  const creds = getGmailCredentials();
  if (!creds) {
    throw new MailDeliveryError(
      "Gmail API OAuth credentials are not configured",
      "PROVIDER_CONFIG_ERROR",
      "gmail-api",
    );
  }

  const from =
    readCleanEnv("GMAIL_FROM") ||
    readCleanEnv("EMAIL_FROM") ||
    readCleanEnv("SMTP_USER") ||
    "";

  const raw = buildRawMimeMessage({
    from: from || undefined,
    to: message.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
  });

  const payload = JSON.stringify({ raw });
  const cacheKey = `${creds.clientId}:${creds.refreshToken}`;

  let accessToken = await getGmailAccessToken(creds, false);
  let response = await fetchWithTimeout(
    GMAIL_SEND_URL,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: payload,
    },
    GMAIL_API_TIMEOUT_MS,
    "gmail-api",
    "Gmail API send",
  );

  if (response.status === 401) {
    gmailTokenCache.delete(cacheKey);
    accessToken = await getGmailAccessToken(creds, true);
    response = await fetchWithTimeout(
      GMAIL_SEND_URL,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: payload,
      },
      GMAIL_API_TIMEOUT_MS,
      "gmail-api",
      "Gmail API send",
    );
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    if (response.status === 401 || response.status === 403) {
      throw new MailDeliveryError(
        `Gmail API authorization/config error (${response.status}). Verify Gmail API is enabled and OAuth scope includes https://www.googleapis.com/auth/gmail.send. Detail: ${body}`,
        "PROVIDER_CONFIG_ERROR",
        "gmail-api",
        response.status,
      );
    }
    if (response.status === 429) {
      throw new MailDeliveryError(
        `Gmail API quota/rate limit exceeded (${response.status}): ${body}`,
        "PROVIDER_QUOTA_EXCEEDED",
        "gmail-api",
        response.status,
      );
    }
    throw new MailDeliveryError(
      `Gmail API failed (${response.status}): ${body}`,
      "PROVIDER_UNAVAILABLE",
      "gmail-api",
      response.status,
    );
  }
}

async function sendViaSmtp(message: EmailMessage): Promise<void> {
  const host = readCleanEnv("SMTP_HOST");
  const user = readCleanEnv("SMTP_USER");
  const pass = readCleanEnv("SMTP_PASS");
  const port = Number(readCleanEnv("SMTP_PORT", "465"));
  const secureRaw = readCleanEnv("SMTP_SECURE", "true").toLowerCase();
  const secure = secureRaw !== "false" && secureRaw !== "0";

  if (!host || !user || !pass) {
    throw new MailDeliveryError(
      "SMTP credentials are not configured",
      "PROVIDER_CONFIG_ERROR",
      "smtp",
    );
  }

  const from =
    readCleanEnv("SMTP_FROM") || readCleanEnv("EMAIL_FROM") || user;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
    greetingTimeout: SMTP_GREETING_TIMEOUT_MS,
    socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
  });

  try {
    await transporter.sendMail({
      from,
      to: message.to,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });
  } catch (error) {
    if (error instanceof MailDeliveryError) {
      throw error;
    }
    const errObj = error as { code?: unknown; message?: unknown };
    const codeStr = typeof errObj?.code === "string" ? errObj.code : "";
    const detail = error instanceof Error ? error.message : String(error);

    if (codeStr === "ETIMEDOUT" || /timeout/i.test(detail)) {
      throw new MailDeliveryError(
        `SMTP timed out: ${detail}`,
        "PROVIDER_TIMEOUT",
        "smtp",
      );
    }
    if (codeStr === "EAUTH") {
      throw new MailDeliveryError(
        `SMTP authentication failed: ${detail}`,
        "PROVIDER_CONFIG_ERROR",
        "smtp",
      );
    }
    throw new MailDeliveryError(
      `SMTP send failed: ${detail}`,
      "PROVIDER_UNAVAILABLE",
      "smtp",
    );
  }
}

async function sendWithProvider(
  provider: "gmail-api" | "smtp",
  message: EmailMessage,
): Promise<void> {
  if (provider === "gmail-api") {
    await sendViaGmailApi(message);
    return;
  }
  await sendViaSmtp(message);
}

export async function sendEmail(message: EmailMessage): Promise<SendEmailResult> {
  const providers = getConfiguredProviders();

  if (providers.length === 0) {
    if (process.env.NODE_ENV !== "production") {
      console.info(
        `[DEV EMAIL] To: ${message.to} | Subject: ${message.subject}\n${message.text}`,
      );
      return { provider: "console", failoverUsed: false };
    }
    throw new MailDeliveryError(
      "No email provider configured. Set GMAIL_CLIENT_ID/GMAIL_CLIENT_SECRET/GMAIL_REFRESH_TOKEN and/or SMTP_HOST/SMTP_USER/SMTP_PASS.",
      "NO_PROVIDER_CONFIGURED",
    );
  }

  const startIndex =
    providers.length > 1 ? (await getNextRoundRobinIndex()) % providers.length : 0;

  const orderedProviders = [
    ...providers.slice(startIndex),
    ...providers.slice(0, startIndex),
  ];

  const errors: string[] = [];
  let lastErrorCode: MailErrorCode = "PROVIDER_UNAVAILABLE";
  let lastProvider: MailProviderName | undefined;
  let lastStatusCode: number | undefined;

  for (let idx = 0; idx < orderedProviders.length; idx++) {
    const provider = orderedProviders[idx];
    try {
      await sendWithProvider(provider, message);
      return { provider, failoverUsed: idx > 0 };
    } catch (error) {
      const code = getMailErrorCode(error);
      const detail = error instanceof Error ? error.message : String(error);
      lastErrorCode = code;
      lastProvider = provider;
      lastStatusCode =
        error instanceof MailDeliveryError ? error.statusCode : undefined;
      console.error(`[Mailer] Provider "${provider}" failed (${code}):`, detail);
      errors.push(`${provider}: ${detail}`);
    }
  }

  throw new MailDeliveryError(
    `All email providers failed: ${errors.join(" | ")}`,
    lastErrorCode,
    lastProvider,
    lastStatusCode,
  );
}

export async function sendVerificationEmail(input: {
  to: string;
  verifyUrl: string;
}): Promise<SendEmailResult> {
  const subject = "[FocusApp] Xác thực địa chỉ email của bạn";
  const text = [
    "Chào bạn,",
    "",
    "Cảm ơn bạn đã đăng ký tài khoản tại FocusApp.",
    "Vui lòng nhấn vào liên kết sau để xác thực email (có hiệu lực trong 30 phút):",
    input.verifyUrl,
    "",
    "Nếu bạn không thực hiện đăng ký này, vui lòng bỏ qua email.",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b; max-width: 560px; margin: 0 auto;">
      <h2 style="color: #4f46e5;">Xác thực email tài khoản FocusApp</h2>
      <p>Chào bạn,</p>
      <p>Cảm ơn bạn đã đăng ký tài khoản tại <strong>FocusApp</strong>. Nhấn vào nút bên dưới để xác thực email của bạn:</p>
      <p style="margin: 24px 0;">
        <a href="${input.verifyUrl}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: 600;">
          Xác thực email
        </a>
      </p>
      <p style="font-size: 13px; color: #475569;">Liên kết có hiệu lực trong <strong>30 phút</strong>. Nếu nút không hoạt động, hãy sao chép đường dẫn sau:</p>
      <p style="font-size: 12px; color: #64748b; word-break: break-all;">${input.verifyUrl}</p>
      <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
      <p style="font-size: 12px; color: #94a3b8;">Nếu bạn không đăng ký tài khoản này, bạn có thể bỏ qua email này.</p>
    </div>
  `.trim();

  return sendEmail({ to: input.to, subject, html, text });
}

export async function sendPasswordResetEmail(input: {
  to: string;
  resetUrl: string;
}): Promise<SendEmailResult> {
  const subject = "[FocusApp] Đặt lại mật khẩu tài khoản";
  const text = [
    "Chào bạn,",
    "",
    "Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản FocusApp của bạn.",
    "Vui lòng nhấn vào liên kết sau để đặt mật khẩu mới (có hiệu lực trong 30 phút):",
    input.resetUrl,
    "",
    "Nếu bạn không yêu cầu đặt lại mật khẩu, vui lòng bỏ qua email này.",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b; max-width: 560px; margin: 0 auto;">
      <h2 style="color: #4f46e5;">Đặt lại mật khẩu FocusApp</h2>
      <p>Chào bạn,</p>
      <p>Chúng tôi nhận được yêu cầu đặt lại mật khẩu cho tài khoản của bạn. Nhấn vào nút bên dưới để tạo mật khẩu mới:</p>
      <p style="margin: 24px 0;">
        <a href="${input.resetUrl}" style="display: inline-block; background: #4f46e5; color: #ffffff; text-decoration: none; padding: 12px 20px; border-radius: 8px; font-weight: 600;">
          Đặt lại mật khẩu
        </a>
      </p>
      <p style="font-size: 13px; color: #475569;">Liên kết có hiệu lực trong <strong>30 phút</strong> và chỉ sử dụng được 1 lần. Nếu nút không hoạt động, hãy sao chép đường dẫn sau:</p>
      <p style="font-size: 12px; color: #64748b; word-break: break-all;">${input.resetUrl}</p>
      <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0;" />
      <p style="font-size: 12px; color: #94a3b8;">Nếu bạn không gửi yêu cầu này, hãy bỏ qua email để giữ nguyên mật khẩu hiện tại.</p>
    </div>
  `.trim();

  return sendEmail({ to: input.to, subject, html, text });
}
