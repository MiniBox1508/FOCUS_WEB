// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockSendMail, mockCreateTransport, mockPrisma } = vi.hoisted(() => {
  const sendMail = vi.fn();
  const createTransport = vi.fn(() => ({ sendMail }));
  let rrCount = 0;

  const prisma = {
    authRateLimit: {
      findUnique: vi.fn(async () => null),
      upsert: vi.fn(async () => {
        rrCount += 1;
        return {
          key: "mailer:rr:index",
          count: rrCount,
          windowStart: new Date(),
          expiresAt: new Date("2099-01-01T00:00:00.000Z"),
          updatedAt: new Date(),
        };
      }),
    },
    __resetRr: () => {
      rrCount = 0;
    },
  };

  return { mockSendMail: sendMail, mockCreateTransport: createTransport, mockPrisma: prisma };
});

vi.mock("nodemailer", () => ({
  default: {
    createTransport: mockCreateTransport,
  },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}));

import { resetMailerRoundRobinForTests, sendEmail } from "@/lib/mailer";

const ENV_KEYS = [
  "RESEND_API_KEY",
  "RESEND_FROM",
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_SECURE",
  "SMTP_USER",
  "SMTP_PASS",
  "SMTP_FROM",
  "EMAIL_FROM",
] as const;

describe("mailer round-robin and failover", () => {
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
    mockPrisma.__resetRr();
    resetMailerRoundRobinForTests();
    vi.clearAllMocks();
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
    vi.unstubAllGlobals();
  });

  it("alternates between resend and smtp when both are configured", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.SMTP_HOST = "smtp.gmail.com";
    process.env.SMTP_USER = "sender@gmail.com";
    process.env.SMTP_PASS = "app-password";

    const mockFetch = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", mockFetch);
    mockSendMail.mockResolvedValue({ messageId: "smtp-1" });

    const r1 = await sendEmail({
      to: "u1@gmail.com",
      subject: "S1",
      html: "<p>1</p>",
      text: "1",
    });
    const r2 = await sendEmail({
      to: "u2@gmail.com",
      subject: "S2",
      html: "<p>2</p>",
      text: "2",
    });
    const r3 = await sendEmail({
      to: "u3@gmail.com",
      subject: "S3",
      html: "<p>3</p>",
      text: "3",
    });

    expect([r1.provider, r2.provider, r3.provider]).toEqual([
      "resend",
      "smtp",
      "resend",
    ]);
    expect(r1.failoverUsed).toBe(false);
    expect(r2.failoverUsed).toBe(false);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockSendMail).toHaveBeenCalledTimes(1);
  });

  it("fails over to the secondary provider if the primary provider errors", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    process.env.SMTP_HOST = "smtp.gmail.com";
    process.env.SMTP_USER = "sender@gmail.com";
    process.env.SMTP_PASS = "app-password";

    const mockFetch = vi.fn(
      async () => new Response("quota exceeded", { status: 429 }),
    );
    vi.stubGlobal("fetch", mockFetch);
    mockSendMail.mockResolvedValue({ messageId: "smtp-fallback" });

    const result = await sendEmail({
      to: "u1@gmail.com",
      subject: "Fallback test",
      html: "<p>hi</p>",
      text: "hi",
    });

    expect(result).toEqual({
      provider: "smtp",
      failoverUsed: true,
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockSendMail).toHaveBeenCalledTimes(1);
  });
});
