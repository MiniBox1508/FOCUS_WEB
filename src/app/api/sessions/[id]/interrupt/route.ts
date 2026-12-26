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

const interruptSessionSchema = z.object({
  focusElapsedSec: z.number().int().min(0).optional(),
  relaxElapsedSec: z.number().int().min(0).optional(),
  endedAt: z.string().datetime().optional(),
});

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  const auth = await requireAuth({ roles: ["USER"] });
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  if (!id || id.trim() === "") {
    return errorResponse("ID phiên không hợp lệ", 400);
  }

  const parsedBody = await parseJsonBody(request, { allowEmpty: true });
  if (!parsedBody.ok) {
    return errorResponse(parsedBody.error, 400);
  }

  const parsed = interruptSessionSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const existing = await prisma.focusSession.findUnique({ where: { id } });
  if (!existing || existing.userId !== auth.user.id) {
    return errorResponse("Không tìm thấy phiên tập trung", 404);
  }

  if (existing.status === "COMPLETED") {
    return NextResponse.json({ session: existing });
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
    finalizeAs: "INCOMPLETE",
  });

  const endedAt = parsed.data.endedAt
    ? new Date(parsed.data.endedAt)
    : existing.endedAt ?? new Date();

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
      endedAt,
    },
  });

  return NextResponse.json({ session });
}
