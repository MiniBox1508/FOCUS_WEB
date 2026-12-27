// @vitest-environment node

import type { AuthRateLimit, AuthToken, User, WheelOption } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashPassword } from "@/lib/password";

const {
  usersStore,
  tokensStore,
  rateLimitsStore,
  wheelOptionsStore,
  mockPrisma,
  mockSendVerificationEmail,
  mockSendPasswordResetEmail,
  resetStores,
} = vi.hoisted(() => {
  const users = new Map<string, User>();
  const tokens = new Map<string, AuthToken>();
  const rateLimits = new Map<string, AuthRateLimit>();
  const wheelOptions = new Map<string, WheelOption>();
  let seq = 1;

  const sendVerify = vi.fn(
    async (_input: { to: string; verifyUrl: string }) => ({
      provider: "gmail-api" as const,
      failoverUsed: false,
    }),
  );
  const sendReset = vi.fn(
    async (_input: { to: string; resetUrl: string }) => ({
      provider: "smtp" as const,
      failoverUsed: false,
    }),
  );

  const db = {
    user: {
      findFirst: vi.fn(
        async ({
          where,
        }: {
          where: {
            OR?: Array<{
              username?: string;
              email?: string;
              canonicalEmail?: string;
            }>;
          };
        }) => {
          for (const user of users.values()) {
            if (!where.OR) continue;
            const matched = where.OR.some(
              (cond) =>
                (cond.username !== undefined && user.username === cond.username) ||
                (cond.email !== undefined && user.email === cond.email) ||
                (cond.canonicalEmail !== undefined &&
                  user.canonicalEmail === cond.canonicalEmail),
            );
            if (matched) return user;
          }
          return null;
        },
      ),
      findUnique: vi.fn(
        async ({
          where,
        }: {
          where: { id?: string; username?: string; canonicalEmail?: string };
        }) => {
          for (const user of users.values()) {
            if (where.id && user.id === where.id) return user;
            if (where.username && user.username === where.username) return user;
            if (
              where.canonicalEmail &&
              user.canonicalEmail === where.canonicalEmail
            ) {
              return user;
            }
          }
          return null;
        },
      ),
      create: vi.fn(
        async ({
          data,
        }: {
          data: {
            username: string;
            email: string | null;
            canonicalEmail: string | null;
            passwordHash: string;
            role: "ADMIN" | "USER";
            emailVerifiedAt: Date | null;
          };
        }) => {
          const now = new Date();
          const row: User = {
            id: `user-${seq++}`,
            username: data.username,
            email: data.email,
            canonicalEmail: data.canonicalEmail,
            passwordHash: data.passwordHash,
            role: data.role,
            emailVerifiedAt: data.emailVerifiedAt,
            tokenVersion: 0,
            createdAt: now,
            updatedAt: now,
          };
          users.set(row.id, row);
          return row;
        },
      ),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: {
            emailVerifiedAt?: Date | null;
            passwordHash?: string;
            tokenVersion?: { increment: number } | number;
          };
        }) => {
          const existing = users.get(where.id);
          if (!existing) throw new Error("User not found");
          const nextTokenVersion =
            typeof data.tokenVersion === "object" &&
            data.tokenVersion !== null &&
            "increment" in data.tokenVersion
              ? existing.tokenVersion + data.tokenVersion.increment
              : data.tokenVersion ?? existing.tokenVersion;
          const updated: User = {
            ...existing,
            emailVerifiedAt:
              data.emailVerifiedAt !== undefined
                ? data.emailVerifiedAt
                : existing.emailVerifiedAt,
            passwordHash: data.passwordHash ?? existing.passwordHash,
            tokenVersion: nextTokenVersion,
            updatedAt: new Date(),
          };
          users.set(updated.id, updated);
          return updated;
        },
      ),
    },
    authToken: {
      create: vi.fn(
        async ({
          data,
        }: {
          data: {
            userId: string;
            type: "EMAIL_VERIFY" | "PASSWORD_RESET";
            tokenHash: string;
            expiresAt: Date;
          };
        }) => {
          const row: AuthToken = {
            id: `tok-${seq++}`,
            userId: data.userId,
            type: data.type,
            tokenHash: data.tokenHash,
            expiresAt: data.expiresAt,
            usedAt: null,
            createdAt: new Date(),
          };
          tokens.set(row.id, row);
          return row;
        },
      ),
      findUnique: vi.fn(
        async ({
          where,
          include,
        }: {
          where: { tokenHash: string };
          include?: { user?: unknown };
        }) => {
          const row = Array.from(tokens.values()).find(
            (t) => t.tokenHash === where.tokenHash,
          );
          if (!row) return null;
          if (include?.user) {
            return { ...row, user: users.get(row.userId) ?? null };
          }
          return row;
        },
      ),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: { usedAt: Date | null };
        }) => {
          const row = tokens.get(where.id);
          if (!row) throw new Error("Token not found");
          const updated = { ...row, usedAt: data.usedAt };
          tokens.set(row.id, updated);
          return updated;
        },
      ),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: {
            userId: string;
            type: "EMAIL_VERIFY" | "PASSWORD_RESET";
            usedAt: null;
            id?: { not?: string };
          };
          data: { usedAt: Date };
        }) => {
          let count = 0;
          for (const [id, row] of tokens.entries()) {
            const notExcluded =
              where.id?.not === undefined || row.id !== where.id.not;
            if (
              row.userId === where.userId &&
              row.type === where.type &&
              row.usedAt === null &&
              notExcluded
            ) {
              tokens.set(id, { ...row, usedAt: data.usedAt });
              count += 1;
            }
          }
          return { count };
        },
      ),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        const existing = tokens.get(where.id);
        if (!existing) throw new Error("Token not found");
        tokens.delete(where.id);
        return existing;
      }),
    },
    authRateLimit: {
      findUnique: vi.fn(async ({ where }: { where: { key: string } }) => {
        return rateLimits.get(where.key) ?? null;
      }),
      upsert: vi.fn(
        async ({
          where,
          create,
          update,
        }: {
          where: { key: string };
          create: Omit<AuthRateLimit, "updatedAt">;
          update: { count: number; windowStart: Date; expiresAt: Date };
        }) => {
          const existing = rateLimits.get(where.key);
          const row: AuthRateLimit = existing
            ? { ...existing, ...update, updatedAt: new Date() }
            : { ...create, updatedAt: new Date() };
          rateLimits.set(where.key, row);
          return row;
        },
      ),
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { key: string };
          data: { count: number };
        }) => {
          const existing = rateLimits.get(where.key);
          if (!existing) throw new Error("Rate limit not found");
          const row = { ...existing, count: data.count, updatedAt: new Date() };
          rateLimits.set(where.key, row);
          return row;
        },
      ),
      delete: vi.fn(async ({ where }: { where: { key: string } }) => {
        const existing = rateLimits.get(where.key);
        if (!existing) throw new Error("Rate limit not found");
        rateLimits.delete(where.key);
        return existing;
      }),
    },
    wheelOption: {
      upsert: vi.fn(
        async ({
          where,
          create,
        }: {
          where: { userId_label: { userId: string; label: string } };
          create: {
            userId: string;
            label: string;
            color: string;
            isDefault: boolean;
          };
        }) => {
          const key = `${where.userId_label.userId}::${where.userId_label.label}`;
          const existing = wheelOptions.get(key);
          if (existing) return existing;
          const row: WheelOption = {
            id: `wo-${seq++}`,
            userId: create.userId,
            label: create.label,
            color: create.color,
            isDefault: create.isDefault,
            createdAt: new Date(),
          };
          wheelOptions.set(key, row);
          return row;
        },
      ),
    },
    $transaction: vi.fn(async (callback: (tx: typeof db) => Promise<unknown>) => {
      return callback(db);
    }),
  };

  return {
    usersStore: users,
    tokensStore: tokens,
    rateLimitsStore: rateLimits,
    wheelOptionsStore: wheelOptions,
    mockPrisma: db,
    mockSendVerificationEmail: sendVerify,
    mockSendPasswordResetEmail: sendReset,
    resetStores: () => {
      users.clear();
      tokens.clear();
      rateLimits.clear();
      wheelOptions.clear();
      seq = 1;
    },
  };
});

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}));

vi.mock("@/lib/mailer", () => ({
  sendVerificationEmail: mockSendVerificationEmail,
  sendPasswordResetEmail: mockSendPasswordResetEmail,
  getMailErrorCode: (error: unknown) =>
    error &&
    typeof error === "object" &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "string"
      ? (error as { code: string }).code
      : "PROVIDER_UNAVAILABLE",
}));

import { POST as registerPost } from "@/app/api/auth/register/route";
import { POST as resendVerificationPost } from "@/app/api/auth/resend-verification/route";
import { POST as verifyEmailPost } from "@/app/api/auth/verify-email/route";
import { POST as loginPost } from "@/app/api/auth/login/route";
import { POST as forgotPasswordPost } from "@/app/api/auth/forgot-password/route";
import {
  GET as resetPasswordGet,
  POST as resetPasswordPost,
} from "@/app/api/auth/reset-password/route";

function extractTokenFromUrl(url: string): string {
  return new URL(url).searchParams.get("token") ?? "";
}

describe("auth API routes", () => {
  const originalTurnstileSecret = process.env.TURNSTILE_SECRET_KEY;

  beforeEach(() => {
    resetStores();
    vi.clearAllMocks();
    delete process.env.TURNSTILE_SECRET_KEY;
  });

  afterEach(() => {
    if (originalTurnstileSecret === undefined) {
      delete process.env.TURNSTILE_SECRET_KEY;
    } else {
      process.env.TURNSTILE_SECRET_KEY = originalTurnstileSecret;
    }
    vi.unstubAllGlobals();
  });

  it("blocks unsupported email domains and plus aliases", async () => {
    const res1 = await registerPost(
      new Request("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "1.1.1.1",
        },
        body: JSON.stringify({
          email: "hacker@tempmail.com",
          password: "Password123!",
          confirmPassword: "Password123!",
        }),
      }),
    );
    expect(res1.status).toBe(400);

    const res2 = await registerPost(
      new Request("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "1.1.1.2",
        },
        body: JSON.stringify({
          email: "user+alias@gmail.com",
          password: "Password123!",
          confirmPassword: "Password123!",
        }),
      }),
    );
    expect(res2.status).toBe(400);
  });

  it("enforces Turnstile verification when TURNSTILE_SECRET_KEY is configured", async () => {
    process.env.TURNSTILE_SECRET_KEY = "test-secret";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ success: false }), { status: 200 }),
      ),
    );

    const res = await registerPost(
      new Request("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "2.2.2.2",
        },
        body: JSON.stringify({
          email: "valid@gmail.com",
          password: "Password123!",
          confirmPassword: "Password123!",
          turnstileToken: "bad-token",
        }),
      }),
    );
    expect(res.status).toBe(403);
  });

  it("runs full register -> verify -> login -> forgot -> reset flow and blocks duplicate Gmail dots", async () => {
    // 1. Register with dotted Gmail
    const regRes = await registerPost(
      new Request("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "3.3.3.3",
        },
        body: JSON.stringify({
          email: "nguyen.an@gmail.com",
          password: "Password123!",
          confirmPassword: "Password123!",
        }),
      }),
    );
    expect(regRes.status).toBe(201);
    expect(mockSendVerificationEmail).toHaveBeenCalledTimes(1);

    const verifyUrl = mockSendVerificationEmail.mock.calls[0]?.[0]?.verifyUrl ?? "";
    const verifyToken = extractTokenFromUrl(verifyUrl);
    expect(verifyToken.length).toBeGreaterThan(16);

    // 2. Attempt login before email verification -> 403
    const earlyLogin = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "3.3.3.3",
        },
        body: JSON.stringify({
          identifier: "nguyen.an@gmail.com",
          password: "Password123!",
        }),
      }),
    );
    expect(earlyLogin.status).toBe(403);

    // 3. Verify email
    const verifyRes = await verifyEmailPost(
      new Request("http://localhost:3000/api/auth/verify-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: verifyToken }),
      }),
    );
    expect(verifyRes.status).toBe(200);
    // Default 3 wheel options seeded for the newly verified user
    expect(wheelOptionsStore.size).toBe(3);

    // 4a. Immediate retry with canonical alias hits 60s email cooldown -> 429
    const cooldownRes = await registerPost(
      new Request("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "4.4.4.4",
        },
        body: JSON.stringify({
          email: "nguyenan@googlemail.com",
          password: "Password123!",
          confirmPassword: "Password123!",
        }),
      }),
    );
    expect(cooldownRes.status).toBe(429);

    // 4b. After cooldown window expires, duplicate canonical Gmail is rejected -> 409
    rateLimitsStore.clear();
    const dupRes = await registerPost(
      new Request("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "4.4.4.4",
        },
        body: JSON.stringify({
          email: "nguyenan@googlemail.com",
          password: "Password123!",
          confirmPassword: "Password123!",
        }),
      }),
    );
    expect(dupRes.status).toBe(409);

    // 5. Login succeeds and sets HttpOnly cookie
    const loginRes = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "3.3.3.3",
        },
        body: JSON.stringify({
          identifier: "nguyen.an@gmail.com",
          password: "Password123!",
        }),
      }),
    );
    expect(loginRes.status).toBe(200);
    expect(loginRes.headers.get("set-cookie")).toContain("focus_auth_token=");

    // 6. Forgot password -> Reset password (single-use + increments tokenVersion)
    const forgotRes = await forgotPasswordPost(
      new Request("http://localhost:3000/api/auth/forgot-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "3.3.3.3",
        },
        body: JSON.stringify({ email: "nguyen.an@gmail.com" }),
      }),
    );
    expect(forgotRes.status).toBe(200);
    expect(mockSendPasswordResetEmail).toHaveBeenCalledTimes(1);

    const resetToken = extractTokenFromUrl(
      mockSendPasswordResetEmail.mock.calls[0]?.[0]?.resetUrl ?? "",
    );

    const checkRes = await resetPasswordGet(
      new Request(
        `http://localhost:3000/api/auth/reset-password?token=${encodeURIComponent(resetToken)}`,
      ),
    );
    expect(checkRes.status).toBe(200);

    const resetRes = await resetPasswordPost(
      new Request("http://localhost:3000/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: resetToken,
          password: "NewPassword456@#",
          confirmPassword: "NewPassword456@#",
        }),
      }),
    );
    expect(resetRes.status).toBe(200);

    // Token cannot be reused
    const reuseRes = await resetPasswordPost(
      new Request("http://localhost:3000/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token: resetToken,
          password: "AnotherPassword789@#",
          confirmPassword: "AnotherPassword789@#",
        }),
      }),
    );
    expect(reuseRes.status).toBe(400);

    const updatedUser = Array.from(usersStore.values())[0];
    expect(updatedUser.tokenVersion).toBe(1);
  });

  it("allows admin account login with username on the shared login endpoint", async () => {
    const adminHash = await hashPassword("TempAdminPass1!@");
    usersStore.set("admin-1", {
      id: "admin-1",
      username: "imnothung",
      email: null,
      canonicalEmail: null,
      passwordHash: adminHash,
      role: "ADMIN",
      emailVerifiedAt: new Date(),
      tokenVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await loginPost(
      new Request("http://localhost:3000/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "9.9.9.9",
        },
        body: JSON.stringify({
          identifier: "imnothung",
          password: "TempAdminPass1!@",
        }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { role: string; username: string } };
    expect(body.user.role).toBe("ADMIN");
    expect(body.user.username).toBe("imnothung");
  });

  it("rate-limits excessive register attempts from the same IP", async () => {
    let lastStatus = 0;
    for (let i = 0; i < 6; i++) {
      const res = await registerPost(
        new Request("http://localhost:3000/api/auth/register", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "8.8.8.8",
          },
          body: JSON.stringify({
            email: `bad${i}@tempmail.com`,
            password: "Password123!",
            confirmPassword: "Password123!",
          }),
        }),
      );
      lastStatus = res.status;
    }

    expect(lastStatus).toBe(429);
  });

  it("returns 502 with EMAIL_SEND_FAILED and email when sending verification email fails after user creation", async () => {
    mockSendVerificationEmail.mockRejectedValueOnce(new Error("SMTP timed out"));

    const res = await registerPost(
      new Request("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "7.7.7.7",
        },
        body: JSON.stringify({
          email: "mailfail@gmail.com",
          password: "Password123!",
          confirmPassword: "Password123!",
        }),
      }),
    );

    expect(res.status).toBe(502);
    const body = (await res.json()) as {
      code?: string;
      email?: string;
      error?: string;
    };
    expect(body.code).toBe("EMAIL_SEND_FAILED");
    expect(body.email).toBe("mailfail@gmail.com");

    const savedUser = Array.from(usersStore.values()).find(
      (user) => user.email === "mailfail@gmail.com",
    );
    expect(savedUser).toBeDefined();
    expect(savedUser?.emailVerifiedAt).toBeNull();
    // Orphaned token created for the failed email should be deleted
    const userTokens = Array.from(tokensStore.values()).filter(
      (t) => t.userId === savedUser?.id,
    );
    expect(userTokens).toHaveLength(0);
  });

  it("preserves old token and releases email rate limits on resend-verification 502, then invalidates old token on retry success", async () => {
    const regRes = await registerPost(
      new Request("http://localhost:3000/api/auth/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.10.10.1",
        },
        body: JSON.stringify({
          email: "rollback@gmail.com",
          password: "Password123!",
          confirmPassword: "Password123!",
        }),
      }),
    );
    expect(regRes.status).toBe(201);
    const originalTokenRow = Array.from(tokensStore.values())[0];
    expect(originalTokenRow?.usedAt).toBeNull();

    // First resend fails with 502
    mockSendVerificationEmail.mockRejectedValueOnce(
      Object.assign(new Error("OAuth expired"), { code: "OAUTH_INVALID_GRANT" }),
    );
    const failResend = await resendVerificationPost(
      new Request("http://localhost:3000/api/auth/resend-verification", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.10.10.1",
        },
        body: JSON.stringify({ email: "rollback@gmail.com" }),
      }),
    );
    expect(failResend.status).toBe(502);
    const failBody = (await failResend.json()) as {
      code?: string;
      mailErrorCode?: string;
    };
    expect(failBody.code).toBe("EMAIL_SEND_FAILED");
    expect(failBody.mailErrorCode).toBe("OAUTH_INVALID_GRANT");

    // Old token is still active and failed new token was removed
    expect(tokensStore.size).toBe(1);
    expect(tokensStore.get(originalTokenRow.id)?.usedAt).toBeNull();
    // IP limit is kept while email cooldown/hourly were released
    expect(
      Array.from(rateLimitsStore.keys()).some((k) =>
        k.startsWith("resend:ip15m:"),
      ),
    ).toBe(true);
    expect(
      Array.from(rateLimitsStore.keys()).some((k) =>
        k.startsWith("resend:cooldown:"),
      ),
    ).toBe(false);
    expect(
      Array.from(rateLimitsStore.keys()).some((k) =>
        k.startsWith("resend:hourly:"),
      ),
    ).toBe(false);

    // Immediate retry succeeds (not blocked by 429) and invalidates the old token
    const okResend = await resendVerificationPost(
      new Request("http://localhost:3000/api/auth/resend-verification", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "10.10.10.1",
        },
        body: JSON.stringify({ email: "rollback@gmail.com" }),
      }),
    );
    expect(okResend.status).toBe(200);
    expect(tokensStore.size).toBe(2);
    expect(tokensStore.get(originalTokenRow.id)?.usedAt).not.toBeNull();
    const newestToken = Array.from(tokensStore.values()).find(
      (t) => t.id !== originalTokenRow.id,
    );
    expect(newestToken?.usedAt).toBeNull();
  });

  it("preserves old token and releases email rate limits on forgot-password 502", async () => {
    const userHash = await hashPassword("Password123!");
    usersStore.set("u-forgot", {
      id: "u-forgot",
      username: "forgot@gmail.com",
      email: "forgot@gmail.com",
      canonicalEmail: "forgot@gmail.com",
      passwordHash: userHash,
      role: "USER",
      emailVerifiedAt: new Date(),
      tokenVersion: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    tokensStore.set("tok-old-reset", {
      id: "tok-old-reset",
      userId: "u-forgot",
      type: "PASSWORD_RESET",
      tokenHash: "existing-hash",
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      usedAt: null,
      createdAt: new Date(),
    });

    mockSendPasswordResetEmail.mockRejectedValueOnce(new Error("Gmail down"));
    const failRes = await forgotPasswordPost(
      new Request("http://localhost:3000/api/auth/forgot-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "11.11.11.1",
        },
        body: JSON.stringify({ email: "forgot@gmail.com" }),
      }),
    );

    expect(failRes.status).toBe(502);
    expect(tokensStore.size).toBe(1);
    expect(tokensStore.get("tok-old-reset")?.usedAt).toBeNull();
    expect(
      Array.from(rateLimitsStore.keys()).some((k) =>
        k.startsWith("forgot:ip15m:"),
      ),
    ).toBe(true);
    expect(
      Array.from(rateLimitsStore.keys()).some((k) =>
        k.startsWith("forgot:cooldown:"),
      ),
    ).toBe(false);
    expect(
      Array.from(rateLimitsStore.keys()).some((k) =>
        k.startsWith("forgot:hourly:"),
      ),
    ).toBe(false);
  });
});
