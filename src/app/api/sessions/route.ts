import { NextResponse } from "next/server";
import { z } from "zod";
import {
  errorResponse,
  parseJsonBody,
  validationErrorResponse,
} from "@/lib/api-utils";
import { requireAuth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  evaluateSessionProgress,
  MAX_BATCH_SESSIONS,
  MAX_DURATION_SEC,
  SESSION_MODES,
} from "@/lib/timer";

const createSessionSchema = z
  .object({
    mode: z.enum(SESSION_MODES),
    focusDurationSec: z.number().int().min(0).max(MAX_DURATION_SEC).default(0),
    relaxDurationSec: z.number().int().min(0).max(MAX_DURATION_SEC).default(0),
    startedAt: z.string().datetime().optional(),
    batchId: z.string().trim().min(1).max(128).optional(),
    batchOrder: z.number().int().min(1).max(MAX_BATCH_SESSIONS).optional(),
    batchSize: z.number().int().min(1).max(MAX_BATCH_SESSIONS).optional(),
  })
  .superRefine((data, ctx) => {
    if (
      (data.mode === "FOCUS_ONLY" || data.mode === "BOTH") &&
      data.focusDurationSec <= 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["focusDurationSec"],
        message: "Thời gian tập trung phải lớn hơn 0",
      });
    }
    if (
      (data.mode === "RELAX_ONLY" || data.mode === "BOTH") &&
      data.relaxDurationSec <= 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["relaxDurationSec"],
        message: "Thời gian thư giãn phải lớn hơn 0",
      });
    }

    const hasAnyBatchField =
      data.batchId !== undefined ||
      data.batchOrder !== undefined ||
      data.batchSize !== undefined;
    if (hasAnyBatchField) {
      if (
        data.batchId === undefined ||
        data.batchOrder === undefined ||
        data.batchSize === undefined
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["batchId"],
          message:
            "Thông tin đợt phiên phải cung cấp đầy đủ batchId, batchOrder và batchSize",
        });
      } else if (data.batchOrder > data.batchSize) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["batchOrder"],
          message: "Thứ tự phiên trong đợt không được lớn hơn tổng số phiên",
        });
      }
    }
  });

const listQuerySchema = z.object({
  status: z.enum(["IN_PROGRESS", "COMPLETED", "INCOMPLETE"]).optional(),
  mode: z.enum(SESSION_MODES).optional(),
  batchId: z.string().trim().min(1).max(128).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export async function POST(request: Request) {
  const auth = await requireAuth({ roles: ["USER"] });
  if (!auth.ok) {
    return auth.response;
  }

  const parsedBody = await parseJsonBody(request);
  if (!parsedBody.ok) {
    return errorResponse(parsedBody.error, 400);
  }

  const parsed = createSessionSchema.safeParse(parsedBody.data);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error);
  }

  const {
    mode,
    focusDurationSec,
    relaxDurationSec,
    startedAt,
    batchId,
    batchOrder,
    batchSize,
  } = parsed.data;
  const snapshot = evaluateSessionProgress({
    mode,
    focusDurationSec,
    focusElapsedSec: 0,
    relaxDurationSec,
    relaxElapsedSec: 0,
    finalizeAs: "IN_PROGRESS",
  });

  const session = await prisma.focusSession.create({
    data: {
      userId: auth.user.id,
      mode,
      status: snapshot.status,
      focusDurationSec: snapshot.focusDurationSec,
      focusElapsedSec: snapshot.focusElapsedSec,
      focusStatus: snapshot.focusStatus,
      focusProgressPct: snapshot.focusProgressPct,
      relaxDurationSec: snapshot.relaxDurationSec,
      relaxElapsedSec: snapshot.relaxElapsedSec,
      relaxStatus: snapshot.relaxStatus,
      relaxProgressPct: snapshot.relaxProgressPct,
      startedAt: startedAt ? new Date(startedAt) : new Date(),
      endedAt: null,
      batchId: batchId ?? null,
      batchOrder: batchOrder ?? null,
      batchSize: batchSize ?? null,
    },
  });

  return NextResponse.json({ session }, { status: 201 });
}

export async function GET(request: Request) {
  const auth = await requireAuth({ roles: ["USER"] });
  if (!auth.ok) {
    return auth.response;
  }

  const { searchParams } = new URL(request.url);
  const rawQuery: Record<string, string> = {};

  const statusParam = searchParams.get("status");
  if (statusParam !== null) {
    rawQuery.status = statusParam;
  }
  const modeParam = searchParams.get("mode");
  if (modeParam !== null) {
    rawQuery.mode = modeParam;
  }
  const batchIdParam = searchParams.get("batchId");
  if (batchIdParam !== null) {
    rawQuery.batchId = batchIdParam;
  }
  const limitParam = searchParams.get("limit");
  if (limitParam !== null) {
    rawQuery.limit = limitParam;
  }

  const parsed = listQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return validationErrorResponse(parsed.error, "Tham số truy vấn không hợp lệ");
  }

  const where: {
    userId: string;
    status?: "IN_PROGRESS" | "COMPLETED" | "INCOMPLETE";
    mode?: "FOCUS_ONLY" | "RELAX_ONLY" | "BOTH";
    batchId?: string;
  } = {
    userId: auth.user.id,
  };

  if (parsed.data.status) {
    where.status = parsed.data.status;
  }
  if (parsed.data.mode) {
    where.mode = parsed.data.mode;
  }
  if (parsed.data.batchId) {
    where.batchId = parsed.data.batchId;
  }

  const sessions = await prisma.focusSession.findMany({
    where,
    orderBy: parsed.data.batchId
      ? { batchOrder: "asc" }
      : { startedAt: "desc" },
    take: parsed.data.limit,
  });

  return NextResponse.json({ sessions });
}
