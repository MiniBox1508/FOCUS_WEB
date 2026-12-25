import { NextResponse } from "next/server";
import type { ZodError } from "zod";

export type ParseJsonBodyResult =
  | { ok: true; data: unknown }
  | { ok: false; error: string };

export async function parseJsonBody(
  request: Request,
  options?: { allowEmpty?: boolean },
): Promise<ParseJsonBodyResult> {
  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    return { ok: false, error: "Không thể đọc dữ liệu yêu cầu" };
  }

  if (rawText.trim() === "") {
    if (options?.allowEmpty) {
      return { ok: true, data: {} };
    }
    return { ok: false, error: "Request body không được để trống" };
  }

  try {
    return { ok: true, data: JSON.parse(rawText) };
  } catch {
    return { ok: false, error: "Định dạng JSON không hợp lệ" };
  }
}

export function validationErrorResponse(
  error: ZodError,
  message = "Dữ liệu đầu vào không hợp lệ",
): NextResponse {
  return NextResponse.json(
    {
      error: message,
      details: error.flatten(),
    },
    { status: 400 },
  );
}

export function errorResponse(message: string, status: number): NextResponse {
  return NextResponse.json({ error: message }, { status });
}
