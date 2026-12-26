import { NextResponse } from "next/server";
import { z } from "zod";
import {
  errorResponse,
  parseJsonBody,
  validationErrorResponse,
} from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { hashOpaqueToken } from "@/lib/tokens";
import { seedDefaultWheelOptionsForUser } from "../../../../../prisma/seed-utils";

const verifyEmailSchema = z.object({
  token: z.string().trim().min(16, "Mã xác thực không hợp lệ").max(256),
});

export async function POST(request: Request) {
  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) {
    return errorResponse(parsedBody.error, 400);
  }

  const parsed = verifyEmailSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const tokenHash = hashOpaqueToken(parsed.data.token);
  const now = new Date();

  const authToken = await prisma.authToken.findUnique({
    where: { tokenHash },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          emailVerifiedAt: true,
        },
      },
    },
  });

  if (!authToken || authToken.type !== "EMAIL_VERIFY") {
    return errorResponse("Liên kết xác thực không hợp lệ", 400);
  }

  if (authToken.usedAt) {
    return errorResponse("Liên kết xác thực này đã được sử dụng", 400);
  }

  if (authToken.expiresAt.getTime() <= now.getTime()) {
    return errorResponse(
      "Liên kết xác thực đã hết hạn. Vui lòng yêu cầu gửi lại email xác thực.",
      400,
    );
  }

  await prisma.$transaction(async (tx) => {
    await tx.authToken.update({
      where: { id: authToken.id },
      data: { usedAt: now },
    });

    await tx.user.update({
      where: { id: authToken.userId },
      data: {
        emailVerifiedAt: authToken.user.emailVerifiedAt ?? now,
      },
    });

    await seedDefaultWheelOptionsForUser(tx, authToken.userId);
  });

  return NextResponse.json({
    ok: true,
    message: "Xác thực email thành công! Bạn có thể đăng nhập ngay bây giờ.",
    email: authToken.user.email,
  });
}
