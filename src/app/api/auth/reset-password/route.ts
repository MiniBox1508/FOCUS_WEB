import { NextResponse } from "next/server";
import { z } from "zod";
import {
  errorResponse,
  parseJsonBody,
  validationErrorResponse,
} from "@/lib/api-utils";
import { hashPassword, validatePasswordStrength } from "@/lib/password";
import { prisma } from "@/lib/prisma";
import { hashOpaqueToken } from "@/lib/tokens";

const resetPasswordSchema = z.object({
  token: z.string().trim().min(16, "Mã đặt lại mật khẩu không hợp lệ").max(256),
  password: z.string().min(1, "Vui lòng nhập mật khẩu mới").max(128),
  confirmPassword: z
    .string()
    .min(1, "Vui lòng xác nhận mật khẩu mới")
    .max(128),
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const rawToken = searchParams.get("token")?.trim() ?? "";

  if (rawToken.length < 16) {
    return NextResponse.json(
      { valid: false, reason: "Liên kết đặt lại mật khẩu không hợp lệ." },
      { status: 400 },
    );
  }

  const tokenHash = hashOpaqueToken(rawToken);
  const authToken = await prisma.authToken.findUnique({
    where: { tokenHash },
    select: {
      type: true,
      expiresAt: true,
      usedAt: true,
    },
  });

  if (!authToken || authToken.type !== "PASSWORD_RESET") {
    return NextResponse.json(
      { valid: false, reason: "Liên kết đặt lại mật khẩu không tồn tại." },
      { status: 404 },
    );
  }

  if (authToken.usedAt) {
    return NextResponse.json(
      { valid: false, reason: "Liên kết đặt lại mật khẩu này đã được sử dụng." },
      { status: 400 },
    );
  }

  if (authToken.expiresAt.getTime() <= Date.now()) {
    return NextResponse.json(
      {
        valid: false,
        reason: "Liên kết đặt lại mật khẩu đã hết hạn. Vui lòng yêu cầu lại.",
      },
      { status: 400 },
    );
  }

  return NextResponse.json({ valid: true });
}

export async function POST(request: Request) {
  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) {
    return errorResponse(parsedBody.error, 400);
  }

  const parsed = resetPasswordSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const passwordCheck = validatePasswordStrength(parsed.data.password);
  if (!passwordCheck.ok) {
    return errorResponse(passwordCheck.error ?? "Mật khẩu chưa đủ mạnh", 400);
  }

  if (parsed.data.password !== parsed.data.confirmPassword) {
    return errorResponse("Mật khẩu xác nhận không khớp", 400);
  }

  const tokenHash = hashOpaqueToken(parsed.data.token);
  const now = new Date();

  const authToken = await prisma.authToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      userId: true,
      type: true,
      expiresAt: true,
      usedAt: true,
    },
  });

  if (!authToken || authToken.type !== "PASSWORD_RESET") {
    return errorResponse("Liên kết đặt lại mật khẩu không hợp lệ", 400);
  }

  if (authToken.usedAt) {
    return errorResponse("Liên kết đặt lại mật khẩu này đã được sử dụng", 400);
  }

  if (authToken.expiresAt.getTime() <= now.getTime()) {
    return errorResponse(
      "Liên kết đặt lại mật khẩu đã hết hạn. Vui lòng gửi yêu cầu mới.",
      400,
    );
  }

  const nextPasswordHash = await hashPassword(parsed.data.password);

  await prisma.$transaction(async (tx) => {
    await tx.authToken.update({
      where: { id: authToken.id },
      data: { usedAt: now },
    });

    await tx.authToken.updateMany({
      where: {
        userId: authToken.userId,
        type: "PASSWORD_RESET",
        usedAt: null,
      },
      data: { usedAt: now },
    });

    await tx.user.update({
      where: { id: authToken.userId },
      data: {
        passwordHash: nextPasswordHash,
        tokenVersion: { increment: 1 },
      },
    });
  });

  return NextResponse.json({
    ok: true,
    message:
      "Đặt lại mật khẩu thành công! Vui lòng đăng nhập lại bằng mật khẩu mới.",
  });
}
