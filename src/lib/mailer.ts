import nodemailer from "nodemailer";
import { readCleanEnv } from "./env";
import { prisma } from "./prisma";

export type MailProviderName = "resend" | "smtp" | "console";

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

export const RESEND_TIMEOUT_MS = 10_000;
export const SMTP_CONNECTION_TIMEOUT_MS = 8_000;
export const SMTP_GREETING_TIMEOUT_MS = 8_000;
export const SMTP_SOCKET_TIMEOUT_MS = 10_000;

const ROUND_ROBIN_KEY = "mailer:rr:index";
let inMemoryRoundRobinIndex = 0;

function getConfiguredProviders(): Array<"resend" | "smtp"> {
  const providers: Array<"resend" | "smtp"> = [];

  const hasResend = Boolean(readCleanEnv("RESEND_API_KEY"));
  if (hasResend) {
    providers.push("resend");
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
        : !(hasResend && isRender);

  if (shouldEnableSmtp && hasSmtpCreds) {
    providers.push("smtp");
  }

  return providers;
}

export function resetMailerRoundRobinForTests(): void {
  inMemoryRoundRobinIndex = 0;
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

async function sendViaResend(message: EmailMessage): Promise<void> {
  const apiKey = readCleanEnv("RESEND_API_KEY");
  if (!apiKey) {
    throw new Error("RESEND_API_KEY is not configured");
  }

  const from =
    readCleanEnv("RESEND_FROM") ||
    readCleanEnv("EMAIL_FROM") ||
    "FocusApp <onboarding@resend.dev>";

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), RESEND_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`Resend API timed out after ${RESEND_TIMEOUT_MS}ms`);
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`Resend API failed (${response.status}): ${body}`);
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
    throw new Error("SMTP credentials are not configured");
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

  await transporter.sendMail({
    from,
    to: message.to,
    subject: message.subject,
    html: message.html,
    text: message.text,
  });
}

async function sendWithProvider(
  provider: "resend" | "smtp",
  message: EmailMessage,
): Promise<void> {
  if (provider === "resend") {
    await sendViaResend(message);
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
    throw new Error(
      "No email provider configured. Set RESEND_API_KEY and/or SMTP_HOST/SMTP_USER/SMTP_PASS.",
    );
  }

  const startIndex =
    providers.length > 1 ? (await getNextRoundRobinIndex()) % providers.length : 0;

  const orderedProviders = [
    ...providers.slice(startIndex),
    ...providers.slice(0, startIndex),
  ];

  const errors: string[] = [];
  for (let idx = 0; idx < orderedProviders.length; idx++) {
    const provider = orderedProviders[idx];
    try {
      await sendWithProvider(provider, message);
      return { provider, failoverUsed: idx > 0 };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      console.error(`[Mailer] Provider "${provider}" failed:`, detail);
      errors.push(`${provider}: ${detail}`);
    }
  }

  throw new Error(`All email providers failed: ${errors.join(" | ")}`);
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
