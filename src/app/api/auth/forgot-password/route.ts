import { NextResponse } from "next/server";
import { z } from "zod";
import {
  errorResponse,
  parseJsonBody,
  validationErrorResponse,
} from "@/lib/api-utils";
import {
  checkHoneypot,
  verifyOrigin,
  verifyTurnstileToken,
} from "@/lib/bot-protection";
import { normalizeAndValidateEmail } from "@/lib/email-policy";
import { sendPasswordResetEmail } from "@/lib/mailer";
import { prisma } from "@/lib/prisma";
import {
  consumeRateLimit,
  extractClientIp,
  hashRateLimitKeyPart,
  RATE_LIMIT_RULES,
} from "@/lib/rate-limit";
import {
  generateOpaqueToken,
  getAppBaseUrl,
  hashOpaqueToken,
  PASSWORD_RESET_TOKEN_TTL_MS,
} from "@/lib/tokens";

const forgotPasswordSchema = z.object({
  email: z.string().trim().min(1, "Vui lòng nhập email").max(254),
  turnstileToken: z.string().optional(),
  website: z.string().optional(),
});

const NEUTRAL_MESSAGE =
  "Nếu email đã đăng ký và xác thực trong hệ thống, liên kết đặt lại mật khẩu đã được gửi tới hộp thư của bạn.";

export async function POST(request: Request) {
  const originCheck = verifyOrigin(request);
  if (!originCheck.ok) {
    return errorResponse(originCheck.error ?? "Nguồn yêu cầu không hợp lệ", 403);
  }

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) {
    return errorResponse(parsedBody.error, 400);
  }

  const parsed = forgotPasswordSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const honeypotCheck = checkHoneypot(parsed.data.website);
  if (!honeypotCheck.ok) {
    return errorResponse("Yêu cầu không hợp lệ", 400);
  }

  const clientIp = extractClientIp(request);
  const ipHash = hashRateLimitKeyPart(clientIp);
  const ipLimit = await consumeRateLimit({
    key: `forgot:ip15m:${ipHash}`,
    ...RATE_LIMIT_RULES.forgotIp15m,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      {
        error: `Bạn đã gửi quá nhiều yêu cầu đặt lại mật khẩu. Vui lòng thử lại sau ${ipLimit.retryAfterSec} giây.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(ipLimit.retryAfterSec) },
      },
    );
  }

  const turnstileCheck = await verifyTurnstileToken({
    token: parsed.data.turnstileToken,
    remoteIp: clientIp,
  });
  if (!turnstileCheck.ok) {
    return errorResponse(
      turnstileCheck.error ?? "Xác minh chống bot thất bại",
      403,
    );
  }

  const emailCheck = normalizeAndValidateEmail(parsed.data.email);
  if (!emailCheck.ok) {
    return errorResponse(emailCheck.error, 400);
  }

  const emailHash = hashRateLimitKeyPart(emailCheck.canonicalEmail);
  const emailCooldown = await consumeRateLimit({
    key: `forgot:cooldown:${emailHash}`,
    ...RATE_LIMIT_RULES.forgotEmailCooldown,
  });
  if (!emailCooldown.allowed) {
    return NextResponse.json(
      {
        error: `Vui lòng đợi ${emailCooldown.retryAfterSec} giây trước khi yêu cầu đặt lại mật khẩu tiếp.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(emailCooldown.retryAfterSec) },
      },
    );
  }

  const emailHourly = await consumeRateLimit({
    key: `forgot:hourly:${emailHash}`,
    ...RATE_LIMIT_RULES.forgotEmail1h,
  });
  if (!emailHourly.allowed) {
    return NextResponse.json(
      {
        error:
          "Bạn đã đạt giới hạn yêu cầu đặt lại mật khẩu trong 1 giờ. Vui lòng thử lại sau.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(emailHourly.retryAfterSec) },
      },
    );
  }

  const user = await prisma.user.findUnique({
    where: { canonicalEmail: emailCheck.canonicalEmail },
    select: {
      id: true,
      email: true,
      role: true,
      emailVerifiedAt: true,
    },
  });

  if (!user || user.role !== "USER" || !user.emailVerifiedAt || !user.email) {
    return NextResponse.json({ ok: true, message: NEUTRAL_MESSAGE });
  }

  const now = new Date();
  const rawToken = generateOpaqueToken();
  const tokenHash = hashOpaqueToken(rawToken);
  const expiresAt = new Date(now.getTime() + PASSWORD_RESET_TOKEN_TTL_MS);

  await prisma.$transaction(async (tx) => {
    await tx.authToken.updateMany({
      where: {
        userId: user.id,
        type: "PASSWORD_RESET",
        usedAt: null,
      },
      data: { usedAt: now },
    });

    await tx.authToken.create({
      data: {
        userId: user.id,
        type: "PASSWORD_RESET",
        tokenHash,
        expiresAt,
      },
    });
  });

  const baseUrl = getAppBaseUrl(request);
  const resetUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

  try {
    await sendPasswordResetEmail({
      to: user.email,
      resetUrl,
    });
  } catch (error) {
    console.error("Failed to send password reset email:", error);
    return errorResponse(
      "Không thể gửi email đặt lại mật khẩu lúc này. Vui lòng thử lại sau.",
      502,
    );
  }

  return NextResponse.json({ ok: true, message: NEUTRAL_MESSAGE });
}
