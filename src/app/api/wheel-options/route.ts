import { NextResponse } from "next/server";
import { z } from "zod";
import {
  errorResponse,
  parseJsonBody,
  validationErrorResponse,
} from "@/lib/api-utils";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { pickNextWheelColor } from "@/lib/wheel";
import { seedDefaultWheelOptionsForUser } from "../../../../prisma/seed-utils";

const createWheelOptionSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, "Tên lựa chọn không được để trống")
    .max(100, "Tên lựa chọn tối đa 100 ký tự"),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Mã màu phải có dạng #RRGGBB")
    .optional(),
});

function isPrismaUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

export async function GET() {
  const auth = await requireAuth({ roles: ["USER"] });
  if (!auth.ok) {
    return auth.response;
  }

  let options = await prisma.wheelOption.findMany({
    where: { userId: auth.user.id },
    orderBy: { createdAt: "asc" },
  });

  if (options.length === 0) {
    await seedDefaultWheelOptionsForUser(prisma, auth.user.id);
    options = await prisma.wheelOption.findMany({
      where: { userId: auth.user.id },
      orderBy: { createdAt: "asc" },
    });
  }

  return NextResponse.json({ options });
}

export async function POST(request: Request) {
  const auth = await requireAuth({ roles: ["USER"] });
  if (!auth.ok) {
    return auth.response;
  }

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) {
    return errorResponse(parsedBody.error, 400);
  }

  const parsed = createWheelOptionSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const existing = await prisma.wheelOption.findMany({
    where: { userId: auth.user.id },
    orderBy: { createdAt: "asc" },
  });

  const normalizedLabel = parsed.data.label.toLowerCase();
  const duplicate = existing.some(
    (option) => option.label.trim().toLowerCase() === normalizedLabel,
  );
  if (duplicate) {
    return errorResponse("Lựa chọn này đã tồn tại", 409);
  }

  const color =
    parsed.data.color ?? pickNextWheelColor(existing.map((option) => option.color));

  try {
    const option = await prisma.wheelOption.create({
      data: {
        userId: auth.user.id,
        label: parsed.data.label,
        color,
        isDefault: false,
      },
    });
    return NextResponse.json({ option }, { status: 201 });
  } catch (error) {
    if (isPrismaUniqueConstraintError(error)) {
      return errorResponse("Lựa chọn này đã tồn tại", 409);
    }
    throw error;
  }
}
