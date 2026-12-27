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
import { hashPassword, validatePasswordStrength } from "@/lib/password";
import { prisma } from "@/lib/prisma";
import {
  consumeRateLimit,
  extractClientIp,
  hashRateLimitKeyPart,
  RATE_LIMIT_RULES,
} from "@/lib/rate-limit";
import {
  EMAIL_VERIFY_TOKEN_TTL_MS,
  generateOpaqueToken,
  getAppBaseUrl,
  hashOpaqueToken,
} from "@/lib/tokens";

const registerSchema = z.object({
  email: z.string().trim().min(1, "Vui lòng nhập email").max(254),
  password: z.string().min(1, "Vui lòng nhập mật khẩu").max(128),
  confirmPassword: z.string().min(1, "Vui lòng xác nhận mật khẩu").max(128),
  turnstileToken: z.string().optional(),
  website: z.string().optional(),
});

export async function POST(request: Request) {
  const originCheck = verifyOrigin(request);
  if (!originCheck.ok) {
    return errorResponse(originCheck.error ?? "Nguồn yêu cầu không hợp lệ", 403);
  }

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) {
    return errorResponse(parsedBody.error, 400);
  }

  const parsed = registerSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const honeypotCheck = checkHoneypot(parsed.data.website);
  if (!honeypotCheck.ok) {
    return errorResponse("Yêu cầu không hợp lệ", 400);
  }

  const clientIp = extractClientIp(request);
  const ipHash = hashRateLimitKeyPart(clientIp);

  const ip15m = await consumeRateLimit({
    key: `register:ip15m:${ipHash}`,
    ...RATE_LIMIT_RULES.registerIp15m,
  });
  if (!ip15m.allowed) {
    return NextResponse.json(
      {
        error: `Bạn đã gửi quá nhiều yêu cầu đăng ký. Vui lòng thử lại sau ${ip15m.retryAfterSec} giây.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(ip15m.retryAfterSec) },
      },
    );
  }

  const ip24h = await consumeRateLimit({
    key: `register:ip24h:${ipHash}`,
    ...RATE_LIMIT_RULES.registerIp24h,
  });
  if (!ip24h.allowed) {
    return NextResponse.json(
      {
        error:
          "Địa chỉ mạng của bạn đã đạt giới hạn đăng ký trong 24 giờ. Vui lòng thử lại sau.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(ip24h.retryAfterSec) },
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

  const passwordCheck = validatePasswordStrength(parsed.data.password);
  if (!passwordCheck.ok) {
    return errorResponse(passwordCheck.error ?? "Mật khẩu chưa đủ mạnh", 400);
  }

  if (parsed.data.password !== parsed.data.confirmPassword) {
    return errorResponse("Mật khẩu xác nhận không khớp", 400);
  }

  const emailHash = hashRateLimitKeyPart(emailCheck.canonicalEmail);
  const emailCooldown = await consumeRateLimit({
    key: `register:email:${emailHash}`,
    ...RATE_LIMIT_RULES.registerEmailCooldown,
  });
  if (!emailCooldown.allowed) {
    return NextResponse.json(
      {
        error: `Vui lòng đợi ${emailCooldown.retryAfterSec} giây trước khi thử đăng ký lại với email này.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(emailCooldown.retryAfterSec) },
      },
    );
  }

  const existing = await prisma.user.findFirst({
    where: {
      OR: [
        { username: emailCheck.email },
        { email: emailCheck.email },
        { canonicalEmail: emailCheck.canonicalEmail },
      ],
    },
    select: {
      id: true,
      email: true,
      emailVerifiedAt: true,
    },
  });

  if (existing) {
    if (!existing.emailVerifiedAt) {
      return NextResponse.json(
        {
          error:
            "Email này đã đăng ký nhưng chưa được xác thực. Vui lòng kiểm tra hộp thư hoặc gửi lại email xác thực.",
          code: "EMAIL_NOT_VERIFIED",
          email: existing.email ?? emailCheck.email,
        },
        { status: 409 },
      );
    }

    return errorResponse(
      "Email này (hoặc biến thể cùng hộp thư) đã được đăng ký.",
      409,
    );
  }

  const passwordHash = await hashPassword(parsed.data.password);
  const rawToken = generateOpaqueToken();
  const tokenHash = hashOpaqueToken(rawToken);
  const expiresAt = new Date(Date.now() + EMAIL_VERIFY_TOKEN_TTL_MS);

  const createdUser = await prisma.user.create({
    data: {
      username: emailCheck.email,
      email: emailCheck.email,
      canonicalEmail: emailCheck.canonicalEmail,
      passwordHash,
      role: "USER",
      emailVerifiedAt: null,
    },
    select: {
      id: true,
      username: true,
      email: true,
    },
  });

  const createdToken = await prisma.authToken.create({
    data: {
      userId: createdUser.id,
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
      to: emailCheck.email,
      verifyUrl,
    });
  } catch (error) {
    console.error("Failed to send verification email:", error);
    await prisma.authToken
      .delete({ where: { id: createdToken.id } })
      .catch(() => {});
    return NextResponse.json(
      {
        error:
          "Tài khoản đã được tạo nhưng không thể gửi email xác thực lúc này. Vui lòng thử gửi lại sau.",
        code: "EMAIL_SEND_FAILED",
        mailErrorCode: getMailErrorCode(error),
        email: emailCheck.email,
      },
      { status: 502 },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      message:
        "Đăng ký thành công! Vui lòng kiểm tra email để xác thực tài khoản trước khi đăng nhập.",
      email: emailCheck.email,
    },
    { status: 201 },
  );
}
