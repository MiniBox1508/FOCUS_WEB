import { NextResponse } from "next/server";
import { z } from "zod";
import {
  errorResponse,
  parseJsonBody,
  validationErrorResponse,
} from "@/lib/api-utils";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { evaluateSessionProgress } from "@/lib/timer";

const updateSessionSchema = z.object({
  focusElapsedSec: z.number().int().min(0).optional(),
  relaxElapsedSec: z.number().int().min(0).optional(),
  status: z.enum(["IN_PROGRESS", "COMPLETED", "INCOMPLETE"]).optional(),
  endedAt: z.string().datetime().nullable().optional(),
});

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const auth = await requireAuth({ roles: ["USER"] });
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!id || id.trim() === "") {
    return errorResponse("ID phiên không hợp lệ", 400);
  }

  const session = await prisma.focusSession.findUnique({ where: { id } });
  if (!session || session.userId !== auth.user.id) {
    return errorResponse("Không tìm thấy phiên tập trung", 404);
  }

  return NextResponse.json({ session });
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireAuth({ roles: ["USER"] });
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!id || id.trim() === "") {
    return errorResponse("ID phiên không hợp lệ", 400);
  }

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) {
    return errorResponse(parsedBody.error, 400);
  }

  const parsed = updateSessionSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const existing = await prisma.focusSession.findUnique({ where: { id } });
  if (!existing || existing.userId !== auth.user.id) {
    return errorResponse("Không tìm thấy phiên tập trung", 404);
  }

  const mergedFocusElapsed =
    parsed.data.focusElapsedSec ?? existing.focusElapsedSec;
  const mergedRelaxElapsed =
    parsed.data.relaxElapsedSec ?? existing.relaxElapsedSec;

  const snapshot = evaluateSessionProgress({
    mode: existing.mode,
    focusDurationSec: existing.focusDurationSec,
    focusElapsedSec: mergedFocusElapsed,
    relaxDurationSec: existing.relaxDurationSec,
    relaxElapsedSec: mergedRelaxElapsed,
    finalizeAs: parsed.data.status ?? "IN_PROGRESS",
  });

  const isFinalized =
    snapshot.status === "COMPLETED" || snapshot.status === "INCOMPLETE";

  let nextEndedAt: Date | null = null;
  if (isFinalized) {
    if (parsed.data.endedAt) {
      nextEndedAt = new Date(parsed.data.endedAt);
    } else {
      nextEndedAt = existing.endedAt ?? new Date();
    }
  }

  const session = await prisma.focusSession.update({
    where: { id },
    data: {
      status: snapshot.status,
      focusDurationSec: snapshot.focusDurationSec,
      focusElapsedSec: snapshot.focusElapsedSec,
      focusStatus: snapshot.focusStatus,
      focusProgressPct: snapshot.focusProgressPct,
      relaxDurationSec: snapshot.relaxDurationSec,
      relaxElapsedSec: snapshot.relaxElapsedSec,
      relaxStatus: snapshot.relaxStatus,
      relaxProgressPct: snapshot.relaxProgressPct,
      endedAt: nextEndedAt,
    },
  });

  return NextResponse.json({ session });
}
