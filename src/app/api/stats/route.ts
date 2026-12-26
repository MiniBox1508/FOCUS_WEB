import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/api-utils";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  aggregateSessionStats,
  getPeriodRange,
  isStatsPeriod,
  parseDateParam,
} from "@/lib/stats";

export async function GET(request: Request) {
  const auth = await requireAuth({ roles: ["USER"] });
  if (!auth.ok) {
    return auth.response;
  }

  const { searchParams } = new URL(request.url);
  const rawPeriod = searchParams.get("period") ?? "day";
  const rawDate = searchParams.get("date");

  if (!isStatsPeriod(rawPeriod)) {
    return errorResponse(
      "Tham số period không hợp lệ (chỉ chấp nhận day, week, month, year)",
      400,
    );
  }

  const anchorDate = parseDateParam(rawDate);
  if (!anchorDate) {
    return errorResponse(
      "Tham số date không hợp lệ (định dạng YYYY-MM-DD)",
      400,
    );
  }

  const range = getPeriodRange(rawPeriod, anchorDate);
  const sessions = await prisma.focusSession.findMany({
    where: {
      userId: auth.user.id,
      startedAt: {
        gte: range.start,
        lt: range.end,
      },
    },
    orderBy: { startedAt: "desc" },
  });

  const payload = aggregateSessionStats(sessions, rawPeriod, anchorDate);
  return NextResponse.json(payload);
}
