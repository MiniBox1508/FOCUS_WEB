import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function DELETE(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  if (!id || id.trim() === "") {
    return errorResponse("ID lựa chọn không hợp lệ", 400);
  }

  const existing = await prisma.wheelOption.findUnique({ where: { id } });
  if (!existing) {
    return errorResponse("Không tìm thấy lựa chọn vòng quay", 404);
  }

  const totalCount = await prisma.wheelOption.count();
  if (totalCount <= 1) {
    return errorResponse("Cần giữ lại ít nhất 1 lựa chọn cho vòng quay", 400);
  }

  const deleted = await prisma.wheelOption.delete({ where: { id } });
  return NextResponse.json({ deleted });
}
