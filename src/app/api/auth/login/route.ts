import { NextResponse } from "next/server";
import { z } from "zod";
import {
  errorResponse,
  parseJsonBody,
  validationErrorResponse,
} from "@/lib/api-utils";
import { setAuthCookie } from "@/lib/auth";
import { verifyOrigin } from "@/lib/bot-protection";
import { signAuthToken } from "@/lib/jwt";
import { verifyPassword } from "@/lib/password";
import { prisma } from "@/lib/prisma";
import {
  consumeRateLimit,
  extractClientIp,
  hashRateLimitKeyPart,
  RATE_LIMIT_RULES,
} from "@/lib/rate-limit";

const loginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập email hoặc tên đăng nhập")
    .max(254),
  password: z.string().min(1, "Vui lòng nhập mật khẩu").max(128),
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

  const parsed = loginSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const identifier = parsed.data.identifier.trim().toLowerCase();
  const clientIp = extractClientIp(request);
  const ipHash = hashRateLimitKeyPart(clientIp);
  const idHash = hashRateLimitKeyPart(identifier);

  const ipLimit = await consumeRateLimit({
    key: `login:ip15m:${ipHash}`,
    ...RATE_LIMIT_RULES.loginIp15m,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      {
        error: `Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau ${ipLimit.retryAfterSec} giây.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(ipLimit.retryAfterSec) },
      },
    );
  }

  const idLimit = await consumeRateLimit({
    key: `login:id15m:${ipHash}:${idHash}`,
    ...RATE_LIMIT_RULES.loginIdentifier15m,
  });
  if (!idLimit.allowed) {
    return NextResponse.json(
      {
        error: `Tài khoản này tạm thời bị giới hạn đăng nhập. Vui lòng thử lại sau ${idLimit.retryAfterSec} giây.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(idLimit.retryAfterSec) },
      },
    );
  }

  const user = await prisma.user.findFirst({
    where: {
      OR: [{ username: identifier }, { email: identifier }],
    },
    select: {
      id: true,
      username: true,
      email: true,
      passwordHash: true,
      role: true,
      emailVerifiedAt: true,
      tokenVersion: true,
    },
  });

  if (!user) {
    return errorResponse("Tên đăng nhập hoặc mật khẩu không chính xác", 401);
  }

  const isPasswordValid = await verifyPassword(
    parsed.data.password,
    user.passwordHash,
  );
  if (!isPasswordValid) {
    return errorResponse("Tên đăng nhập hoặc mật khẩu không chính xác", 401);
  }

  if (user.role === "USER" && !user.emailVerifiedAt) {
    return NextResponse.json(
      {
        error:
          "Tài khoản chưa được xác thực email. Vui lòng kiểm tra hộp thư hoặc gửi lại liên kết xác thực.",
        code: "EMAIL_NOT_VERIFIED",
        email: user.email ?? user.username,
      },
      { status: 403 },
    );
  }

  const token = await signAuthToken({
    sub: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
    tv: user.tokenVersion,
  });

  const response = NextResponse.json({
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
    },
  });
  setAuthCookie(response, token);

  return response;
}
