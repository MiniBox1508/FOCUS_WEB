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

  return {
    mockSendMail: sendMail,
    mockCreateTransport: createTransport,
    mockPrisma: prisma,
  };
});

vi.mock("nodemailer", () => ({
  default: {
    createTransport: mockCreateTransport,
  },
}));

vi.mock("@/lib/prisma", () => ({
  prisma: mockPrisma,
}));

import {
  MailDeliveryError,
  resetMailerStateForTests,
  sendEmail,
  SMTP_CONNECTION_TIMEOUT_MS,
  SMTP_GREETING_TIMEOUT_MS,
  SMTP_SOCKET_TIMEOUT_MS,
} from "@/lib/mailer";

const ENV_KEYS = [
  "GMAIL_CLIENT_ID",
  "GMAIL_CLIENT_SECRET",
  "GMAIL_REFRESH_TOKEN",
  "GMAIL_FROM",
  "SMTP_ENABLED",
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_SECURE",
  "SMTP_USER",
  "SMTP_PASS",
  "SMTP_FROM",
  "EMAIL_FROM",
  "RENDER",
] as const;

const OAUTH_URL = "https://oauth2.googleapis.com/token";
const GMAIL_SEND_URL =
  "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";

function setGmailEnv() {
  process.env.GMAIL_CLIENT_ID = "client-id-123";
  process.env.GMAIL_CLIENT_SECRET = "client-secret-456";
  process.env.GMAIL_REFRESH_TOKEN = "refresh-token-789";
  process.env.GMAIL_FROM = "FocusWeb <focusweb.sender@gmail.com>";
}

function setSmtpEnv() {
  process.env.SMTP_HOST = "smtp.gmail.com";
  process.env.SMTP_USER = "sender@gmail.com";
  process.env.SMTP_PASS = "app-password";
}

function decodeBase64Url(input: string): string {
  const padded = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + "=".repeat(padLen), "base64").toString("utf8");
}

function decodeMimeHeaderSubject(rawMime: string): string {
  const match = rawMime.match(/^Subject:\s*(.+)$/m);
  if (!match) return "";
  const raw = match[1].trim();
  const rfcMatch = raw.match(/^=\?UTF-8\?B\?(.+)\?=$/);
  if (rfcMatch) {
    return Buffer.from(rfcMatch[1], "base64").toString("utf8");
  }
  return raw;
}

describe("mailer gmail-api, round-robin, and failover", () => {
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
    mockPrisma.__resetRr();
    resetMailerStateForTests();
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

  it("exchanges refresh token and sends UTF-8 Vietnamese multipart MIME via Gmail REST API", async () => {
    setGmailEnv();
    process.env.GMAIL_FROM = "Ứng dụng Focus <focusweb.sender@gmail.com>";

    const mockFetch = vi.fn(async (url: string, _init?: RequestInit) => {
      if (url === OAUTH_URL) {
        return new Response(
          JSON.stringify({ access_token: "access-tok-1", expires_in: 3600 }),
          { status: 200 },
        );
      }
      if (url === GMAIL_SEND_URL) {
        return new Response(JSON.stringify({ id: "gmail-msg-1" }), {
          status: 200,
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", mockFetch);

    const result = await sendEmail({
      to: "user@gmail.com",
      subject: "[FocusApp] Xác thực địa chỉ email của bạn",
      text: "Chào bạn, vui lòng xác thực email.",
      html: "<p>Chào bạn, vui lòng <strong>xác thực email</strong>.</p>",
    });

    expect(result).toEqual({ provider: "gmail-api", failoverUsed: false });
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch.mock.calls[0]?.[0]).toBe(OAUTH_URL);
    expect(mockFetch.mock.calls[1]?.[0]).toBe(GMAIL_SEND_URL);

    const oauthInit = mockFetch.mock.calls[0]?.[1];
    expect(oauthInit?.signal).toBeInstanceOf(AbortSignal);
    expect(String(oauthInit?.body)).toContain("grant_type=refresh_token");
    expect(String(oauthInit?.body)).toContain("client_id=client-id-123");

    const sendInit = mockFetch.mock.calls[1]?.[1];
    expect(sendInit?.signal).toBeInstanceOf(AbortSignal);
    const headers = sendInit?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer access-tok-1");

    const parsedBody = JSON.parse(String(sendInit?.body)) as { raw: string };
    expect(parsedBody.raw).not.toMatch(/[+/=]/);
    const rawMime = decodeBase64Url(parsedBody.raw);
    expect(rawMime).toContain("To: user@gmail.com");
    expect(rawMime).toContain("=?UTF-8?B?");
    expect(rawMime).toContain("<focusweb.sender@gmail.com>");
    expect(decodeMimeHeaderSubject(rawMime)).toBe(
      "[FocusApp] Xác thực địa chỉ email của bạn",
    );
    expect(rawMime).toContain('Content-Type: text/plain; charset="UTF-8"');
    expect(rawMime).toContain('Content-Type: text/html; charset="UTF-8"');
    expect(rawMime).toContain(
      Buffer.from("Chào bạn, vui lòng xác thực email.", "utf8").toString(
        "base64",
      ),
    );
    expect(rawMime).toContain(
      Buffer.from(
        "<p>Chào bạn, vui lòng <strong>xác thực email</strong>.</p>",
        "utf8",
      ).toString("base64"),
    );
  });

  it("caches OAuth access token across sends and refreshes once on Gmail 401", async () => {
    setGmailEnv();
    let oauthCalls = 0;
    let sendCalls = 0;

    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === OAUTH_URL) {
        oauthCalls += 1;
        return new Response(
          JSON.stringify({
            access_token: `access-tok-${oauthCalls}`,
            expires_in: 3600,
          }),
          { status: 200 },
        );
      }
      if (url === GMAIL_SEND_URL) {
        sendCalls += 1;
        const auth = (init?.headers as Record<string, string>).Authorization;
        // 3rd send fails once with 401 to trigger a single token refresh
        if (sendCalls === 3 && auth === "Bearer access-tok-1") {
          return new Response("unauthorized", { status: 401 });
        }
        return new Response(JSON.stringify({ id: `msg-${sendCalls}` }), {
          status: 200,
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", mockFetch);

    await sendEmail({ to: "u1@gmail.com", subject: "S1", html: "<p>1</p>", text: "1" });
    await sendEmail({ to: "u2@gmail.com", subject: "S2", html: "<p>2</p>", text: "2" });
    expect(oauthCalls).toBe(1);
    expect(sendCalls).toBe(2);

    await sendEmail({ to: "u3@gmail.com", subject: "S3", html: "<p>3</p>", text: "3" });
    expect(oauthCalls).toBe(2);
    expect(sendCalls).toBe(4);
    const lastAuth = (mockFetch.mock.calls[mockFetch.mock.calls.length - 1]?.[1]
      ?.headers as Record<string, string>).Authorization;
    expect(lastAuth).toBe("Bearer access-tok-2");
  });

  it("classifies MailDeliveryError codes for invalid_grant, config 403, and timeout", async () => {
    setGmailEnv();

    // 1. invalid_grant
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            error: "invalid_grant",
            error_description: "Token has been expired or revoked.",
          }),
          { status: 400 },
        ),
      ),
    );
    await expect(
      sendEmail({ to: "u1@gmail.com", subject: "S", html: "<p>x</p>", text: "x" }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof MailDeliveryError && err.code === "OAUTH_INVALID_GRANT",
    );

    // 2. Gmail API 403 config error
    resetMailerStateForTests();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === OAUTH_URL) {
          return new Response(
            JSON.stringify({ access_token: "tok", expires_in: 3600 }),
            { status: 200 },
          );
        }
        return new Response("insufficient scope", { status: 403 });
      }),
    );
    await expect(
      sendEmail({ to: "u2@gmail.com", subject: "S", html: "<p>x</p>", text: "x" }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof MailDeliveryError &&
        err.code === "PROVIDER_CONFIG_ERROR",
    );

    // 3. AbortError timeout
    resetMailerStateForTests();
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const abortErr = new Error("Aborted");
        abortErr.name = "AbortError";
        throw abortErr;
      }),
    );
    await expect(
      sendEmail({ to: "u3@gmail.com", subject: "S", html: "<p>x</p>", text: "x" }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof MailDeliveryError && err.code === "PROVIDER_TIMEOUT",
    );
  });

  it("alternates between gmail-api and smtp when both are configured", async () => {
    setGmailEnv();
    setSmtpEnv();

    const mockFetch = vi.fn(async (url: string) => {
      if (url === OAUTH_URL) {
        return new Response(
          JSON.stringify({ access_token: "access-tok", expires_in: 3600 }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 200 });
    });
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
      "gmail-api",
      "smtp",
      "gmail-api",
    ]);
    expect(r1.failoverUsed).toBe(false);
    expect(r2.failoverUsed).toBe(false);
    // 1 OAuth call (cached) + 2 Gmail sends
    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(mockSendMail).toHaveBeenCalledTimes(1);
  });

  it("fails over to SMTP if Gmail API returns 429", async () => {
    setGmailEnv();
    setSmtpEnv();

    const mockFetch = vi.fn(async (url: string) => {
      if (url === OAUTH_URL) {
        return new Response(
          JSON.stringify({ access_token: "access-tok", expires_in: 3600 }),
          { status: 200 },
        );
      }
      return new Response("quota exceeded", { status: 429 });
    });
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
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockSendMail).toHaveBeenCalledTimes(1);
  });

  it("configures explicit SMTP timeouts and passes AbortSignal to Gmail API fetches", async () => {
    setGmailEnv();
    setSmtpEnv();

    const mockFetch = vi.fn(async (url: string, _init?: RequestInit) => {
      if (url === OAUTH_URL) {
        return new Response(
          JSON.stringify({ access_token: "access-tok", expires_in: 3600 }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", mockFetch);
    mockSendMail.mockResolvedValue({ messageId: "smtp-timeout-check" });

    await sendEmail({
      to: "u1@gmail.com",
      subject: "Gmail check",
      html: "<p>1</p>",
      text: "1",
    });
    await sendEmail({
      to: "u2@gmail.com",
      subject: "SMTP check",
      html: "<p>2</p>",
      text: "2",
    });

    expect(mockFetch.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    expect(mockFetch.mock.calls[1]?.[1]?.signal).toBeInstanceOf(AbortSignal);

    expect(mockCreateTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
        greetingTimeout: SMTP_GREETING_TIMEOUT_MS,
        socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
      }),
    );
  });

  it("disables SMTP when SMTP_ENABLED is false even if SMTP credentials exist", async () => {
    setGmailEnv();
    process.env.SMTP_ENABLED = "false";
    setSmtpEnv();

    const mockFetch = vi.fn(async (url: string) => {
      if (url === OAUTH_URL) {
        return new Response(
          JSON.stringify({ access_token: "access-tok", expires_in: 3600 }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", mockFetch);

    const r1 = await sendEmail({
      to: "u1@gmail.com",
      subject: "1",
      html: "<p>1</p>",
      text: "1",
    });
    const r2 = await sendEmail({
      to: "u2@gmail.com",
      subject: "2",
      html: "<p>2</p>",
      text: "2",
    });

    expect([r1.provider, r2.provider]).toEqual(["gmail-api", "gmail-api"]);
    expect(mockCreateTransport).not.toHaveBeenCalled();
    expect(mockSendMail).not.toHaveBeenCalled();
  });

  it("skips SMTP by default on Render when Gmail API is configured, unless SMTP_ENABLED is true", async () => {
    process.env.RENDER = "true";
    setGmailEnv();
    setSmtpEnv();

    const mockFetch = vi.fn(async (url: string) => {
      if (url === OAUTH_URL) {
        return new Response(
          JSON.stringify({ access_token: "access-tok", expires_in: 3600 }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", mockFetch);
    mockSendMail.mockResolvedValue({ messageId: "smtp-render-explicit" });

    const r1 = await sendEmail({
      to: "u1@gmail.com",
      subject: "1",
      html: "<p>1</p>",
      text: "1",
    });
    const r2 = await sendEmail({
      to: "u2@gmail.com",
      subject: "2",
      html: "<p>2</p>",
      text: "2",
    });

    expect([r1.provider, r2.provider]).toEqual(["gmail-api", "gmail-api"]);
    expect(mockSendMail).not.toHaveBeenCalled();

    process.env.SMTP_ENABLED = "true";
    resetMailerStateForTests();
    mockPrisma.__resetRr();

    const r3 = await sendEmail({
      to: "u3@gmail.com",
      subject: "3",
      html: "<p>3</p>",
      text: "3",
    });
    const r4 = await sendEmail({
      to: "u4@gmail.com",
      subject: "4",
      html: "<p>4</p>",
      text: "4",
    });

    expect([r3.provider, r4.provider]).toEqual(["gmail-api", "smtp"]);
    expect(mockSendMail).toHaveBeenCalledTimes(1);
  });
});
