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
import { getMailErrorCode, sendVerificationEmail } from "@/lib/mailer";
import { prisma } from "@/lib/prisma";
import {
  consumeRateLimit,
  extractClientIp,
  hashRateLimitKeyPart,
  RATE_LIMIT_RULES,
  releaseRateLimit,
} from "@/lib/rate-limit";
import {
  EMAIL_VERIFY_TOKEN_TTL_MS,
  generateOpaqueToken,
  getAppBaseUrl,
  hashOpaqueToken,
} from "@/lib/tokens";

const resendSchema = z.object({
  email: z.string().trim().min(1, "Vui lòng nhập email").max(254),
  turnstileToken: z.string().optional(),
  website: z.string().optional(),
});

const NEUTRAL_SUCCESS_MESSAGE =
  "Nếu email đang chờ xác thực trong hệ thống, một liên kết mới đã được gửi tới hộp thư của bạn.";

export async function POST(request: Request) {
  const originCheck = verifyOrigin(request);
  if (!originCheck.ok) {
    return errorResponse(originCheck.error ?? "Nguồn yêu cầu không hợp lệ", 403);
  }

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) {
    return errorResponse(parsedBody.error, 400);
  }

  const parsed = resendSchema.safeParse(parsedBody.data);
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
    key: `resend:ip15m:${ipHash}`,
    ...RATE_LIMIT_RULES.resendIp15m,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      {
        error: `Bạn đã gửi lại email quá nhiều lần. Vui lòng thử lại sau ${ipLimit.retryAfterSec} giây.`,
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
  const cooldownKey = `resend:cooldown:${emailHash}`;
  const emailCooldown = await consumeRateLimit({
    key: cooldownKey,
    ...RATE_LIMIT_RULES.resendEmailCooldown,
  });
  if (!emailCooldown.allowed) {
    return NextResponse.json(
      {
        error: `Vui lòng đợi ${emailCooldown.retryAfterSec} giây trước khi gửi lại email xác thực.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(emailCooldown.retryAfterSec) },
      },
    );
  }

  const hourlyKey = `resend:hourly:${emailHash}`;
  const emailHourly = await consumeRateLimit({
    key: hourlyKey,
    ...RATE_LIMIT_RULES.resendEmail1h,
  });
  if (!emailHourly.allowed) {
    return NextResponse.json(
      {
        error:
          "Bạn đã đạt giới hạn gửi lại email xác thực trong 1 giờ. Vui lòng thử lại sau.",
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

  if (!user || user.role !== "USER" || user.emailVerifiedAt || !user.email) {
    return NextResponse.json({ ok: true, message: NEUTRAL_SUCCESS_MESSAGE });
  }

  const now = new Date();
  const rawToken = generateOpaqueToken();
  const tokenHash = hashOpaqueToken(rawToken);
  const expiresAt = new Date(now.getTime() + EMAIL_VERIFY_TOKEN_TTL_MS);

  const createdToken = await prisma.authToken.create({
    data: {
      userId: user.id,
      type: "EMAIL_VERIFY",
      tokenHash,
      expiresAt,
    },
    select: { id: true },
  });

  const baseUrl = getAppBaseUrl(request);
  const verifyUrl = `${baseUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;

  try {
    await sendVerificationEmail({
      to: user.email,
      verifyUrl,
    });
  } catch (error) {
    console.error("Failed to resend verification email:", error);
    await Promise.allSettled([
      prisma.authToken.delete({ where: { id: createdToken.id } }),
      releaseRateLimit(cooldownKey),
      releaseRateLimit(hourlyKey),
    ]);
    return NextResponse.json(
      {
        error:
          "Không thể gửi lại email xác thực lúc này. Vui lòng thử lại sau.",
        code: "EMAIL_SEND_FAILED",
        mailErrorCode: getMailErrorCode(error),
      },
      { status: 502 },
    );
  }

  await prisma.authToken
    .updateMany({
      where: {
        userId: user.id,
        type: "EMAIL_VERIFY",
        usedAt: null,
        id: { not: createdToken.id },
      },
      data: { usedAt: now },
    })
    .catch((err) => {
      console.error("Failed to invalidate previous verification tokens:", err);
    });

  return NextResponse.json({ ok: true, message: NEUTRAL_SUCCESS_MESSAGE });
}
