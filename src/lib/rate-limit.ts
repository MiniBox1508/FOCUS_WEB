import crypto from "node:crypto";
import { prisma } from "./prisma";

export interface RateLimitCheckInput {
  key: string;
  limit: number;
  windowMs: number;
  now?: Date;
}

export interface RateLimitResult {
  allowed: boolean;
  count: number;
  remaining: number;
  retryAfterSec: number;
}

export const RATE_LIMIT_RULES = {
  registerIp15m: { limit: 5, windowMs: 15 * 60 * 1000 },
  registerIp24h: { limit: 10, windowMs: 24 * 60 * 60 * 1000 },
  registerEmailCooldown: { limit: 1, windowMs: 60 * 1000 },
  resendIp15m: { limit: 5, windowMs: 15 * 60 * 1000 },
  resendEmailCooldown: { limit: 1, windowMs: 60 * 1000 },
  resendEmail1h: { limit: 3, windowMs: 60 * 60 * 1000 },
  forgotIp15m: { limit: 5, windowMs: 15 * 60 * 1000 },
  forgotEmailCooldown: { limit: 1, windowMs: 60 * 1000 },
  forgotEmail1h: { limit: 3, windowMs: 60 * 60 * 1000 },
  loginIp15m: { limit: 10, windowMs: 15 * 60 * 1000 },
  loginIdentifier15m: { limit: 10, windowMs: 15 * 60 * 1000 },
} as const;

export function hashRateLimitKeyPart(value: string): string {
  return crypto
    .createHash("sha256")
    .update(value.trim().toLowerCase())
    .digest("hex")
    .slice(0, 24);
}

export function extractClientIp(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const firstIp = forwardedFor.split(",")[0]?.trim();
    if (firstIp) {
      return firstIp;
    }
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }

  return "unknown";
}

export async function consumeRateLimit(
  input: RateLimitCheckInput,
): Promise<RateLimitResult> {
  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const nextExpiresAt = new Date(nowMs + input.windowMs);

  const existing = await prisma.authRateLimit.findUnique({
    where: { key: input.key },
  });

  if (!existing || existing.expiresAt.getTime() <= nowMs) {
    await prisma.authRateLimit.upsert({
      where: { key: input.key },
      create: {
        key: input.key,
        count: 1,
        windowStart: now,
        expiresAt: nextExpiresAt,
      },
      update: {
        count: 1,
        windowStart: now,
        expiresAt: nextExpiresAt,
      },
    });

    return {
      allowed: true,
      count: 1,
      remaining: Math.max(0, input.limit - 1),
      retryAfterSec: 0,
    };
  }

  if (existing.count >= input.limit) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((existing.expiresAt.getTime() - nowMs) / 1000),
    );
    return {
      allowed: false,
      count: existing.count,
      remaining: 0,
      retryAfterSec,
    };
  }

  const updated = await prisma.authRateLimit.update({
    where: { key: input.key },
    data: { count: existing.count + 1 },
  });

  return {
    allowed: true,
    count: updated.count,
    remaining: Math.max(0, input.limit - updated.count),
    retryAfterSec: 0,
  };
}

export async function releaseRateLimit(key: string): Promise<void> {
  try {
    const existing = await prisma.authRateLimit.findUnique({
      where: { key },
    });
    if (!existing) {
      return;
    }

    if (existing.count <= 1) {
      await prisma.authRateLimit.delete({ where: { key } });
      return;
    }

    await prisma.authRateLimit.update({
      where: { key },
      data: { count: existing.count - 1 },
    });
  } catch {
    // Ignore concurrent delete or race condition during rollback
  }
}
